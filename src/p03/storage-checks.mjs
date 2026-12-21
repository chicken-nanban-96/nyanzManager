// Injected fake hash for deterministic model tests only. Real SHA uses Web Crypto.
function modelDigest(b){let h=2166136261;for(const x of b){h^=x;h=Math.imul(h,16777619)}return (h>>>0).toString(16).padStart(8,"0").repeat(8)}
function encode(s){const u=unescape(encodeURIComponent(s));return Uint8Array.from(u,x=>x.charCodeAt(0))}
async function storageChecks(make,digest=modelDigest){
 const out=[];async function test(name,fn){try{if(!await fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const b=Uint8Array.from([1,2,3,4,5,6,7,8,9]),chunkBytes=4;
 function setup(){let n=0;return make({digest,encode,uuid:()=>"id-"+ ++n,chunkBytes})}
 const req=(operationId="op1",baseGeneration=0,attachmentIds=[],actor="a")=>({actor,operationId,baseGeneration,shards:{cat:[{id:"cat1",name:"架空猫"}],visit:[{id:"v1"}]},attachmentIds});
 async function start(s,actor="a",sha256=null){return (await s.begin({actor,size:b.length,sha256:sha256||await digest(b),originalName:"fixture.pdf",mimeType:"application/pdf"})).data.uploadId}
 const append=(s,id,offset,chunk,actor="a")=>s.append({actor,uploadId:id,offset,chunk});
 async function fill(s,id,actor="a"){for(let i=0;i<b.length;i+=chunkBytes){const r=await append(s,id,i,b.slice(i,i+chunkBytes),actor);if(!r.ok)throw Error(r.code)}}
 async function media(s,actor="a"){const id=await start(s,actor);await fill(s,id,actor);const r=await s.finalize({actor,uploadId:id});if(!r.ok)throw Error(r.code);return r.data}
 await test("初期世代",async()=>setup().snapshot().generation===0);
 await test("世代コミットと再取得",async()=>{const s=setup();const r=await s.commit(req());const x=await s.read();return r.ok&&x.ok&&x.data.manifest.generation===1&&x.data.shards.cat.length>0});
 await test("コミット再送の冪等性",async()=>{const s=setup();await s.commit(req());const r=await s.commit(req());return r.ok&&s.snapshot().generation===1});
 await test("同じ操作IDの異なる内容拒否",async()=>{const s=setup();await s.commit(req());const r=await s.commit({...req(),shards:{cat:[]}});return r.code==="OPERATION_MISMATCH"});
 await test("別利用者の操作照会拒否",async()=>{const s=setup();await s.commit(req());return s.status("b","op1").code==="NOT_FOUND"});
 await test("世代競合",async()=>{const s=setup();await s.commit(req());return (await s.commit(req("op2"))).code==="CONFLICT"});
 await test("仮シャード失敗で現行維持",async()=>{const s=setup();await s.commit(req());s.failNext("afterShards");return (await s.commit(req("op2",1))).code==="WRITE_FAILED"&&s.snapshot().generation===1});
 await test("公開直前失敗で現行維持",async()=>{const s=setup();s.failNext("beforePublish");return (await s.commit(req())).code==="WRITE_FAILED"&&s.snapshot().generation===0});
 await test("公開後応答消失から照会・再送",async()=>{const s=setup();s.failNext("afterPublish");const a=await s.commit(req()),r=s.status("a","op1"),b=await s.commit(req());return a.code==="RESPONSE_LOST"&&r.ok&&b.ok&&s.snapshot().generation===1});
 await test("旧世代の固定読み出し",async()=>{const s=setup();await s.commit(req());await s.commit(req("op2",1));return (await s.read(1)).data.manifest.generation===1&&s.snapshot().generation===2});
 await test("破損シャード拒否",async()=>{const s=setup();await s.commit(req());s.corruptShard();return (await s.read()).code==="INTEGRITY_ERROR"});
 await test("チャンク中断と再開位置",async()=>{const s=setup(),id=await start(s);await append(s,id,0,b.slice(0,4));return s.uploadStatus("a",id).data.nextOffset===4&&(await append(s,id,4,b.slice(4,8))).ok});
 await test("同一チャンク再送",async()=>{const s=setup(),id=await start(s);await append(s,id,0,b.slice(0,4));const r=await append(s,id,0,b.slice(0,4));return r.ok&&r.data.replayed&&r.data.nextOffset===4});
 await test("異なるチャンク再送拒否",async()=>{const s=setup(),id=await start(s);await append(s,id,0,b.slice(0,4));return (await append(s,id,0,b.slice(1,5))).code==="CHUNK_MISMATCH"});
 await test("順序飛ばし拒否",async()=>{const s=setup(),id=await start(s);return (await append(s,id,4,b.slice(4,8))).code==="OFFSET_MISMATCH"});
 await test("他人のアップロード拒否",async()=>{const s=setup(),id=await start(s);return (await append(s,id,0,b.slice(0,4),"b")).code==="NOT_FOUND"&&s.uploadStatus("b",id).code==="NOT_FOUND"});
 await test("未完成原本の確定拒否",async()=>{const s=setup(),id=await start(s);return (await s.finalize({actor:"a",uploadId:id})).code==="INCOMPLETE"});
 await test("原本ハッシュ不一致拒否",async()=>{const s=setup(),id=await start(s,"a","0".repeat(64));await fill(s,id);return (await s.finalize({actor:"a",uploadId:id})).code==="HASH_MISMATCH"});
 await test("確定済みでも記録公開前は取得不可",async()=>{const s=setup(),m=await media(s);return (await s.download(m.id)).code==="NOT_FOUND"});
 await test("添付を世代に登録し原本一致",async()=>{const s=setup(),m=await media(s);await s.commit(req("op1",0,[m.id]));const r=await s.download(m.id);return r.ok&&r.data.meta.sha256===await digest(b)&&r.data.bytes.every((x,i)=>x===b[i])});
 await test("原本返却コピーの変更は原本に影響なし",async()=>{const s=setup(),m=await media(s);await s.commit(req("op1",0,[m.id]));const r=await s.download(m.id);r.data.bytes[0]=0;return (await s.download(m.id)).data.bytes[0]===b[0]});
 await test("旧世代の添付保持",async()=>{const s=setup(),m=await media(s);await s.commit(req("op1",0,[m.id]));await s.commit(req("op2",1,[]));return (await s.download(m.id)).code==="NOT_FOUND"&&(await s.download(m.id,1)).ok});
 await test("他人の未公開原本の紐付け拒否",async()=>{const s=setup(),m=await media(s,"b");return (await s.commit(req("op1",0,[m.id],"a"))).code==="INVALID_ATTACHMENT"});
 await test("共有済み原本を別利用者が保持可能",async()=>{const s=setup(),m=await media(s);await s.commit(req("op1",0,[m.id]));return (await s.commit(req("op2",1,[m.id],"b"))).ok});
 await test("破損原本拒否",async()=>{const s=setup(),m=await media(s);await s.commit(req("op1",0,[m.id]));s.corruptOriginal(m.id);return (await s.download(m.id)).code==="INTEGRITY_ERROR"});
 await test("確定再送は同じ原本",async()=>{const s=setup(),id=await start(s);await fill(s,id);const a=await s.finalize({actor:"a",uploadId:id}),b=await s.finalize({actor:"a",uploadId:id});return a.ok&&a.data.id===b.data.id});
 await test("並行コミットBUSY",async()=>{const s=setup(),a=s.commit(req()),b=await s.commit(req("op2"));return b.code==="BUSY"&&(await a).ok});
 return out;
}
export {storageChecks};
