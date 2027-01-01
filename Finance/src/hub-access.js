const HUB_SITE_ORIGIN="https://southstabr.github.io";
const FINANCE_ACCESS_KEY="southstabr.area.finance.access";
let accessLocked=false;

const styles=`
.hub-membership-gate{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;overflow:auto;padding:25px 18px;background:radial-gradient(ellipse at 78% 15%,rgba(160,176,184,.12),transparent 36%),#080808;color:#f0f1ef;font-family:Manrope,system-ui,sans-serif}
.hub-membership-card{width:min(100%,560px);padding:clamp(24px,5vw,44px);border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.035);box-shadow:0 30px 100px rgba(0,0,0,.45)}
.hub-membership-eyebrow{color:#8e9aa1;font:8px "DM Mono",monospace;letter-spacing:.16em}
.hub-membership-card h1{margin:24px 0 13px;font-size:clamp(32px,5vw,50px);font-weight:600;letter-spacing:-.07em;line-height:1.05}
.hub-membership-card p{max-width:430px;color:#aab3b7;font-size:11px;line-height:1.9}
.hub-membership-status{display:flex;align-items:center;gap:10px;margin:22px 0;padding-top:16px;border-top:1px solid rgba(255,255,255,.09);color:#9aa5ab;font:8px "DM Mono",monospace;letter-spacing:.08em}
.hub-membership-status:before{width:6px;height:6px;border-radius:50%;background:#d0ad7e;content:""}
.hub-membership-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:25px}
.hub-membership-actions a,.hub-membership-actions button{display:inline-flex;min-height:42px;align-items:center;justify-content:center;padding:0 15px;border:1px solid #e1e5e4;background:#e9ecea;color:#101417;font:700 9px Manrope,system-ui;cursor:pointer;text-decoration:none}
.hub-membership-actions .secondary{border-color:rgba(255,255,255,.23);background:transparent;color:#e0e5e6}
`;

function showGate(title,description,status,actionUrl,actionLabel){
 if(accessLocked)return;
 accessLocked=true;
 if(!document.getElementById("hub-membership-gate-style")){
  const style=document.createElement("style");
  style.id="hub-membership-gate-style";
  style.textContent=styles;
  document.head.append(style);
 }
 const shell=document.querySelector(".app-shell");
 if(shell)shell.inert=true;
 const gate=document.createElement("main");
 gate.className="hub-membership-gate";
 const card=document.createElement("section");
 card.className="hub-membership-card";
 const eyebrow=document.createElement("span");
 eyebrow.className="hub-membership-eyebrow";
 eyebrow.textContent="SOUTHSTAR HUB / ACCESS CONTROL";
 const heading=document.createElement("h1");
 heading.textContent=title;
 const copy=document.createElement("p");
 copy.textContent=description;
 const state=document.createElement("div");
 state.className="hub-membership-status";
 state.textContent=status;
 const actions=document.createElement("div");
 actions.className="hub-membership-actions";
 const link=document.createElement("a");
 link.href=actionUrl;
 link.textContent=actionLabel;
 actions.append(link);
 const retry=document.createElement("button");
 retry.type="button";
 retry.className="secondary";
 retry.textContent="Try again";
 retry.addEventListener("click",()=>window.location.reload());
 actions.append(retry);
 card.append(eyebrow,heading,copy,state,actions);
 gate.append(card);
 document.body.append(gate);
}
function safeHubDestination(rawUrl,fallbackPath){
 try{
  const destination=new URL(rawUrl||fallbackPath,HUB_SITE_ORIGIN);
  if(destination.origin!==HUB_SITE_ORIGIN||
   (destination.pathname!=="/account/"&&destination.pathname!=="/renewal/")){
   return new URL(fallbackPath,HUB_SITE_ORIGIN).href;
  }
  return destination.href;
 }catch{return new URL(fallbackPath,HUB_SITE_ORIGIN).href;}
}
async function requestFinanceAccessToken(){
 const request=window.SouthstabrCoreAPI?.request;
 if(typeof request!=="function")throw Object.assign(new Error("The shared SOUTHSTAR HUB client is unavailable."),{code:"hub_client_unavailable"});
 let data;
 try{
  data=await request("/finance/token",{
   method:"POST",
   headers:{"Content-Type":"application/json","Cache-Control":"no-store"},
   body:JSON.stringify({accessKey:FINANCE_ACCESS_KEY})
  });
 }catch(error){
  if(error.data?.availability?.status==="unavailable"||error.status===503&&["AUTHORIZATION_UNAVAILABLE","COORDINATOR_UNAVAILABLE","central_gateway_unavailable"].includes(error.code)){
   window.SouthstabrAvailabilityGate?.show({code:error.code||"central_gateway_unavailable",availability:error.data?.availability||null});
   return {authorized:false,reason:"service_unavailable",availabilityUnavailable:true};
  }
  const reason=error.data?.reason;
  if(error.status===401)return {authorized:false,reason:"login_required"};
  if((error.status===423||error.status===403)&&(error.code==="account_restricted"||error.data?.error==="account_restricted"||reason==="account_restricted"))
    return {authorized:false,reason:"account_restricted",message:error.message||error.data?.message||"Your account is temporarily restricted from product areas. Dashboard and contest access remain available."};
  if(error.status===403&&(reason==="family_area_disabled"||reason==="family_product_access_disabled"||error.code==="family_area_disabled"||error.code==="family_product_access_disabled"))
    return {authorized:false,reason:reason||error.code,message:error.message||error.data?.message};
  if(error.status===403&&error.code==="product_access_required")
    return {authorized:false,reason:"payment_required",message:error.message||error.data?.message};
  if(error.status===503&&(reason==="area_temporarily_unavailable"||reason==="area_registry_unavailable"||error.code==="area_temporarily_unavailable"||error.code==="finance_read_write_restricted"))
    return {authorized:false,reason:"area_temporarily_unavailable",message:error.message||error.data?.message,retryAfter:error.data?.operations?.retryAfter};
  throw Object.assign(new Error(error.message||"SOUTHSTAR HUB could not verify Finance access."),{status:error.status,code:error.code||"hub_unavailable"});
 }
 if(typeof data.token!=="string"||data.token.length<100||
    typeof data.userId!=="string"||!/^[0-9a-f-]{36}$/i.test(data.userId)||
    typeof data.expiresAt!=="string"||!Number.isFinite(Date.parse(data.expiresAt))||
    data.scope!=="finance:readwrite"||data.accessKey!==FINANCE_ACCESS_KEY){
  throw Object.assign(new Error("SOUTHSTAR HUB returned an invalid Finance access token."),{code:"invalid_hub_token"});
 }
 return {...data,authorized:true};
}
async function waitForInitialHubDecision(){
 const delays=[0,500,1500];
 for(const delay of delays){
  if(delay)await new Promise(resolve=>window.setTimeout(resolve,delay));
  try{return await requestFinanceAccessToken();}
  catch{
   // Retry a short, bounded number of times. The page must end in a clear
   // recovery state rather than keeping the user on an endless loading screen.
  }
 }
 return null;
}
function denyAndRedirect(decision){
 if(decision.availabilityUnavailable)return;
 const loginRequired=decision.reason==="login_required";
 const paymentRequired=decision.reason==="payment_required"||decision.reason==="membership_required";
 const familyDisabled=decision.reason==="family_area_disabled"||decision.reason==="family_product_access_disabled";
 const unavailable=decision.reason==="area_temporarily_unavailable"||decision.reason==="area_registry_unavailable";
 const accountRestricted=decision.reason==="account_restricted";
 const target=safeHubDestination(decision.redirectUrl,loginRequired||familyDisabled||unavailable||accountRestricted?"/account/":"/renewal/");
 const description=loginRequired
  ?"Sign in to your SOUTHSTAR HUB account before opening Finance. This application will not start without HUB authorisation."
  :accountRestricted
   ?(decision.message||"This account is temporarily restricted from product areas. The Dashboard, account security and contest remain available.")
  :familyDisabled
   ?"The Family owner has not granted Finance access to this guest account. Ask the owner to enable this area. Your financial records have not been changed."
   :unavailable
    ?(decision.message||"Finance is temporarily unavailable while Southstabr protects service capacity. Your financial records remain in D1 and have not been changed.")
    :paymentRequired
     ?"Your SOUTHSTABR membership does not currently include Finance. Review your plan in the HUB to continue."
     :(decision.message||"The HUB has not confirmed Finance access. The application will remain closed until access is verified.");
 showGate(
  "Access denied",
  description,
  loginRequired?"HUB SIGN-IN REQUIRED":accountRestricted?"ACCOUNT ACCESS RESTRICTED":familyDisabled?"FAMILY AREA ACCESS DISABLED":unavailable?"AREA TEMPORARILY UNAVAILABLE":paymentRequired?"MEMBERSHIP ACCESS REQUIRED":"HUB ACCESS NOT VERIFIED",
  target,
  loginRequired?"Sign in at SOUTHSTAR HUB":paymentRequired?"Review membership at SOUTHSTAR HUB":"Open SOUTHSTAR HUB"
 );
 if(!loginRequired&&!paymentRequired)return;
 try{
  window.location.replace(target);
  window.setTimeout(()=>{
   if(window.location.origin===HUB_SITE_ORIGIN&&
    window.location.pathname!==new URL(target).pathname&&
    document.visibilityState==="visible"){
    const copy=document.querySelector(".hub-membership-card p");
    if(copy)copy.textContent=loginRequired
     ?"SOUTHSTAR HUB sign-in could not be opened automatically. Use the button below to continue."
     :"The membership page could not be opened automatically. Use the button below to continue.";
   }
  },1800);
 }catch{}
}

function denyIfHubUnavailable(){
 const target=new URL("/account/",HUB_SITE_ORIGIN).href;
 showGate(
  "Access denied",
  "The HUB could not verify your account or membership. Finance will not start until the central access service confirms permission. Check your connection and try again.",
  "HUB VERIFICATION UNAVAILABLE",
  target,
  "Open SOUTHSTAR HUB"
 );
}
async function requireHubMembership(){
 // Local development and Playwright use local storage without a production token.
 if(location.hostname==="localhost"||location.hostname==="127.0.0.1")return true;
 const decision=await waitForInitialHubDecision();
 if(!decision){
  denyIfHubUnavailable();
  return false;
 }
 if(decision.authorized!==true){
  denyAndRedirect(decision);
  return false;
 }
 // Reuse this same signed token for the initial D1 connection. The HUB has
 // already checked identity, account state and Finance entitlement.
 return decision;
}
export { requireHubMembership };
