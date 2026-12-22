// Owner-side synthetic scheduler step. Not a client command, trigger, or Push sender.
import {createDemoData} from "../app/data.mjs";
const no=code=>({ok:false,code});
function runSyntheticNotificationTick({mode,journal,now=Date.now}={}){
 if(mode!=="SYNTHETIC_ONLY"||!journal||typeof journal.readCurrent!=="function"||typeof journal.commit!=="function"||typeof now!=="function")return no("DISABLED");
 try{
  const t=now();if(!Number.isSafeInteger(t)||!Number.isFinite(Date.parse(new Date(t).toISOString())))return no("INVALID_TIME");
  const old=journal.readCurrent();if(!old.ok)return old;
  const {snapshot,generation,media}=old.data;
  const byId=new Map(media.map(m=>[m.id,m]));
  const data=createDemoData({actor:"fixture-admin",initialState:snapshot,now:()=>new Date(t).toISOString(),uuid:()=>{throw Error("UNEXPECTED_RECORD_CREATION")},mediaLookup:id=>byId.get(id)});
  const result=data.notificationPreview();if(!result.ok)return result;
  if(!result.data.count)return {ok:true,data:{count:0,generation}};
  const next={...snapshot,notifications:data.snapshot().notifications};
  // Compare-and-swap: do not replace a concurrent edit. Unknown write outcome is
  // returned without retry. The existing dedupe ledger makes a later tick safe.
  const saved=journal.commit(next,generation);if(!saved.ok)return saved;
  return {ok:true,data:{count:result.data.count,generation:saved.data.generation}};
 }catch{return no("SCHEDULER_STOPPED")}
}
export {runSyntheticNotificationTick};
