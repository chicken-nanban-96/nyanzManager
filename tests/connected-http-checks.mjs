import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {startConnectedHost} from "./local-connected-host.mjs";
import {createCommandClient} from "../src/app/command-client.mjs";
import {createConnectedData} from "../src/app/connected-data.mjs";
const host=await startConnectedHost(),origin=host.origin;
const post=(path,body,from=origin)=>fetch(origin+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:from},body});
const rows=[];const test=async(name,fn)=>{try{await fn();rows.push({name,ok:true})}catch(e){rows.push({name,ok:false,error:e.message})}};
try{
 const newClient=async role=>{const s=await (await post("/fixture/session",JSON.stringify({role}))).json();assert.equal(s.ok,true);return createCommandClient({send:async b=>{const r=await post("/fixture/command",b);assert.equal(r.status,200);return r.text()},getToken:()=>s.token,requestId:randomUUID,byteSize:Buffer.byteLength})};
 const admin=await newClient("admin"),member=await newClient("member"),data=()=>createConnectedData({client:admin,uuid:randomUUID});
 await test("同一オリジンHTML・CSP・明示接続起動",async()=>{const r=await fetch(origin),s=await r.text();assert.equal(r.status,200);assert.match(s,/connected-local.mjs/);assert.match(r.headers.get("content-security-policy"),/connect-src 'self'/);assert.doesNotMatch(s,/src="app.mjs/);assert.equal((await fetch(origin+"/app/connected-local.mjs")).status,200);assert.equal((await fetch(origin+"/app/app.mjs?v=0.1.33")).status,200)});
 await test("外部origin・任意role・非公開ファイル拒否",async()=>{assert.equal((await post("/fixture/session",'{"role":"admin"}',"https://example.invalid")).status,403);assert.equal((await post("/fixture/session",'{"role":"owner"}')).status,400);assert.equal((await fetch(origin+"/gas/p03f/Code.gs")).status,404);assert.equal((await fetch(origin+"/.git/config")).status,404)});
 await test("明確なBUSYは同一操作IDで再試行し、結果不明は再送しない",async()=>{
  let attempts=[],remaining=2,unknown=false;const d=createConnectedData({client:{call:async(action,p,options)=>{if(action==="record.update"){attempts.push(JSON.stringify(p));if(unknown)return {ok:false,code:"OUTCOME_UNKNOWN"};if(remaining-- >0)return {ok:false,code:"BUSY"}}return admin.call(action,p,options)}},uuid:randomUUID,busyDelay:async()=>{}});
  assert.equal((await d.refresh()).ok,true);const old=d.get("visit","visit-a"),fields={date:old.date.value,hospitalId:old.hospitalId,doctorKind:old.doctor?.kind??"none",doctorName:old.doctor?.nameSnapshot??"",cats:old.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:{value:c.body,attachments:c.attachments}})),commonBody:{value:old.commonBody,attachments:old.commonAttachments}};
  const z=await d.save("visit",fields,old);assert.equal(z.ok,true,z.code);assert.equal(attempts.length,3);assert.equal(new Set(attempts).size,1);assert.equal(d.get("visit",old.id).revision,old.revision+1);
  attempts=[];unknown=true;const u=await d.save("visit",fields,d.get("visit",old.id));assert.equal(u.code,"OUTCOME_UNKNOWN");assert.equal(attempts.length,1);assert.equal(d.state().phase,"unknown");
 });
 await test("権限不足と認証失効を区別・有効なセッションを保持",async()=>{
  const restricted=createConnectedData({client:member,uuid:randomUUID});
  assert.equal((await restricted.refresh()).ok,true);
  const denied=await restricted.backups.schedule("daily");
  assert.equal(denied.code,"FORBIDDEN");assert.equal(restricted.state().phase,"ready");
  assert.equal(restricted.list("cat").length,3);assert.equal((await restricted.refresh()).ok,true);
  let revoked=false,unverified=false;
  const d=createConnectedData({client:{call:async(action,p,options)=>{
   if(action==="storage.auditStatus")return {ok:false,code:"FORBIDDEN"};
   if(action==="session.me"&&(revoked||unverified))return {ok:false,code:revoked?"FORBIDDEN":"BUSY"};
   return admin.call(action,p,options);
  }},uuid:randomUUID});
  assert.equal((await d.refresh()).ok,true);
  unverified=true;assert.equal((await d.storageAudit()).code,"FORBIDDEN");assert.equal(d.state().phase,"ready");
  revoked=true;assert.equal((await d.storageAudit()).code,"FORBIDDEN");assert.equal(d.state().phase,"disconnected");
 });
 await test("別利用者HTTP認証と実接続データの読み出し",async()=>{assert.equal((await admin.call("session.me")).data.user.userId,"fixture-admin");assert.equal((await member.call("session.me")).data.user.userId,"fixture-member");const d=data();assert.equal((await d.refresh()).ok,true);assert.equal(d.list("cat").length,3)});
 await test("共有記録保存・別HTTP要求再取得・再送一件のみ",async()=>{const p={operationId:randomUUID(),type:"chartNumber",fields:{catId:"cat-a",hospitalId:"hospital-a",number:"0012"}},r=await member.call("record.create",p);assert.equal(r.ok,true,r.code);assert.equal((await admin.call("record.get",{target:{type:"chartNumber",id:r.data.id}})).data.item.number,"0012");assert.equal((await member.call("record.create",p)).data.id,r.data.id);assert.equal((await admin.call("record.list",{type:"chartNumber"})).data.items.length,1)});
 await test("接続アダプタの下書きは再起動後も本人限定",async()=>{const d=data();assert.equal((await d.refresh()).ok,true);assert.equal(typeof d.drafts.save,"undefined");assert.equal((await admin.call("draft.save",{id:"http-draft",expectedRevision:0,value:{title:"架空"}})).ok,true);const next=data();assert.equal((await next.refresh()).ok,true);assert.equal(next.drafts.items()[0].value.title,"架空");assert.equal((await member.call("draft.get",{id:"http-draft"})).code,"NOT_FOUND")});
 await test("新規記録とタグを一世代で保存・再送と別利用者共有・不正タグは記録も保存しない",async()=>{
 const d=data();assert.equal((await d.refresh()).ok,true);
 const tag=(await d.save("tag",{name:"架空初期タグ",color:"#6b8975"})).item,p={operationId:randomUUID(),type:"concern",fields:{scope:{mode:"selected",catIds:["cat-a"]},title:"架空初期タグ試験",body:"本文",status:"unconfirmed",statusReason:"",lineSent:false},initialTagIds:[tag.id]};
 const before=(await admin.call("view.load")).data.generation,z=await admin.call("record.create",p);assert.equal(z.ok,true,z.code);
 assert.equal((await admin.call("view.load")).data.generation,before+1);
 assert.deepEqual((await member.call("tags.get",{target:{type:"concern",id:z.data.id}})).data.tagIds,[tag.id]);
 assert.equal((await admin.call("record.create",p)).data.id,z.data.id);assert.equal((await admin.call("record.create",{...p,initialTagIds:["missing"]})).code,"OPERATION_MISMATCH");
 assert.equal((await admin.call("operation.status",{operationId:p.operationId+"-tags"})).code,"NOT_FOUND");
 const n=(await admin.call("record.list",{type:"concern"})).data.items.length,bad=await admin.call("record.create",{...p,operationId:randomUUID(),initialTagIds:["missing"]});
 assert.equal(bad.ok,false);assert.equal((await admin.call("record.list",{type:"concern"})).data.items.length,n);
 });
 await test("共有更新のアプリ内通知は相手のみ・再送重複なし・設定を尊重",async()=>{
 const p={operationId:randomUUID(),type:"note",fields:{title:"架空の通知試験",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"架空本文"}},key="other_update:"+p.operationId;
 const n=(client)=>client.call("notification.list",{unreadOnly:false});
 const z=await admin.call("record.create",p);assert.equal(z.ok,true,z.code);
 assert.equal((await n(admin)).data.items.some(x=>x.dedupeKey===key),false);
 const rows=(await n(member)).data.items.filter(x=>x.dedupeKey===key);assert.equal(rows.length,1);assert.deepEqual(rows[0].target,{type:"note",id:z.data.id});
 assert.equal((await admin.call("record.create",p)).data.id,z.data.id);assert.equal((await n(member)).data.items.filter(x=>x.dedupeKey===key).length,1);
 const update={operationId:randomUUID(),target:{type:"note",id:z.data.id},expectedRevision:z.data.revision,fields:{...p.fields,title:"共有者による編集"}};
 assert.equal((await member.call("record.update",update)).ok,true);assert.ok((await n(admin)).data.items.some(x=>x.dedupeKey==="other_update:"+update.operationId));assert.ok(!(await n(member)).data.items.some(x=>x.dedupeKey==="other_update:"+update.operationId));
 const pref=await member.call("notification.settings.get",{});assert.equal((await member.call("notification.settings.update",{expectedGeneration:pref.data.notificationGeneration,patches:{other_update:{app:false,push:false}}})).ok,true);
 const muted={...p,operationId:randomUUID()};assert.equal((await admin.call("record.create",muted)).ok,true);assert.ok(!(await n(member)).data.items.some(x=>x.dedupeKey==="other_update:"+muted.operationId));
 const draft={id:"notify-private-draft",expectedRevision:0,value:{title:"非公開架空下書き"}};const count=(await n(member)).data.items.length;assert.equal((await admin.call("draft.save",draft)).ok,true);assert.equal((await n(member)).data.items.length,count);
 });
 await test("競合控えを本人だけが一覧・取得・比較できる",async()=>{
 const d=data();assert.equal((await d.refresh()).ok,true);const old=d.list("cat")[0],fields={name:old.name,birth:old.birth,arrival:old.arrival,death:old.death,memo:"共有者の確定入力"};
 const updated=await member.call("record.update",{operationId:randomUUID(),target:{type:"cat",id:old.id},expectedRevision:old.revision,fields});assert.equal(updated.ok,true,updated.code);
 const clash=await admin.call("record.update",{operationId:randomUUID(),target:{type:"cat",id:old.id},expectedRevision:old.revision,fields:{...fields,memo:"本人だけの競合入力"}});assert.equal(clash.code,"CONFLICT");
 const list=await admin.call("conflict.list",{offset:0,limit:30});assert.equal(list.ok,true,list.code);const item=list.data.items.find(x=>x.type==="cat"&&x.recordId===old.id);assert.ok(item);assert.ok(!Object.hasOwn(item,"draft"));
 const mine=await admin.call("conflict.get",{id:item.id});assert.equal(mine.ok,true);assert.equal(mine.data.draft.memo,"本人だけの競合入力");assert.equal(mine.data.current.revision,updated.data.revision);
 assert.equal((await member.call("conflict.get",{id:item.id})).code,"NOT_FOUND");assert.ok(!(await member.call("conflict.list",{offset:0,limit:30})).data.items.some(x=>x.id===item.id));
 assert.equal((await admin.call("conflict.list",{offset:0,limit:31})).code,"VALIDATION_ERROR");assert.equal((await admin.call("record.get",{target:{type:"cat",id:old.id}})).data.item.revision,updated.data.revision);
 });
 await test("サーバー側の一覧・複合検索・履歴ページと世代固定・認証",async()=>{
 const d=data();assert.equal((await d.refresh()).ok,true);
 const made=[];for(let i=0;i<4;i++){const p={operationId:randomUUID(),type:"note",fields:{title:"架空サーバーページ"+i,scope:{mode:"selected",catIds:["cat-a"]},hospitalId:null,folderId:null,tagIds:[],body:"本文"}};const z=await admin.call("record.create",p);assert.equal(z.ok,true,z.code);made.push(z.data)}
 const filters={type:"note",hospitalId:"",from:"",to:"",tagIds:[]},query={catIds:["cat-a"],keywords:"架空サーバーページ",filters,offset:0,limit:2,generation:null};
 const a=await member.call("record.searchPage",query);assert.equal(a.ok,true,a.code);assert.equal(a.data.total,4);assert.equal(a.data.items.length,2);assert.equal(a.data.nextOffset,2);
 const b=await member.call("record.searchPage",{...query,offset:a.data.nextOffset,generation:a.data.generation});assert.equal(b.ok,true);assert.equal(b.data.nextOffset,null);assert.equal(new Set([...a.data.items,...b.data.items].map(x=>x.id)).size,4);
 const list=await member.call("record.page",{type:"note",offset:0,limit:1,generation:null});assert.equal(list.ok,true);assert.equal(list.data.items.length,1);assert.equal(list.data.nextOffset,1);
 const old=made[0],{title,scope,hospitalId,folderId,tagIds}=old;const z=await admin.call("record.update",{operationId:randomUUID(),target:{type:"note",id:old.id},expectedRevision:old.revision,fields:{title,scope,hospitalId,folderId,tagIds,body:"編集後"}});assert.equal(z.ok,true,z.code);
 assert.equal((await member.call("record.searchPage",{...query,generation:a.data.generation})).code,"STALE_GENERATION");
 const h=await member.call("record.historyPage",{target:{type:"note",id:old.id},offset:0,limit:1,generation:null});assert.equal(h.ok,true,h.code);assert.equal(h.data.items[0].after.revision,z.data.revision);
 assert.equal((await member.call("record.page",{type:"note",offset:0,limit:31,generation:null})).code,"VALIDATION_ERROR");
 assert.equal((await member.call("record.historyPage",{target:{type:"note",id:"missing"},offset:0,limit:1,generation:null})).code,"NOT_FOUND");
 });
 await test("軽量履歴の接続ビューとページ取得・更新後も履歴モードを維持",async()=>{
 const d=createConnectedData({client:admin,uuid:randomUUID,preferPagedHistory:true});assert.equal((await d.refresh()).ok,true);assert.equal(d.state().historyMode,"paged");
 const z=await d.save("note",{title:"架空軽量履歴",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"編集前"});assert.equal(z.ok,true,z.code);
 const n=z.item,p={title:n.title,scope:n.scope,hospitalId:n.hospitalId,folderId:n.folderId,tagIds:n.tagIds,body:"編集後"},edit=await d.save("note",p,n);assert.equal(edit.ok,true,edit.code);assert.equal(d.state().historyMode,"paged");assert.deepEqual(d.historyFor("note",n.id),[]);
 const page=await d.recordPages.history("note",n.id);assert.equal(page.ok,true,page.code);assert.equal(page.data.items[0].before.body.doc.content[0].content[0].text,"編集前");
 const full=await admin.call("view.load",{includeDrafts:true});assert.ok(full.data.shared.notes.history.some(h=>h.recordId===n.id));
 });
 await test("総合シナリオ：検査予定→予約→診察→結果・原本→別利用者参照",async()=>{
 const d=data();assert.equal((await d.refresh()).ok,true);
 const cat=d.list("cat")[0],hospital=d.list("hospital")[0],examType=d.list("examinationType")[0],date="2027-02-15";
 const plan=(await d.save("examinationPlan",{catId:cat.id,hospitalId:hospital.id,examinationTypeId:examType.id,plannedDate:{value:date,precision:"day",estimated:false},title:"架空総合検査予定",body:"総合試験"})).item;assert.ok(plan);
 const appt=(await d.createFromPlan(plan.id,plan.revision,"appointment",{scope:{mode:"selected",catIds:[cat.id]},hospitalId:hospital.id,date,time:"10:15",doctor:{kind:"none",name:""},purposeIds:[],purposeText:"総合試験予約",body:"架空予約"})).item;assert.ok(appt);assert.equal(d.planStatus(d.get("examinationPlan",plan.id)),"予約登録済み");
 const visit=(await d.visitFromAppointment(appt.id,appt.revision,{date,hospitalId:hospital.id,doctorKind:"none",doctorName:"",cats:[{catId:cat.id,weightGrams:4500,regularCheck:"爪切り",body:"架空総合診察"}],commonBody:"共通記録"})).item;assert.ok(visit);
 const bytes=Buffer.from("%PDF-1.4\n% synthetic integration\n%%EOF\n"),up=await d.media.add({name:"integration.pdf",type:"application/pdf",size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});assert.equal(up.ok,true,up.code);
 const body={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"架空総合検査結果"},{type:"attachment",attrs:{useId:"integration-pdf-use"}}]}]}},attachments:[{id:"integration-pdf-use",attachmentId:up.data.id,placement:"inline",displayMode:"preview",previewSize:"medium",displayName:"integration.pdf"}]};
 const ex=(await d.createFromPlan(plan.id,plan.revision,"examination",{catId:cat.id,hospitalId:hospital.id,examinationTypeId:examType.id,date,title:"架空総合検査結果",body})).item;assert.ok(ex);
 const link=await d.link(visit,ex,"visit_examination");assert.equal(link.ok,true,link.code);
 assert.equal(d.planStatus(d.get("examinationPlan",plan.id)),"実施済み");
 const tag=(await d.save("tag",{name:"架空総合タグ",color:"#6b8975"})).item;assert.ok(tag);
 const n=(await d.createTagged("concern",{scope:{mode:"selected",catIds:[cat.id]},title:"架空総合相談",body:"架空相談本文",status:"unconfirmed",statusReason:"",lineSent:false},[tag.id])).item;assert.ok(n);
 assert.equal((await d.mark(ex,"favorite")).ok,true);
 const b=createConnectedData({client:await newClient("member"),uuid:randomUUID,preferPagedHistory:true});assert.equal((await b.refresh()).ok,true);
 assert.equal(b.get("visit",visit.id).cats[0].regularCheck,"爪切り");assert.equal(b.get("visit",visit.id).cats[0].weightGrams,4500);
 assert.equal(b.planStatus(b.get("examinationPlan",plan.id)),"実施済み");assert.ok(b.relations(b.get("examination",ex.id)).some(x=>x.kind==="visit_examination"));
 assert.ok(b.calendar("2027-02",[cat.id]).some(x=>x.id===appt.id));assert.ok(b.calendar("2027-02",[cat.id]).some(x=>x.id===visit.id));
 assert.equal(b.search([cat.id],"架空総合相談",{tagIds:[tag.id]}).some(x=>x.id===n.id),true);
 assert.ok(!b.settings().favorites.some(x=>x.target.id===ex.id));
 const media=await b.media.load(up.data.id);assert.equal(media.ok,true,media.code);assert.deepEqual(Buffer.from(b.media.bytes(up.data.id)),bytes);
 const h=await b.recordPages.history("examination",ex.id);assert.equal(h.ok,true,h.code);assert.ok(h.data.items.some(x=>x.after.id===ex.id));b.disconnect();d.disconnect();
 });
 await test("ごみ箱の全体応答を同一要求で照合・不一致と旧応答は全件再取得",async()=>{
  let calls=[],inject="none",stale=null;
  const client={call:async(action,p,options)=>{
   calls.push({action,options});
   const z=await admin.call(action,p,options);
   if(action==="trash.delete"||action==="trash.restore"||action==="trash.purge"){
    if(inject==="stale")return {...z,view:stale};
    if(inject==="absent"){const {view,...rest}=z;return rest}
   }
   return z;
  }};
  const d=createConnectedData({client,uuid:randomUUID,preferPagedHistory:true});
  assert.equal((await d.refresh()).ok,true);
  const item=(await d.save("note",{title:"架空ごみ箱確認",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"本文"})).item;assert.ok(item);
  calls=[];assert.equal((await d.trashChange(item)).ok,true);
  assert.deepEqual(calls.map(c=>c.action),["trash.delete"]);assert.equal(calls[0].options.includeView,true);assert.equal(Object.hasOwn(calls[0].options,"deltaBase"),false);
  assert.ok(!d.get("note",item.id));const deleted=d.trash().find(x=>x.id===item.id);assert.ok(deleted);
  stale=(await admin.call("view.load",{includeDrafts:true,historyMode:"paged"})).data;inject="stale";calls=[];
  const restored=await d.trashChange(deleted,true);assert.ok(restored.ok,restored.code);assert.equal(restored.refreshRequired,undefined);assert.deepEqual(calls.map(c=>c.action),["trash.restore","view.load"]);assert.ok(d.get("note",item.id));assert.ok(!d.trash().some(x=>x.id===item.id));
  inject="absent";calls=[];assert.equal((await d.trashChange(d.get("note",item.id))).ok,true);
  assert.deepEqual(calls.map(c=>c.action),["trash.delete","view.load"]);
  const r=d.trash().find(x=>x.id===item.id);assert.ok(r);inject="none";
  const p=await d.purgePreview([{type:r.type,id:r.id,revision:r.revision}]);assert.ok(p.ok,p.code);calls=[];
  const gone=await d.purgeTrash([{type:r.type,id:r.id,revision:r.revision}],p.data.generation);
  assert.ok(gone.ok,gone.code);assert.equal(gone.refreshRequired,undefined);assert.deepEqual(calls.map(c=>c.action),["trash.purge"]);assert.ok(!d.get("note",item.id)&&!d.trash().some(x=>x.id===item.id));
 });
 await test("ログアウト後のHTTPアクセス拒否",async()=>{assert.equal((await member.call("session.logout")).ok,true);assert.equal((await member.call("record.list",{type:"cat"})).code,"SESSION_EXPIRED")});
}finally{await host.close()}
console.table(rows);if(rows.some(r=>!r.ok))process.exitCode=1;
