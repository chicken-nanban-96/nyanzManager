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
 const ports=await startChrome();
 const debug="http://127.0.0.1:"+ports;
 const a=await tab(debug);
 await test("実Chrome・モバイル幅で接続起動",async()=>{await a.role("admin");assert.equal(await a.evaluate("document.querySelectorAll('.catcard').length"),3);assert.equal(await a.evaluate("document.documentElement.scrollWidth<=window.innerWidth"),true)});
 await test("処理中表示の認証・読込・保存・添付の切替",async()=>{
  const labels=await a.evaluate("(()=>{const b=document.body,el=document.getElementById('nyanz-activity'),keys=['appBusy','appPhase','authBusy','mediaBusy'],before=Object.fromEntries(keys.map(k=>[k,b.dataset[k]]));try{b.dataset.appBusy='true';const visible=()=>Array.from(el.querySelectorAll('.activity-copy>span')).filter(x=>getComputedStyle(x).display!=='none').map(x=>x.textContent).join('');b.dataset.appPhase='loading';const load=visible();b.dataset.appPhase='saving';const save=visible();b.dataset.authBusy='true';const auth=visible();b.dataset.mediaBusy='true';const media=visible();return [load,save,auth,media]}finally{for(const k of keys){if(before[k]===undefined)delete b.dataset[k];else b.dataset[k]=before[k]}}})()");
  assert.deepEqual(labels,["読み込み中","保存中","認証中","添付処理中"]);
 });
 await test("カレンダーの曜日・月送り・モバイル幅",async()=>{
  await a.click('[data-action="go"][data-value="calendar"]');
  await a.ready("!!document.querySelector('.calendar .day')");
  const before=await a.evaluate("document.querySelector('.calendar .day').dataset.value");
  assert.equal(await a.evaluate("document.querySelector('.weekday').textContent"),"日");
  assert.equal(await a.evaluate("document.querySelectorAll('.calendar .weekday.sunday,.calendar .weekday.saturday').length"),2);
  await a.click('.calendar-month-nav [data-value="1"]');
  assert.notEqual(await a.evaluate("document.querySelector('.calendar .day').dataset.value"),before);
  await a.click('.calendar-month-nav [data-value="-1"]');
  assert.equal(await a.evaluate("document.querySelector('.calendar .day').dataset.value"),before);
  assert.equal(await a.evaluate("document.querySelector('.calendar').scrollWidth<=document.querySelector('.calendar').clientWidth+1"),true);
  await a.click('#nav [data-value="home"]');
 });
 await test("猫プロフィールのお気に入りを登録・一覧に反映・解除",async()=>{
  const target=await a.evaluate("document.querySelector('.catcard').dataset.value");
  await a.click('.catcard[data-value="'+target+'"]');
  await a.ready("!!document.querySelector('.favorite-action')");
  await a.click('.favorite-action');await a.ready("document.querySelector('.favorite-action').getAttribute('aria-pressed')==='true'");
  await a.click('#nav [data-value=home]');await a.ready("!!document.querySelector('.catcard[data-value="+JSON.stringify(target)+"] .record-favorite-mark')");
  await a.click('.catcard[data-value="'+target+'"]');await a.click('.favorite-action');await a.ready("document.querySelector('.favorite-action').getAttribute('aria-pressed')==='false'");
  await a.click('#nav [data-value=home]');assert.equal(await a.evaluate("!!document.querySelector('.catcard[data-value="+JSON.stringify(target)+"] .record-favorite-mark')"),false);
 });
 await test("320px・390px・430pxで共通ヘッダーと主要画面の横幅確認",async()=>{
  const check=async()=>{const v=await a.evaluate("(()=>{const main=document.querySelector('main'),head=document.querySelector('#header'),nav=document.querySelector('#nav');return {width:innerWidth,main:main.scrollWidth,header:head.scrollWidth,headerWidth:head.clientWidth,nav:nav.scrollWidth,navWidth:nav.clientWidth}})()");assert.ok(v.main<=v.width+1&&v.header<=v.headerWidth+1&&v.nav<=v.navWidth+1,JSON.stringify(v));};
  for(const width of [320,390,430]){
   await a.resize(width);await a.click('#nav [data-value=home]');await check();
   await a.click('#nav [data-value=calendar]');await check();
   await a.click('#nav [data-value=menu]');await a.click('[data-action=go][data-value=membership]');await check();
   await a.click('#nav [data-value=add]');await a.click('[data-action=new][data-value=note]');await check();
   await a.click('[data-action=back]');
  }
  await a.resize(390);await a.click('#nav [data-value=home]');
 });
 const title="架空ブラウザ試験メモ",body="下書きから本文を復元";
 await test("共通添付の書類スキャンを必要時だけ開く・キャンセルで入力保持",async()=>{
  await a.click('[data-action="go"][data-value="add"]');await a.click('[data-action="new"][data-value="note"]');
  await a.set('#edit-form [name="title"]',"架空スキャン入力");
  await a.click('.attachment-source-trigger');
  assert.ok(await a.evaluate("(()=>{const f=document.querySelector('[data-source-choice=file]'),s=document.querySelector('[data-source-choice=scan]');const a=getComputedStyle(f),b=getComputedStyle(s);return !!s.querySelector('svg')&&['borderColor','borderWidth','borderRadius','backgroundColor','fontSize','fontWeight','minHeight','padding'].every(k=>a[k]===b[k])})()"));
  assert.equal(await a.evaluate("document.querySelectorAll('.attachment-source-options .attachment-source-icon svg').length"),4);
  await a.click('[data-action="scanDocument"]');
  await a.ready("!!document.querySelector('dialog.document-scan[open]')");
  assert.equal(await a.evaluate("document.querySelectorAll('.document-scan [data-scan-input]').length"),2);
  const scanPage=async()=>{
   await a.evaluate("(async()=>{const c=document.createElement('canvas');c.width=300;c.height=420;const x=c.getContext('2d');x.fillStyle='#333';x.fillRect(0,0,300,420);x.fillStyle='#fff';x.fillRect(20,20,260,380);x.fillStyle='#000';x.fillRect(50,70,100,10);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg'));const dt=new DataTransfer();dt.items.add(new File([blob],'fixture.jpg',{type:'image/jpeg'}));const input=document.querySelector('.document-scan [data-scan-input]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
   await a.ready("!document.querySelector('.document-scan [data-crop]').hidden&&!document.querySelector('.document-scan [data-scan=keep]').disabled");
   await a.click('.document-scan [data-scan=keep]');
   await a.ready("document.querySelector('.document-scan [data-crop]').hidden&&!document.querySelector('.document-scan [data-scan-input]').disabled");
  };
  await scanPage();await scanPage();
  assert.equal(await a.evaluate("document.querySelector('.document-scan [data-count]').textContent"),"2ページ");
  assert.equal(await a.evaluate("document.querySelector('.document-scan [data-scan=pdf]').disabled"),false);
  await a.click('.document-scan [data-scan=cancel]');await a.ready("!document.querySelector('.document-scan')&&!document.querySelector('#view').inert");
  assert.equal(await a.evaluate("document.querySelector('#edit-form [name=title]').value"),"架空スキャン入力");
  await a.click('#header [data-action=back]');await a.click('[data-trash-confirm]');await a.ready("!document.querySelector('#edit-form')");
 });
 await test("実DOMのメモ入力・下書きなし・明示保存",async()=>{await a.click('[data-action="go"][data-value="add"]');await a.click('[data-action="new"][data-value="note"]');await a.set('#edit-form [name="title"]',title);await a.set('[data-rich="body"] textarea',body);assert.equal(await a.evaluate("document.querySelectorAll('[data-action=persistDraft]').length"),0);assert.equal(await a.evaluate("document.querySelector('#nav').hidden"),false);await a.click('#edit-form button[type=submit]');await a.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes("+JSON.stringify(title)+")")});
 const b=await tab(debug);await b.role("member");
 const c=await tab(debug);await c.role("admin");
 const d=await tab(debug);
 await test("別利用者が共有メモを閲覧・JavaScript例外なし",async()=>{await d.role("member");await d.click('[data-action="go"][data-value="menu"]');await d.click('[data-action="go"][data-value="notes"]');await d.ready("document.querySelector('#view').textContent.includes("+JSON.stringify(title)+")");assert.deepEqual([...a.errors,...b.errors,...c.errors,...d.errors],[])});
 const migrationRaw="# 2026/12/22 架空移行\nブラウザから原文登録\n\n";
 await test("実ブラウザで架空Markdown読込・一括登録",async()=>{
  await c.click('[data-action="go"][data-value="menu"]');await c.click('[data-action="go"][data-value="migration"]');
  await c.evaluate("(()=>{const dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(migrationRaw)+"],'fixture.md',{type:'text/markdown'}));document.querySelector('#migration-file').files=dt.files;window.confirm=()=>true;return true})()");
  await c.click('[data-action="loadConnectedImport"]');await c.ready("!!document.querySelector('.migration-raw')&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("document.querySelector('.migration-raw').textContent"),migrationRaw);
  assert.equal(await c.evaluate("document.querySelectorAll('[data-action=reviewConnectedImport],[data-action=skipConnectedImport],[data-action=commitConnectedImport]').length"),0);
  await c.click('[data-action="commitAllConnectedImport"]');
  await c.ready("document.querySelector('#view').textContent.includes('登録した記録を開く')&&!document.querySelector('#view').inert");
 });
 await test("移行した原文を別利用者の実画面で閲覧",async()=>{
  const e=await tab(debug);await e.role("member");await e.click('[data-action="go"][data-value="menu"]');await e.click('[data-action="go"][data-value="notes"]');await e.ready("document.querySelector('#view').textContent.includes('ブラウザから原文登録')");assert.deepEqual([...a.errors,...b.errors,...c.errors,...d.errors,...e.errors],[]);
 });
 await test("実Chromeで複数ファイル一括移行と容量確認",async()=>{
  await c.ready("!!document.querySelector('#migration-file')&&document.querySelector('#migration-file').multiple");
  await c.evaluate("(()=>{const dt=new DataTransfer();dt.items.add(new File(['架空の複数試験A'],'batch-a.md'));dt.items.add(new File(['架空の複数試験B'],'batch-b.md'));document.querySelector('#migration-file').files=dt.files;return true})()");
  await c.click('[data-action="loadConnectedImport"]');await c.ready("document.querySelector('#view').textContent.includes('0 / 2 完了')&&!document.querySelector('#view').inert");
  await c.click('[data-action="checkStorage"]');await c.ready("document.querySelector('#view').textContent.includes('保存済み原本')&&!document.querySelector('#view').inert");
  await c.click('[data-action="commitAllConnectedImport"]');await c.ready("document.querySelector('#view').textContent.includes('2 / 2 完了')&&!document.querySelector('#view').inert");
  await c.click('[data-action="go"][data-value="menu"]');await c.click('[data-action="go"][data-value="notes"]');await c.ready("document.querySelector('#view').textContent.includes('架空の複数試験A')&&document.querySelector('#view').textContent.includes('架空の複数試験B')");
  assert.deepEqual(c.errors,[]);
 });
 await test("一覧のスクロール位置をアプリ戻る・ブラウザ履歴戻るで復元しヘッダーから先頭へ",async()=>{
  await c.resize(390,320);
  const before=await c.evaluate("(()=>{const m=document.querySelector('main');m.scrollTop=Math.min(160,m.scrollHeight-m.clientHeight);return m.scrollTop})()");
  assert.ok(before>0);
  const item=await c.evaluate("(()=>{const m=document.querySelector('main'),rows=[...document.querySelectorAll('#view button[data-action=detail]')];return (rows.find(e=>e.getBoundingClientRect().bottom>m.getBoundingClientRect().top&&e.getBoundingClientRect().top<m.getBoundingClientRect().bottom)||rows[0]).dataset.value})()");
  const selector='#view button[data-action=detail][data-value="'+item+'"]',depth=await c.evaluate("history.state.depth");
  await c.click(selector);await c.ready("history.state.depth==="+(depth+1)+"&&history.state.state.route==='detail'&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("document.querySelector('main').scrollTop"),0);
  await c.click('#header [data-action=back]');await c.ready("history.state.depth==="+depth+"&&history.state.state.route==='notes'&&!document.querySelector('#view').inert");
  assert.ok(Math.abs(await c.evaluate("document.querySelector('main').scrollTop")-before)<=2);
  await c.click(selector);await c.ready("history.state.depth==="+(depth+1)+"&&history.state.state.route==='detail'&&!document.querySelector('#view').inert");
  await c.evaluate("history.back();true");await c.ready("history.state.depth==="+depth+"&&history.state.state.route==='notes'&&!document.querySelector('#view').inert");
  assert.ok(Math.abs(await c.evaluate("document.querySelector('main').scrollTop")-before)<=2);
  await c.click('#header [data-action=scrollTop]');await c.ready("document.querySelector('main').scrollTop===0");
  await c.resize(390);assert.deepEqual(c.errors,[]);
 });
 await test("変更ありの戻るは確認・拒否時保持・承認時破棄",async()=>{
  await c.click('[data-action="go"][data-value="add"]');await c.click('[data-action="new"][data-value="note"]');
  await c.set('#edit-form [name="title"]',"架空破棄試験");await c.set('[data-rich="body"] textarea',"未保存の入力");
  await c.click('[data-action="back"]');await c.click('[data-trash-cancel]');await c.ready("!!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("document.querySelector('#edit-form [name=title]').value"),"架空破棄試験");
  await c.click('[data-action="back"]');await c.click('[data-trash-confirm]');await c.ready("!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");
  await c.click('[data-action="new"][data-value="note"]');await c.click('[data-action="back"]');await c.ready("!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");
 });
 await test("ブラウザの戻るで入力破棄を選べる・キャンセル後の履歴を保持",async()=>{
  await c.click('[data-action="new"][data-value="note"]');await c.set('#edit-form [name="title"]',"架空スワイプ入力");await c.set('[data-rich=body] textarea',"途中の本文");
  const depth=await c.evaluate("history.state.depth");
  await c.evaluate("history.back();true");await c.ready("!!document.querySelector('dialog.trash-confirm[open]')");
  await c.click('[data-trash-cancel]');await c.ready("history.state.depth==="+depth+"&&!document.querySelector('dialog.trash-confirm[open]')");
  assert.equal(await c.evaluate("document.querySelector('[data-rich=body] textarea').value"),"途中の本文");
  await c.evaluate("history.back();true");await c.ready("!!document.querySelector('dialog.trash-confirm[open]')");await c.click('[data-trash-confirm]');
  await c.ready("!document.querySelector('#edit-form')&&history.state.depth==="+(depth-1));
  await c.click('[data-action="new"][data-value="note"]');await c.ready("!!document.querySelector('#edit-form')");assert.equal(await c.evaluate("document.querySelector('[data-rich=body] textarea').value"),"");
  await c.click('[data-action="back"]');await c.ready("!document.querySelector('#edit-form')");
  assert.deepEqual(c.errors,[]);
 });
 await test("新規気になることにタグを簡易追加・入力を維持し同時保存",async()=>{
  await c.click('[data-action="go"][data-value="add"]');await c.click('[data-action="new"][data-value="concern"]');
  await c.set('#edit-form [name="title"]',"架空タグ同時登録");await c.set('[data-rich="body"] textarea',"タグ追加前の入力");await c.click('#edit-form input[name=cats]');
  await c.set('[data-quick-tag-name]',"架空簡易タグ");await c.click('[data-action="quickTag"]');await c.ready("!!document.querySelector('input[name=initialTagIds]:checked')&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("document.querySelector('#edit-form [name=title]').value"),"架空タグ同時登録");assert.equal(await c.evaluate("document.querySelector('[data-rich=body] textarea').value"),"タグ追加前の入力");
  await c.click('#edit-form button[type=submit]');await c.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('#架空簡易タグ')");
 });
 await test("実Chromeで猫別4択トグルの排他選択・解除・保存・編集",async()=>{
  await c.click('[data-action="go"][data-value="add"]');await c.click('[data-action="new"][data-value="visit"]');
  const ids=await c.evaluate("Array.from(document.querySelectorAll('#edit-form input[name=cats]')).slice(0,2).map(e=>e.value)");assert.equal(ids.length,2);
  for(const id of ids)await c.click('#edit-form input[name=cats][value="'+id+'"]');
  const toggle=(id,value)=>c.click('input[name="regular-'+id+'"][value="'+value+'"]+span');
  const chosen=id=>c.evaluate("Array.from(document.querySelectorAll("+JSON.stringify('input[name="regular-'+id+'"]:checked')+")).map(e=>e.value)");
  // Keep native cat checkboxes square and compact; optional radio-like
  // regular checkboxes remain visually represented by the circular marker.
  assert.equal(await c.evaluate("(()=>{const x=document.querySelector('#edit-form input[name=cats]'),s=getComputedStyle(x),r=document.querySelector('.regular-options .selection-radio');return parseFloat(s.width)===20&&parseFloat(s.height)===20&&parseFloat(s.borderTopLeftRadius)<5&&getComputedStyle(r).borderTopLeftRadius==='50%'})()"),true);
  assert.equal(await c.evaluate("(()=>{const e=document.createElement('input');e.type='radio';e.checked=true;document.querySelector('#edit-form').append(e);const s=getComputedStyle(e),ok=parseFloat(s.width)===20&&parseFloat(s.height)===20&&s.borderTopLeftRadius==='50%'&&s.backgroundImage.includes('radial-gradient');e.remove();return ok})()"),true);
  await toggle(ids[0],"爪切り");await toggle(ids[1],"歯磨き");await toggle(ids[0],"耳掃除");
  assert.deepEqual(await chosen(ids[0]),["耳掃除"]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);
  await toggle(ids[0],"耳掃除");assert.deepEqual(await chosen(ids[0]),[]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);
  await toggle(ids[0],"肛門腺絞り");assert.equal(await c.evaluate("Array.from(document.querySelectorAll('.regular-options')).every(g=>g.scrollWidth<=g.clientWidth+1&&new Set(Array.from(g.children).map(e=>e.offsetTop)).size===1)"),true);
  await c.click('input[name="solensia-'+ids[0]+'"]+span');
  assert.equal(await c.evaluate("document.querySelectorAll('input[name^=solensia-]:checked').length"),1);
  await c.set('[data-rich="common"] textarea',"共通メモの確認");
  await c.click('#edit-form button[type=submit]');await c.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('レギュラー：肛門腺絞り')&&document.querySelector('#view').textContent.includes('レギュラー：歯磨き')");
  assert.equal(await c.evaluate("document.querySelectorAll('.solensia-status').length"),1);
  const visitTarget=await c.evaluate("document.querySelector('#view [data-action=edit]').dataset.value");

  assert.equal(await c.evaluate("document.querySelectorAll('.visit-memo-block').length===3&&!!document.querySelector('.visit-memo-block.visit-common')"),true);
  await c.click('[data-action="favorite"]');await c.ready("document.querySelector('#view [data-action=favorite]')?.textContent.includes('★')");
  assert.equal(await c.evaluate("document.querySelector(\x27#view [data-action=favorite]\x27).getAttribute(\x27aria-pressed\x27)"),"true");
  await c.click('[data-action="go"][data-value="menu"]');await c.click('[data-action="go"][data-value="visits"]');await c.ready("!!document.querySelector('.record-favorite-mark')");
  await c.click('[data-action="solensiaFilter"]');
  await c.ready("document.querySelector('[data-action=solensiaFilter]').getAttribute('aria-pressed')==='true'");
  await c.click('[data-action="detail"][data-value="'+visitTarget+'"]:has(.record-favorite-mark)');
  await c.ready("!!document.querySelector('#view [data-action=edit]')");

  await c.click('[data-action="edit"]');await c.ready("!!document.querySelector('#edit-form')");assert.deepEqual(await chosen(ids[0]),["肛門腺絞り"]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);assert.equal(await c.evaluate("!!document.querySelector(\x27[data-rich=common].visit-common-editor\x27)"),true);assert.equal(await c.evaluate("document.querySelectorAll(\x27input[name^=solensia-]:checked\x27).length"),1);assert.deepEqual(c.errors,[]);
 });

 await test("猫別の複数PDF添付・保存・別端末で読み戻し・再編集",async()=>{
  const g=await tab(debug);await g.role("admin");
  await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="visit"]');
  const id=await g.evaluate("document.querySelector('#edit-form input[name=cats]').value");
  await g.click('#edit-form input[name=cats][value="'+id+'"]');
  const field='[data-rich="body-'+id+'"]';
  await g.set(field+' textarea',"添付付き診察回帰試験\n二行目");
  await g.evaluate("(()=>{const e=document.querySelector("+JSON.stringify(field+' input[type=file]')+");const dt=new DataTransfer();for(const n of ['test-visit-a.pdf','test-visit-b.pdf'])dt.items.add(new File(['%PDF-1.4\\n% fixture only\\n%%EOF'],n,{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.ready("document.querySelectorAll("+JSON.stringify(field+" .plain-file") +").length===2&&!document.querySelector("+JSON.stringify(field+' input[type=file]')+").disabled");
  await g.click(field+' .attachment-source-trigger');
  assert.equal(await g.evaluate("document.querySelector("+JSON.stringify(field+' .attachment-source-menu')+").open"),true);
  assert.deepEqual(await g.evaluate("Array.from(document.querySelectorAll("+JSON.stringify(field+' .attachment-source-options input[type=file]')+")).map(e=>[e.dataset.mediaSource,e.multiple])"),[["file",true],["photo",false],["video",false]]);
  assert.equal(await g.evaluate("getComputedStyle(document.querySelector("+JSON.stringify(field+' [data-source-choice=file]')+")).gridColumn"),"1 / -1");
  for(const [source,filename,mime,bytes] of [["photo","capture-photo.jpg","image/jpeg",[255,216,255,0,255,217]],["video","capture-video.mp4","video/mp4",[0,0,0,20,102,116,121,112,105,115,111,109,0,0,0,0,105,115,111,109]]]){
   const selector=field+' [data-media-source="'+source+'"]';
   const attrs=await g.evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");return [e.getAttribute('capture'),e.accept,e.multiple]})()");
   assert.deepEqual(attrs,["environment",source==="photo"?"image/*":"video/*",false]);
   await g.evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+"),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from("+JSON.stringify(bytes)+")],"+JSON.stringify(filename)+",{type:"+JSON.stringify(mime)+"}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
   await g.ready("document.querySelectorAll("+JSON.stringify(field+" .plain-file") +").length==="+(source==="photo"?3:4)+"&&!document.querySelector("+JSON.stringify(selector)+").disabled");
  }
  await g.click('#edit-form button[type=submit]');
  await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('capture-photo.jpg')&&document.querySelector('#view').textContent.includes('capture-video.mp4')&&document.querySelector('#view').textContent.includes('test-visit-a.pdf')&&document.querySelector('#view').textContent.includes('test-visit-b.pdf')");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value");
  const h=await tab(debug);await h.role("member");
  await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="visits"]');
  await h.click('[data-action="detail"][data-value="'+target+'"]');
  await h.ready("document.querySelector('#view').textContent.includes('添付付き診察回帰試験')");
  const media=await h.evaluate("Array.from(document.querySelectorAll('[data-action=mediaOpen]')).map(x=>x.dataset.value)");
  assert.equal(media.length,4);await h.click('[data-action="mediaOpen"][data-value="'+media[0]+'"]');
  await h.ready("document.querySelector('#media-dialog').open&&document.querySelector('#media-dialog').textContent.includes('PDFを開く')");await h.click('[data-action="mediaClose"]');
  await h.click('[data-action="edit"]');await h.ready("!!document.querySelector('#edit-form')");
  assert.equal(await h.evaluate("document.querySelector("+JSON.stringify(field+' textarea')+").value"),"添付付き診察回帰試験\n二行目");
  assert.equal(await h.evaluate("document.querySelectorAll("+JSON.stringify(field+" .plain-file") +").length"),4);
  await h.set(field+' textarea',"添付付き診察回帰試験・編集後\n二行目");await h.click('#edit-form button[type=submit]');
  await h.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('添付付き診察回帰試験・編集後')&&document.querySelector('#view').textContent.includes('test-visit-b.pdf')");
  assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("ごみ箱の全選択・解除・複数復元・別利用者から確認",async()=>{
  const g=await tab(debug);await g.role("admin");await g.evaluate("window.confirm=()=>true");
  const targets=[];
  for(const title of ["架空一括復元A","架空一括復元B"]){
   await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="note"]');
   await g.set('#edit-form [name="title"]',title);await g.set('[data-rich="body"] textarea',"復元対象");
   await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes("+JSON.stringify(title)+")");
   targets.push(await g.evaluate("document.querySelector('[data-action=trashRecord]').dataset.value"));
   await g.click('[data-action="trashRecord"]');await g.click('[data-trash-confirm]');await g.ready("document.querySelector('#view').textContent.includes('削除済みの記録')&&!document.querySelector('#view').inert");
  }
  await g.click('[data-action="trashSelectAll"]');
  assert.equal(await g.evaluate("document.querySelectorAll('input[name=trashSelection]:checked').length"),2);
  await g.click('[data-action="trashSelectNone"]');
  assert.equal(await g.evaluate("document.querySelectorAll('input[name=trashSelection]:checked').length"),0);
  assert.equal(await g.evaluate("document.querySelector('[data-action=trashRestoreSelected]').disabled"),true);
  for(const target of targets)await g.click('input[name=trashSelection][value="'+target+'"]');
  await g.click('[data-action="trashRestoreSelected"]');await g.click('[data-trash-confirm]');
  await g.ready("document.querySelector('#notice').textContent.includes('2 / 2件を復元しました')&&document.querySelector('#view').textContent.includes('ごみ箱は空です')");
  const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="notes"]');
  await h.ready("document.querySelector('#view').textContent.includes('架空一括復元A')&&document.querySelector('#view').textContent.includes('架空一括復元B')");assert.deepEqual([...g.errors,...h.errors],[]);
 });

 await test("気になることを連続でごみ箱へ移動・完全削除・病院の画面アイコン",async()=>{
  const g=await tab(debug);await g.role("admin");await g.evaluate("window.confirm=()=>true");
  const targets=[];
  for(const title of ["架空ごみ箱連続A","架空ごみ箱連続B"]){
   await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="concern"]');
   await g.set('#edit-form [name=title]',title);await g.click('#edit-form input[name=cats]');await g.set('[data-rich=body] textarea',"削除回帰");
   await g.click('#edit-form button[type=submit]');await g.ready("!!document.querySelector('[data-action=trashRecord]')&&!document.querySelector('#view').inert");
   const key=await g.evaluate("document.querySelector('[data-action=trashRecord]').dataset.value");targets.push(key);
   await g.click('[data-action=trashRecord]');await g.click('[data-trash-confirm]');await g.ready("!!document.querySelector("+JSON.stringify('input[name=trashSelection][value="'+key+'"]')+")&&!document.querySelector('#view').inert");
  }
  for(const key of targets){await g.click('[data-action=trashPurgeOne][data-value="'+key+'"]');await g.click('[data-trash-confirm]');await g.ready("!document.querySelector("+JSON.stringify('input[name=trashSelection][value="'+key+'"]')+")&&!document.querySelector('#view').inert");}
  await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="hospitals"]');await g.click('[data-action="detail"]');
  await g.ready("!!document.querySelector('h1[data-feature-icon=hospitals]')");await g.click('[data-action=edit]');await g.ready("!!document.querySelector('#edit-form')&&!!document.querySelector('h1[data-feature-icon=hospitals]')");assert.deepEqual(g.errors,[]);
 });
 await test("病院資料を添付して保存・別利用者で確認・再編集",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="hospital"]');
  await g.set('#edit-form [name="name"]',"架空病院添付回帰");await g.set('[data-rich="memo"] textarea',"受付の資料");
  await g.evaluate("(()=>{const e=document.querySelector('[data-rich=memo] input[type=file]');const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4\\n% synthetic\\n%%EOF'],'hospital-fixture.pdf',{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.ready("document.querySelectorAll('[data-rich=memo] .plain-file').length===1&&!document.querySelector('[data-rich=memo] input[type=file]').disabled");
  await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('hospital-fixture.pdf')");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value");const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="hospitals"]');await h.click('[data-action="detail"][data-value="'+target+'"]');
  await h.ready("document.querySelector('#view').textContent.includes('受付の資料')&&document.querySelector('#view').textContent.includes('hospital-fixture.pdf')");
  await h.click('[data-action="edit"]');await h.ready("!!document.querySelector('[data-rich=memo] .plain-file')");await h.set('[data-rich="memo"] textarea',"受付の資料・追記");await h.click('#edit-form button[type=submit]');await h.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('受付の資料・追記')&&document.querySelector('#view').textContent.includes('hospital-fixture.pdf')");assert.deepEqual([...g.errors,...h.errors],[]);
 });

 await test("表示テーマの保存前プレビューと利用者別保存",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="settings"]');
  const previous=await g.evaluate("document.body.dataset.palette");await g.set('#settings-form [name=appearanceTheme]',"simple");
  await g.evaluate("document.querySelector('#settings-form [name=appearanceTheme]').dispatchEvent(new Event('change',{bubbles:true}))");
  await g.ready("document.querySelector('#appearance-preview').dataset.palette==='simple'");assert.equal(await g.evaluate("document.body.dataset.palette"),previous);
  await g.click('#settings-form button[type=submit]');await g.ready("document.body.dataset.palette==='simple'&&document.querySelector('#notice').textContent.includes('個人設定を更新しました')");
  const h=await tab(debug);await h.role("member");assert.notEqual(await h.evaluate("document.body.dataset.palette"),"simple");assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("お薬の簡易本文・PDF添付・別利用者の再編集",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="medicine"]');
  await g.click('[data-action="new"][data-value="medicine"]');await g.set('#edit-form [name=name]',"架空薬・添付試験");await g.set('[data-rich=body] textarea',"架空説明");
  await g.evaluate("(()=>{const e=document.querySelector('[data-rich=body] input[type=file]');const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4\\n% synthetic\\n%%EOF'],'medicine-fixture.pdf',{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.ready("!!document.querySelector('[data-rich=body] .rich-file')&&!document.querySelector('[data-rich=body] input[type=file]').disabled");await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('medicine-fixture.pdf')");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value"),h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="attachments"]');await h.ready("document.querySelector('#view').textContent.includes('medicine-fixture.pdf')");await h.click('[data-action="detail"][data-value="'+target+'"]');await h.click('[data-action=edit]');assert.equal(await h.evaluate("document.querySelector('[data-rich=body] .plain-memo').value"),"架空説明");assert.equal(await h.evaluate("document.querySelectorAll('[data-rich=body] .rich-file').length"),1);assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("自由メモの単一本文・撮影選択・共有再編集",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="note"]');await g.set('#edit-form [name=title]',"架空簡易メモ");
  assert.equal(await g.evaluate("document.querySelectorAll('[data-rich=body] textarea').length"),1);assert.equal(await g.evaluate("document.querySelectorAll('[data-rich=body] [data-paragraph-kind]').length"),0);
  assert.equal(await g.evaluate("document.querySelectorAll('[data-rich=body] input[capture=environment]').length"),2);
  await g.set('[data-rich=body] textarea',"第一行\n第二行");await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('第二行')");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value"),h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="notes"]');await h.click('[data-action="detail"][data-value="'+target+'"]');await h.click('[data-action=edit]');assert.equal(await h.evaluate("document.querySelector('[data-rich=body] .plain-memo').value"),"第一行\n第二行");assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("予約目的の簡易追加とプロフィール写真の選択",async()=>{
  const g=await tab(debug);await g.role("admin");
  await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="appointment"]');
  await g.set('[data-quick-purpose-name]',"架空予約目的");await g.click('[data-action=quickPurpose]');await g.ready("!!document.querySelector('input[name=purposes]:checked')&&!document.querySelector('#view').inert");
  assert.ok((await g.evaluate("document.querySelector('[data-purpose-rows]').textContent")).includes("架空予約目的"));
  await g.evaluate("window.confirm=()=>true");await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="settings"]');
  await g.evaluate("(()=>{const i=document.querySelector('[data-avatar-source]'),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from([255,216,255,0,255,217])],'avatar-fixture.jpg',{type:'image/jpeg'}));i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.ready("document.querySelector('[name=avatarKind]').value==='photo'&&document.querySelector('[data-avatar-selection]').textContent.includes('avatar-fixture.jpg')");
  assert.deepEqual(g.errors,[]);
 });
 await test("利用者プロフィールの保存と個人設定の分離",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="settings"]');
  await g.set('#user-profile-form [name=displayName]',"架空の別名");await g.set('#user-profile-form [name=avatarKind]',"emoji");await g.set('#user-profile-form [name=avatarEmoji]',"🐾");await g.click('#user-profile-form button[type=submit]');
  await g.ready("document.querySelector('#notice').textContent.includes('プロフィールを保存しました')");await g.click('[data-action="go"][data-value="menu"]');await g.ready("document.querySelector('.user-profile-preview').textContent.includes('架空の別名')");
  const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="settings"]');assert.notEqual(await h.evaluate("document.querySelector('#user-profile-form [name=displayName]').value"),"架空の別名");assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("競合した入力を比較・明示採用し履歴を保持",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="note"]');await g.set('#edit-form [name=title]',"架空競合確認");await g.set('[data-rich="body"] textarea',"最初の本文");await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('架空競合確認')");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value");const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="notes"]');await h.click('[data-action="detail"][data-value="'+target+'"]');await h.click('[data-action="edit"]');await h.set('[data-rich="body"] textarea',"共有者の入力");
  await g.click('[data-action="edit"]');await g.set('[data-rich="body"] textarea',"管理者の更新");await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('管理者の更新')");
  await h.click('#edit-form button[type=submit]');await h.ready("document.querySelector('#form-error')?.textContent.includes('CONFLICT')&&!document.querySelector('#view').inert");await h.evaluate("window.confirm=()=>true");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="conflicts"]');await h.click('[data-action="loadConflicts"]');await h.click('[data-action="showConflict"]');
  await h.ready("document.querySelector('#view').textContent.includes('管理者の更新')&&document.querySelector('textarea[aria-label=保存できなかった入力]').value.includes('共有者の入力')");await h.click('[data-action="adoptConflict"][data-value="mine"]');await h.ready("document.querySelector('#notice').textContent.includes('自分の入力を採用しました')&&document.querySelector('#view').textContent.includes('共有者の入力')");
  await h.click('[data-action="openHistory"]');await h.ready("document.querySelector('#view').textContent.includes('管理者の更新')");assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("担当医一括変更の実画面・対象限定・本文と履歴保持",async()=>{
  const post=async(path,payload)=>{const z=await fetch(host.origin+path,{method:"POST",headers:{Origin:host.origin,"Content-Type":"application/json"},body:JSON.stringify(payload)});assert.equal(z.status,200);return z.json()};
  const session=await post("/fixture/session",{role:"admin"});assert.ok(session.ok);
  let n=0;const api=async(action,payload={})=>{const z=await post("/fixture/command",{apiVersion:1,requestId:"doctor-browser-req-"+ ++n,auth:session.token,action,payload});assert.ok(z.ok,z.code);return z.data};
  const create=async(type,fields)=>(await api("record.create",{operationId:"doctor-browser-op-"+ ++n,type,fields})).id;
  const h=await create("hospital",{name:"ALL動物病院 行徳",isPrimary:true,primaryDoctorName:"荻野先生",memo:"架空病院"});
  const fields={date:"2026-12-25",hospitalId:h,doctorKind:"other",doctorName:"",cats:[{catId:"cat-a",weightGrams:4500,regularCheck:"爪切り",body:"架空猫別本文\n【ソレンシア実施】"}],commonBody:"架空共通本文"};
  const ids=[await create("visit",fields),await create("visit",{...fields,doctorName:"架空の別医師"}),await create("visit",{...fields,doctorKind:"none"})];
  const get=id=>api("record.get",{target:{type:"visit",id}});
  const before=await get(ids[0]),untouched=await get(ids[1]),unspecified=await get(ids[2]);assert.equal(unspecified.item.doctor,null);
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="menu"]');
  assert.equal(await g.evaluate("document.querySelector('[data-value=doctorBatch]').parentElement.classList.contains('shortcuts')"),true);
  await g.click('[data-action="go"][data-value="doctorBatch"]');
  await g.ready("document.querySelector('#view').textContent.includes('変更対象：診察記録 2 件')");
  assert.equal(await g.evaluate("document.querySelector('.doctor-batch-review').textContent.includes('行徳・その他の先生・名前なし（変更対象）：1 件')"),true);
  assert.equal(await g.evaluate("document.querySelector('.doctor-batch-review').textContent.includes('行徳・その他（名前あり等）：1 件')"),true);
  assert.equal(await g.evaluate("document.querySelector('.doctor-batch-review').textContent.includes('行徳・担当医未指定（変更対象）：1 件')"),true);
  await g.click('[data-action="doctorBatchApply"]');await g.click('[data-trash-confirm]');
  await g.ready("document.querySelector('#notice').textContent.includes('変更確認済み 2 / 2 件')&&!document.querySelector('#view').inert");
  const after=await get(ids[0]);assert.equal(after.item.doctor.kind,"primary");assert.equal(after.item.doctor.nameSnapshot,"荻野先生");
  assert.deepEqual(after.item.cats,before.item.cats);assert.deepEqual(after.item.commonBody,before.item.commonBody);assert.deepEqual(after.item.commonAttachments,before.item.commonAttachments);
  assert.deepEqual((await get(ids[1])).item,untouched.item);
  const formerlyUnspecified=(await get(ids[2])).item;assert.equal(formerlyUnspecified.doctor.kind,"primary");assert.equal(formerlyUnspecified.doctor.nameSnapshot,"荻野先生");assert.deepEqual(formerlyUnspecified.cats,unspecified.item.cats);assert.deepEqual(formerlyUnspecified.commonBody,unspecified.item.commonBody);assert.deepEqual(formerlyUnspecified.commonAttachments,unspecified.item.commonAttachments);
  const history=await api("record.historyPage",{target:{type:"visit",id:ids[0]},offset:0,limit:10,generation:null});assert.equal(history.total,1);
  await g.click('[data-action="go"][data-value="menu"]');assert.equal(await g.evaluate("!!document.querySelector('[data-value=doctorBatch]')"),false);
  assert.deepEqual(g.errors,[]);
 });
 await test("会員特典の利用登録・訂正・取消・復元を実画面で照合",async()=>{
  const g=await tab(debug);await g.role("admin");
  await g.click('#nav [data-value=menu]');await g.click('[data-action=go][data-value=membership]');
  const membership=await g.evaluate("document.querySelector('[data-action=detail][data-value^=membership]').dataset.value");
  await g.click('[data-action=detail][data-value="'+membership+'"]');
  const first=await g.evaluate("(()=>{const x=document.querySelector('.benefit-status');return {id:x.dataset.benefitId,remaining:Number(x.dataset.remaining)}})()");
  assert.ok(first.remaining>0);
  const balance=()=>g.evaluate("Number(document.querySelector('.benefit-status[data-benefit-id="+JSON.stringify(first.id)+"]').dataset.remaining)");
  await g.click('[data-action=medicalEdit][data-value^=benefit]');await g.set('[name=usedDate]',"2026-12-20");await g.click('[name=benefitIds][value="'+first.id+'"]');await g.set('[name=benefitMemo]',"架空利用メモ");
  await g.click('#edit-form button[type=submit]');await g.ready("!!document.querySelector('.benefit-status')&&!document.querySelector('#view').inert");
  assert.equal(await balance(),first.remaining-1);
  const usage=await g.evaluate("document.querySelector('.benefit-status[data-benefit-id="+JSON.stringify(first.id)+"] [data-action=detail][data-value^=benefitUse]').dataset.value");
  await g.click('[data-action=detail][data-value="'+usage+'"]');await g.ready("!!document.querySelector('.benefit-use-info')");
  await g.click('[data-action=edit]');await g.set('[name=usedDate]',"2026-12-21");await g.set('[name=benefitMemo]',"訂正済みの利用メモ");await g.click('#edit-form button[type=submit]');
  await g.ready("document.querySelector('.benefit-use-info')?.textContent.includes('利用日')&&document.querySelector('#view').textContent.includes('訂正済みの利用メモ')");
  await g.click('[data-action=detail][data-value="'+membership+'"]');assert.equal(await balance(),first.remaining-1);
  await g.click('[data-action=detail][data-value="'+usage+'"]');await g.click('[data-action=trashRecord]');await g.click('[data-trash-confirm]');
  await g.ready("!!document.querySelector('input[name=trashSelection][value="+JSON.stringify(usage)+"]')&&!document.querySelector('#view').inert");
  await g.click('#nav [data-value=menu]');await g.click('[data-action=go][data-value=membership]');await g.click('[data-action=detail][data-value="'+membership+'"]');assert.equal(await balance(),first.remaining);
  await g.click('#nav [data-value=menu]');await g.click('[data-action=go][data-value=trash]');await g.click('[data-action=restoreTrash][data-value="'+usage+'"]');await g.click('[data-trash-confirm]');
  await g.ready("!document.querySelector('input[name=trashSelection][value="+JSON.stringify(usage)+"]')&&!document.querySelector('#view').inert");
  await g.click('#nav [data-value=menu]');await g.click('[data-action=go][data-value=membership]');await g.click('[data-action=detail][data-value="'+membership+'"]');assert.equal(await balance(),first.remaining-1);
  assert.deepEqual(g.errors,[]);
 });
 console.table(rows);console.log("Connected browser checks: "+rows.length+" checks passed");
}catch(e){console.error(e.message);process.exitCode=1}
finally{for(const s of sockets)s.close();await stopChrome();await host.close()}
