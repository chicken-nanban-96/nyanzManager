// Build a disabled, content-addressed live frontend from the same tested application source.
import {readFileSync,writeFileSync,mkdirSync,readdirSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../",import.meta.url)),temp=mkdtempSync(join(tmpdir(),"nyanz-live-pages-")),source=join(temp,"candidate"),out=process.argv[2];
if(!out)throw Error("USAGE: build-live-pages.mjs OUT_DIRECTORY");
const sha=x=>createHash("sha256").update(x).digest("hex");
try{
 execFileSync(process.execPath,["--experimental-vm-modules",join(root,"scripts/build-p03g-pages.mjs"),"--out",source]);
 const c=join(source,"connected"),old=JSON.parse(readFileSync(join(c,"release.json"),"utf8")).release,modules=new Map(),stable=new Map();
 function walk(p){for(const d of readdirSync(p,{withFileTypes:true})){const q=join(p,d.name);if(d.isDirectory())walk(q);else{const key=relative(join(c,"releases",old),q).replaceAll("\\","/");let body=readFileSync(q,"utf8");
  if(key==="app/google-connected-auth.mjs")body=body.replace("/nyanzManager-test/connected/","/nyanzManager-test/connected/live/").replaceAll("nyanz-p03g-oauth-pending-v1","nyanz-live-oauth-pending-v1");
  if(key==="app/local-notifications.mjs")body=body.replaceAll("/nyanzManager-test/connected/","/nyanzManager-test/connected/live/");
  if(key==="app/connected-google.mjs")body=body.replaceAll("nyanz-p03g-oauth-pending-v1","nyanz-live-oauth-pending-v1").replace("接続試験は未設定または停止中です。","実運用版はまだ接続されていません。").replace("本人確認・架空データ接続に成功しました。","本人確認・保存サーバーへの接続に成功しました。").replace("架空データ専用のGoogleログイン試験です。","招待済みのGoogleアカウントでログインしてください。");
  if(key==="app/app.mjs"){
   body=body.replaceAll("架空の試験ファイルを選択","ファイルを選択").replaceAll("架空ファイルで差し替え","ファイルを差し替え").replaceAll("試験用の仮資料をサーバーに転送しました。正式保存前に確認してください。","ファイルを追加しました。記録の保存で確定します。").replaceAll("架空の試験ファイルのみ。PNG/JPEG・PDF・MP4（1件12MiB、全体24MiBの暫定上限）。実データ禁止。ファイルは試験領域に保持します。","ファイルは記録の保存で確定します。").replaceAll("架空資料","原本未取得").replaceAll("接続試験","Drive保存").replaceAll("専用試験画面を起動し直してください。","ログインし直してください。").replaceAll("架空のMarkdown（UTF-8）","Markdown（UTF-8）").replaceAll("実データは禁止です。","認証情報などは取り込まないでください。").replaceAll("架空ファイル専用","ファイル取り込み").replaceAll("架空データ専用です。ファイル全体","ファイル全体").replaceAll("（架空データ）","").replaceAll("架空データを保存しました","保存しました").replaceAll("開発版では架空情報のみ。","").replaceAll("架空情報のみ入力してください。","").replaceAll("架空番号のみ入力してください。","").replaceAll("本人（試験）","本人").replaceAll("共有者（試験）","共有者").replaceAll("現在の試験上限","現在の保存上限").replaceAll("架空データのICSファイル","ICSファイル").replaceAll("nyanz-manager-fixture.ics","nyanz-manager.ics");
   body=body.replaceAll("全件一括取り込み（試験）","全件一括取り込み").replaceAll("試験ファイル<input","ファイル<input");
   assert.ok(!/lineSample|resumeDraft|restoreDraft|discardDraft|draftable|a==="richFile"/.test(body),"Obsolete editor actions must not ship");
   // Add a common read-only banner for actual mode. All save actions use the connected client.
   assert.ok(body.includes("function visitCatPanel("));assert.ok(body.includes('function cleanNav()'));
  }
  modules.set(key,body);
 }}}
 walk(join(c,"releases",old));
 for(const p of ["sw.js","manifest.webmanifest","icon-192.png","icon-512.png"])stable.set(p,readFileSync(join(c,p)));
 // Safari also discovers icons by conventional names. Embed the original PNG
 // in a standards-compliant ICO without changing the brand artwork.
 const icon=stable.get("icon-192.png"),size=icon.readUInt32BE(16),height=icon.readUInt32BE(20);
 assert.ok(size===192&&height===192);
 const ico=Buffer.alloc(22);ico.writeUInt16LE(1,2);ico.writeUInt16LE(1,4);ico[6]=size;ico[7]=height;ico.writeUInt16LE(1,10);ico.writeUInt16LE(32,12);ico.writeUInt32LE(icon.length,14);ico.writeUInt32LE(22,18);
 for(const name of ["apple-touch-icon.png","apple-touch-icon-precomposed.png","favicon.png"])stable.set(name,icon);
 stable.set("favicon.ico",Buffer.concat([ico,icon]));
 const appManifest=JSON.parse(stable.get("manifest.webmanifest").toString("utf8"));appManifest.name="にゃんまね";appManifest.short_name="にゃんまね";stable.set("manifest.webmanifest",Buffer.from(JSON.stringify(appManifest,null,2)+"\n"));
 let html=readFileSync(join(c,"index.html"),"utf8").replaceAll("P03g 接続試験 / 架空データ専用 / 実データ入力禁止","にゃんまね 仮稼働版・Google Drive保存").replaceAll("Nyanz Manager P03g 接続試験","にゃんまね").replaceAll("にゃんまね 接続試験","にゃんまね").replaceAll("接続試験は未設定です。","実運用版はまだ接続されていません。").replace("<body>",'<body data-live-ui="true">');
 // Permit only the Drive upload endpoints in the live browser CSP.
 const previousConnect="connect-src https://script.google.com https://script.googleusercontent.com;";
 assert.ok(html.includes(previousConnect),"LIVE_CSP_CHANGED");
 html=html.replace(previousConnect,"connect-src https://script.google.com https://script.googleusercontent.com https://www.googleapis.com/upload/drive/v3/files https://upload.googleapis.com/upload/drive/v3/files;");
 const previousFrame="frame-src blob:;";assert.ok(html.includes(previousFrame),"LIVE_FRAME_CSP_CHANGED");html=html.replace(previousFrame,"frame-src blob: https://drive.google.com https://accounts.google.com/gsi/;");
 html=html.replace('<meta name="referrer" content="no-referrer">  '.trim(),'<meta name="referrer" content="strict-origin-when-cross-origin">');
 html=html.replace("script-src 'self';","script-src 'self' https://accounts.google.com/gsi/client;").replace("style-src 'self';","style-src 'self' https://accounts.google.com/gsi/style;").replace("https://upload.googleapis.com/upload/drive/v3/files;","https://upload.googleapis.com/upload/drive/v3/files https://www.googleapis.com/drive/v3/files https://accounts.google.com/gsi/;");
 // Remove inherited links so each browser has one unambiguous link per icon format.
 html=html.replace(/<link\b[^>]*\brel=["'](?:apple-touch-icon(?:-precomposed)?|(?:shortcut )?icon)["'][^>]*>/gi,"").replace("</head>",'<link rel="apple-touch-icon" sizes="192x192" href="./apple-touch-icon.png"><link rel="icon" type="image/png" sizes="192x192" href="./favicon.png"><link rel="shortcut icon" href="./favicon.ico"></head>');
 const release=sha(JSON.stringify([...modules,...stable,["index.html",html]].map(([p,b])=>[p,sha(b)]).sort(([a],[b])=>a.localeCompare(b))));
 html=html.replaceAll("./releases/"+old+"/","./releases/"+release+"/");
 // Derive the displayed build identity from the same content hash used by
 // the release path; source date is the commit date in Japan, not login time.
 let sourceDate="";
 try{
  const stamp=execFileSync("git",["-C",root,"show","-s","--format=%cI","HEAD"],{encoding:"utf8"}).trim();
  if(Number.isFinite(Date.parse(stamp)))sourceDate=new Date(Date.parse(stamp)+9*60*60*1000).toISOString().slice(0,10);
 }catch{}
 const releaseLabel="UI "+release.slice(0,10)+(sourceDate?" · "+sourceDate:"");
 assert.ok(html.includes('<p class="login-version" data-release-version hidden></p>'));
 html=html.replace('<p class="login-version" data-release-version hidden></p>','<p class="login-version" data-release-version>'+releaseLabel+'</p>').replace('<body data-live-ui="true">','<body data-live-ui="true" data-release-label="'+releaseLabel+'">');

 const files=new Map([["connected/live/index.html",html],...[...stable].map(([p,b])=>["connected/live/"+p,b]),...[...modules].map(([p,b])=>["connected/live/releases/"+release+"/"+p,b])]);
 const manifest={schema:1,mode:"DISABLED_LIVE_PRIVATE",release,files:[...files].map(([path,body])=>({path,sha256:sha(body),bytes:Buffer.byteLength(body)}))};
 files.set("connected/live/release.json",JSON.stringify(manifest,null,2)+"\n");
 assert.ok(modules.get("app/connected-google-config.mjs").includes('enabled:false'));assert.ok(modules.get("app/google-connected-auth.mjs").includes("/connected/live/"));assert.ok(!modules.get("app/app.mjs").includes('Object.keys(fixtures).map(k=>btn("＋ "'));
 for(const [p,b] of files){const q=join(out,p);mkdirSync(dirname(q),{recursive:true});writeFileSync(q,b,{flag:"wx"})}
 console.log("Disabled live frontend built: "+files.size+" files; "+release);
}finally{rmSync(temp,{recursive:true,force:true})}
