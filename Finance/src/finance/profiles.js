import { STORAGE_KEY, blankState, makeId } from "./core.js";

export const PROFILE_INDEX_KEY = "finance.profile-index.v2";
export const PROFILE_DATA_PREFIX = "finance.profile-data.v2.";
export const FX_CACHE_KEY = "finance.exchange-cache.v1";
const LEGACY_PREFIX = String.fromCharCode(109,111,110,101,116,97);
const LEGACY_PROFILE_INDEX_KEY = LEGACY_PREFIX + ".profile-index.v2";
const LEGACY_PROFILE_DATA_PREFIX = LEGACY_PREFIX + ".profile-data.v2.";
const LEGACY_MANUAL_KEY = LEGACY_PREFIX + ".manual-finance.v1";
export const MAX_PROFILES = 2;
export const MAX_HOUSEHOLD_MEMBERS = 7;

export const CURRENCY_PROFILES = Object.freeze({
  BRL: Object.freeze({ currency:"BRL", country:"BR", name:"Brazilian Real", countryName:"Brazil", flag:"🇧🇷" }),
  USD: Object.freeze({ currency:"USD", country:"US", name:"US Dollar", countryName:"United States", flag:"🇺🇸" }),
  CAD: Object.freeze({ currency:"CAD", country:"CA", name:"Canadian Dollar", countryName:"Canada", flag:"🇨🇦" })
});

const arrayKeys = Object.keys(blankState("BRL")).filter(key=>Array.isArray(blankState("BRL")[key]));
const dataKey = profileId => PROFILE_DATA_PREFIX + profileId;

function countLeafFields(value){
  if(Array.isArray(value))return value.reduce((sum,item)=>sum+countLeafFields(item),0);
  if(value&&typeof value==="object")return Object.values(value).reduce((sum,item)=>sum+countLeafFields(item),0);
  return 1;
}
export function countChangedFields(previous,next){
  if(Object.is(previous,next))return 0;
  if(Array.isArray(previous)&&Array.isArray(next)){
    const previousHasIds=previous.every(item=>item&&typeof item==="object"&&typeof item.id==="string");
    const nextHasIds=next.every(item=>item&&typeof item==="object"&&typeof item.id==="string");
    if(previousHasIds&&nextHasIds){
      const before=new Map(previous.map(item=>[item.id,item]));
      const after=new Map(next.map(item=>[item.id,item]));
      let changed=0;
      for(const [id,value] of before){
        if(!after.has(id))changed+=countLeafFields(value);
        else changed+=countChangedFields(value,after.get(id));
      }
      for(const [id,value] of after)if(!before.has(id))changed+=countLeafFields(value);
      if(previous.map(item=>item.id).join("\\u0000")!==next.map(item=>item.id).join("\\u0000"))changed+=1;
      return changed;
    }
    return JSON.stringify(previous)===JSON.stringify(next)?0:1;
  }
  if(previous&&next&&typeof previous==="object"&&typeof next==="object"&&!Array.isArray(previous)&&!Array.isArray(next)){
    const keys=new Set([...Object.keys(previous),...Object.keys(next)]);
    let changed=0;
    for(const key of keys){
      if(!Object.hasOwn(previous,key))changed+=countLeafFields(next[key]);
      else if(!Object.hasOwn(next,key))changed+=countLeafFields(previous[key]);
      else changed+=countChangedFields(previous[key],next[key]);
    }
    return changed;
  }
  return JSON.stringify(previous)===JSON.stringify(next)?0:1;
}
function announceCloudSyncChange(detail={}){
  if(typeof window!=="undefined"&&typeof window.dispatchEvent==="function"&&typeof CustomEvent!=="undefined"){
    window.dispatchEvent(new CustomEvent("finance:local-change",{detail}));
  }
}

function storageTarget(storage){
  const remote=globalThis.__FINANCE_REMOTE_STORAGE__||null;
  const host=globalThis.location?.hostname||"";
  const publicFinanceRuntime=Boolean(host)&&host!=="localhost"&&host!=="127.0.0.1";
  if(!storage&&!remote&&publicFinanceRuntime){
    throw new Error("Finance cloud storage has not been initialised. No financial record was written to this browser.");
  }
  const target=storage??remote??globalThis.localStorage;
  if(!target||typeof target.getItem!=="function"||typeof target.setItem!=="function"){
    throw new Error("Finance storage is unavailable.");
  }
  return target;
}

function defaultMember(){
  return { id:"profile-owner", name:"You", role:"Owner", isOwner:true, active:true, createdAt:new Date().toISOString() };
}

function defaultProfile(){
  return {
    id:"brl-primary", name:"Brazilian Real", currency:"BRL", country:"BR",
    countryName:"Brazil", createdAt:new Date().toISOString(),
    members:[defaultMember()], localOnly:false
  };
}

export function normalizeProfileState(value,currency="BRL"){
  const base=blankState(currency);
  const result={...base,...(value&&typeof value==="object"?value:{})};
  for(const key of arrayKeys)result[key]=Array.isArray(value?.[key])?value[key]:[];
  result.version=2;
  result.currency=currency;
  if(!result.accounts.length){
    result.accounts=[{
      id:"everyday-account",name:"Everyday account",institution:"",type:"current",
      openingBalance:0,currency,createdAt:new Date().toISOString()
    }];
  }else{
    result.accounts=result.accounts.map(account=>({...account,currency}));
  }
  return result;
}

export function saveProfileState(profile,state,storage){
  const target=storageTarget(storage);
  if(!profile?.id||!CURRENCY_PROFILES[profile.currency])throw new Error("Invalid financial profile.");
  if(state.currency!==profile.currency)throw new Error("Profile currency mismatch. No conversion was applied.");
  const key=dataKey(profile.id);
  const normalized=normalizeProfileState(state,profile.currency);
  const previousRaw=target.getItem(key);
  let previous=null;
  if(previousRaw!==null){try{previous=JSON.parse(previousRaw);}catch{previous=null;}}
  const modifiedFields=previous===null?countLeafFields(normalized):countChangedFields(previous,normalized);
  target.setItem(key,JSON.stringify(normalized));
  if(modifiedFields>0)announceCloudSyncChange({profileId:profile.id,modifiedFields,allProfiles:false});
  return true;
}

export function loadProfileState(profile,storage){
  const target=storageTarget(storage);
  if(!profile?.id||!CURRENCY_PROFILES[profile.currency])throw new Error("Invalid financial profile.");
  let raw=target.getItem(dataKey(profile.id));
  if(raw===null){
    const legacyProfile=target.getItem(LEGACY_PROFILE_DATA_PREFIX+profile.id);
    if(legacyProfile!==null){raw=legacyProfile;target.setItem(dataKey(profile.id),legacyProfile);}
  }
  if(raw===null&&profile.currency==="BRL"){
    const legacy=target.getItem(LEGACY_MANUAL_KEY) ?? target.getItem(STORAGE_KEY);
    if(legacy!==null){
      try{
        const parsed=JSON.parse(legacy);
        raw=JSON.stringify(normalizeProfileState(parsed,"BRL"));
        target.setItem(dataKey(profile.id),raw);
      }catch{
        throw new Error("Existing FINANCE data could not be read. The original data was preserved.");
      }
    }
  }
  if(raw===null){
    const fresh=blankState(profile.currency);
    fresh.accounts=[{
      id:makeId(),name:"Everyday account",institution:"",type:"current",
      openingBalance:0,currency:profile.currency,createdAt:new Date().toISOString()
    }];
    saveProfileState(profile,fresh,target);
    return fresh;
  }
  let parsed;
  try{parsed=JSON.parse(raw);}
  catch{throw new Error("Profile data is damaged. The original data has been preserved.");}
  if(parsed.currency&&parsed.currency!==profile.currency){
    throw new Error("This profile contains "+parsed.currency+" records, not "+profile.currency+". No values were converted.");
  }
  const normalized=normalizeProfileState(parsed,profile.currency);
  if(JSON.stringify(normalized)!==raw)target.setItem(dataKey(profile.id),JSON.stringify(normalized));
  return normalized;
}

export function saveProfileIndex(index,storage){
  const target=storageTarget(storage);
  validateProfileIndex(index);
  const previousRaw=target.getItem(PROFILE_INDEX_KEY);
  let previous=null;
  if(previousRaw!==null){try{previous=JSON.parse(previousRaw);}catch{previous=null;}}
  const modifiedFields=previous===null?countLeafFields(index):countChangedFields(previous,index);
  target.setItem(PROFILE_INDEX_KEY,JSON.stringify(index));
  if(modifiedFields>0)announceCloudSyncChange({profileIndexChanged:true,modifiedFields,allProfiles:true,force:true});
  return index;
}

export function validateProfileIndex(index){
  if(!index||index.version!==2||!Array.isArray(index.profiles)||index.profiles.length<1||index.profiles.length>MAX_PROFILES){
    throw new Error("The profile index must contain one or two profiles.");
  }
  const ids=new Set(),currencies=new Set();
  for(const profile of index.profiles){
    if(!profile.id||ids.has(profile.id))throw new Error("A profile identifier is missing or duplicated.");
    ids.add(profile.id);
    if(!CURRENCY_PROFILES[profile.currency]||currencies.has(profile.currency))throw new Error("A currency can only have one profile.");
    currencies.add(profile.currency);
    const active=(profile.members||[]).filter(member=>member.active!==false);
    if(active.length<1||active.length>MAX_HOUSEHOLD_MEMBERS)throw new Error("Each profile needs one to seven active household members.");
  }
  if(!ids.has(index.activeProfileId))throw new Error("The active profile does not exist.");
  return true;
}

export function loadProfileIndex(storage){
  const target=storageTarget(storage);
  const raw=target.getItem(PROFILE_INDEX_KEY) ?? target.getItem(LEGACY_PROFILE_INDEX_KEY);
  if(raw!==null&&target.getItem(PROFILE_INDEX_KEY)===null)target.setItem(PROFILE_INDEX_KEY,raw);
  if(raw!==null){
    try{
      const index=JSON.parse(raw);
      validateProfileIndex(index);
      return index;
    }catch(error){
      throw new Error("The saved profile index could not be validated. Existing data was preserved. "+error.message);
    }
  }
  const profile=defaultProfile();
  const index={version:2,activeProfileId:profile.id,profiles:[profile],createdAt:new Date().toISOString()};
  const legacy=target.getItem(LEGACY_MANUAL_KEY) ?? target.getItem(STORAGE_KEY);
  if(legacy!==null){
    let old;
    try{old=JSON.parse(legacy);}catch{throw new Error("Existing FINANCE data could not be read. The original data was preserved.");}
    const migrated=normalizeProfileState(old,"BRL");
    target.setItem(dataKey(profile.id),JSON.stringify(migrated));
  }else{
    const fresh=normalizeProfileState(blankState("BRL"),"BRL");
    target.setItem(dataKey(profile.id),JSON.stringify(fresh));
  }
  saveProfileIndex(index,target);
  return index;
}

export function getActiveProfile(index){
  return index.profiles.find(profile=>profile.id===index.activeProfileId)??index.profiles[0];
}

export function switchActiveProfile(index,profileId,storage){
  if(!index.profiles.some(profile=>profile.id===profileId))throw new Error("That financial profile does not exist.");
  return saveProfileIndex({...index,activeProfileId:profileId},storage);
}

export function createFinancialProfile(index,currency,name="",storage){
  const spec=CURRENCY_PROFILES[currency];
  if(!spec)throw new Error("Choose BRL, USD or CAD.");
  if(index.profiles.some(profile=>profile.currency===currency))throw new Error("A profile for this currency already exists.");
  if(index.profiles.length>=MAX_PROFILES)throw new Error("FINANCE supports up to two separate financial profiles.");
  const foreignAlreadyExists=index.profiles.some(profile=>profile.currency==="USD"||profile.currency==="CAD");
  if(currency!=="BRL"&&foreignAlreadyExists)throw new Error("The second profile can use either USD or CAD, not both.");
  const profile={
    id:makeId(),name:String(name||spec.name).trim().slice(0,48),
    currency:spec.currency,country:spec.country,countryName:spec.countryName,
    createdAt:new Date().toISOString(),members:[defaultMember()],localOnly:false
  };
  const next={...index,profiles:[...index.profiles,profile],activeProfileId:profile.id};
  const target=storageTarget(storage);
  saveProfileIndex(next,target);
  const initial=blankState(currency);
  initial.accounts=[{
    id:makeId(),name:"Everyday account",institution:"",type:"current",
    openingBalance:0,currency,createdAt:new Date().toISOString()
  }];
  saveProfileState(profile,initial,target);
  return next;
}

export function updateProfileName(index,profileId,name,storage){
  const cleaned=String(name??"").trim();
  if(!cleaned)throw new Error("Enter a name for this profile.");
  const next={...index,profiles:index.profiles.map(profile=>profile.id===profileId?{...profile,name:cleaned.slice(0,48)}:profile)};
  return saveProfileIndex(next,storage);
}

export function addHouseholdMember(index,profileId,name,storage){
  const cleaned=String(name??"").trim();
  if(!cleaned)throw new Error("Enter the household member's name.");
  const profile=index.profiles.find(item=>item.id===profileId);
  if(!profile)throw new Error("The selected financial profile does not exist.");
  const active=(profile.members||[]).filter(member=>member.active!==false);
  if(active.length>=MAX_HOUSEHOLD_MEMBERS)throw new Error("A profile can contain up to seven active household members, including the owner.");
  if(active.some(member=>member.name.trim().toLowerCase()===cleaned.toLowerCase()))throw new Error("That member is already listed in this household.");
  const member={id:makeId(),name:cleaned.slice(0,48),role:"Member",isOwner:false,active:true,createdAt:new Date().toISOString()};
  const next={...index,profiles:index.profiles.map(item=>item.id===profileId?{...item,members:[...(item.members||[]),member]}:item)};
  return {index:saveProfileIndex(next,storage),member};
}

export function renameHouseholdMember(index,profileId,memberId,name,storage){
  const cleaned=String(name??"").trim();
  if(!cleaned)throw new Error("Enter a member name.");
  const profile=index.profiles.find(item=>item.id===profileId);
  if(!profile)throw new Error("The selected financial profile does not exist.");
  const member=profile.members.find(item=>item.id===memberId);
  if(!member)throw new Error("The household member could not be found.");
  if(profile.members.some(item=>item.id!==memberId&&item.active!==false&&item.name.toLowerCase()===cleaned.toLowerCase()))throw new Error("That member name is already in use.");
  const next={...index,profiles:index.profiles.map(item=>item.id===profileId?{...item,members:item.members.map(person=>person.id===memberId?{...person,name:cleaned.slice(0,48)}:person)}:item)};
  return saveProfileIndex(next,storage);
}

export function archiveHouseholdMember(index,profileId,memberId,storage){
  const profile=index.profiles.find(item=>item.id===profileId);
  const member=profile?.members.find(item=>item.id===memberId);
  if(!member)throw new Error("The household member could not be found.");
  if(member.isOwner)throw new Error("The profile owner cannot be archived.");
  const active=(profile.members||[]).filter(person=>person.active!==false);
  if(active.length<=1)throw new Error("At least one active household member must remain.");
  const next={...index,profiles:index.profiles.map(item=>item.id===profileId?{...item,members:item.members.map(person=>person.id===memberId?{...person,active:false,archivedAt:new Date().toISOString()}:person)}:item)};
  return saveProfileIndex(next,storage);
}

export function activeMembers(profile){
  return (profile?.members||[]).filter(member=>member.active!==false);
}
