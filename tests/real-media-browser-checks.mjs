// Real Chrome DOM with loopback synthetic data only; no npm dependencies.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {startConnectedHost} from "./local-connected-host.mjs";
const recordOriented=process.env.NYANZ_BROWSER_LEGACY!=="1";
const host=await startConnectedHost({recordOriented});
console.log("Browser storage: "+(recordOriented?"schema 8 record graph":"legacy"));
let dir=null,chrome=null,launchError=null,stderr="";const sockets=[],rows=[];
async function stopChrome(){
 if(chrome&&chrome.exitCode===null&&chrome.signalCode===null){const done=new Promise(ok=>chrome.once("exit",ok));chrome.kill();await Promise.race([done,sleep(2000)])}
 if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});
 chrome=null;dir=null;
}
async function startChrome(){
 for(let attempt=1;attempt<=2;attempt++){
  dir=await mkdtemp(join(tmpdir(),"nyanz-browser-"));launchError=null;stderr="";
  chrome=spawn(process.env.CHROME_BIN||"google-chrome",["--headless=new","--autoplay-policy=no-user-gesture-required","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","pipe"]});
  chrome.on("error",e=>{launchError=e});chrome.stderr.on("data",b=>{stderr=(stderr+b.toString()).slice(-3000)});
  try{return await wait(async()=>{if(chrome.exitCode!==null||chrome.signalCode!==null)throw Error("Chrome exited before debugger");const s=await readFile(join(dir,"DevToolsActivePort"),"utf8"),port=s.split("\n")[0];return /^\d+$/.test(port)?port:null},"Chrome debugging startup",30000)}
  catch(e){console.error("Chrome startup attempt "+attempt+": "+e.message+"\n"+stderr);await stopChrome();if(attempt===2)throw e}
 }
}
async function wait(fn,label,ms=12000){const deadline=Date.now()+ms;let error;while(Date.now()<deadline){if(launchError)throw launchError;try{const x=await fn();if(x)return x}catch(e){error=e}await sleep(80)}throw Error(label+(error?": "+error.message:""))}
async function tab(debug){
 const target=await (await fetch(debug+"/json/new?about:blank",{method:"PUT"})).json(),ws=new WebSocket(target.webSocketDebuggerUrl);sockets.push(ws);
 await new Promise((ok,bad)=>{ws.addEventListener("open",ok,{once:true});ws.addEventListener("error",bad,{once:true})});
 let seq=0;const pending=new Map(),errors=[];
 ws.addEventListener("message",e=>{const r=JSON.parse(e.data);if(r.id&&pending.has(r.id)){const p=pending.get(r.id);pending.delete(r.id);clearTimeout(p.timer);r.error?p.bad(Error(r.error.message)):p.ok(r.result)}else if(r.method==="Runtime.exceptionThrown")errors.push(r.params.exceptionDetails?.exception?.description||r.params.exceptionDetails?.text)});
 const cmd=(method,params={})=>new Promise((ok,bad)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);bad(Error("CDP timeout "+method))},10000);pending.set(id,{ok,bad,timer});ws.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const r=await cmd("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 await cmd("Runtime.enable");await cmd("Page.enable");await cmd("Page.bringToFront");await cmd("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cmd("Page.navigate",{url:host.origin+"/app/connected-local.html"});
 const ready=condition=>wait(()=>evaluate(condition),"DOM condition: "+condition);
 const click=async selector=>{const q=JSON.stringify(selector);await ready("!!document.querySelector("+q+")&&!document.querySelector("+q+").closest('[inert]')&&!document.querySelector("+q+").disabled");await evaluate("document.querySelector("+q+").click(); true")};
 const set=async(selector,value)=>{const q=JSON.stringify(selector);await ready("!!document.querySelector("+q+")");await evaluate("(()=>{const e=document.querySelector("+q+");e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('input',{bubbles:true}));return true})()")};
 const role=async r=>{await ready("document.readyState==='complete'");await click("#fixture-"+r);try{await ready("!!document.querySelector('.shell-title') && !document.querySelector('#view').inert")}catch(e){throw Error(e.message+" / "+await evaluate("document.querySelector('#notice')?.textContent+' / '+document.querySelector('#view')?.textContent.slice(0,150)")+" / "+errors.join(";"))}};
 const resize=(width,height=844)=>cmd("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});
 return {evaluate,ready,click,set,role,resize,errors};
}
const test=async(name,fn)=>{await fn();rows.push({name,ok:true});console.log("PASS "+name)};

let fixtureDir=null;
try{
 fixtureDir=await mkdtemp(join(tmpdir(),"nyanz-real-media-"));
 const ff=(...args)=>execFileSync("ffmpeg",["-v","error","-filter_threads","1",...args],{stdio:["ignore","ignore","pipe"]});
 const mp4=join(fixtureDir,"clip.mp4"),mov=join(fixtureDir,"clip.mov"),jpg=join(fixtureDir,"photo.jpg"),png=join(fixtureDir,"photo.png");
 ff("-f","lavfi","-i","color=c=red:s=160x96:r=10:d=1","-c:v","libx264","-pix_fmt","yuv420p","-profile:v","baseline","-threads","1","-movflags","+faststart","-y",mp4);
 ff("-i",mp4,"-c","copy","-y",mov);
 ff("-i",mp4,"-frames:v","1","-threads","1","-y",jpg);
 ff("-i",mp4,"-frames:v","1","-threads","1","-y",png);
 const fixtures=await Promise.all([[jpg,"image/jpeg","jpg"],[png,"image/png","png"],[mp4,"video/mp4","mp4"],[mov,"video/quicktime","mov"]].map(async ([path,mime,ext])=>{const bytes=await readFile(path);return {id:"local-real-browser-"+ext,name:"fixture."+ext,mime,ext,size:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),base64:bytes.toString("base64")}}));
 const debug="http://127.0.0.1:"+await startChrome(),a=await tab(debug);
 await a.role("admin");
 await test("Browser native original transport, actual JPEG/PNG decoding, actual H264 MP4/MOV playback and video thumbnails",async()=>{
  const out=await a.evaluate("(async()=>{const fixtures="+JSON.stringify(fixtures)+";const {createConnectedMedia}=await import('/app/connected-media.mjs');const known=new Map(fixtures.map(x=>[x.id,x]));const no=code=>({ok:false,code}),ok=data=>({ok:true,code:'OK',data});const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');let readCount=0,writeCount=0;const run=fn=>fn(async(action,p)=>{if(action==='media.readNative'){readCount++;return ok(known.get(p.id))}if(action==='media.thumbnail.get')return no('THUMBNAIL_NOT_FOUND');if(action==='media.thumbnail.put'){writeCount++;return ok({id:p.id,mime:'image/jpeg',hex:p.hex,sha256:await hash(new TextEncoder().encode(p.hex))})}throw Error(action)});const m=createConnectedMedia({run,uuid:()=>crypto.randomUUID()});m.configure({nativeOriginals:true});m.install(fixtures.map(({base64,...meta})=>meta));const result=[];try{for(const x of fixtures){const r=await m.load(x.id);if(!r.ok)throw Error(x.ext+' load '+r.code);const u=m.url(x.id);if(!u)throw Error('missing URL');if(x.mime.startsWith('image/')){const image=new Image();image.src=u;await image.decode();if(!image.naturalWidth)throw Error(x.ext+' not decoded')}else{const el=document.createElement('video');el.muted=true;el.playsInline=true;el.src=u;document.body.append(el);try{await el.play();await new Promise(resolve=>setTimeout(resolve,250));if(el.currentTime<=0||!el.videoWidth||el.error)throw Error(x.ext+' not playing')}finally{el.pause();el.removeAttribute('src');el.load();el.remove()}const preview=await m.preview(x.id);if(!preview.ok)throw Error(x.ext+' preview '+preview.code);const image=new Image();image.src=preview.data.url;await image.decode();if(!image.naturalWidth)throw Error(x.ext+' preview not decoded')}result.push(x.ext)}return {result,readCount,writeCount}}finally{m.clear()}})()");
  assert.deepEqual(out,{result:["jpg","png","mp4","mov"],readCount:4,writeCount:2});assert.deepEqual(a.errors,[]);
 });
 await test("Actual MP4 saved to note, retrieved by second user and played through application's original viewer",async()=>{
  await a.click('[data-action=go][data-value=add]');await a.click('[data-action=new][data-value=note]');await a.set('#edit-form [name=title]',"Real synthetic media fixture");
  const field='[data-rich=body]';
  await a.evaluate("(()=>{const e=document.querySelector("+JSON.stringify(field+' input[type=file]')+"),dt=new DataTransfer();for(const x of "+JSON.stringify([fixtures[0],fixtures[2]])+")dt.items.add(new File([Uint8Array.from(atob(x.base64),c=>c.charCodeAt(0))],x.name,{type:x.mime}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await a.ready("document.querySelectorAll('[data-rich=body] .plain-file').length===2&&!document.querySelector('[data-rich=body] input[type=file]').disabled");
  await a.click('#edit-form button[type=submit]');await a.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('fixture.mp4')");
  const target=await a.evaluate("document.querySelector('#view [data-action=edit]').dataset.value"),b=await tab(debug);await b.role("member");await b.click('[data-action=go][data-value=menu]');await b.click('[data-action=go][data-value=notes]');await b.click('[data-action=detail][data-value="'+target+'"]');
  await b.ready("document.querySelector('#view').textContent.includes('fixture.mp4')");
  const id=await b.evaluate("Array.from(document.querySelectorAll('[data-action=mediaOpen]')).find(e=>e.closest('.file-preview')?.textContent.includes('fixture.mp4'))?.dataset.value");assert.ok(id);
  await b.click('[data-action=mediaOpen][data-value="'+id+'"]');await b.ready("document.querySelector('#media-dialog[open] video')?.readyState>=2");
  const playback=await b.evaluate("(async()=>{const v=document.querySelector('#media-dialog video');v.muted=true;await v.play();await new Promise(resolve=>setTimeout(resolve,250));return {time:v.currentTime,width:v.videoWidth,error:v.error?.code??null}})()");
  assert.ok(playback.time>0&&playback.width>0&&playback.error===null,JSON.stringify(playback));await b.click('[data-action=mediaClose]');assert.deepEqual([...a.errors,...b.errors],[]);
 });
 console.log("Real browser media checks: "+rows.length+" passed");
}catch(e){console.error(e.stack||e.message);process.exitCode=1}
finally{for(const s of sockets)s.close();await stopChrome();await host.close();if(fixtureDir)await rm(fixtureDir,{recursive:true,force:true})}
