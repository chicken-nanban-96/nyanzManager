function gatewayChecks(make,domain,hash,byteSize){
 const rows=[],T=1797811200,A="A".repeat(43),B="B".repeat(43),copy=x=>JSON.parse(JSON.stringify(x));
 function test(name,fn){try{rows.push({name,ok:!!fn()})}catch(e){rows.push({name,ok:false,error:e.message})}}
 function fixture(){let n=0,t=T,head=null,blobs=new Map(),fault=null,held=false,auth={members:[{userId:"test-admin",role:"admin",state:"active"},{userId:"test-member",role:"member",state:"active"}],sessions:[{tokenHash:hash(A),userId:"test-admin",last:T,expires:T+28800},{tokenHash:hash(B),userId:"test-member",last:T,expires:T+28800}]};
 const backend={withLock:fn=>{if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}},readHead:()=>copy(head),writeHead:h=>{if(fault==="beforeHead"){fault=null;throw Error("WRITE_FAILED")}head=copy(h);if(fault==="afterHead"){fault=null;throw Error("WRITE_FAILED")}},putBlob:s=>{if(fault==="blob"){fault=null;throw Error("WRITE_FAILED")}const k="blob-"+ ++n;blobs.set(k,s);return k},getBlob:k=>blobs.get(k),readAuth:()=>copy(auth),writeAuth:s=>{if(fault==="auth"){fault=null;throw Error("WRITE_FAILED")}auth=copy(s)}};
 const newApi=()=>make({backend,makeDomain:domain,hash,byteSize,uuid:()=>"record-"+ ++n,now:()=>t,mode:"SYNTHETIC_ONLY"});let api=newApi();
 const call=(action,payload={},token=A)=>api.dispatch({apiVersion:1,requestId:"fixture",action,auth:token,payload});
 const fields={name:"架空猫",birth:null,arrival:null,death:null,memo:"架空"};
 const add=(operationId="op",f=fields,token=A)=>call("record.create",{operationId,type:"cat",fields:f},token);
 const list=(token=A)=>call("record.list",{type:"cat"},token);
 return {backend,call,add,list,fields,init:()=>api.initialize(),restart:()=>{api=newApi()},fault:f=>{fault=f},time:v=>{t=v},revoke:()=>{auth.members[1].state="revoked"},corrupt:()=>{blobs.set(head.manifest.key,"broken")},dropHead:()=>{head=null},hold:fn=>backend.withLock(fn),head:()=>copy(head)}}
 const ready=()=>{const f=fixture();if(!f.init().ok)throw Error("init");return f};
 test("未初期化は空データ扱いしない",()=>fixture().list().code==="INTEGRITY_ERROR");
 test("初期化は一度だけ",()=>ready().init().code==="ALREADY_INITIALIZED");
 test("実P03モデルで猫を登録し再起動後再取得",()=>{const f=ready(),r=f.add();f.restart();return r.ok&&f.list().data.items[0].id===r.item.id});
 test("一般利用者も共有記録を読める",()=>{const f=ready();f.add();return f.list(B).data.items.length===1});
 test("一般利用者の更新者はサーバーから決定",()=>{const f=ready();return f.add("member",f.fields,B).item.createdBy==="test-member"});
 test("偽セッション拒否",()=>ready().list("X".repeat(43)).code==="SESSION_EXPIRED");
 test("失効済み利用者拒否",()=>{const f=ready();f.revoke();return f.list(B).code==="FORBIDDEN"});
 test("アイドル期限切れ",()=>{const f=ready();f.time(T+1800);return f.list().code==="SESSION_EXPIRED"});
 test("絶対期限切れ",()=>{const f=ready();for(let i=1;i<20;i++){f.time(T+i*1400);if(!f.list().ok)return false}f.time(T+28800);return f.list().code==="SESSION_EXPIRED"});
 test("actor偽装フィールドを拒否",()=>{const f=ready();return f.call("record.create",{operationId:"op",type:"cat",fields:f.fields,actor:"test-member"}).code==="VALIDATION_ERROR"});
 test("未実装の破壊APIを拒否",()=>ready().call("trash.purge").code==="NOT_IMPLEMENTED");
 test("認証状態の書込障害で記録を変更しない",()=>{const f=ready();f.fault("auth");return !f.add().ok&&f.list().data.items.length===0});
 test("ロック競合拒否",()=>{const f=ready();return f.hold(()=>f.add()).code==="BUSY"});
 test("不正な型の保存拒否",()=>{const f=ready();return f.add("op",{...f.fields,name:""}).code==="VALIDATION_ERROR"});
 test("猫・病院・診察を同じ永続経路で保存",()=>{const f=ready(),cat=f.add().item,h=f.call("record.create",{operationId:"hospital",type:"hospital",fields:{name:"架空病院",isPrimary:true,primaryDoctorName:"架空先生",memo:""}}).item,v=f.call("record.create",{operationId:"visit",type:"visit",fields:{date:"2026-12-21",hospitalId:h.id,doctorKind:"primary",doctorName:"",cats:[{catId:cat.id,weightGrams:4300,body:"架空"}],commonBody:""}});f.restart();return v.ok&&f.call("record.get",{target:{type:"visit",id:v.item.id}},B).data.record.cats[0].weightGrams===4300});
 test("存在しない関連先拒否",()=>{const f=ready();return f.call("record.create",{operationId:"visit",type:"visit",fields:{date:"2026-12-21",hospitalId:"missing",doctorKind:"none",doctorName:"",cats:[{catId:"missing",weightGrams:null,body:""}],commonBody:""}}).code==="VALIDATION_ERROR"});
 test("同じ操作の再送は同じID",()=>{const f=ready(),a=f.add();f.restart();return f.add().item.id===a.item.id&&f.list().data.items.length===1&&f.head().generation===1});
 test("操作IDの異内容再送を拒否",()=>{const f=ready();f.add();return f.add("op",{...f.fields,name:"別"}).code==="OPERATION_MISMATCH"});
 test("別人の操作結果は非開示",()=>{const f=ready();f.add();return f.call("operation.status",{operationId:"op"},B).code==="NOT_FOUND"&&f.add("op",f.fields,B).code==="OPERATION_MISMATCH"});
 test("途中シャード障害で旧世代維持",()=>{const f=ready();f.add();f.fault("blob");return f.add("second").code==="WRITE_FAILED"&&f.list().data.items.length===1&&f.head().generation===1});
 test("公開前の応答不明は台帳未確定・再送可",()=>{const f=ready();f.fault("beforeHead");return f.add().code==="OUTCOME_UNKNOWN"&&f.call("operation.status",{operationId:"op"}).code==="NOT_FOUND"&&f.add().ok});
 test("公開直後応答消失でも再読確認",()=>{const f=ready();f.fault("afterHead");const r=f.add();return r.ok&&f.call("operation.status",{operationId:"op"}).data.result.item.id===r.item.id});
 test("破損時に空記録へ戻さない",()=>{const f=ready();f.add();f.corrupt();return f.list().code==="INTEGRITY_ERROR"&&f.add("next").code==="INTEGRITY_ERROR"});
 test("ポインタ消失時に自動再初期化しない",()=>{const f=ready();f.add();f.dropHead();return f.add("next").code==="INTEGRITY_ERROR"});
 test("更新競合の控えを永続化",()=>{const f=ready(),a=f.add().item,update=(op,rev,name)=>f.call("record.update",{operationId:op,target:{type:"cat",id:a.id},expectedRevision:rev,fields:{...f.fields,name}});if(!update("u1",1,"更新").ok)return false;const conflict=update("u2",1,"競合");f.restart();const saved=f.call("operation.status",{operationId:"u2"});return conflict.code==="CONFLICT"&&saved.data.result.conflict.draft.name==="競合"&&f.list().data.items[0].name==="更新"});
 test("非試験モード起動拒否",()=>{try{make({mode:"PROD"});return false}catch{return true}});
 return rows;
}
export {gatewayChecks};
