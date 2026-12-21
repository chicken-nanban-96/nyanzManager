async function retentionChecks(make,digest,encode,decode){
 const out=[];async function test(name,fn){try{if(!await fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const A="fixture-admin",B="fixture-member";
 function fresh(){let n=0;return make({uuid:()=>"id-"+ ++n,now:()=>"2026-12-21T00:00:00Z",digest,encode,decode})}
 function rec(id,type,refs=[],attachmentIds=[]){return {id,type,revision:1,title:id==="v"?"=架空":"架空 "+id,body:{text:"本文"},refs,attachmentIds,deletedAt:null,deletedBy:null}}
 async function setup(){const a=fresh(),r=await a.seed([rec("c","cat"),rec("h","hospital"),rec("v","visit",["c","h"],["m"]),rec("n","note",[],["m"])],[{id:"m",bytes:Uint8Array.of(1,2,3,4)}],{appearance:{theme:"sage"}});if(!r.ok)throw Error(r.code);return a}
 const q=(id="v",revision=1,operationId="op")=>({operationId,targets:[{id,revision}]});
 await test("一般利用者の論理削除",async()=>{const a=await setup();return a.softDelete(B,q()).ok&&a.list(A).data.length===3&&a.list(A,true).data[0].id==="v"});
 await test("一般利用者の通常復元",async()=>{const a=await setup();a.softDelete(A,q());return a.restoreTrash(B,q("v",2,"restore")).ok&&a.list(A,true).data.length===0});
 await test("一括削除の失敗は全件保持",async()=>{const a=await setup();return a.softDelete(A,{operationId:"multi",targets:[{id:"v",revision:1},{id:"n",revision:2}]}).code==="STALE_REVISION"&&a.list(A).data.length===4});
 await test("削除再送の重複防止",async()=>{const a=await setup();a.softDelete(A,q());return a.softDelete(A,q()).ok&&a.snapshot().history.length===1});
 await test("依存先も削除中なら復元を保留",async()=>{const a=await setup();a.softDelete(A,{operationId:"delete",targets:[{id:"c",revision:1},{id:"v",revision:1}]});return a.restoreTrash(A,q("v",2,"restore")).code==="DEPENDENCY_MISSING"});
 await test("依存先を同時復元",async()=>{const a=await setup();a.softDelete(A,{operationId:"delete",targets:[{id:"c",revision:1},{id:"v",revision:1}]});return a.restoreTrash(B,{operationId:"restore",targets:[{id:"c",revision:2},{id:"v",revision:2}]}).ok});
 await test("ごみ箱の自動期限なし",async()=>{const a=await setup();a.softDelete(A,q());return a.list(A,true).data.length===1&&a.snapshot().records.length===4});
 await test("一般利用者の完全削除計画拒否",async()=>{const a=await setup();a.softDelete(A,q());return a.purgePlan(B,["v"]).code==="FORBIDDEN"});
 await test("共有原本と履歴を保護",async()=>{const a=await setup();a.softDelete(A,q());const r=a.purgePlan(A,["v"]);return r.ok&&r.data.held.includes("m")&&!r.data.physicalDeletionAllowed});
 await test("容量は共有原本を一度だけ計上",async()=>{const a=await setup();a.softDelete(A,q());const c=a.capacity();return c.originalBytes===4&&c.sharedTrashBytes===4&&c.trashOnlyBytes===0});
 await test("一般利用者のバックアップ拒否",async()=>{const a=await setup();return (await a.backup(B)).code==="FORBIDDEN"});
 await test("バックアップにごみ箱と履歴を含む",async()=>{const a=await setup();a.softDelete(A,q());const b=(await a.backup(A)).data,r=await a.verify(b);return r.ok&&r.data.parsed.records.some(x=>x.deletedAt)&&r.data.parsed.history.length===1&&b.entries.has("media/m.bin")});
 await test("バックアップの独立したコピー",async()=>{const a=await setup();const b=(await a.backup(A)).data;a.softDelete(A,q());return (await a.verify(b)).data.parsed.records.every(x=>!x.deletedAt)});
 await test("破損原本の復元拒否",async()=>{const a=await setup();const b=(await a.backup(A)).data;b.entries.get("media/m.bin")[0]^=1;return (await a.verify(b)).code==="HASH_MISMATCH"});
 await test("不正パス拒否",async()=>{const a=await setup();const b=(await a.backup(A)).data,x=b.manifest.entries.find(x=>x.path==="media/m.bin");b.entries.set("../evil",b.entries.get(x.path));b.entries.delete(x.path);x.path="../evil";return (await a.verify(b)).code==="INVALID_PATH"});
 await test("全復元で原本・設定・履歴一致",async()=>{const a=await setup();a.softDelete(A,q());const b=(await a.backup(A)).data,z=fresh(),r=await z.restore(A,b,null,0);return r.ok&&JSON.stringify(z.snapshot().records)===JSON.stringify(a.snapshot().records)&&JSON.stringify(z.snapshot().settings)===JSON.stringify(a.snapshot().settings)&&z.capacity().originalBytes===4&&z.snapshot().history.length===1});
 await test("選択復元は依存先を含む",async()=>{const a=await setup(),b=(await a.backup(A)).data,z=fresh(),p=await z.previewRestore(A,b,["v"]);return p.ok&&p.data.dependencies.length===2&&(await z.restore(A,b,["v"],0)).ok&&z.list(A).data.length===3});
 await test("既存記録の無断上書き禁止",async()=>{const a=await setup(),b=(await a.backup(A)).data;return (await a.restore(A,b,["v"],1)).code==="COLLISION"});
 await test("復元の世代競合",async()=>{const a=await setup(),b=(await a.backup(A)).data,z=fresh();return (await z.restore(A,b,null,99)).code==="STALE_GENERATION"});
 await test("復元途中失敗で元の状態を維持",async()=>{const a=await setup(),b=(await a.backup(A)).data,z=fresh();z.failNext();return (await z.restore(A,b,null,0)).code==="WRITE_FAILED"&&z.snapshot().records.length===0});
 await test("秘密フィールドをバックアップ対象外",async()=>{const a=fresh();return !(await a.seed([rec("c","cat")],[],{clientSecret:"synthetic"})).ok});
 await test("CSV数式インジェクション対策",async()=>{const a=await setup();return a.csv().includes('"\'=架空"')});
 return out;
}
export {retentionChecks};
