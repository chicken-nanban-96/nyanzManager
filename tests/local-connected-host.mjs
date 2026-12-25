// Loopback-only synthetic HTTP host. No Drive, no Google OAuth, no persistent files.
import {createServer} from "node:http";
import {createHash,randomUUID,randomBytes,timingSafeEqual} from "node:crypto";
import {readFileSync,realpathSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {join,resolve,sep} from "node:path";
import {createSyntheticServer} from "../src/p03e/server-runtime.mjs";
const src=realpathSync(fileURLToPath(new URL("../src/",import.meta.url)));
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=v=>Buffer.byteLength(v,"utf8");
const owner="fixture@example.invalid",rootId="local-fixture-root";
const members=[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}];
function createFixture({recordOriented=false}={}){
 const blobs=new Map();let head=null,stage=null,held=false,auth={seq:0,challenges:[],members,sessions:[]};
 const clone=v=>JSON.parse(JSON.stringify(v)),guard=()=>{if(!held)throw Error("LOCK_REQUIRED")};
 const port={withLock(fn){if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}},
  putBlob(v){guard();const id=randomUUID();blobs.set(id,v);return id},getBlob(k){guard();return blobs.get(k)},
  readHead(){guard();return clone(head)},writeHead(v){guard();head=clone(v)},
  readStageHead(){guard();return clone(stage)},writeStageHead(v){guard();stage=clone(v)},
  readAuth(){guard();return clone(auth)},writeAuth(v){guard();auth=clone(v)}};
 const make=()=>createSyntheticServer({mode:"SYNTHETIC_ONLY",port,hash,hashBytes:hash,byteSize,uuid:randomUUID,now:Date.now,
  recordOriented,compact:recordOriented,reuseParts:recordOriented,deltaViews:recordOriented,
  authEnv:{config:{},hash,equal:(a,b)=>typeof a==="string"&&typeof b==="string"&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b)),derive:()=>{throw Error("DISABLED")},exchange:()=>{throw Error("DISABLED")}}});
 if(!make().initializeFixtures().ok)throw Error("FIXTURE_INIT_FAILED");
 if(recordOriented&&JSON.parse(blobs.get(head.manifest.key)).schemaVersion!==8)throw Error("RECORD_FIXTURE_SCHEMA_MISMATCH");
 function session(role){return port.withLock(()=>{const user=members.find(x=>x.role===role);if(!user)throw Error("INVALID_ROLE");const token=randomBytes(32).toString("base64url"),t=Math.floor(Date.now()/1000);
  auth.sessions=auth.sessions.filter(s=>s.expires>t&&s.last+1800>t);if(auth.sessions.length>=32)throw Error("SESSION_LIMIT");
  auth.sessions.push({userId:user.userId,tokenHash:hash(token),last:t,expires:t+1800});return {token,actor:user.userId}})}
 return {session,handle:body=>make().handle(body)};
}
const csp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src blob:; media-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const types={".mjs":"text/javascript; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"};
function reply(res,status,body,type="application/json; charset=utf-8"){res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","Content-Security-Policy":csp,"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin"});res.end(body)}
const fail=(res,status,code)=>reply(res,status,JSON.stringify({ok:false,code}));
async function body(req,limit){let size=0;const parts=[];for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error("PAYLOAD_TOO_LARGE");parts.push(chunk)}return Buffer.concat(parts).toString("utf8")}
async function startConnectedHost({port=0,recordOriented=false}={}){
 const fixture=createFixture({recordOriented});
 let origin;
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host)return fail(res,403,"HOST_REJECTED");
   const u=new URL(req.url,origin);if(u.origin!==origin)return fail(res,403,"HOST_REJECTED");
   if(req.method==="POST"&&["/fixture/session","/fixture/command"].includes(u.pathname)){
    if(req.headers.origin!==origin||req.headers["sec-fetch-site"]&&req.headers["sec-fetch-site"]!=="same-origin")return fail(res,403,"ORIGIN_REJECTED");
    if(req.headers["content-type"]!=="application/json")return fail(res,415,"CONTENT_TYPE");
    const raw=await body(req,u.pathname==="/fixture/session"?128:524288);
    if(u.pathname==="/fixture/command")return reply(res,200,fixture.handle(raw));
    let input;try{input=JSON.parse(raw)}catch{return fail(res,400,"VALIDATION_ERROR")}
    if(!input||Object.keys(input).length!==1||!["admin","member"].includes(input.role))return fail(res,400,"VALIDATION_ERROR");
    return reply(res,200,JSON.stringify({ok:true,...fixture.session(input.role)}));
   }
   if(req.method!=="GET")return fail(res,405,"METHOD_NOT_ALLOWED");
   if(u.pathname==="/"||u.pathname==="/app/connected-local.html"){
    const html=readFileSync(join(src,"app/index.html"),"utf8").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,"").replace(/src="app\.mjs[^"]*"/,'src="/app/connected-local.mjs"').replace('href="app.css','href="/app/app.css').replace(/<div class="environment">[^<]*<\/div>/,'<div class="environment">接続試験・架空データ専用 / 本データ入力禁止 / サーバー終了で消去</div>').replace('<div id="view"></div>','<div id="view"><h1>接続試験</h1><p>架空の利用者を選んでください。</p><button type="button" id="fixture-admin">架空管理者</button> <button type="button" id="fixture-member">架空利用者</button></div>');
    return reply(res,200,html,"text/html; charset=utf-8");
   }
   const pathname=decodeURIComponent(u.pathname);
   if(!/^\/[a-zA-Z0-9_/-]+\.(mjs|js|css)$/.test(pathname)||pathname.includes(".."))return fail(res,404,"NOT_FOUND");
   const path=realpathSync(resolve(src,"."+pathname));if(!path.startsWith(src+sep))return fail(res,404,"NOT_FOUND");
   const type=types[path.slice(path.lastIndexOf("."))];if(!type)return fail(res,404,"NOT_FOUND");
   return reply(res,200,readFileSync(path),type);
  }catch(e){if(!res.headersSent)fail(res,e.message==="PAYLOAD_TOO_LARGE"?413:e.code==="ENOENT"?404:500,e.message==="PAYLOAD_TOO_LARGE"?"PAYLOAD_TOO_LARGE":e.code==="ENOENT"?"NOT_FOUND":"TEST_HOST_ERROR");else res.end()}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 await new Promise((ok,bad)=>{server.once("error",bad);server.listen(port,"127.0.0.1",ok)});
 origin="http://127.0.0.1:"+server.address().port;
 return {origin,close:()=>new Promise((ok,bad)=>server.close(e=>e?bad(e):ok()))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const h=await startConnectedHost({port:4173});console.log("Synthetic loopback host: "+h.origin);}
export {startConnectedHost};
