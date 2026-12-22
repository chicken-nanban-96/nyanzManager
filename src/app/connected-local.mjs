// Only the loopback synthetic host provides this entry. No automatic demo fallback.
import {createCommandClient} from "./command-client.mjs";
import {mountConnectedApp} from "./connected-start.mjs";
const notice=document.getElementById("notice"),buttons=[document.getElementById("fixture-admin"),document.getElementById("fixture-member")];
let token=null,started=false;
async function post(path,body){const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body,credentials:"omit",redirect:"error",cache:"no-store"});if(!r.ok)throw Error("HTTP_"+r.status);return r.text()}
async function start(role){
 if(started)return;started=true;buttons.forEach(b=>b.disabled=true);notice.textContent="接続中です。";
 try{
  if(location.hostname!=="127.0.0.1"||location.protocol!=="http:")throw Error("LOOPBACK_REQUIRED");
  const s=JSON.parse(await post("/fixture/session",JSON.stringify({role})));
  if(!s.ok||s.actor!=="fixture-"+role||!/^[A-Za-z0-9_-]{43}$/.test(s.token))throw Error("INVALID_SESSION");token=s.token;
  const client=createCommandClient({send:b=>post("/fixture/command",b),getToken:()=>token,requestId:()=>crypto.randomUUID(),byteSize:s=>new TextEncoder().encode(s).length});
  const z=await mountConnectedApp({client,onChange:s=>{if(s.phase==="disconnected")token=null}});
  if(!z.ok)throw Error(z.code);
 }catch{token=null;document.getElementById("view").textContent="接続できません。ページを開き直してください。";notice.textContent="接続試験を停止しました。"}
}
buttons[0].addEventListener("click",()=>start("admin"));buttons[1].addEventListener("click",()=>start("member"));
