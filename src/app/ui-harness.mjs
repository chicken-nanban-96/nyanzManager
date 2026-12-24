import {createConnectedImport} from "./connected-import.mjs";
import {createLocalNotifications} from "./local-notifications.mjs";
function makeBrowserFactory(source,fresh,rich){
 return function makeBrowser(events=true){
  const els=Object.fromEntries(["header","nav","view","notice","form-error"].map(k=>[k,{innerHTML:"",textContent:"",hidden:false}]));
  const handlers={},docHandlers={},entries=[];let pos=0,allow=true,timerId=0,seq=0;const timers=new Map();
  const go=d=>{const next=pos+d;if(next<0||next>=entries.length)return;pos=next;if(events)handlers.popstate?.({state:entries[pos]})};
  const history={replaceState:s=>{entries[pos]=JSON.parse(JSON.stringify(s))},pushState:s=>{entries.splice(pos+1);entries[++pos]=JSON.parse(JSON.stringify(s))},back:()=>go(-1),go};
  const win={addEventListener:(k,f)=>handlers[k]=f,scrollTo(){}},doc={getElementById:k=>els[k],body:{dataset:{}},addEventListener:(k,f)=>docHandlers[k]=f};
  class FD{constructor(f){this.v=f.values||{}}get(k){return this.getAll(k)[0]??null}getAll(k){return k in this.v?(Array.isArray(this.v[k])?this.v[k]:[this.v[k]]):[]}has(k){return k in this.v}}
  const api=new Function("createDemoData","createMaintenance","createConnectedImport","createLocalNotifications","document","history","window","crypto","confirm","fixtures","fixtureName","marks","editableDoc","packetFromRows","mediaStore","setTimeout","clearTimeout","FormData",source+"\nreturn {route,back,changeState,recordFormat,settingsFormPatch,settingsSaveError,hospitalBatchFields,hospitalBatchMenuVisible,doctorBatchTarget,doctorBatchRows,doctorBatchFields,doctorBatchMenuVisible,solensiaPacket,solensiaBody,solensiaDone,solensiaFilter,recordExportData,attachmentInventory,doctorDefaults,quickHospital,concernScope,concernImportHTML,templatePacket,templateHTML,richAction,readEditorRows,saveForm,cloneDraftForm,captureDraft,resumeDraft,discardDraft,draftList:()=>[...drafts.values()],data,current:()=>({...state,depth}),setDirty:()=>dirty=true};")(fresh,()=>({}),createConnectedImport,()=>createLocalNotifications({location:null,navigator:null,Notification:null}),doc,history,win,{randomUUID:()=>"ui-"+ ++seq},()=>allow,rich.fixtures,rich.fixtureName,rich.marks,rich.editableDoc,rich.packetFromRows,rich.mediaStore,f=>{timers.set(++timerId,f);return timerId},i=>timers.delete(i),FD);
  return {api,setForm:f=>{els["edit-form"]=f},html:()=>els.view.innerHTML,nativeBack:()=>go(-1),allow:x=>allow=x,change:target=>docHandlers.change({target}),flush:()=>{for(const f of [...timers.values()])f();timers.clear()}};
 }
}
export {makeBrowserFactory};