import {createP02b,directExchange} from "./core.mjs";
function testP02b(make,exchange){
 const out=[];const clone=x=>JSON.parse(JSON.stringify(x)),opaque=n=>(n.toString(36).padStart(43,"x")),base=1800000000;
 const cfg={clientId:"synthetic-client",clientSecret:"synthetic-secret",redirectUri:"https://example.invalid/callback"};
 function setup(){let t=base,counter=0,claims={},fetches=0,exchangeError=false;const state={seq:0,challenges:[],sessions:[],members:[{userId:"a",displayName:"Admin",role:"admin",state:"active",subject:"sub-a",theme:"sage"},{userId:"b",displayName:"Member",role:"member",state:"active",subject:"sub-b",theme:"dark"},{userId:"c",displayName:"Invite",role:"member",state:"invited",email:"fixture-c@gmail.com",inviteExpires:base+600,theme:"light"}]};
  const hashes=new Map();const hash=x=>{if(!hashes.has(x))hashes.set(x,opaque(++counter));return hashes.get(x)};
  const env={config:cfg,now:()=>t,uuid:()=>String(++counter),derive:x=>hash("derive|"+x),hash,equal:(x,y)=>x===y,tx:fn=>{const copy=clone(state),r=fn(copy);Object.assign(state,copy);return r},exchange:()=>{fetches++;if(exchangeError)throw Error("network");return clone(claims)}};
  const a=make(env),req=(action,payload={},auth)=>a.dispatch({apiVersion:1,action,payload,...(auth===undefined?{}:{auth})});
  function prep(over={}){const verifier=opaque(++counter),r=req("session.challenge",{codeChallenge:hash(verifier)});if(!r.ok)throw Error(r.code);claims={iss:"https://accounts.google.com",aud:cfg.clientId,iat:t,exp:t+3600,sub:"sub-a",nonce:r.data.nonce,email:"fixture-a@gmail.com",email_verified:true,...over};return {state:r.data.state,verifier,code:"synthetic-code"}}
  function login(over={}){return req("session.login",prep(over))}
  return {state,req,prep,login,shift:n=>t+=n,get fetches(){return fetches},fail:()=>exchangeError=true};
 }
 function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 test("valid admin",()=>{const s=setup(),r=s.login();return r.ok&&r.data.user.role==="admin"&&s.req("session.me",{},r.data.session).ok});
 test("member",()=>setup().login({sub:"sub-b"}).data.user.role==="member");
 test("unknown member",()=>setup().login({sub:"outsider"}).code==="FORBIDDEN");
 test("invite bind",()=>{const s=setup();return s.login({sub:"sub-c",email:"fixture-c@gmail.com"}).ok&&s.state.members[2].subject==="sub-c"&&!s.login({sub:"sub-d",email:"fixture-c@gmail.com"}).ok});
 test("revoked member",()=>{const s=setup();s.state.members[1].state="revoked";return !s.login({sub:"sub-b"}).ok});
 test("no client-supplied token",()=>{const s=setup(),p=s.prep();return !s.req("session.login",{...p,idToken:"fake"}).ok&&s.fetches===0});
 test("wrong state",()=>{const s=setup(),p=s.prep();return !s.req("session.login",{...p,state:opaque(999)}).ok&&s.fetches===0});
 test("wrong verifier",()=>{const s=setup(),p=s.prep();return !s.req("session.login",{...p,verifier:opaque(999)}).ok&&s.fetches===0});
 test("expired challenge",()=>{const s=setup(),p=s.prep();s.shift(301);return !s.req("session.login",p).ok&&s.fetches===0});
 test("one-time challenge",()=>{const s=setup(),p=s.prep();return s.req("session.login",p).ok&&!s.req("session.login",p).ok&&s.fetches===1});
 test("failed exchange cannot reuse challenge",()=>{const s=setup(),p=s.prep();s.fail();return !s.req("session.login",p).ok&&!s.req("session.login",p).ok&&s.fetches===1});
 for(const [n,v] of [["issuer",{iss:"https://evil.invalid"}],["audience",{aud:"other"}],["multiple audience",{aud:[cfg.clientId]}],["azp",{azp:"other"}],["nonce",{nonce:"other"}],["expired",{exp:base-1}],["future iat",{iat:base+61}],["old iat",{iat:base-601}],["unverified",{email_verified:false}],["missing sub",{sub:""}]])test("reject "+n,()=>!setup().login(v).ok);
 test("session hash only",()=>{const s=setup(),r=s.login();return !JSON.stringify(s.state).includes(r.data.session)});
 test("member admin denied",()=>{const s=setup(),r=s.login({sub:"sub-b"});return s.req("admin.members",{},r.data.session).code==="FORBIDDEN"});
 test("member own settings",()=>{const s=setup(),r=s.login({sub:"sub-b"});return s.req("settings.get",{},r.data.session).data.theme==="dark"});
 test("actor spoof denied",()=>{const s=setup(),r=s.login();return !s.req("settings.get",{userId:"b"},r.data.session).ok});
 test("no token",()=>!setup().req("record.list").ok);
 test("fake session",()=>!setup().req("record.list",{},opaque(999)).ok);
 test("logout",()=>{const s=setup(),a=s.login().data.session;return s.req("session.logout",{},a).ok&&!s.req("session.me",{},a).ok});
 test("idle",()=>{const s=setup(),a=s.login().data.session;s.shift(1800);return !s.req("session.me",{},a).ok});
 test("absolute",()=>{const s=setup(),a=s.login().data.session;for(let i=0;i<16;i++){s.shift(1700);if(!s.req("session.me",{},a).ok)return false}s.shift(1600);return !s.req("session.me",{},a).ok});
 test("revocation rechecked",()=>{const s=setup(),a=s.login({sub:"sub-b"}).data.session;s.state.members[1].state="revoked";return !s.req("record.list",{},a).ok});
 test("destructive action absent",()=>{const s=setup();return !s.req("trash.purge",{},s.login().data.session).ok});
 test("challenge cap",()=>{const s=setup();for(let i=0;i<8;i++)s.prep();return s.req("session.challenge",{codeChallenge:opaque(100)}).code==="RATE_LIMIT"});
 test("no auth spoof",()=>{const s=setup();return !s.req("session.challenge",{codeChallenge:opaque(100)},opaque(101)).ok});
 test("transport fixed HTTPS + no redirect + PKCE",()=>{let call;const deps={decode:s=>s==="header"?JSON.stringify({alg:"RS256",kid:"k"}):JSON.stringify({sub:"synthetic"}),fetch:(url,options)=>{call={url,options};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id_token:"header.payload.signature"})}}};const c=exchange(deps,cfg,"code","verifier");return c.sub==="synthetic"&&call.url==="https://oauth2.googleapis.com/token"&&call.options.validateHttpsCertificates===true&&call.options.followRedirects===false&&call.options.payload.code_verifier==="verifier"&&call.options.payload.redirect_uri===cfg.redirectUri});
 test("transport rejects redirect",()=>{try{exchange({fetch:()=>({getResponseCode:()=>302})},cfg,"code","verifier");return false}catch{return true}});
 test("transport rejects error and malformed JWT",()=>["{}","{\"error\":\"invalid_grant\",\"id_token\":\"header.payload.signature\"}","{\"id_token\":\"bad\"}"].every(raw=>{try{exchange({fetch:()=>({getResponseCode:()=>200,getContentText:()=>raw})},cfg,"code","verifier");return false}catch{return true}}));
 test("transport rejects alg none",()=>{try{exchange({fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({id_token:"header.payload.signature"})}),decode:()=>JSON.stringify({alg:"none",kid:"k"})},cfg,"code","verifier");return false}catch{return true}});
 test("20 successive verified logins bounded to three own sessions",()=>{const s=setup(),tokens=[];for(let i=0;i<20;i++){const r=s.login();if(!r.ok)return false;tokens.push(r.data.session);s.shift(61)}return s.state.sessions.length===3&&tokens.slice(0,-3).every(t=>s.req("session.me",{},t).code==="SESSION_EXPIRED")&&tokens.slice(-3).every(t=>s.req("session.me",{},t).ok)});
 test("same-second eviction deterministic",()=>{const s=setup(),a=s.login().data.session,b=s.login().data.session,c=s.login().data.session,d=s.login().data.session;return !s.req("session.me",{},a).ok&&[b,c,d].every(t=>s.req("session.me",{},t).ok)&&s.state.sessions.length===3});
 test("recently used session retained",()=>{const s=setup(),a=s.login().data.session;s.shift(1);const b=s.login().data.session;s.shift(1);const c=s.login().data.session;s.shift(1);s.req("session.me",{},a);s.shift(1);const d=s.login().data.session;return !s.req("session.me",{},b).ok&&[a,c,d].every(t=>s.req("session.me",{},t).ok)});
 test("other user sessions untouched by repeated logins",()=>{const s=setup(),m=s.login({sub:"sub-b"}).data.session;for(let i=0;i<10;i++){s.shift(61);if(!s.login().ok)return false}return s.state.sessions.filter(x=>x.userId==="a").length===3&&s.req("session.me",{},m).ok&&s.req("admin.members",{},m).code==="FORBIDDEN"});
 test("legacy eight sessions do not block other user",()=>{const s=setup();s.state.sessions=Array.from({length:8},(_,i)=>({tokenHash:opaque(1000+i),userId:"a",last:base,expires:base+28800}));const m=s.login({sub:"sub-b"});if(!m.ok||s.state.sessions.filter(x=>x.userId==="a").length!==8)return false;const a=s.login();return a.ok&&s.state.sessions.filter(x=>x.userId==="a").length===3&&s.req("session.me",{},m.data.session).ok});
 test("denied login cannot evict existing sessions",()=>{const s=setup();const tokens=Array.from({length:3},()=>s.login().data.session);const before=JSON.stringify(s.state.sessions);const r=s.login({sub:"outsider"});return r.code==="FORBIDDEN"&&JSON.stringify(s.state.sessions)===before&&tokens.every(t=>s.req("session.me",{},t).ok)});
 test("wrong nonce cannot evict existing sessions",()=>{const s=setup();for(let i=0;i<3;i++)s.login();const before=JSON.stringify(s.state.sessions);return !s.login({nonce:"wrong"}).ok&&JSON.stringify(s.state.sessions)===before});
 test("logout does not revoke other sessions",()=>{const s=setup(),a=s.login().data.session,b=s.login().data.session,m=s.login({sub:"sub-b"}).data.session;return s.req("session.logout",{},a).ok&&!s.req("session.me",{},a).ok&&s.req("session.me",{},b).ok&&s.req("session.me",{},m).ok});
 test("both users capped independently",()=>{const s=setup();for(let i=0;i<10;i++){s.shift(61);if(!s.login().ok||!s.login({sub:"sub-b"}).ok)return false}return s.state.sessions.length===6&&["a","b"].every(id=>s.state.sessions.filter(x=>x.userId===id).length===3)});
 test("session policy evidence is own-only and reflects eviction",()=>{const s=setup();s.login({sub:"sub-b"});for(let i=0;i<3;i++)s.login();const r=s.login();return r.ok&&JSON.stringify(r.data.sessionPolicy)===JSON.stringify({version:"P02b-v0.3.1",ownActive:3,evicted:1})&&s.state.sessions.length===4});
 return out;
}
const r=testP02b(createP02b,directExchange);console.table(r);console.log(r.filter(x=>x.ok).length+"/"+r.length+" passed (mock transport/transaction/crypto; not GAS)");if(r.some(x=>!x.ok))process.exitCode=1;
