// Real Chrome DOM with loopback synthetic data only; no npm dependencies.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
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
  chrome=spawn(process.env.CHROME_BIN||"google-chrome",["--headless=new","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","pipe"]});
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
try{
 const port=await startChrome(),a=await tab("http://127.0.0.1:"+port);await a.role("admin");
 await test("端末通知の個人設定・毎日の備忘時刻を保存",async()=>{
  await a.evaluate("(async()=>{const {getConnectedAppData}=await import('/app/app-context.mjs');const d=getConnectedAppData(),prefs={toilet:false,toiletTime:'21:00',billing:false,billingTime:'09:00',quota:false};window.pushOriginal={status:d.push.status,prefs:d.push.prefs};d.push.status=async()=>({ok:true,data:{configured:true,registered:true,prefs,billingConfigured:false,quotaConfigured:true}});d.push.prefs=async(id,p)=>{window.savedPushPrefs=p;return {ok:true,data:{configured:true,registered:true,prefs:p,billingConfigured:false,quotaConfigured:true}}};return true})()");
  await a.click('#header [data-action="go"][data-value="notifications"]');
  assert.equal(await a.evaluate("!!document.querySelector('#view [data-action=openPushSettings]')"),false);
  await a.click('#view [data-action="go"][data-value="notificationSettings"]');
  await a.ready("document.querySelector('#view h1').textContent==='通知設定'&&!!document.querySelector('#notification-form input[name=toilet]')&&!!document.querySelector('#notification-form input[name=appointment-lead]')");
  assert.equal(await a.evaluate("document.querySelector('#view').textContent.includes('アプリ終了中も配信対象')"),true);
  await a.click('#notification-form input[name="toilet"]');
  await a.set('#notification-form input[name="toiletTime"]','20:30');
  await a.click('#notification-form button[type="submit"]');
  await a.ready("window.savedPushPrefs?.toiletTime==='20:30'");
  assert.equal(await a.evaluate("window.savedPushPrefs.toilet"),true);
  await a.evaluate("(async()=>{const {getConnectedAppData}=await import('/app/app-context.mjs');const d=getConnectedAppData();d.push.status=window.pushOriginal.status;d.push.prefs=window.pushOriginal.prefs;return true})()");
  await a.click('nav [data-action="go"][data-value="home"]');
 });
 await test("既読のバックアップ通知から詳細・完了履歴へ移動",async()=>{
  await a.evaluate("(async()=>{const {getConnectedAppData}=await import('/app/app-context.mjs');const d=getConnectedAppData();window.originalNoticeList=d.notifications.list;window.originalBackupStatus=d.backups.status;window.originalNoticeMark=d.notifications.mark;const created='2026-12-31T13:10:00Z';const n={id:'notification-test',kind:'backup_success',dedupeKey:'backup_success:2026-12-31',summary:'バックアップが完了しました',target:null,createdAt:created,readAt:created};d.notifications.list=()=>({ok:true,data:{items:[n],unreadCount:0}});d.notifications.mark=async()=>{throw Error('Already read must not write')};d.backups.status=async()=>({ok:true,data:{configured:true,active:null,schedule:'daily',requestedAt:null,lastCompleteAt:Date.parse(created),lastStep:{at:Date.parse(created),code:'OK',complete:true},history:[{at:Date.parse(created),backupGeneration:4,originals:138}]}});return true})()");
  await a.click('#header [data-action="go"][data-value="notifications"]');
  await a.click('#view [data-action="notification"][data-value="notification-test"]');
  await a.ready("document.querySelector('#view h1').textContent==='バックアップ'&&document.querySelector('#view').textContent.includes('対象日の完了日時')");
  assert.equal(await a.evaluate("document.querySelector('#view').textContent.includes('原本 138 件')"),true);
  await a.click('#header [data-action="back"]');
  await a.ready("document.querySelector('#view h1').textContent==='通知'");
  await a.evaluate("(async()=>{const {getConnectedAppData}=await import('/app/app-context.mjs');const d=getConnectedAppData();d.notifications.list=window.originalNoticeList;d.notifications.mark=window.originalNoticeMark;d.backups.status=window.originalBackupStatus;return true})()");
  await a.click('nav [data-action="go"][data-value="home"]');
 });
 await test("ホームのALL予約とメニューの病院予約先を分離",async()=>{
  await a.click('[data-action="go"][data-value="allBooking"]');
  await a.ready("!!document.querySelector('#reservation-search-panel .reservation-calendar')");
  assert.equal(await a.evaluate("document.querySelector('#view h1').textContent"),"ALL動物病院の予約");
  assert.equal(await a.evaluate("!!document.querySelector('#view [data-action=detail]')"),false);
  await a.click('nav [data-action="go"][data-value="menu"]');
  await a.click('#view [data-action="go"][data-value="booking"]');
  await a.ready("document.querySelector('#view h1').textContent==='病院の予約先'");
  assert.equal(await a.evaluate("!!document.querySelector('#reservation-search-panel')"),false);
 });
 await test("実Chrome・月間予約条件・結果表示",async()=>{
  await a.evaluate("(async()=>{const m=await import('/app/reservation-search.mjs'),root=document.createElement('section');root.id='reservation-test';document.getElementById('view').replaceChildren(root);m.mountReservationSearch(root,{actor:'test',registrationStatus:f=>({ok:true,total:1,saved:window.registered?1:0}),registerAppointments:async f=>{window.registered=true;return {ok:true,total:1,saved:1}},cats:[{id:'m',name:'みゃー'},{id:'memorial',name:'くろ',death:{value:'2024-05-17'}},{id:'k',name:'こし'}],openWeek:async p=>{window.prepares=(window.prepares||0)+1;window.selectedPet=p.pet;await new Promise(r=>setTimeout(r,150));if(p.time==='11:00')return {ok:false,code:'SLOT_NO_LONGER_AVAILABLE'};return {ok:true,data:{...p,level:'pet',url:'https://www.wizoo.co.jp/yoyaku/index.cgi?C=000000&P=42&A=24&D=1&S=fixture-session&T=1130&PET=2'}}},search:async p=>{window.criteria=p;const [y,mo]=[p.year,p.month],d=Array.from({length:new Date(y,mo,0).getDate()},(_,i)=>i+1).find(d=>!p.ng.includes(d)&&p.ok.includes(d));return {ok:true,data:{hospital:p.hospital,year:y,month:mo,complete:false,failedWeeks:['2027-01-10'],slots:[{date:y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'),time:'11:00'},{date:y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'),time:'11:30'}]}}}});return true})()");
  await a.ready("!!document.querySelector('#reservation-test .reservation-calendar')");
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test .reservation-calendar button').length>=28"),true);
  await a.evaluate("(()=>{const r=document.getElementById('reservation-test');[...r.querySelectorAll('button')].find(b=>b.textContent==='追加OK日').click();r.querySelector('.reservation-calendar button').click();[...r.querySelectorAll('button')].find(b=>b.textContent==='NG日').click();r.querySelectorAll('.reservation-calendar button')[1].click();return true})()");
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test [data-day-state=ok]').length"),1);
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test [data-day-state=ng]').length"),1);
  await a.click("#reservation-test .primary");
  await a.ready("document.querySelector('#reservation-test').textContent.includes('未確認の週')");
  assert.deepEqual(await a.evaluate("window.criteria.ok"),[1]);assert.deepEqual(await a.evaluate("window.criteria.ng"),[2]);
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test .reservation-slots button').length"),2);
  assert.equal(await a.evaluate("document.querySelector('#reservation-test').textContent.includes('連続2枠')"),false);
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test button[data-reservation-cat]').length"),3);
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test button[data-reservation-cat][aria-pressed=true]').length"),2);
  assert.deepEqual(await a.evaluate("[...document.querySelectorAll('#reservation-test button[data-reservation-cat]')].map(x=>x.textContent)"),["みゃー","くろ","こし"]);
  assert.equal(await a.evaluate("document.querySelector('#reservation-test button[data-reservation-cat=memorial]').disabled"),false);
  await a.click("#reservation-test button[data-reservation-cat=memorial]");
  assert.equal(await a.evaluate("document.querySelector('#reservation-test button[data-reservation-cat=memorial]').getAttribute('aria-pressed')"),"true");
  assert.equal(await a.evaluate("document.querySelector('#reservation-test .primary').disabled"),false);
  await a.click("#reservation-test button[data-reservation-cat=memorial]");
  await a.click("#reservation-test button[data-reservation-cat=m]");
  await a.click("#reservation-test button[data-reservation-cat=k]");
  assert.equal(await a.evaluate("document.querySelector('#reservation-test .primary').disabled"),true);
  await a.click("#reservation-test button[data-reservation-cat=m]");
  await a.click("#reservation-test button[data-reservation-cat=k]");
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test button[data-reservation-cat][aria-pressed=true]').length"),2);
  await a.evaluate("window.opens=0;window.open=()=>{window.opens++;return null};true");
  await a.click("#reservation-test .reservation-slots button");
  await a.ready("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('選択した時刻は埋まりました')");
  assert.equal(await a.evaluate("window.selectedPet"),"myaa");
  await a.evaluate("document.querySelectorAll('#reservation-test .reservation-slots button')[1].click();true");
  await a.ready("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('準備完了')");
  assert.equal(await a.evaluate("window.prepares"),2);
  await a.evaluate("window.navs=[];HTMLAnchorElement.prototype.click=function(){window.navs.push({url:this.href,target:this.target,rel:this.rel,download:this.download})};true");
  await a.click("#reservation-test .reservation-chosen .primary");
  assert.equal(await a.evaluate("window.navs.length"),1);
  assert.equal(await a.evaluate("window.navs[0].target"),"_blank");
  assert.equal(await a.evaluate("window.navs[0].rel"),"noreferrer noopener");
  assert.equal(await a.evaluate("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('この日時で予約できた')"),true);
  await a.click("#reservation-test .reservation-chosen .primary");
  await a.ready("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('準備完了')");
  assert.equal(await a.evaluate("window.selectedPet"),"koshi");
  await a.click("#reservation-test .reservation-chosen .primary");
  await a.click("#reservation-test .reservation-chosen .primary");
  await a.ready("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('必要な予約が完了')");
  assert.equal(await a.evaluate("window.navs.length"),2);
  assert.equal(await a.evaluate("window.opens"),0);
  assert.equal(await a.evaluate("document.body.innerHTML.includes('fixture-session')"),false);
  assert.equal(await a.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
  assert.equal(await a.evaluate("window.registered===true"),false);
  assert.equal(await a.evaluate("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('iPhoneカレンダーに登録')"),true);
  assert.equal(await a.evaluate("[...document.querySelectorAll('#reservation-test .reservation-chosen button')].find(b=>b.textContent==='予約処理を終了').disabled"),false);
  assert.equal(await a.evaluate("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('ショートカット連携')"),false);
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test .reservation-chosen input[type=checkbox]').length"),0);
  const doneState=await a.evaluate("sessionStorage.getItem('nyanz-reservation-flow-v1-test')");
  await a.evaluate("[...document.querySelectorAll('#reservation-test .reservation-chosen button')].find(b=>b.textContent==='予約処理を終了').click();true");
  await a.ready("!!document.querySelector('#reservation-test .reservation-calendar')");
  assert.equal(await a.evaluate("window.registered===true"),false);
  await a.evaluate("(async()=>{sessionStorage.setItem('nyanz-reservation-flow-v1-test',"+JSON.stringify(doneState)+");const m=await import('/app/reservation-search.mjs');const root=document.createElement('section');root.id='reservation-test';document.getElementById('view').replaceChildren(root);m.mountReservationSearch(root,{actor:'test',cats:[{id:'m',name:'みゃー'},{id:'k',name:'こし'}],registrationStatus:f=>({ok:true,total:1,saved:window.registered?1:0}),registerAppointments:async (f,memo)=>{window.savedMemo=memo;window.registerCalls=(window.registerCalls||0)+1;await new Promise(r=>setTimeout(r,400));window.registered=true;return {ok:true,total:1,saved:1}}});return true})()");
  await a.evaluate("(()=>{const el=document.querySelector('#reservation-test [data-reservation-memo]');el.value='備考テスト';el.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  assert.equal(await a.evaluate("document.querySelector('#reservation-test pre').textContent.includes('備考テスト')"),true);
  await a.evaluate("[...document.querySelectorAll('#reservation-test .reservation-chosen button')].find(b=>b.textContent==='にゃんまねに通院予定を登録').click();true");
  await a.ready("!!document.querySelector('#reservation-test .reservation-chosen button[aria-busy=true] .nyanz-paws')");
  await a.ready("document.querySelector('#reservation-test .reservation-chosen').textContent.includes('にゃんまねに登録済み')");
  assert.equal(await a.evaluate("window.registerCalls"),1);
  assert.equal(await a.evaluate("window.savedMemo"),"備考テスト");
  assert.equal(await a.evaluate("document.querySelectorAll('#reservation-test .reservation-chosen input[type=checkbox]').length"),0);
  await a.evaluate("[...document.querySelectorAll('#reservation-test .reservation-chosen button')].find(b=>b.textContent==='予約処理を終了').click();true");
  await a.ready("!!document.querySelector('#reservation-test .reservation-calendar')");
  assert.equal(await a.evaluate("window.registerCalls"),1);
 });
 await test("手動予約の連携画面・2件の早い時刻を採用",async()=>{
  await a.evaluate("(async()=>{const m=await import('/app/reservation-post.mjs'),r=document.createElement('section');r.id='manual-post-test';document.getElementById('view').replaceChildren(r);const common={hospitalId:'h',hospital:'ALL動物病院 行徳',date:'2027-01-16',revision:1,doctor:'荻野先生',purpose:'定期受診'};m.mountManualPost(r,{actor:'test',selectedId:'later',rows:[{...common,id:'later',time:'17:30',cats:['こし'],memo:'手術前の検査'},{...common,id:'earlier',time:'17:00',cats:['みゃー']},{...common,id:'other',hospitalId:'other',time:'09:00',cats:['みゃー']}]});return true})()");
  await a.ready("document.querySelector('#manual-post-test').textContent.includes('17:30（早い方')");
  assert.equal(await a.evaluate("document.querySelectorAll('#manual-post-test fieldset input').length"),2);
  await a.click("#manual-post-test fieldset input:not(:disabled)");
  await a.ready("document.querySelector('#manual-post-test').textContent.includes('17:00（早い方')");
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test a[href^=\"https://line.me/\"]').textContent"),"LINE送信（文面付き）");
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test').textContent.includes('iPhoneカレンダーに登録')"),true);
  assert.equal(await a.evaluate("document.querySelectorAll('#manual-post-test .reservation-link-actions>*').length"),2);
  assert.equal(await a.evaluate("(()=>{const [a,b]=[...document.querySelector('#manual-post-test .reservation-link-actions').children].map(e=>e.getBoundingClientRect());return Math.abs(a.top-b.top)<1&&b.left>=a.right&&Math.abs(a.width-b.width)<1})()"),true);
  await a.resize(320);
  assert.equal(await a.evaluate("(()=>{const [a,b]=[...document.querySelector('#manual-post-test .reservation-link-actions').children].map(e=>e.getBoundingClientRect());return Math.abs(a.top-b.top)<1&&b.left>=a.right&&Math.abs(a.width-b.width)<1&&document.documentElement.scrollWidth<=innerWidth})()"),true);
  await a.resize(390);
  assert.equal(await a.evaluate("document.querySelectorAll('#manual-post-test .reservation-link-actions button').length"),1);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test .reservation-message-box pre').textContent===new URL(document.querySelector('#manual-post-test a[href^=\\\"https://line.me/\\\"]').href).searchParams.get('text')"),true);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test .reservation-message-copy button').textContent"),"文面コピー");
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test .reservation-message-copy button').getBoundingClientRect().height"),0);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test').textContent.includes('追加メッセージ欄は空欄のまま送信')"),true);
  assert.equal(await a.evaluate("document.querySelectorAll('#manual-post-test textarea').length"),0);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test pre').textContent.includes('手術前の検査')"),true);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test pre').textContent.includes('荻野先生')"),false);
  assert.equal(await a.evaluate("document.querySelector('#manual-post-test details').open"),false);
  assert.equal(await a.evaluate("document.querySelectorAll('#manual-post-test input[type=checkbox]').length"),2);
  // Copy is independent of LINE. Verify two rapid native click events permit
  // exactly one default navigation without opening a real external app.
  await a.evaluate("(()=>{window.copiedText=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copiedText=t}}});window.lineActivations=[];document.addEventListener('click',e=>{const link=e.target.closest('a[href^=\\\"https://line.me/\\\"]');if(link){window.lineActivations.push({blocked:e.defaultPrevented,url:link.href,target:link.target});e.preventDefault()}});return true})()");
  await a.click("#manual-post-test details summary");
  await a.ready("document.querySelector('#manual-post-test .reservation-message-copy button').getBoundingClientRect().height>0");
  await a.click("#manual-post-test .reservation-message-copy button");
  await a.ready("typeof window.copiedText==='string'");
  assert.equal(await a.evaluate("window.lineActivations.length"),0);
  assert.equal(await a.evaluate("window.copiedText===document.querySelector('#manual-post-test pre').textContent"),true);
  await a.evaluate("(()=>{const l=document.querySelector('#manual-post-test a[href^=\\\"https://line.me/\\\"]');for(let i=0;i<2;i++)l.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));return true})()");
  assert.deepEqual(await a.evaluate("window.lineActivations.map(x=>x.blocked)"),[false,true]);
  assert.equal(await a.evaluate("window.lineActivations[0].target"),"_self");
  assert.equal(await a.evaluate("new URL(window.lineActivations[0].url).searchParams.get('text')===window.copiedText"),true);
  await a.click("#manual-post-test [data-calendar-ics]");
  assert.equal(await a.evaluate("window.navs.at(-1).url.startsWith('blob:')"),true);
  assert.equal(await a.evaluate("window.navs.at(-1).download"),"nyanz-reservation.ics");
 });
 console.log("PASS: reservation UI browser tests");
}finally{for(const ws of sockets)ws.close();await stopChrome();await host.close()}
