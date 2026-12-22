async function serverChecks({createSyntheticServer,createCommandClient,createDrivePort,hash,hashBytes,byteSize}){
 const rows=[],test=async(name,fn)=>{try{rows.push({name,ok:!!(await fn())})}catch(e){rows.push({name,ok:false,error:e.message})}};
 function setup(){
  let held=false,lockCount=0,seq=0,fault="",time=Date.parse("2026-12-21T12:00:00Z");const owner="fixture@example.invalid",rootId="synthetic-root",props=new Map([["P03E_ENABLE","SYNTHETIC_ONLY"],["P03E_ROOT_ID",rootId]]),files=new Map(),admin="a".repeat(43),member="b".repeat(43);
  const assert=()=>{if(!held)throw Error("LOCK_REQUIRED")};
  const auth={seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:hash(admin),userId:"fixture-admin",last:time/1000,expires:time/1000+28800},{tokenHash:hash(member),userId:"fixture-member",last:time/1000,expires:time/1000+28800}]};
  props.set("P03E_AUTH",JSON.stringify(auth));
  const meta={owner,private:true,editors:[],viewers:[],trashed:false};
  const makePort=()=>createDrivePort({mode:"SYNTHETIC_ONLY",ownerEmail:owner,rootId,byteSize,uuid:()=>"blob-"+ ++seq,
   properties:{get:k=>props.get(k)??null,set(k,v){assert();if(fault===k){fault="";throw Error("WRITE_FAILED")}props.set(k,v)}},
   lock:{tryLock(){if(held)return false;held=true;lockCount++;return true},releaseLock(){assert();held=false}},
   drive:{folder(id){assert();return {...meta,id,name:"NyanzManager-P03e-SYNTHETIC"}},file(id){assert();return files.get(id)?.meta},createJson(parent,name,text){assert();if(fault==="blob"){fault="";throw Error("WRITE_FAILED")}const id="file-"+ ++seq,m={...meta,id,name,parents:[parent],mimeType:"application/json",bytes:byteSize(text)};files.set(id,{meta:m,text});return m},readText(id){assert();return files.get(id)?.text}}
  });
  const make=()=>createSyntheticServer({mode:"SYNTHETIC_ONLY",port:makePort(),hash,hashBytes,byteSize,uuid:()=>"fixture-"+ ++seq,now:()=>time,authEnv:{config:{clientId:"fixture-client",redirectUri:"https://example.invalid"},hash,equal:(a,b)=>a===b,derive:()=>("q"+String(++seq).padStart(42,"0")),exchange:()=>{throw Error("TEST_ONLY")}}});
  let server=make();const init=server.initializeFixtures();if(!init.ok)throw Error(init.code);
  const send=(action,payload={},token=admin)=>JSON.parse(server.handle(JSON.stringify({apiVersion:1,requestId:"req-"+ ++seq,action,auth:token,payload})));
  const client=(token=admin,transport=body=>server.handle(body))=>createCommandClient({send:transport,getToken:()=>token,requestId:()=>"req-"+ ++seq,byteSize});
  return {send,client,admin,member,props,files,make,raw:body=>JSON.parse(server.handle(body)),restart:()=>{server=make()},init:()=>server.initializeFixtures(),count:()=>lockCount,held:()=>held,fault:k=>fault=k,advance:n=>time+=n};
 }
 const card={operationId:"card",type:"chartNumber",fields:{catId:"cat-a",hospitalId:"hospital-a",number:"0012"}};
 await test("初期化は所有者専用・再初期化拒否",()=>{const x=setup();return x.init().code==="ALREADY_INITIALIZED"&&x.send("initializeFixtures").code==="NOT_IMPLEMENTED"&&!x.held()});
 await test("通信1回につき物理ロック1回・再生成しても共有記録保持",()=>{const x=setup(),before=x.count(),a=x.send("record.create",card,x.member);if(!a.ok)throw Error(a.code);if(x.count()!==before+1||x.held())return false;x.restart();const b=x.send("record.get",{target:{type:"chartNumber",id:a.data.id}});return b.ok&&b.data.item.number==="0012"&&b.data.item.createdBy==="fixture-member"});
 await test("ログアウトと記録操作は同一ロック・再生成後も失効",()=>{const x=setup(),a=x.send("session.logout",{},x.member);x.restart();return a.ok&&x.send("record.create",card,x.member).code==="SESSION_EXPIRED"&&x.send("session.me").ok});
 await test("無効主体・他環境・破損認証は停止",()=>{const x=setup(),s=JSON.parse(x.props.get("P03E_AUTH"));s.members[1].userId="real-member";x.props.set("P03E_AUTH",JSON.stringify(s));return x.send("session.me").code==="MAINTENANCE"&&x.send("record.list",{type:"cat"}).code==="MAINTENANCE"&&!x.held()});
 await test("保存途中の失敗から再試行・同じoperationIdで一件のみ",()=>{const x=setup();x.fault("blob");const a=x.send("record.create",card);if(a.code!=="WRITE_FAILED")throw Error(a.code);x.restart();const b=x.send("record.create",card),c=x.send("record.create",card);return b.ok&&c.ok&&b.data.id===c.data.id&&x.send("record.list",{type:"chartNumber"}).data.items.filter(r=>r.number==="0012").length===1});
 await test("通信エラー・形式・サイズ・ID・匿名認証を検査",()=>{const x=setup();return x.raw("not json").code==="VALIDATION_ERROR"&&x.raw("x".repeat(524289)).code==="PAYLOAD_TOO_LARGE"&&x.raw(JSON.stringify({apiVersion:1,requestId:"r",action:"session.challenge",auth:x.admin,payload:{}})).code==="VALIDATION_ERROR"&&x.raw(JSON.stringify({apiVersion:1,requestId:"r",action:"session.challenge",payload:{codeChallenge:"c".repeat(43)}})).ok&&x.raw(JSON.stringify({apiVersion:1,requestId:"r",action:"record.list",auth:"bad",payload:{type:"cat"}})).code==="UNAUTHENTICATED"});
 await test("未接続仮資料の操作は認証後に安全停止",()=>{const x=setup();return x.send("media.begin",{}).code==="STAGING_NOT_CONNECTED"&&x.send("media.begin",{},"x".repeat(43)).code==="SESSION_EXPIRED"});
 await test("下書きもプロセス再生成を越え本人のみ取得",()=>{const x=setup(),a=x.send("draft.save",{id:"d",expectedRevision:0,value:{title:"架空"}},x.member);if(!a.ok)throw Error(a.code);x.restart();return x.send("draft.get",{id:"d"},x.member).data.value.title==="架空"&&x.send("draft.get",{id:"d"}).code==="NOT_FOUND"});
 await test("クライアントからサーバーへの往復・本人識別",async()=>{const x=setup(),c=x.client(x.member),a=await c.call("session.me"),b=await c.call("record.create",card);return a.ok&&a.data.user.userId==="fixture-member"&&b.ok&&b.data.createdBy==="fixture-member"});
 await test("応答消失は自動再送せず操作結果照会",async()=>{const x=setup();let n=0;const c=x.client(x.admin,body=>{n++;x.raw(body);throw Error("network")}),z=await c.call("record.create",card);return z.code==="OUTCOME_UNKNOWN"&&n===1&&(await x.client().call("operation.status",{operationId:card.operationId})).data.result.ok});
 await test("違うrequestId・壊れた応答・認証なしを拒否",async()=>{const x=setup();return (await x.client(x.admin,()=>JSON.stringify({apiVersion:1,requestId:"other",ok:true,code:"OK"})).call("session.me")).code==="OUTCOME_UNKNOWN"&&(await x.client(x.admin,()=>"<html>").call("session.me")).code==="OUTCOME_UNKNOWN"&&(await x.client("").call("session.me")).code==="UNAUTHENTICATED"});
 return rows;
}
export {serverChecks};
