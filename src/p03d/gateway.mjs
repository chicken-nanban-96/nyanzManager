function createGateway({backend,makeDomain,hash,sessionHash=hash,byteSize,uuid,now,mode}){
 if(mode!=="SYNTHETIC_ONLY")throw Error("DISABLED");
 const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const exact=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
 const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const types=["cat","hospital","visit"],keys=[...types,"history","conflicts","operations"];
 const limit=2*1024*1024;
 function put(value){const text=JSON.stringify(value);if(byteSize(text)>limit)throw Error("SIZE_LIMIT");const key=backend.putBlob(text);if(!id(key))throw Error("INTEGRITY_ERROR");const ref={key,sha256:hash(text),bytes:byteSize(text)};if(!digest(ref.sha256)||read(ref)!==text)throw Error("INTEGRITY_ERROR");return ref}
 function read(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<0||ref.bytes>limit)throw Error("INTEGRITY_ERROR");const text=backend.getBlob(ref.key);if(typeof text!=="string"||byteSize(text)!==ref.bytes||hash(text)!==ref.sha256)throw Error("INTEGRITY_ERROR");return text}
 function load(){const head=backend.readHead();if(!exact(head,["generation","manifest"])||!Number.isSafeInteger(head.generation)||head.generation<0)throw Error("INTEGRITY_ERROR");
 const m=JSON.parse(read(head.manifest));if(!exact(m,["schemaVersion","generation","shards"])||m.schemaVersion!==1||m.generation!==head.generation||!exact(m.shards,keys))throw Error("INTEGRITY_ERROR");
 const parts={};for(const k of keys){const shard=JSON.parse(read(m.shards[k]));if(!exact(shard,["generation","kind","records"])||shard.generation!==m.generation||shard.kind!==k||!Array.isArray(shard.records))throw Error("INTEGRITY_ERROR");parts[k]=shard.records}
 const operations=Object.create(null);for(const v of parts.operations){if(!exact(v,["id","entry"])||!id(v.id)||own(operations,v.id)||!plain(v.entry))throw Error("INTEGRITY_ERROR");operations[v.id]=v.entry}
 return {head,state:{generation:m.generation,shards:Object.fromEntries(types.map(t=>[t,parts[t]])),history:parts.history,conflicts:parts.conflicts,operations}}}
 function prepare(state){const shards={};for(const k of keys){const records=types.includes(k)?state.shards[k]:k==="operations"?Object.entries(state.operations).map(([id,entry])=>({id,entry})):state[k];shards[k]=put({generation:state.generation,kind:k,records})}
 return {generation:state.generation,manifest:put({schemaVersion:1,generation:state.generation,shards})}}
 // Owner-only initialization, never dispatched. A missing head during normal use is an error.
 function initialize(){return locked(()=>{if(backend.readHead()!==null)return no("ALREADY_INITIALIZED");const head=prepare({generation:0,shards:{cat:[],hospital:[],visit:[]},history:[],conflicts:[],operations:{}});backend.writeHead(head);return ok({generation:0})})}
 function locked(fn){try{return backend.withLock(fn)}catch(e){return no(["BUSY","SIZE_LIMIT","INTEGRITY_ERROR","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE")}}
 function authenticate(token){if(typeof token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(token))return no("UNAUTHENTICATED");
 const t=now(),s=backend.readAuth();if(!plain(s)||!Array.isArray(s.sessions)||!Array.isArray(s.members)||!Number.isSafeInteger(t))return no("MAINTENANCE");
 const h=sessionHash(token),equal=(x,y)=>{if(typeof x!=="string"||typeof y!=="string"||x.length!==y.length)return false;let d=0;for(let i=0;i<x.length;i++)d|=x.charCodeAt(i)^y.charCodeAt(i);return d===0},sessions=s.sessions.filter(v=>equal(v.tokenHash,h));if(sessions.length!==1)return no("SESSION_EXPIRED");const session=sessions[0];
 if(!Number.isSafeInteger(session.last)||!Number.isSafeInteger(session.expires)||session.last>t||session.expires<=t||session.last+1800<=t)return no("SESSION_EXPIRED");
 const users=s.members.filter(u=>u.userId===session.userId);if(users.length!==1)return no("FORBIDDEN");const u=users[0];if(!id(u.userId)||u.state!=="active"||!["admin","member"].includes(u.role))return no("FORBIDDEN");
 // Refresh the same authoritative auth state under the same lock BEFORE record side effects.
 session.last=t;backend.writeAuth(s);return ok({userId:u.userId,role:u.role})}
 function dispatch(r){if(!exact(r,["apiVersion","requestId","action","auth","payload"])||r.apiVersion!==1||!id(r.requestId)||!plain(r.payload)||typeof r.action!=="string")return no("VALIDATION_ERROR");
 if(!["record.list","record.get","record.create","record.update","operation.status"].includes(r.action))return no("NOT_IMPLEMENTED");
 return locked(()=>{const a=authenticate(r.auth);if(!a.ok)return a;const actor=a.data.userId,p=r.payload;
 const loaded=load(),state=loaded.state,api=makeDomain({initialState:state,actor,uuid,now:()=>new Date(now()*1000).toISOString()});
 if(r.action==="record.list"){if(!exact(p,["type"])||!types.includes(p.type))return no("VALIDATION_ERROR");return ok({generation:state.generation,items:api.list(p.type)})}
 if(r.action==="record.get"){if(!exact(p,["target"])||!exact(p.target,["type","id"])||!types.includes(p.target.type)||!id(p.target.id))return no("VALIDATION_ERROR");const item=api.list(p.target.type).find(x=>x.id===p.target.id);return item?ok({record:item,generation:state.generation}):no("NOT_FOUND")}
 if(r.action==="operation.status"){if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");const entry=own(state.operations,p.operationId)?state.operations[p.operationId]:null;if(!entry)return no("NOT_FOUND");let sig;try{sig=JSON.parse(entry.signature)}catch{return no("INTEGRITY_ERROR")}if(sig.actor!==actor)return no("NOT_FOUND");return ok({operationId:p.operationId,result:entry.result})}
 let req;
 if(r.action==="record.create"){if(!exact(p,["operationId","type","fields"])||!types.includes(p.type)||!id(p.operationId)||!plain(p.fields))return no("VALIDATION_ERROR");req={operationId:p.operationId,type:p.type,id:null,revision:0,payload:p.fields}}
 else{if(!exact(p,["operationId","target","expectedRevision","fields"])||!id(p.operationId)||!exact(p.target,["type","id"])||!types.includes(p.target.type)||!id(p.target.id)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<1||!plain(p.fields))return no("VALIDATION_ERROR");req={operationId:p.operationId,type:p.target.type,id:p.target.id,revision:p.expectedRevision,payload:p.fields}}
 // Only full editable field replacement in this prototype, not production partial changes.
 const result=api.save(req),next=api.snapshot();
 if(next.generation===state.generation)return result;
 if(next.generation!==state.generation+1||(!result.ok&&result.code!=="CONFLICT"))return no("INTEGRITY_ERROR");
 let head;try{head=prepare(next)}catch(e){return no(["SIZE_LIMIT","INTEGRITY_ERROR"].includes(e.message)?e.message:"WRITE_FAILED")}
 // No second write or rollback on ambiguous pointer outcome. Resolve from committed ledger.
 try{backend.writeHead(head)}catch{try{if(JSON.stringify(backend.readHead())===JSON.stringify(head)){load();return result}}catch{}return no("OUTCOME_UNKNOWN")}
 try{if(JSON.stringify(backend.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN");load()}catch{return no("OUTCOME_UNKNOWN")}
 return result})
 }
 return {initialize,dispatch};
}
export {createGateway};
