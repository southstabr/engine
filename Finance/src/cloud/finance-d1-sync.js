import { blankState, STORAGE_KEY } from "../finance/core.js";
import {
  loadProfileIndex,
  loadProfileState,
  PROFILE_INDEX_KEY,
  PROFILE_DATA_PREFIX,
  CURRENCY_PROFILES
} from "../finance/profiles.js";

const FINANCE_API_URL = "https://southstabr-finance-ingress.southstabr-api.workers.dev";
const CURRENCIES = Object.freeze(["BRL","CAD","USD"]);
const COLLECTIONS = Object.freeze(Object.keys(blankState("BRL")).filter(key => Array.isArray(blankState("BRL")[key])));
const LOCAL_ALTERNATE_FORMAT_KEYS = Object.freeze([
  "financial-power.v1",
  "financial-power.active-profile.v1",
  "financial-power.profile.BRL.v1",
  "financial-power.profile.CAD.v1",
  "financial-power.recovery-backup.v1",
  "financial-power.recovery-backup.v1.BRL",
  "financial-power.recovery-backup.v1.CAD",
  "porquinho.financeiro.v4",
  "porquinho.financeiro.v3",
  "porquinho.financeiro.v2",
  "porquinho.financeiro.v1"
]);
const MEMORY_INDEX_KEY = PROFILE_INDEX_KEY;
let storage = null;
let remoteRevision = new Map();
let persistedDigest = new Map();
let pendingModifiedFields = 0;
let pendingProfileIds = new Set();
let pendingAllProfiles = false;
let pendingForceSync = false;
let capacityRefreshTimer = null;
let capacityState = {
  state: "unknown", loadScore: null,
  newSessionsAllowed: null, readsAllowed: null, writesAllowed: null,
  reason: "RESOURCE_STATE_NOT_YET_SAMPLED", sampledAt: null
};
let syncState = "connecting";
let syncError = "";
let syncTimer = null;
let syncRunning = false;
let syncRequested = false;
let lastSyncAt = null;
let signedInUserId = null;
let activeToken = null;
let activeTokenExpiresAt = 0;
let tokenRefreshTimer = null;

class FinanceMemoryStorage {
  constructor(seed = []) {
    this.values = new Map(seed);
  }
  getItem(key) {
    return this.values.has(String(key)) ? this.values.get(String(key)) : null;
  }
  setItem(key,value) {
    this.values.set(String(key),String(value));
  }
  removeItem(key) {
    this.values.delete(String(key));
  }
  key(index) {
    return [...this.values.keys()][index] ?? null;
  }
  get length() {
    return this.values.size;
  }
  keys() {
    return [...this.values.keys()];
  }
}
function publishState(extra = {}) {
  if (typeof window === "undefined") return;
  window.__FINANCE_STORAGE_STATE__ = {
    mode: "cloudflare-d1",
    state: syncState,
    savedAt: lastSyncAt,
    error: syncError || null,
    userId: signedInUserId,
    capacity: capacityState,
    pendingModifiedFields,
    autosaveThreshold: getAutosaveThreshold(),
    newSessionsPaused: capacityState.newSessionsAllowed === false,
    writesPaused: capacityState.writesAllowed === false,
    ...extra
  };
  window.dispatchEvent(new CustomEvent("finance:sync-state", { detail: window.__FINANCE_STORAGE_STATE__ }));
}
function lockFinanceForAccountChange(message) {
  if(syncState==="locked")return;
  syncState="locked";
  syncError=message||"The signed-in account changed. Reload Finance to open the correct financial profile.";
  activeToken=null;
  activeTokenExpiresAt=0;
  if(syncTimer)clearTimeout(syncTimer);
  if(tokenRefreshTimer)clearTimeout(tokenRefreshTimer);
  if(storage){
    for(const key of storage.keys())storage.removeItem(key);
  }
  storage=new FinanceMemoryStorage();
  globalThis.__FINANCE_REMOTE_STORAGE__=storage;
  globalThis.__FINANCE_ACCOUNT_LOCKED__=true;
  const app=document.getElementById("app");
  if(app)app.inert=true;
  document.getElementById("finance-account-lock")?.remove();
  const overlay=document.createElement("main");
  overlay.id="finance-account-lock";
  overlay.setAttribute("role","alert");
  overlay.innerHTML=`
    <section>
      <span>FINANCE / ACCOUNT PRIVACY</span>
      <h1>Your signed-in account has changed.</h1>
      <p>The previous account's financial workspace has been hidden and removed from this page's memory. Reload Finance to load the profile belonging to the current SOUTHSTAR HUB account.</p>
      <button type="button">Reload Finance</button>
    </section>`;
  const style=document.createElement("style");
  style.dataset.financeAccountLock="true";
  style.textContent=`
    #finance-account-lock{position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;padding:22px;background:#0d1510;color:#edf3ed}
    #finance-account-lock section{width:min(100%,560px);padding:clamp(24px,5vw,42px);border:1px solid rgba(255,255,255,.15);background:#121d16;box-shadow:0 28px 90px rgba(0,0,0,.38)}
    #finance-account-lock span{font:9px ui-monospace,monospace;letter-spacing:.16em;color:#a1b4a6}
    #finance-account-lock h1{margin:22px 0 14px;font-size:clamp(27px,5vw,40px);letter-spacing:-.055em;line-height:1.08}
    #finance-account-lock p{color:#c0cbc2;font-size:13px;line-height:1.8}
    #finance-account-lock button{min-height:44px;margin-top:18px;padding:0 18px;border:1px solid #e1e9e2;background:#e1e9e2;color:#101811;font:650 12px system-ui;cursor:pointer}
  `;
  document.head.append(style);
  document.body.append(overlay);
  overlay.querySelector("button")?.addEventListener("click",()=>window.location.reload());
  publishState({locked:true});
}
function scheduleTokenRefresh() {
  if(tokenRefreshTimer)clearTimeout(tokenRefreshTimer);
  if(!activeToken||!activeTokenExpiresAt||syncState==="locked")return;
  // Jitter renewal by 15-30 seconds so simultaneous sessions do not stampede the Obsidian Finance ingress.
  const renewalLeadMs=15000+Math.floor(Math.random()*15000);
  const delay=Math.max(1000,activeTokenExpiresAt-Date.now()-renewalLeadMs);
  tokenRefreshTimer=window.setTimeout(async()=>{
    try{
      await getHubToken(true);
    }catch(error){
      if(error.status===401||error.status===403)return;
      if(syncState==="locked")return;
      if(Date.now()<activeTokenExpiresAt-5000){
        tokenRefreshTimer=window.setTimeout(()=>scheduleTokenRefresh(),Math.max(1000,activeTokenExpiresAt-Date.now()-5000));
      }else{
        lockFinanceForAccountChange("Finance access could not be renewed before the signed access token expired. Reload after checking your SOUTHSTAR HUB session.");
      }
    }
  },delay);
}
function startIdentityWatch() {
  const onSessionChange=()=>{
    lockFinanceForAccountChange("The SOUTHSTAR account session changed in another tab. Reload Finance to confirm the current account.");
  };
  const refreshIfNeeded=()=>{
    if(!signedInUserId||syncState==="locked")return;
    void getHubToken().catch(error=>{
      if(error.status===401||error.status===403)lockFinanceForAccountChange(error.message);
    });
  };
  window.addEventListener("focus",refreshIfNeeded);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refreshIfNeeded();});
  window.addEventListener("storage",event=>{
    if(event.key==="southstar.auth-event.v1"&&event.newValue)onSessionChange();
  });
  try {
    if(typeof BroadcastChannel==="function") {
      const channel=new BroadcastChannel("southstar-auth");
      channel.addEventListener("message",event=>{
        if(event.data?.type==="session-changed")onSessionChange();
      });
    }
  } catch {}
  window.addEventListener("southstar:auth-change",onSessionChange);
}

function showMigrationDecision(localIndex,localStore) {
  return new Promise(resolve => {
    const overlay=document.createElement("div");
    overlay.className="finance-migration-overlay";
    overlay.setAttribute("role","presentation");
    overlay.innerHTML=`
      <section class="finance-migration-panel" role="dialog" aria-modal="true" aria-labelledby="finance-migration-title">
        <p class="eyebrow">FINANCE / SECURE STORAGE</p>
        <h1 id="finance-migration-title">Move your existing records to your account?</h1>
        <p>We found financial records in this browser. They are not yet linked to the account you are signed in with.</p>
        <p>Importing will encrypt them and save them to your private Cloudflare Finance database. We will verify the saved copy and create a backup before removing the browser copy.</p>
        <p class="finance-migration-note">Only continue if these records belong to the account currently signed in. The same browser may be used by more than one person.</p>
        <div class="finance-migration-actions">
          <button type="button" data-migrate="later" class="secondary">Not now</button>
          <button type="button" data-migrate="import" class="primary">Import into this account</button>
        </div>
      </section>`;
    const style=document.createElement("style");
    style.dataset.financeMigrationStyle="true";
    style.textContent=`
      .finance-migration-overlay{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:22px;background:rgba(0,0,0,.72);backdrop-filter:blur(8px)}
      .finance-migration-panel{width:min(100%,560px);padding:clamp(24px,5vw,42px);border:1px solid rgba(255,255,255,.16);background:#101512;color:#edf2ee;box-shadow:0 30px 100px rgba(0,0,0,.4)}
      .finance-migration-panel .eyebrow{font:10px ui-monospace,monospace;letter-spacing:.14em;color:#9caea1}
      .finance-migration-panel h1{margin:20px 0 14px;font-size:clamp(25px,4vw,36px);font-weight:600;letter-spacing:-.05em;line-height:1.1}
      .finance-migration-panel p{font-size:13px;line-height:1.75;color:#b9c4bc}
      .finance-migration-panel .finance-migration-note{padding:12px 14px;border-left:2px solid #b49b6b;background:rgba(180,155,107,.08);color:#d9d0bd}
      .finance-migration-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:26px}
      .finance-migration-actions button{min-height:44px;padding:0 17px;border:1px solid rgba(255,255,255,.24);background:transparent;color:#eef3ef;font:600 12px system-ui;cursor:pointer}
      .finance-migration-actions .primary{background:#e7eee8;color:#101512;border-color:#e7eee8}
      .finance-migration-actions button:focus-visible{outline:2px solid #c4d3c8;outline-offset:3px}
    `;
    document.head.append(style);
    document.body.append(overlay);
    overlay.addEventListener("click",event=>{
      const button=event.target.closest("[data-migrate]");
      if(!button)return;
      const decision=button.dataset.migrate;
      overlay.remove();
      style.remove();
      resolve(decision);
    });
  });
}
function collectLegacyLocalStorage() {
  const entries=[];
  try {
    const index=localStorage.getItem(PROFILE_INDEX_KEY);
    if(index)entries.push([PROFILE_INDEX_KEY,index]);
    for(let i=0;i<localStorage.length;i+=1){
      const key=localStorage.key(i);
      if(key?.startsWith(PROFILE_DATA_PREFIX)){
        const value=localStorage.getItem(key);
        if(value!==null)entries.push([key,value]);
      }
    }
    const legacy=localStorage.getItem(STORAGE_KEY);
    if(legacy!==null)entries.push([STORAGE_KEY,legacy]);
  } catch {
    return {store:new FinanceMemoryStorage(),hasData:false};
  }
  const alternateKeys=LOCAL_ALTERNATE_FORMAT_KEYS.filter(key=>{
    try{return localStorage.getItem(key)!==null;}catch{return false;}
  });
  return {store:new FinanceMemoryStorage(entries),entries,hasData:entries.length>0,alternateKeys};
}
function removeMigratedLocalFinanceData(entries=[]) {
  try {
    // Remove only the exact local keys that were included in the verified D1 migration.
    // Other historical formats remain untouched until a dedicated importer validates them.
    for(const [key] of entries)localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
function snapshotForProfile(profile,profileIndex,sourceStore) {
  const raw=sourceStore.getItem(PROFILE_DATA_PREFIX+profile.id);
  let state;
  if(raw===null)state=blankState(profile.currency);
  else state=JSON.parse(raw);
  const collections={};
  for(const name of COLLECTIONS)collections[name]=Array.isArray(state[name])?state[name]:[];
  return {
    profile:{...profile,localOnly:false,activeProfileId:profileIndex.activeProfileId,profileIndexCreatedAt:profileIndex.createdAt,stateCreatedAt:state.createdAt},
    collections,
    schemaVersion:Number(state.version)||2
  };
}
async function getHubToken(force=false) {
  if(!force&&activeToken&&Date.now()<activeTokenExpiresAt-30000)return activeToken;
  const request=globalThis.window?.SouthstabrCoreAPI?.request;
  if(typeof request!=="function")throw Object.assign(new Error("The shared SOUTHSTAR HUB client is unavailable."),{status:503,code:"hub_client_unavailable"});
  let data;
  try{
    data=await request("/finance/token",{
      method:"POST",
      headers:{"Content-Type":"application/json","Cache-Control":"no-store"},
      body:"{}"
    });
  }catch(error){
    if(error.status===401||error.status===403){
      lockFinanceForAccountChange(error.message||"Finance access is no longer available.");
    }
    throw error;
  }
  if(typeof data.token!=="string"||typeof data.userId!=="string") {
    throw Object.assign(new Error("The HUB could not confirm Finance access."),{status:503,code:"invalid_hub_token"});
  }
  if(signedInUserId&&signedInUserId!==data.userId){
    lockFinanceForAccountChange("The current browser session belongs to a different SOUTHSTAR HUB account.");
    const error=new Error("The signed-in account changed. Reload Finance before continuing.");
    error.code="account_identity_changed";
    throw error;
  }
  activeToken=data.token;
  signedInUserId=data.userId;
  activeTokenExpiresAt=Date.parse(data.expiresAt)||Date.now()+120000;
  scheduleTokenRefresh();
  return activeToken;
}
async function financeRequest(path,options={}) {
  const token=await getHubToken();
  const headers=new Headers(options.headers||{});
  headers.set("Authorization","Bearer "+token);
  headers.set("Cache-Control","no-store");
  if(options.body!==undefined)headers.set("Content-Type","application/json");
  let response=await fetch(FINANCE_API_URL+path,{...options,headers,credentials:"omit",cache:"no-store"});
  if(response.status===401){
    activeToken=null;
    const fresh=await getHubToken(true);
    headers.set("Authorization","Bearer "+fresh);
    response=await fetch(FINANCE_API_URL+path,{...options,headers,credentials:"omit",cache:"no-store"});
  }
  if(response.status===401||response.status===403){
    lockFinanceForAccountChange("Finance access was rejected by the current SOUTHSTAR HUB session. Reload after confirming the active account.");
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const capacityCodes=new Set(["GLOBAL_CAPACITY_LIMIT","SERVICE_CAPACITY_LIMIT","SERVICE_RATE_LIMIT","QUEUE_FULL","QUEUE_WAIT_EXPIRED"]);
    if(response.status===503||data.availability?.status==="unavailable"||capacityCodes.has(String(data.reason||data.error||""))){
      window.SouthstabrAvailabilityGate?.show({code:data.error||data.reason||"finance_provider_unavailable",availability:data.availability||null,scope:"identity_and_data",status:response.status});
    }
    const error=new Error(data.message||data.error||"Finance could not save the current records.");
    error.status=response.status;
    error.code=data.error;
    error.currentRevision=data.currentRevision;
    throw error;
  }
  return data;
}
async function readRemoteProfile(currency) {
  return financeRequest("/v1/finance/profile?currency="+encodeURIComponent(currency),{method:"GET"});
}
function indexFromRemote(remoteRows) {
  const profiles=[];
  let activeProfileId=null;
  let newest=0;
  for(const {currency,snapshot} of remoteRows){
    if(!snapshot?.profile)continue;
    const descriptor={...snapshot.profile,localOnly:false};
    profiles.push(descriptor);
    const updated=Date.parse(snapshot.updatedAt||"")||0;
    if(descriptor.activeProfileId&&updated>=newest){
      newest=updated;
      activeProfileId=descriptor.activeProfileId;
    }
  }
  if(!profiles.length)return null;
  if(!activeProfileId||!profiles.some(p=>p.id===activeProfileId))activeProfileId=profiles[0].id;
  const createdAt=remoteRows.map(({snapshot})=>snapshot.profile?.profileIndexCreatedAt).find(Boolean)||new Date().toISOString();
  return {version:2,activeProfileId,profiles,createdAt};
}
function hydrateMemoryFromRemote(remoteRows) {
  const next=new FinanceMemoryStorage();
  for(const {currency,snapshot} of remoteRows){
    if(!snapshot?.profile)continue;
    const descriptor={...snapshot.profile,localOnly:false};
    const state=blankState(currency);
    state.version=Number(snapshot.schemaVersion)||2;
    state.currency=currency;
    state.createdAt=snapshot.profile.stateCreatedAt||snapshot.profile.createdAt||state.createdAt;
    for(const name of COLLECTIONS)state[name]=Array.isArray(snapshot.collections?.[name])?snapshot.collections[name]:[];
    next.setItem(PROFILE_DATA_PREFIX+descriptor.id,JSON.stringify(state));
  }
  const index=indexFromRemote(remoteRows);
  if(index)next.setItem(PROFILE_INDEX_KEY,JSON.stringify(index));
  return {store:next,index};
}
async function checksum(value) {
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");
}
async function persistProfile(profile,profileIndex,sourceStore) {
  const snapshot=snapshotForProfile(profile,profileIndex,sourceStore);
  const currency=profile.currency;
  const revision=remoteRevision.get(currency)??0;
  const snapshotDigest=await checksum(snapshot);
  if(remoteRevision.has(currency)&&persistedDigest.get(currency)===snapshotDigest){
    return {ok:true,revision,unchanged:true,writeMode:"none"};
  }
  const operationId=await checksum({userId:signedInUserId,currency,revision,snapshot});
  const written=await financeRequest("/v1/finance/profile?currency="+encodeURIComponent(currency),{
    method:"PUT",
    body:JSON.stringify({...snapshot,expectedRevision:revision,operationId})
  });
  const verified=await readRemoteProfile(currency);
  if(!verified.profile||verified.revision!==written.revision){
    throw new Error("The saved Finance copy could not be verified. Browser data was not removed.");
  }
  const expected=await checksum(snapshot);
  const actual=await checksum({
    profile:{...verified.profile,localOnly:false},
    collections:Object.fromEntries(COLLECTIONS.map(name=>[name,Array.isArray(verified.collections?.[name])?verified.collections[name]:[]])),
    schemaVersion:verified.schemaVersion
  });
  if(expected!==actual)throw new Error("Finance verification checksum did not match. The previous copy was preserved.");
  persistedDigest.set(currency,expected);
  remoteRevision.set(currency,verified.revision);
  if(!revision){
    const backupOperationId=await checksum({userId:signedInUserId,currency,revision:written.revision,kind:"initial-backup"});
    await financeRequest("/v1/finance/backups?currency="+encodeURIComponent(currency),{
      method:"POST",
      headers:{"X-Request-ID":backupOperationId}
    });
  }
  return written;
}
async function seedPersistedDigests(profileIndex,sourceStore) {
  if(!profileIndex||!sourceStore)return;
  for(const profile of profileIndex.profiles||[]){
    const snapshot=snapshotForProfile(profile,profileIndex,sourceStore);
    persistedDigest.set(profile.currency,await checksum(snapshot));
  }
}
async function readAllRemote() {
  const rows=[];
  for(const currency of CURRENCIES){
    const snapshot=await readRemoteProfile(currency);
    remoteRevision.set(currency,Number(snapshot.revision)||0);
    rows.push({currency,snapshot});
  }
  return rows;
}
async function importLegacyLocalData(local) {
  const localIndex=loadProfileIndex(local.store);
  if(!local.hasData){
    const fresh=new FinanceMemoryStorage();
    const index=loadProfileIndex(fresh);
    const profileIndex={...index,profiles:index.profiles.map(p=>({...p,localOnly:false}))};
    fresh.setItem(PROFILE_INDEX_KEY,JSON.stringify(profileIndex));
    const profile=profileIndex.profiles[0];
    const state=loadProfileState(profile,fresh);
    fresh.setItem(PROFILE_DATA_PREFIX+profile.id,JSON.stringify(state));
    await persistProfile(profile,profileIndex,fresh);
    return {store:fresh,imported:false};
  }
  const decision=await showMigrationDecision(localIndex,local.store);
  if(decision!=="import")throw new Error("Your previous Finance records remain untouched in this browser. Import them to continue using this account.");
  const prepared=new FinanceMemoryStorage();
  const profiles=localIndex.profiles.map(p=>({...p,localOnly:false}));
  const index={...localIndex,profiles};
  prepared.setItem(PROFILE_INDEX_KEY,JSON.stringify(index));
  for(const profile of profiles){
    const state=loadProfileState({...profile,localOnly:true},local.store);
    prepared.setItem(PROFILE_DATA_PREFIX+profile.id,JSON.stringify(state));
  }
  for(const profile of profiles)await persistProfile(profile,index,prepared);
  const readback=await readAllRemote();
  const rebuilt=hydrateMemoryFromRemote(readback);
  if(!rebuilt.index||rebuilt.index.profiles.length!==profiles.length)throw new Error("The migrated Finance profiles could not be verified.");
  if(!removeMigratedLocalFinanceData(local.entries))throw new Error("Finance was saved remotely, but the migrated browser copy could not be cleared safely. It remains available for recovery.");
  return {store:rebuilt.store,imported:true};
}
const FINANCE_CAPACITY_STATES = new Set(["normal","attention","pressure","recovering","critical"]);

export function normalizeFinanceCapacity(capacity) {
  if(!capacity||typeof capacity!=="object"||Array.isArray(capacity)) {
    return {
      state:"unknown",loadScore:null,
      newSessionsAllowed:null,readsAllowed:null,writesAllowed:null,
      reason:"RESOURCE_STATE_UNAVAILABLE",sampledAt:null
    };
  }
  const loadScore=typeof capacity.loadScore==="number"&&Number.isFinite(capacity.loadScore)
    ? Math.round(Math.min(100,Math.max(0,capacity.loadScore)))
    : null;
  const triState=value=>typeof value==="boolean"?value:null;
  return {
    state:FINANCE_CAPACITY_STATES.has(String(capacity.state||"").toLowerCase())
      ? String(capacity.state).toLowerCase() : "unknown",
    loadScore,
    newSessionsAllowed:triState(capacity.newSessionsAllowed),
    readsAllowed:triState(capacity.readsAllowed),
    writesAllowed:triState(capacity.writesAllowed),
    reason:typeof capacity.reason==="string"&&capacity.reason.trim()
      ? capacity.reason.slice(0,120) : "RESOURCE_STATE_UNAVAILABLE",
    sampledAt:typeof capacity.sampledAt==="string"&&capacity.sampledAt.length<=64
      ? capacity.sampledAt : null
  };
}

export function autosaveThresholdForCapacity(capacity) {
  const state=String(capacity?.state||"").toLowerCase();
  return ["pressure","critical","recovering"].includes(state) ||
    Number(capacity?.loadScore)>=90 ? 15 : 5;
}
export function financeIdleFlushMsForCapacity(capacity) {
  const state=String(capacity?.state||"").toLowerCase();
  return ["pressure","critical","recovering"].includes(state) ||
    Number(capacity?.loadScore)>=90 ? 60000 : 30000;
}
function getAutosaveThreshold() {
  return autosaveThresholdForCapacity(capacityState);
}
function getIdleFlushMs() {
  return financeIdleFlushMsForCapacity(capacityState);
}
async function refreshCapacityState() {
  if(!signedInUserId||syncState==="locked"||!storage)return capacityState;
  try{
    const rawIndex=storage.getItem(PROFILE_INDEX_KEY);
    const index=rawIndex?JSON.parse(rawIndex):null;
    const currency=index?.profiles?.find(profile=>profile.id===index.activeProfileId)?.currency||"BRL";
    const data=await financeRequest("/v1/finance/status?currency="+encodeURIComponent(currency),{method:"GET"});
    if(data.capacity&&typeof data.capacity==="object"){
      capacityState=normalizeFinanceCapacity(data.capacity);
    }
    publishState();
    if(pendingModifiedFields>=getAutosaveThreshold()||pendingForceSync)scheduleSync({detail:{modifiedFields:0}});
  }catch{
    // A missing telemetry sample must not override the coordinator's server-side
    // admission decision. Keep the last confirmed capacity state.
  }
  return capacityState;
}
function scheduleCapacityRefresh() {
  if(capacityRefreshTimer)clearTimeout(capacityRefreshTimer);
  capacityRefreshTimer=window.setTimeout(async()=>{
    capacityRefreshTimer=null;
    await refreshCapacityState();
    if(syncState!=="locked")scheduleCapacityRefresh();
  },120000);
}
async function syncNow() {
  if(syncRunning){syncRequested=true;return;}
  if(!storage)return;
  if(capacityState.writesAllowed===false){
    syncState="pending";
    syncError="Finance writes are temporarily paused by OBSIDIAN capacity control. Your current changes remain in this page's protected memory.";
    publishState();
    if(syncTimer)clearTimeout(syncTimer);
    syncTimer=window.setTimeout(async()=>{
      syncTimer=null;
      await refreshCapacityState();
      if(capacityState.writesAllowed!==false)void syncNow();
    },15000);
    return;
  }
  syncRunning=true;
  const captured={
    fields:pendingModifiedFields,
    profileIds:new Set(pendingProfileIds),
    allProfiles:pendingAllProfiles,
    force:pendingForceSync
  };
  const targetAllProfiles=captured.allProfiles||captured.profileIds.size===0;
  pendingModifiedFields=0;
  pendingProfileIds.clear();
  pendingAllProfiles=false;
  pendingForceSync=false;
  try{
    const rawIndex=storage.getItem(PROFILE_INDEX_KEY);
    if(!rawIndex)return;
    const index=JSON.parse(rawIndex);
    const profiles=targetAllProfiles?index.profiles:index.profiles.filter(profile=>captured.profileIds.has(profile.id));
    for(const profile of profiles)await persistProfile(profile,index,storage);
    syncState=pendingModifiedFields>0?"pending":"saved";
    syncError="";
    lastSyncAt=new Date().toISOString();
    publishState();
  }catch(error){
    pendingModifiedFields+=captured.fields;
    for(const profileId of captured.profileIds)pendingProfileIds.add(profileId);
    pendingAllProfiles=pendingAllProfiles||captured.allProfiles;
    pendingForceSync=pendingForceSync||captured.force;
    syncState=error.status===409?"conflict":"pending";
    syncError=String(error.message||error);
    publishState();
    if(syncState==="pending"){
      if(syncTimer)clearTimeout(syncTimer);
      syncTimer=window.setTimeout(()=>{syncTimer=null;void syncNow();},15000);
    }
  }finally{
    syncRunning=false;
    if(syncRequested&&syncState!=="conflict"&&capacityState.writesAllowed!==false){
      syncRequested=false;
      void syncNow();
    }else if(pendingModifiedFields>0&&syncState!=="conflict"&&!syncTimer){
      scheduleSync();
    }
  }
}
function scheduleSync(event) {
  const detail=event?.detail||{};
  const fields=detail.modifiedFields===undefined?(event?.type==="finance:local-change"?1:0):Math.max(0,Number(detail.modifiedFields)||0);
  pendingModifiedFields+=fields;
  if(typeof detail.profileId==="string"&&detail.profileId)pendingProfileIds.add(detail.profileId);
  if(detail.allProfiles===true||detail.profileIndexChanged===true)pendingAllProfiles=true;
  if(detail.force===true)pendingForceSync=true;
  syncState="pending";
  syncError="";
  publishState();
  if(syncTimer)clearTimeout(syncTimer);
  const thresholdReached=pendingForceSync||pendingModifiedFields>=getAutosaveThreshold();
  const delay=pendingForceSync?0:thresholdReached?900:getIdleFlushMs();
  syncTimer=window.setTimeout(()=>{syncTimer=null;void syncNow();},delay);
}
function forceSync() {
  scheduleSync({detail:{modifiedFields:0,allProfiles:true,force:true}});
}
export async function flushFinanceD1Sync() {
  if(syncState==="local-development")return {ok:true,state:syncState,error:null};
  pendingForceSync=true;
  pendingAllProfiles=true;
  if(syncTimer)clearTimeout(syncTimer);
  syncTimer=null;
  void syncNow();
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
    if(syncState==="saved"&&pendingModifiedFields===0&&!syncRunning)return {ok:true,state:syncState,error:null};
    if(syncState==="conflict"||syncState==="locked")break;
    await new Promise(resolve=>window.setTimeout(resolve,100));
  }
  return {ok:false,state:syncState,error:syncError||"Finance could not confirm that all changes reached D1."};
}
export async function initializeFinanceD1Sync(bootstrapToken=null) {
  const host=globalThis.location?.hostname||"";
  if(host==="localhost"||host==="127.0.0.1"){
    // Local development and Playwright run without the production HUB or D1.
    // This exception is deliberately restricted to loopback hostnames.
    storage=globalThis.localStorage||new FinanceMemoryStorage();
    globalThis.__FINANCE_REMOTE_STORAGE__=null;
    globalThis.__FINANCE_ACCOUNT_LOCKED__=false;
    syncState="local-development";
    syncError="";
    publishState({mode:"local-development",state:"local-only",userId:null});
    return {mode:"local-development",profiles:0};
  }
  syncState="connecting";
  publishState();
  const bootstrapExpiry=Date.parse(bootstrapToken?.expiresAt||"");
  if(bootstrapToken?.authorized===true&&
     typeof bootstrapToken.token==="string"&&bootstrapToken.token.length>=100&&
     typeof bootstrapToken.userId==="string"&&/^[0-9a-f-]{36}$/i.test(bootstrapToken.userId)&&
     Number.isFinite(bootstrapExpiry)&&bootstrapExpiry>Date.now()&&
     bootstrapToken.scope==="finance:readwrite"){
    activeToken=bootstrapToken.token;
    signedInUserId=bootstrapToken.userId;
    activeTokenExpiresAt=bootstrapExpiry;
    scheduleTokenRefresh();
  }else{
    await getHubToken(true);
  }
  const remote=await readAllRemote();
  const remoteHasData=remote.some(item=>Boolean(item.snapshot.profile));
  let initial;
  const localLegacy=collectLegacyLocalStorage();
  const legacyPending=Boolean(localLegacy.hasData||localLegacy.alternateKeys.length);
  globalThis.__FINANCE_LOCAL_LEGACY_PENDING__=legacyPending;
  globalThis.__FINANCE_UNMIGRATED_LOCAL_KEYS__=[...localLegacy.alternateKeys];
  try{
    if(legacyPending){
      localStorage.setItem("finance.local-legacy-pending.v1",JSON.stringify({
        detectedAt:new Date().toISOString(),
        knownKeys:localLegacy.entries.map(([key])=>key),
        unimportedFormats:localLegacy.alternateKeys
      }));
    }else{
      localStorage.removeItem("finance.local-legacy-pending.v1");
    }
  }catch{}
  if(remoteHasData){
    const hydrated=hydrateMemoryFromRemote(remote);
    initial=hydrated;
    if(!hydrated.index)throw new Error("The Finance database returned an invalid profile set.");
    await seedPersistedDigests(hydrated.index,hydrated.store);
    // Never import or delete a legacy browser copy when the D1 account already has data.
  }else if(localLegacy.hasData){
    initial=await importLegacyLocalData(localLegacy);
    globalThis.__FINANCE_LOCAL_LEGACY_PENDING__=localLegacy.alternateKeys.length>0;
  }else{
    initial=await importLegacyLocalData(localLegacy);
  }
  storage=initial.store;
  globalThis.__FINANCE_REMOTE_STORAGE__=storage;
  globalThis.__FINANCE_ACCOUNT_LOCKED__=false;
  window.__FINANCE_STORAGE_STATE__={mode:"cloudflare-d1",state:"saved",savedAt:lastSyncAt,error:null,userId:signedInUserId};
  startIdentityWatch();
  window.addEventListener("finance:local-change",scheduleSync);
  window.addEventListener("online",()=>void syncNow());
  window.addEventListener("finance:force-sync",forceSync);
  await refreshCapacityState();
  scheduleCapacityRefresh();
  window.addEventListener("beforeunload",event=>{
    if(syncState==="pending"||syncState==="conflict"||pendingModifiedFields>0){
      event.preventDefault();
      event.returnValue="";
    }
  });
  if(initial.imported){
    syncState="saved";
    lastSyncAt=new Date().toISOString();
    publishState({importedFromBrowser:true});
  }else{
    syncState="saved";
    lastSyncAt=new Date().toISOString();
    publishState();
  }
  return {mode:"cloudflare-d1",userId:signedInUserId,profiles:remoteHasData?remote.filter(r=>r.snapshot.profile).length:1};
}
