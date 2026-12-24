// Real Chrome DOM with loopback synthetic data only; no npm dependencies.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {startConnectedHost} from "./local-connected-host.mjs";
const host=await startConnectedHost();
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
 return {evaluate,ready,click,set,role,errors};
}
const test=async(name,fn)=>{await fn();rows.push({name,ok:true});console.log("PASS "+name)};
try{
 const ports=await startChrome();
 const debug="http://127.0.0.1:"+ports;
 const a=await tab(debug);
 await test("実Chrome・モバイル幅で接続起動",async()=>{await a.role("admin");assert.equal(await a.evaluate("document.querySelectorAll('.catcard').length"),3);assert.equal(await a.evaluate("document.documentElement.scrollWidth<=window.innerWidth"),true)});
 const title="架空ブラウザ試験メモ",body="下書きから本文を復元";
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
 await test("変更ありの戻るは確認・拒否時保持・承認時破棄",async()=>{
  await c.click('[data-action="go"][data-value="add"]');await c.click('[data-action="new"][data-value="note"]');
  await c.set('#edit-form [name="title"]',"架空破棄試験");await c.set('[data-rich="body"] textarea',"未保存の入力");
  await c.evaluate("window.__confirmCount=0;window.confirm=()=>{window.__confirmCount++;return false}");
  await c.click('[data-action="back"]');await c.ready("!!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("document.querySelector('#edit-form [name=title]').value"),"架空破棄試験");
  assert.equal(await c.evaluate("window.__confirmCount"),1);
  await c.evaluate("window.confirm=()=>{window.__confirmCount++;return true}");
  await c.click('[data-action="back"]');await c.ready("!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");
  assert.equal(await c.evaluate("window.__confirmCount"),2);
  await c.click('[data-action="new"][data-value="note"]');await c.click('[data-action="back"]');await c.ready("!document.querySelector('#edit-form')&&!document.querySelector('#view').inert");assert.equal(await c.evaluate("window.__confirmCount"),2);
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
  await toggle(ids[0],"爪切り");await toggle(ids[1],"歯磨き");await toggle(ids[0],"耳掃除");
  assert.deepEqual(await chosen(ids[0]),["耳掃除"]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);
  await toggle(ids[0],"耳掃除");assert.deepEqual(await chosen(ids[0]),[]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);
  await toggle(ids[0],"肛門腺絞り");assert.equal(await c.evaluate("Array.from(document.querySelectorAll('.regular-options')).every(g=>g.scrollWidth<=g.clientWidth+1&&new Set(Array.from(g.children).map(e=>e.offsetTop)).size===1)"),true);
  await c.click('#edit-form button[type=submit]');await c.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('レギュラー：肛門腺絞り')&&document.querySelector('#view').textContent.includes('レギュラー：歯磨き')");
  await c.click('[data-action="edit"]');await c.ready("!!document.querySelector('#edit-form')");assert.deepEqual(await chosen(ids[0]),["肛門腺絞り"]);assert.deepEqual(await chosen(ids[1]),["歯磨き"]);assert.deepEqual(c.errors,[]);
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
   await g.click('[data-action="trashRecord"]');await g.ready("document.querySelector('#view').textContent.includes('削除済みの記録')&&!document.querySelector('#view').inert");
  }
  await g.click('[data-action="trashSelectAll"]');
  assert.equal(await g.evaluate("document.querySelectorAll('input[name=trashSelection]:checked').length"),2);
  await g.click('[data-action="trashSelectNone"]');
  assert.equal(await g.evaluate("document.querySelectorAll('input[name=trashSelection]:checked').length"),0);
  assert.equal(await g.evaluate("document.querySelector('[data-action=trashRestoreSelected]').disabled"),true);
  for(const target of targets)await g.click('input[name=trashSelection][value="'+target+'"]');
  await g.click('[data-action="trashRestoreSelected"]');
  await g.ready("document.querySelector('#notice').textContent.includes('2 / 2件を復元しました')&&document.querySelector('#view').textContent.includes('ごみ箱は空です')");
  const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="notes"]');
  await h.ready("document.querySelector('#view').textContent.includes('架空一括復元A')&&document.querySelector('#view').textContent.includes('架空一括復元B')");assert.deepEqual([...g.errors,...h.errors],[]);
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
 await test("お薬に原本と文字色・リンクを保存し別利用者の一覧から開く",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="menu"]');await g.click('[data-action="go"][data-value="medicine"]');
  await g.click('[data-action="new"][data-value="medicine"]');await g.set('#edit-form [name=name]',"架空薬・添付試験");await g.set('[data-rich=body] textarea',"架空説明");
  await g.evaluate("(()=>{const root=document.querySelector('[data-rich=body]');root.querySelector('[data-color-enabled]').checked=true;root.querySelector('[data-rich-color]').value='#123456';root.querySelector('[data-rich-link]').value='https://example.invalid/medicine';const e=root.querySelector('input[type=file]');const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4\\n% synthetic\\n%%EOF'],'medicine-fixture.pdf',{type:'application/pdf'}));e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.ready("!!document.querySelector('[data-rich=body] [data-file-mode]')&&!document.querySelector('[data-rich=body] input[type=file]').disabled");await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('#view').textContent.includes('medicine-fixture.pdf')");
  assert.equal(await g.evaluate("document.querySelector('.rich-view a').getAttribute('href')"),"https://example.invalid/medicine");assert.equal(await g.evaluate("getComputedStyle(document.querySelector('.rich-view [data-view-color]')).color"),"rgb(18, 52, 86)");
  const h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="attachments"]');
  await h.ready("document.querySelector('#view').textContent.includes('medicine-fixture.pdf')");const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value");await h.click('[data-action="detail"][data-value="'+target+'"]');
  await h.ready("document.querySelector('#view').textContent.includes('架空薬・添付試験')&&document.querySelector('#view').textContent.includes('medicine-fixture.pdf')");await h.click('[data-action=edit]');assert.equal(await h.evaluate("document.querySelector('[data-rich-color]').value"),"#123456");assert.equal(await h.evaluate("document.querySelector('[data-rich-link]').value"),"https://example.invalid/medicine");assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("構造付きメモの編集・元に戻す・やり直す・共有再編集",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="note"]');await g.set('#edit-form [name=title]',"架空構造メモ");
  const root='[data-rich=body]';await g.set(root+' textarea',"見出し本文");await g.set(root+' [data-paragraph-kind]',"heading2");await g.evaluate("document.querySelector('[data-rich=body] [data-paragraph-kind]').dispatchEvent(new Event('change',{bubbles:true}))");
  await g.click(root+' [data-action=richAddList][data-value=taskList]');await g.ready("!!document.querySelector('[data-list-type=taskList] textarea')");await g.set('[data-list-type=taskList] textarea',"チェック内容");await g.evaluate("(()=>{const x=document.querySelector('[data-task-checked]');x.checked=true;x.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await g.click(root+' [data-action=richUndo]');assert.equal(await g.evaluate("document.querySelector('[data-task-checked]').checked"),false);await g.click(root+' [data-action=richRedo]');assert.equal(await g.evaluate("document.querySelector('[data-task-checked]').checked"),true);
  await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('.rich-task-state')?.textContent==='☑'");assert.equal(await g.evaluate("document.querySelector('.rich-heading').textContent"),"見出し本文");
  const target=await g.evaluate("document.querySelector('[data-action=edit]').dataset.value"),h=await tab(debug);await h.role("member");await h.click('[data-action="go"][data-value="menu"]');await h.click('[data-action="go"][data-value="notes"]');await h.click('[data-action="detail"][data-value="'+target+'"]');await h.click('[data-action=edit]');assert.equal(await h.evaluate("document.querySelector('[data-paragraph-kind]').value"),"heading2");assert.equal(await h.evaluate("document.querySelector('[data-task-checked]').checked"),true);assert.deepEqual([...g.errors,...h.errors],[]);
 });
 await test("書式付き貼付けは文字の前後を保持し危険なHTMLを挿入しない",async()=>{
  const g=await tab(debug);await g.role("admin");await g.click('[data-action="go"][data-value="add"]');await g.click('[data-action="new"][data-value="note"]');await g.set('#edit-form [name=title]',"架空書式貼付け");
  await g.set('[data-rich=body] textarea',"前後");
  const paste=await g.evaluate("(()=>{const t=document.querySelector('[data-rich=body] textarea');t.setSelectionRange(1,1);const d=new DataTransfer();d.setData('text/plain','太字斜体');d.setData('text/html','<b>太字</b><i>斜体</i>');return !t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()");
  assert.equal(paste,true);assert.deepEqual(await g.evaluate("[...document.querySelectorAll('[data-rich=body] .rich-node textarea')].map(t=>t.value)"),["前","太字","斜体","後"]);
  await g.click('[data-rich=body] [data-action=richUndo]');assert.equal(await g.evaluate("document.querySelector('[data-rich=body] textarea').value"),"前後");
  await g.click('[data-rich=body] [data-action=richRedo]');assert.equal(await g.evaluate("document.querySelectorAll('[data-rich=body] .rich-node textarea').length"),4);
  const blocked=await g.evaluate("(()=>{const t=document.querySelector('[data-rich=body] textarea');const d=new DataTransfer();d.setData('text/plain','安全');d.setData('text/html','<img src=https://example.invalid/x onerror=alert(1)>安全');return t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()");
  assert.equal(blocked,true);assert.equal(await g.evaluate("document.querySelectorAll('[data-rich=body] img').length"),0);
  await g.click('#edit-form button[type=submit]');await g.ready("!document.querySelector('#edit-form')&&document.querySelector('.rich-view strong')?.textContent==='太字'");assert.equal(await g.evaluate("document.querySelector('.rich-view em').textContent"),"斜体");assert.deepEqual(g.errors,[]);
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
 console.table(rows);console.log("Connected browser checks: "+rows.length+" checks passed");
}catch(e){console.error(e.message);process.exitCode=1}
finally{for(const s of sockets)s.close();await stopChrome();await host.close()}
