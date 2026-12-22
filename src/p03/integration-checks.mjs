async function integrationChecks(make,domain,storage,digest){
 const out=[];const bytes=Uint8Array.of(1,2,3,4,5,6,7,8,9);
 const encode=s=>Uint8Array.from(unescape(encodeURIComponent(s)),x=>x.charCodeAt(0)),decode=b=>decodeURIComponent(escape(String.fromCharCode(...b)));
 const A="fixture-admin",B="fixture-member";
 const cat={name:"架空猫",birth:null,arrival:null,death:null,memo:""},hospital={name:"架空病院",isPrimary:true,primaryDoctorName:"架空先生",memo:""};
 async function setup(){let n=0;const api=make({makeDomain:domain,makeStorage:storage,digest,encode,decode,uuid:()=>"id-"+ ++n,now:()=>"2026-12-21T00:00:00.000Z"});
  const c=await api.save(A,{type:"cat",id:null,revision:0,operationId:"cat",payload:cat}),h=await api.save(A,{type:"hospital",id:null,revision:0,operationId:"hospital",payload:hospital});if(!c.ok||!h.ok)throw Error("seed");
  const payload={date:"2026-12-21",hospitalId:h.item.id,doctorKind:"primary",doctorName:"",cats:[{catId:c.item.id,weightGrams:5000,body:"架空診察"}],commonBody:"共通メモ"};
  return {api,c:c.item,h:h.item,v:{type:"visit",id:null,revision:0,operationId:"visit",payload}}}
 async function test(name,fn){try{if(!await fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 await test("猫→病院→診察→原本→再取得→検索",async()=>{const {api,v}=await setup();const m=await api.stage(A,bytes),r=await api.save(A,v,[m.data.id]),read=await api.read(B),find=await api.search(B,[],"架空診察"),file=await api.download(B,m.data.id);return r.ok&&read.data.records.visit.length===1&&read.data.links[0].visitId===r.item.id&&find.data[0].id===r.item.id&&file.data.bytes.every((x,i)=>x===bytes[i])});
 await test("未公開原本取得拒否",async()=>{const {api}=await setup();const m=await api.stage(A,bytes);return (await api.download(B,m.data.id)).code==="NOT_FOUND"});
 await test("別人の仮原本登録拒否・世代保持",async()=>{const {api,v}=await setup();const m=await api.stage(B,bytes),r=await api.save(A,v,[m.data.id]);return r.code==="INVALID_ATTACHMENT"&&(await api.read(A)).data.generation===2});
 await test("保存失敗で記録・履歴を保持",async()=>{const {api,v}=await setup();api.failNext("beforePublish");const r=await api.save(A,v);return r.code==="WRITE_FAILED"&&(await api.read(A)).data.records.visit.length===0&&(await api.save(A,v)).ok});
 await test("応答消失後に二重登録しない",async()=>{const {api,v}=await setup();api.failNext("afterPublish");const a=await api.save(A,v),b=await api.save(A,v);return a.ok&&b.item.id===a.item.id&&(await api.read(A)).data.records.visit.length===1});
 await test("同じ操作IDで別添付拒否",async()=>{const {api,v}=await setup();const a=await api.save(A,v),m=await api.stage(A,bytes);return a.ok&&(await api.save(A,v,[m.data.id])).code==="OPERATION_MISMATCH"});
 await test("同じ操作IDで別利用者拒否",async()=>{const {api,v}=await setup();await api.save(A,v);return (await api.save(B,v)).code==="OPERATION_MISMATCH"});
 await test("競合時に本文と原本を両方保持",async()=>{const {api,v}=await setup();const first=await api.save(A,v);const edit={...v,id:first.item.id,revision:1,operationId:"edit"};await api.save(A,edit);const m=await api.stage(B,bytes);const r=await api.save(B,{...edit,operationId:"conflict",payload:{...v.payload,commonBody:"別の内容"}},[m.data.id]);const x=await api.read(A);return r.code==="CONFLICT"&&x.data.conflicts[0].draft.commonBody==="別の内容"&&x.data.records.visit[0].revision===2&&x.data.links[0].conflictId===r.conflict.id&&(await api.download(A,m.data.id)).ok});
 await test("未認証モデル拒否",async()=>{const {api,v}=await setup();return (await api.read("stranger")).code==="UNAUTHENTICATED"&&(await api.save("stranger",v)).code==="UNAUTHENTICATED"});
 await test("診察券番号の追加・後続保存後の再取得",async()=>{const {api,c,h,v}=await setup();const r=await api.save(A,{type:"chartNumber",id:null,revision:0,operationId:"chart",payload:{catId:c.id,hospitalId:h.id,number:"0042"}});if(!r.ok||!(await api.save(B,v)).ok)return false;const x=await api.read(A);return x.ok&&x.data.records.chartNumber.length===1&&x.data.records.chartNumber[0].id===r.item.id&&x.data.records.chartNumber[0].number==="0042"});
 return out;
}
export {integrationChecks};
