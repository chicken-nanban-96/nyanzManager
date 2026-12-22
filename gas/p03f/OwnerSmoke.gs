// Owner-only integration smoke. No HTTP entry point, no Google OAuth exchange.
function p03fRunOwnerSmoke_(deps,makePort=createDrivePort,makeServer=createP03fServer_){
 const p=deps.properties,key="P03F_RUN",authKey="P03F_AUTH",headKey="P03F_HEAD",marker="P03F_INITIALIZED",stageKey="P03F_STAGE_HEAD",stageMarker="P03F_STAGE_INITIALIZED";
 const results=[],test=(name,fn)=>{let ok=false;try{ok=fn()===true}catch{}results.push({name,ok});if(!ok)throw Error("STOP")};
 const total=14,runId=deps.uuid(),admin=deps.sessionHash("admin|"+runId+"|"+deps.uuid()),member=deps.sessionHash("member|"+runId+"|"+deps.uuid());
 let started=false,finished=false,cleaned=false;
 try{
  const port=makePort(deps);
  port.withLock(()=>{
   if([key,authKey,headKey,marker,stageKey,stageMarker].some(k=>p.get(k)!==null)||deps.drive.empty(deps.rootId)!==true)throw Error("ROOT_NOT_EMPTY_OR_ALREADY_USED");
   p.set(key,runId);started=true;
   const t=Math.floor(deps.nowMs()/1000);
   port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{userId:"fixture-admin",tokenHash:deps.sessionHash(admin),last:t,expires:t+1800},{userId:"fixture-member",tokenHash:deps.sessionHash(member),last:t,expires:t+1800}]});
  });
  const newServer=()=>makeServer({mode:"SYNTHETIC_ONLY",port:makePort(deps),hash:deps.hash,hashBytes:deps.hashBytes,byteSize:deps.byteSize,uuid:deps.uuid,now:deps.nowMs,authEnv:{config:{},hash:deps.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0},derive:()=>{throw Error("DISABLED")},exchange:()=>{throw Error("DISABLED")}}});
  const call=(action,payload={},token=admin)=>JSON.parse(newServer().handle(JSON.stringify({apiVersion:1,requestId:deps.uuid(),action,auth:token,payload})));
  const photo="ffd8ff00ffd9";
  let cardId,mediaId,draftRev,recordId;
  test("SHA-256/UTF-8",()=>deps.hash("abc")==="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"&&deps.hashBytes(new Uint8Array([97,98,99]))===deps.hash("abc")&&deps.byteSize("猫🐾")===7);
  test("初期化と再初期化拒否",()=>newServer().initializeFixtures().ok&&newServer().initializeFixtures().code==="ALREADY_INITIALIZED");
  test("未認証拒否",()=>call("record.list",{type:"cat"},"!").code==="UNAUTHENTICATED");
  test("本人認証",()=>call("session.me",{},member).data.user.userId==="fixture-member");
  const card={operationId:"p03f-smoke-card",type:"chartNumber",fields:{catId:"cat-a",hospitalId:"hospital-a",number:"0012"}};
  test("共有記録作成",()=>{const r=call("record.create",card,member);cardId=r.data?.id;return r.ok&&r.data.createdBy==="fixture-member"});
  test("別実行で共有取得・再送",()=>call("record.get",{target:{type:"chartNumber",id:cardId}}).data.item.number==="0012"&&call("record.create",card,member).data.id===cardId);
  test("原本分割転送開始",()=>{const a=call("media.begin",{uploadId:"p03f-smoke-photo",name:"fixture.jpg",mime:"image/jpeg",size:6});mediaId=a.data?.id;return a.ok&&call("media.chunk",{id:mediaId,offset:0,hex:photo.slice(0,6)}).ok});
  test("別実行で分割再開・他者拒否",()=>call("media.chunk",{id:mediaId,offset:3,hex:photo.slice(6)},member).code==="NOT_FOUND"&&call("media.chunk",{id:mediaId,offset:3,hex:photo.slice(6)}).ok&&call("media.finish",{id:mediaId}).ok);
  const note={operationId:"p03f-smoke-note",type:"note",fields:{title:"架空資料",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"fixture-use"}}]}]}},attachments:[{id:"fixture-use",attachmentId:mediaId,placement:"inline",displayMode:"card",previewSize:"medium"}]}}};
  test("下書きと原本を永続化",()=>{const r=call("draft.save",{id:"smoke",expectedRevision:0,value:{action:"record.create",payload:note}});draftRev=r.data?.revision;return r.ok&&call("media.read",{id:mediaId,offset:0,length:6}).data.hex===photo});
  test("下書き・原本の本人限定",()=>call("draft.get",{id:"smoke"},member).code==="NOT_FOUND"&&call("media.info",{id:mediaId},member).code==="NOT_FOUND");
  test("正式保存と下書き削除",()=>{const r=call("draft.submit",{id:"smoke",expectedRevision:draftRev,operationId:note.operationId});recordId=r.data?.id;return r.ok&&call("draft.get",{id:"smoke"}).code==="NOT_FOUND"});
  test("共有原本・操作結果の取得",()=>call("media.read",{id:mediaId,offset:0,length:6},member).data.hex===photo&&call("operation.status",{operationId:note.operationId}).data.result.data.id===recordId);
  test("ログアウト失効",()=>call("session.logout",{},member).ok&&call("record.list",{type:"cat"},member).code==="SESSION_EXPIRED");
  finished=true;
 }catch{if(!started)results.push({name:"実行前条件",ok:false})}
 finally{
  if(started){try{makePort(deps).withLock(()=>{if(p.get(key)!==runId)throw Error("RUN_CHANGED");p.remove(authKey);if(p.get(authKey)!==null)throw Error("CLEANUP");p.set(key,finished?"COMPLETE":"STOPPED");cleaned=true})}catch{}results.push({name:"一時認証削除・再実行防止",ok:cleaned})}
 }
 return {ok:finished&&cleaned&&results.length===total&&results.every(x=>x.ok),passed:results.filter(x=>x.ok).length,total,checks:results};
}
function runP03fSmoke(){
 try{
  const deps=p03fGasDependencies_();
  deps.nowMs=()=>Date.now();
  deps.hashBytes=bytes=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(bytes,b=>b>127?b-256:b)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
  const result=p03fRunOwnerSmoke_(deps);console.log(JSON.stringify(result));return result;
 }catch{const result={ok:false,code:"TEST_STOPPED"};console.log(JSON.stringify(result));return result}
}
