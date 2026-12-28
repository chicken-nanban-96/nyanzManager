// Entry for a dedicated connected synthetic test host; never auto-starts or falls back.
import {createConnectedData} from "./connected-data.mjs";
import {configureConnectedApp} from "./app-context.mjs";
async function mountConnectedApp({client,uuid=()=>crypto.randomUUID(),now,onChange,initialView=null,mediaOptions={}}){
 const data=createConnectedData({client,uuid,now,onChange,mediaOptions,preferPagedHistory:true}),z=await data.refresh(initialView);
 if(!z.ok)return z;
 configureConnectedApp(data);
 await import("./app.mjs");
 return {ok:true,data};
}
export {mountConnectedApp};
