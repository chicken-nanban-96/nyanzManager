import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {REDIRECT,validGoogleConfig,createGasTransport,createGoogleFlow,isGoogleCallback,createTabSession,sessionRejected} from "../src/app/google-connected-auth.mjs";
import {config as disabled} from "../src/app/connected-google-config.mjs";
const config={enabled:true,clientId:"1234-fixture.apps.googleusercontent.com",apiUrl:"https://script.google.com/macros/s/fixture/exec"},now=1700000000,hash=s=>createHash("sha256").update(s).digest("base64url"),random=()=>randomBytes(32).toString("base64url");
function setup(){
 const entries=new Map(),requests=[],state=random(),nonce=random(),session=random();let t=now,badChallenge={},badLogin={};
 const storage={setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k)??null,removeItem:k=>entries.delete(k)};
 const client={async call(action,payload,options){requests.push({action,payload,options});return {ok:true,...(options?.includeView&&badLogin.view?{view:badLogin.view}:{}),data:action==="session.challenge"?{state,nonce,clientId:config.clientId,redirectUri:REDIRECT,expiresAt:t+300,...badChallenge}:{session,expiresAt:t+28800,user:{userId:"fixture-admin",role:"admin"},...badLogin}}}};
 const flow=createGoogleFlow({config,client,storage,random,digest:async s=>hash(s),now:()=>t});
 return {flow,entries,requests,state,nonce,session,advance:n=>t+=n,challengePatch:x=>badChallenge=x,loginPatch:x=>badLogin=x,callback:()=>"?code=fixture-code&state="+state};
}
const rows=[],test=async(name,fn)=>{try{await fn();rows.push({name,ok:true})}catch(e){rows.push({name,ok:false,error:e.message})}};
await test("未設定・任意URL・不正clientIDで起動不可",()=>{assert.equal(validGoogleConfig(disabled),false);for(const apiUrl of ["https://example.invalid/exec",config.apiUrl+"?x=1",config.apiUrl+"/",config.apiUrl.replace("https","http")])assert.equal(validGoogleConfig({...config,apiUrl}),false);assert.equal(validGoogleConfig({...config,clientId:"other"}),false);assert.throws(()=>createGasTransport({apiUrl:"https://example.invalid"}));assert.throws(()=>createGoogleFlow({config:disabled}));const page=readFileSync(new URL("../src/connected/index.html",import.meta.url),"utf8");assert.match(page,/no-referrer/);assert.match(page,/google-login" disabled/);assert.match(page,/connect-src https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com/);assert.doesNotMatch(page,/unsafe-inline/)});
await test("PKCE S256・固定redirect・nonce/state・短命値だけ保存",async()=>{const x=setup(),r=await x.flow.begin();assert.equal(r.ok,true);const u=new URL(r.url),p=u.searchParams,v=JSON.parse([...x.entries.values()][0]);assert.equal(u.origin,"https://accounts.google.com");assert.equal(p.get("redirect_uri"),REDIRECT);assert.equal(p.get("code_challenge_method"),"S256");assert.equal(p.get("code_challenge"),hash(v.verifier));assert.equal(p.get("state"),x.state);assert.equal(p.get("nonce"),x.nonce);assert.equal(p.get("access_type"),"online");assert.deepEqual(Object.keys(v).sort(),["expiresAt","state","verifier"]);assert.equal(x.requests[0].payload.codeChallenge,hash(v.verifier))});
await test("state不一致・期限切れ・重複queryを拒否し保留値を消去",async()=>{for(const kind of ["state","expiry","duplicate","error"]){const x=setup();await x.flow.begin();if(kind==="expiry")x.advance(301);const q=kind==="state"?"?code=fixture&state="+random():kind==="duplicate"?x.callback()+"&code=another":kind==="error"?x.callback()+"&error=access_denied":x.callback();assert.equal((await x.flow.complete(q)).ok,false);assert.equal(x.requests.length,1);assert.equal(x.entries.size,0)}});
await test("challenge設定不一致と異常セッションを拒否",async()=>{const x=setup();x.challengePatch({redirectUri:"https://example.invalid/"});assert.equal((await x.flow.begin()).code,"INVALID_CHALLENGE");assert.equal(x.entries.size,0);const y=setup();await y.flow.begin();y.loginPatch({user:{userId:"outsider",role:"admin"}});assert.equal((await y.flow.complete(y.callback())).code,"INVALID_SESSION");assert.equal(y.entries.size,0)});
await test("正規callbackは一度限り・セッションをストレージに残さない",async()=>{const x=setup();await x.flow.begin();const r=await x.flow.complete(x.callback());assert.equal(r.ok,true);assert.equal(r.session,x.session);assert.equal(x.entries.size,0);assert.equal(x.requests[1].action,"session.login");assert.equal(x.requests[1].payload.code,"fixture-code");assert.equal((await x.flow.complete(x.callback())).ok,false);assert.equal(x.requests.length,2)});
await test("新サーバーの認証時画面取得を一度だけ要求し、別actorのviewは採用しない",async()=>{const x=setup();x.challengePatch({inlineView:true});await x.flow.begin();x.loginPatch({view:{actor:"fixture-admin",generation:1}});const r=await x.flow.complete(x.callback());assert.equal(r.view.generation,1);assert.equal(x.requests[1].options.includeView,true);assert.equal(x.entries.size,0);const y=setup();y.challengePatch({inlineView:true});await y.flow.begin();y.loginPatch({view:{actor:"fixture-member"}});const z=await y.flow.complete(y.callback());assert.equal(z.ok,true);assert.equal(z.view,undefined)});
const response=(url,body="{}",type="application/json",len=null)=>{const r=new Response(body,{headers:{"content-type":type,...(len===null?{}:{"content-length":String(len)})}});Object.defineProperty(r,"url",{value:url});return r};
await test("HTTP transport固定URL・認証cookieなし・Google出力redirect許可",async()=>{let count=0;const send=createGasTransport({apiUrl:config.apiUrl,fetcher:async(url,options)=>{count++;assert.equal(url,config.apiUrl);assert.equal(options.method,"POST");assert.equal(options.credentials,"omit");assert.equal(options.referrerPolicy,"no-referrer");assert.equal(options.cache,"no-store");assert.equal(options.headers["Content-Type"],"text/plain;charset=UTF-8");assert.equal(options.body,"{}");return response("https://script.googleusercontent.com/macros/echo?fixture=1")}});assert.equal(await send("{}"),"{}");assert.equal(count,1)});
await test("外部redirect・HTML・過大応答・過大要求・通信失敗時に自動再送なし",async()=>{for(const r of [response("https://example.invalid/"),response(config.apiUrl,"<html>","text/html"),response(config.apiUrl,"{}","application/json",16777217)]){let n=0;const send=createGasTransport({apiUrl:config.apiUrl,fetcher:async()=>{n++;return r}});await assert.rejects(()=>send("{}"));assert.equal(n,1)}let n=0;const send=createGasTransport({apiUrl:config.apiUrl,fetcher:async()=>{n++;throw Error("network")}});await assert.rejects(()=>send("a".repeat(524289)));assert.equal(n,0);await assert.rejects(()=>send("{}"));assert.equal(n,1)});
await test("通常URLのqueryは認証応答ではない",()=>{assert.equal(isGoogleCallback("?v=2"),false);assert.equal(isGoogleCallback(""),false);assert.equal(isGoogleCallback("?state=a&code=b"),true);assert.equal(isGoogleCallback("?error=access_denied"),true)});
await test("別タブの認証継続・state照合・期限切れ拒否・一度だけ消費",async()=>{
 const make=()=>{const m=new Map();return {m,setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k)}};
 const backup=make(),a=make(),b=make(),state=random(),nonce=random(),session=random();let clock=now,logins=0;
 const client={async call(action){if(action==="session.challenge")return {ok:true,data:{state,nonce,clientId:config.clientId,redirectUri:REDIRECT,expiresAt:clock+300}};logins++;return {ok:true,data:{session,expiresAt:clock+28800,user:{userId:"fixture-admin",role:"admin"}}}}};
 const flow=storage=>createGoogleFlow({config,client,storage,continuityStorage:backup,random,digest:async s=>hash(s),now:()=>clock});
 assert.equal((await flow(a).begin()).ok,true);assert.equal(backup.m.size,1);
 assert.equal((await flow(b).complete("?code=c&state="+random())).ok,false);assert.equal(logins,0);
 assert.equal((await flow(b).complete("?code=c&state="+state)).ok,true);assert.equal(backup.m.size,0);assert.equal(logins,1);
 assert.equal((await flow(b).complete("?code=c&state="+state)).ok,false);assert.equal(logins,1);
 await flow(a).begin();clock+=301;assert.equal((await flow(b).complete("?code=c&state="+state)).ok,false);assert.equal(backup.m.size,0);assert.equal(logins,1);
});
await test("同じタブの更新で有効なsessionを再取得・期限切れと設定不一致とログアウトで消去",()=>{
 const entries=new Map(),storage={setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k)??null,removeItem:k=>entries.delete(k)};let t=now;const create=(c=config)=>createTabSession({config:c,storage,now:()=>t}),session=random();
 assert.equal(create().read(),null);assert.equal(create().save({session,expiresAt:t+300}),true);assert.equal(create().read().session,session);
 assert.equal(create().read().expiresAt,t+300);assert.equal(create().read().clientId,config.clientId);
 assert.equal(create({...config,apiUrl:config.apiUrl.replace("fixture","other")}).read(),null);assert.equal(entries.size,0);
 create().save({session,expiresAt:t+300});t+=301;assert.equal(create().read(),null);assert.equal(entries.size,0);
 create().save({session,expiresAt:t+300});create().clear();assert.equal(create().read(),null);
 for(const code of ["BUSY","OUTCOME_UNKNOWN","MAINTENANCE","DISABLED"])assert.equal(sessionRejected({code}),false);
 for(const code of ["SESSION_EXPIRED","UNAUTHENTICATED","FORBIDDEN"])assert.equal(sessionRejected({code}),true);
});
await test("ログアウト画面は認可結果を区別しナビを隠す",()=>{
 const source=readFileSync(new URL("../src/app/connected-google.mjs",import.meta.url),"utf8"),body=source.slice(source.indexOf("function showLoggedOut"),source.indexOf("const allowed="));assert.ok(body.startsWith("function showLoggedOut"));
 const node=()=>({dataset:{},children:[],append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v},addEventListener(k,f){this[k]=f}});const header=node(),nav=node(),view=node(),document={body:{dataset:{liveUi:"true"}},createElement:node};let redirected=false;
 const render=new Function("document","$","msg","view","location","REDIRECT",body+";return showLoggedOut")(document,id=>({header,nav})[id],()=>{},view,{replace:u=>{redirected=u===REDIRECT}},REDIRECT);
 render(true);assert.equal(document.body.dataset.loggedOut,"true");assert.ok(header.hidden&&nav.hidden);assert.equal(view.children[0].className,"login-panel logout-panel");assert.equal(view.children[0].children[0].src,"./icon-brand-192.png");assert.equal(view.children[0].children[2].textContent,"ログアウトしました。");view.children[0].children[4].click();assert.ok(redirected);
 render(false);assert.match(view.children[0].children[2].textContent,/失効は未確認/);
});
console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;

await test("Unified challenge requests Drive only in the ordinary login flow",async()=>{const x=setup();x.challengePatch({unifiedDriveLogin:true});const r=await x.flow.begin();assert.equal(r.ok,true);const q=new URL(r.url).searchParams;assert.equal(q.get("scope"),"openid email https://www.googleapis.com/auth/drive.readonly");assert.equal(q.get("access_type"),"offline");assert.equal(q.get("prompt"),"select_account consent");assert.equal((await x.flow.complete(x.callback())).ok,true);assert.equal(x.requests.length,2);assert.equal(x.entries.size,0)});
if(rows.some(r=>!r.ok)){console.error(rows.filter(r=>!r.ok));process.exitCode=1}
