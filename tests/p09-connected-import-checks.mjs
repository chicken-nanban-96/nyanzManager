import assert from "node:assert/strict";
import {deflateRawSync} from "node:zlib";
import {randomUUID,createHash} from "node:crypto";
import {crc32} from "../src/app/zip.mjs";
import {readImportZip,openImportZip} from "../src/p09/import-archive.mjs";
import {createConnectedImport} from "../src/app/connected-import.mjs";
import {createConnectedData} from "../src/app/connected-data.mjs";
import {createCommandClient} from "../src/app/command-client.mjs";
import {startConnectedHost} from "./local-connected-host.mjs";
const enc=s=>Buffer.from(s,"utf8");
function zip(entries,{descriptor=false}={}){
 let offset=0;const locals=[],centrals=[];
 for(const x of entries){
  const name=Buffer.isBuffer(x.path)?x.path:enc(x.path),raw=Buffer.from(x.raw),method=x.method??8,packed=method===8?deflateRawSync(raw):raw,crc=crc32(raw),flags=(x.utf8===false?0:0x800)|(descriptor?8:0);
  const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(method,8);if(!descriptor){l.writeUInt32LE(crc,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(raw.length,22)}l.writeUInt16LE(name.length,26);
  const dd=Buffer.alloc(descriptor?16:0);if(descriptor){dd.writeUInt32LE(0x08074b50);dd.writeUInt32LE(crc,4);dd.writeUInt32LE(packed.length,8);dd.writeUInt32LE(raw.length,12)}
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x314,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(x.external??(name.at(-1)===47?0x41ed0010:0x81a40000),38);c.writeUInt32LE(offset,42);
  locals.push(l,name,packed,dd);centrals.push(c,name);offset+=l.length+name.length+packed.length+dd.length;
 }
 const central=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,central,end]);
}
const raw="# 2026/12/22 架空の観察\r\n猫 4.3kg\r\n\r\n  空白を保持\r\n",raw2="# 2026/12/23 架空資料\n![資料](資料.pdf)\n",secret="# 2026/12/24 除外\npassword: SYNTHETIC_ONLY_EXCLUDE\n";
const archive=zip([{path:"猫/",raw:"",method:0},{path:"猫/記録.md",raw:raw+raw2+secret},{path:"猫/資料.pdf",raw:"%PDF-fixture",method:0}],{descriptor:true});
const file=(name,bytes)=>({name,size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
const tests=[];const test=async(name,fn)=>{try{await fn();tests.push({name,ok:true})}catch(e){tests.push({name,ok:false,error:e.message})}};
await test("UTF-8名・stored/deflate・descriptor・原文バイト一致",async()=>{const m=await readImportZip(archive);assert.equal(m.size,2);assert.equal(Buffer.from(m.get("猫/記録.md").bytes).toString(),raw+raw2+secret);assert.equal(Buffer.from(m.get("猫/資料.pdf").bytes).toString(),"%PDF-fixture")});
await test("UTF-8フラグなしの日本語ZIPを両経路で読み込む・不正UTF-8は拒否",async()=>{
 const a=zip([{path:"猫/記録.md",raw:"架空本文",utf8:false},{path:"猫/資料.pdf",raw:"%PDF-fixture",utf8:false,method:0}]);
 const m=await readImportZip(a),n=await openImportZip(new Blob([a]));assert.equal(Buffer.from(m.get("猫/記録.md").bytes).toString(),"架空本文");assert.equal(Buffer.from(await n.get("猫/資料.pdf").read()).toString(),"%PDF-fixture");
 const bad=zip([{path:Buffer.from([255,46,109,100]),raw:"x",utf8:false}]);await assert.rejects(()=>readImportZip(bad),/ZIP_NAME_ENCODING/);await assert.rejects(()=>openImportZip(new Blob([bad])),/ZIP_NAME_ENCODING/);
});
await test("危険パス・大小文字重複・symlink拒否",async()=>{for(const entries of [[{path:"../bad.md",raw:"x"}],[{path:"a.md",raw:"x"},{path:"A.md",raw:"y"}],[{path:"link.md",raw:"x",external:0xa1ff0000}],[{path:"a",raw:"x"},{path:"a/b.md",raw:"y"}]])await assert.rejects(()=>readImportZip(zip(entries)))});
await test("CRC破損・展開比率超過・切断拒否",async()=>{const x=zip([{path:"a.md",raw:"test",method:0}]);x[34]^=1;await assert.rejects(()=>readImportZip(x));await assert.rejects(()=>readImportZip(zip([{path:"a.md",raw:"x".repeat(50000)}])));await assert.rejects(()=>readImportZip(archive.subarray(0,archive.length-3)))});
await test("約1GiBの仮想ZIPを部分読込・全体arrayBuffer禁止・原文一致",async()=>{
 const a=zip([{path:"猫/記録.md",raw},{path:"猫/資料.pdf",raw:"%PDF-fixture",method:0}],{descriptor:true});
 const end=a.subarray(a.length-22),base=end.readUInt32LE(16),local=a.subarray(0,base),central=a.subarray(base,a.length-22),tail=Buffer.concat([central,end]);
 const offset=1024**3;tail.writeUInt32LE(offset,tail.length-6);
 let readBytes=0,maxRead=0;const sparse={size:offset+tail.length,slice(start,stop){const n=stop-start;readBytes+=n;maxRead=Math.max(maxRead,n);assert.ok(n<=65557);const b=Buffer.alloc(n);for(const [at,part] of [[0,local],[offset,tail]]){const lo=Math.max(at,start),hi=Math.min(at+part.length,stop);if(hi>lo)part.copy(b,lo-start,lo-at,hi-at)}return {arrayBuffer:async()=>Uint8Array.from(b).buffer}},arrayBuffer:async()=>{throw Error("FULL_ARCHIVE_READ")}};
 const index=await openImportZip(sparse);assert.equal(index.size,2);assert.equal(Buffer.from(await index.get("猫/記録.md").read()).toString(),raw);assert.equal(Buffer.from(await index.get("猫/資料.pdf").read()).toString(),"%PDF-fixture");assert.ok(readBytes<100000);assert.ok(maxRead<=65557);
});
await test("部分読込の危険パスと原本CRC検査",async()=>{
 const make=b=>new Blob([b]);await assert.rejects(()=>openImportZip(make(zip([{path:"../bad.md",raw:"x"}]))));
 const b=zip([{path:"a.md",raw:"test",method:0}]);b[34]^=1;const i=await openImportZip(make(b));await assert.rejects(()=>i.get("a.md").read(),/ZIP_CRC_MISMATCH/);
});
const h=await startConnectedHost(),post=(path,body)=>fetch(h.origin+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:h.origin},body});
async function client(role,observe=()=>{}){const s=await(await post("/fixture/session",JSON.stringify({role}))).json();return createCommandClient({send:async b=>{observe(JSON.parse(b));return (await post("/fixture/command",b)).text()},getToken:()=>s.token,requestId:randomUUID,byteSize:Buffer.byteLength})}
try{
 let sent=[];const c=await client("admin",r=>sent.push(r)),d=createConnectedData({client:c,uuid:randomUUID});assert.equal((await d.refresh()).ok,true);
 const i=createConnectedImport(d);let first,second;
 await test("候補は端末内のみ・秘密情報疑いは内容を保持しない",async()=>{const n=sent.length,z=await i.load(file("試験.zip",archive));assert.equal(z.ok,true,z.code);assert.equal(sent.length,n);const rows=i.list().candidates;assert.equal(rows.length,3);[first,second]=rows;assert.equal(first.raw,raw);assert.equal(second.raw,raw2);assert.equal(rows[2].state,"blocked");assert.equal(JSON.stringify(rows).includes("SYNTHETIC_ONLY_EXCLUDE"),false);assert.equal(second.requiresTextOnly,true);assert.equal(second.attachments[0].status,"found")});
 await test("承認前登録拒否・添付原本未移行の確認必須",async()=>{const n=sent.length;assert.equal((await i.commit(first.id)).code,"REVIEW_REQUIRED");assert.equal(i.review(first.id).code,"SECRET_REVIEW_REQUIRED");assert.equal(i.review(second.id,{confirmed:true}).code,"ATTACHMENT_REVIEW_REQUIRED");assert.equal(i.review("blocked-2",{confirmed:true}).code,"NOT_REVIEWABLE");assert.equal(sent.length,n)});
 let record;
 await test("個別承認後のみ原文をHTTP経由保存・CRLF/空白保持",async()=>{assert.equal(i.review(first.id,{confirmed:true}).ok,true);const r=await i.commit(first.id);assert.equal(r.ok,true,r.code);record=r.data.id;assert.equal(d.body(d.get("note",record)),raw);assert.equal(sent.filter(r=>r.action==="record.create").length,1);assert.equal(sent.some(r=>JSON.stringify(r).includes("SYNTHETIC_ONLY_EXCLUDE")),false)});
 await test("再読込・別ZIP名でも同じ記録、別利用者の二重登録拒否",async()=>{const fresh=createConnectedData({client:c,uuid:randomUUID});assert.equal((await fresh.refresh()).ok,true);const m=createConnectedImport(fresh);assert.equal((await m.load(file("別名.zip",archive))).ok,true);const id=m.list().candidates[0].id;assert.equal(id,first.id);m.review(id,{confirmed:true});assert.equal((await m.commit(id)).data.id,record);const b=createConnectedData({client:await client("member"),uuid:randomUUID});assert.equal((await b.refresh()).ok,true);const j=createConnectedImport(b);assert.equal((await j.load(file("試験.zip",archive))).ok,true);j.review(id,{confirmed:true});assert.equal((await j.commit(id)).code,"OPERATION_MISMATCH");assert.equal(b.list("note").filter(n=>b.body(n)===raw).length,1)});
 await test("欠落確認後は原文リンクのみ保持・候補消去で登録済み不変",async()=>{assert.equal(i.review(second.id,{confirmed:true,allowTextOnly:true}).ok,true);const r=await i.commit(second.id);assert.equal(r.ok,true,r.code);assert.equal(d.body(d.get("note",r.data.id)),raw2);assert.equal(d.get("note",r.data.id).attachments.length,0);i.clear();assert.equal(i.list(),null);assert.equal(d.body(d.get("note",record)),raw)});
 await test("一括登録は選別不要・添付原本も保存・安全確認待ちは未完了・再読込で冪等",async()=>{
  const m=createConnectedImport(d);const a=zip([{path:"all.md",raw:raw+raw2+secret},{path:"資料.pdf",raw:"%PDF-fixture",method:0},{path:"other.md",raw:"別の架空メモ"}]);
  assert.equal((await m.load(file("all.zip",a))).ok,true);
  const n=sent.length;assert.equal((await m.commitAll()).code,"SECRET_REVIEW_REQUIRED");assert.equal(sent.length,n);
  const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.deepEqual(z.data,{total:4,imported:3,blocked:1,attachmentsPending:0,remaining:0,unmatched:0,verified:3,verificationFailed:0,edited:0,notVisible:0,attachmentReferences:1,missingReferences:0,uncertainReferences:0,byType:{note:3}});
  assert.equal(sent.slice(n).filter(r=>r.action==="record.create").length,3);
  const row=m.list().candidates.find(x=>x.raw===raw2),note=d.get("note",row.recordId);assert.equal(note.title,"all");assert.equal(d.body(note),raw2);assert.equal(note.attachments.length,1);const mediaId=note.attachments[0].attachmentId;assert.equal(Buffer.from(d.media.bytes(mediaId)).toString(),"%PDF-fixture");
  assert.equal((await m.commitAll({confirmed:true})).code,"IMPORT_INCOMPLETE");
  assert.equal((await m.load(file("renamed.zip",a))).ok,true);const beforeResume=sent.length,again=await m.commitAll({confirmed:true});assert.deepEqual(again.data,z.data);assert.equal(sent.slice(beforeResume).filter(r=>["record.create","media.begin","media.chunk"].includes(r.action)).length,0);
  assert.equal(d.list("note").filter(x=>d.body(x)==="別の架空メモ").length,1);assert.equal(m.list().candidates.find(x=>x.raw===raw2).recordId,note.id);assert.equal(d.get("note",note.id).attachments[0].attachmentId,mediaId);
 });
 await test("階層フォルダと空メモを保存・再取り込みで増えない",async()=>{
  const m=createConnectedImport(d),a=zip([{path:"猫記録/通院/空.md",raw:""},{path:"猫記録/通院/本文.md",raw:"架空本文"}]);
  assert.equal((await m.load(file("folder.zip",a))).ok,true);
  const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true);assert.equal(z.data.imported,2);
  const root=d.list("folder").find(x=>x.name==="猫記録"&&x.parentId===null),child=d.list("folder").find(x=>x.name==="通院"&&x.parentId===root.id);
  assert.ok(child);const ns=m.list().candidates.map(x=>d.get("note",x.recordId));assert.ok(ns.every(x=>x.folderId===child.id));assert.equal(d.body(ns.find(x=>x.title==="空")),"");
  const counts=[d.list("folder").length,d.list("note").length];
  assert.equal((await m.load(file("folder.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.deepEqual([d.list("folder").length,d.list("note").length],counts);
 });
 await test("欠落・未対応・関連付け不明を完了と数えない",async()=>{
  const m=createConnectedImport(d);const a=zip([{path:"missing.md",raw:"![x](missing.pdf)"},{path:"unsupported.md",raw:"![x](a.heic)"},{path:"a.heic",raw:"not supported"},{path:"orphan.pdf",raw:"%PDF-orphan"}]);
  assert.equal((await m.load(file("partial.zip",a))).ok,true);const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.deepEqual(z.data,{total:3,imported:3,blocked:0,attachmentsPending:2,remaining:0,unmatched:0,verified:3,verificationFailed:0,edited:0,notVisible:0,attachmentReferences:3,missingReferences:2,uncertainReferences:0,byType:{note:3}});
 });
 await test("取得可能な添付と欠落表示を同じメモに保存し再開しても重複しない",async()=>{
  const m=createConnectedImport(d),raw="前\n![不足](missing.pdf)\n![原本](good.pdf)\n後",a=zip([{path:"mixed.md",raw},{path:"good.pdf",raw:"%PDF-mixed",method:0}]);
  assert.equal((await m.load(file("mixed.zip",a))).ok,true);
  const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.imported,1);assert.equal(z.data.attachmentsPending,1);
  const note=d.get("note",m.list().candidates[0].recordId);assert.equal(d.body(note),raw.replace("![不足](missing.pdf)","![不足](missing.pdf) 【元のメモに添付あり・原本未取得】"));assert.equal(note.attachments.length,1);assert.equal(Buffer.from(d.media.bytes(note.attachments[0].attachmentId)).toString(),"%PDF-mixed");
  assert.equal((await m.load(file("mixed.zip",a))).ok,true);const before=sent.length;assert.equal((await m.commitAll({confirmed:true})).code,"IMPORT_INCOMPLETE");assert.equal(m.list().candidates[0].recordId,note.id);assert.equal(sent.slice(before).filter(r=>["record.create","media.begin","media.chunk"].includes(r.action)).length,0);
 });
 await test("HTML形式の原本未取得を通常添付と共に表示・外部リンクは対象外",async()=>{
  const m=createConnectedImport(d),raw='![原本](good.pdf)\n<attachment id="scan" />\n[病院](https://example.invalid/)',a=zip([{path:"html-scan.md",raw},{path:"external-link.md",raw:"[病院](https://example.invalid/)"},{path:"good.pdf",raw:"%PDF-html",method:0}]);
  assert.equal((await m.load(file("html-scan.zip",a))).ok,true);const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.imported,2);assert.equal(z.data.attachmentsPending,1);
  const row=m.list().candidates.find(r=>r.sourcePath==="html-scan.md"),note=d.get("note",row.recordId);assert.equal(note.attachments.length,1);assert.equal(d.body(note),raw.replace('<attachment id="scan" />','<attachment id="scan" /> 【元のメモに添付あり・原本未取得】'));
  const ext=m.list().candidates.find(r=>r.sourcePath==="external-link.md");assert.equal(ext.requiresTextOnly,false);
 });
 await test("一括登録の不明結果で停止し後続を送信しない",async()=>{
  let calls=0;const fake={mode:"CONNECTED_SYNTHETIC_ONLY",actor:"fixture-admin",state:()=>({phase:"ready"}),list:()=>[],save:async()=>{calls++;return {ok:false,code:"OUTCOME_UNKNOWN"}}};
  const m=createConnectedImport(fake);assert.equal((await m.load(file("unknown.md",enc(raw+"# 2026/12/23 架空\n本文\n")))).ok,true);
  const z=await m.commitAll({confirmed:true});assert.equal(z.code,"OUTCOME_UNKNOWN");assert.equal(z.data.remaining,2);assert.equal(calls,1);
 });
 await test("実Blobの部分読込経路で本文と原本を一括登録",async()=>{
  const a=zip([{path:"lazy.md",raw:"前\n![検査](lazy.pdf)\n後"},{path:"lazy.pdf",raw:"%PDF-lazy",method:0}]),b=new Blob([a]);
  const m=createConnectedImport(d);assert.equal((await m.load({name:"lazy.zip",size:b.size,slice:(a,z)=>b.slice(a,z),arrayBuffer:async()=>{throw Error("FULL_ARCHIVE_READ")}})).ok,true);
  const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);const note=d.get("note",m.list().candidates[0].recordId);assert.equal(d.body(note),"前\n![検査](lazy.pdf)\n後");assert.equal(Buffer.from(d.media.bytes(note.attachments[0].attachmentId)).toString(),"%PDF-lazy");
 });
 await test("元メモ日時と登録日時を分離・編集後も移行情報を保持",async()=>{
  const raw="日時を保持する架空メモ",path="metadata.md",createdAt="2020-01-02T03:04:05.000Z",updatedAt="2021-02-03T04:05:06.000Z",sha256=createHash("sha256").update(raw).digest("hex");
  const metadata={schema:"nyanz-import-v1",notes:[{path,sha256,title:"元タイトル",createdAt,updatedAt}]};
  const a=zip([{path,raw},{path:"nyanz-import-manifest.json",raw:JSON.stringify(metadata)}]),m=createConnectedImport(d);
  assert.equal((await m.load(file("metadata.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);
  const note=d.get("note",m.list().candidates[0].recordId);assert.equal(note.title,"元タイトル");assert.equal(note.importSource.createdAt,createdAt);assert.equal(note.importSource.updatedAt,updatedAt);assert.equal(note.importSource.sourceHash,sha256);assert.notEqual(note.createdAt,createdAt);
  const updated=await d.save("note",{title:"整理後",scope:note.scope,hospitalId:null,folderId:null,tagIds:[],body:raw},note);assert.equal(updated.ok,true);assert.deepEqual(d.get("note",note.id).importSource,note.importSource);
  const bad={...metadata,notes:[{...metadata.notes[0],sha256:"0".repeat(64)}]};assert.equal((await m.load(file("bad.zip",zip([{path,raw},{path:"nyanz-import-manifest.json",raw:JSON.stringify(bad)}])))).code,"IMPORT_MANIFEST_MISMATCH");
 });
 await test("全件対象を維持した一覧ページ分割と原本容量の事前集計",async()=>{
  const rows=Array.from({length:35},(_,i)=>({path:"n"+i+".md",raw:"架空メモ "+i+"\n![資料](a.pdf)"}));rows.push({path:"a.pdf",raw:"%PDF-capacity",method:0},{path:"orphan.pdf",raw:"%PDF-unmatched",method:0});
  const m=createConnectedImport(d),progress=[];assert.equal((await m.load(file("pages.zip",zip(rows)),{onProgress:p=>progress.push(p)})).ok,true);
  assert.equal(m.summary().total,36);const j=m.list({offset:30,limit:30,unmatchedLimit:0});assert.equal(j.candidateCount,36);assert.equal(j.candidates.length,6);assert.equal(j.unmatched.length,0);assert.equal(m.summary().unmatched,0);
  assert.equal(j.capacity.noteFileCount,35);assert.equal(j.capacity.originalCount,2);assert.equal(j.capacity.requiredCount,2);assert.equal(j.capacity.requiredBytes,Buffer.byteLength("%PDF-capacity")+Buffer.byteLength("%PDF-unmatched"));assert.equal(j.capacity.exceedsCurrentServer,false);assert.deepEqual(progress.at(-1),{readNotes:35,noteFileCount:35});
 });
 await test("孤立原本を推測で紐付けず独立資料メモとして保存・未対応は報告",async()=>{
  const a=zip([{path:"資料/孤立.pdf",raw:"%PDF-standalone",method:0},{path:"unsupported.bin",raw:"unknown"}]),m=createConnectedImport(d);
  assert.equal((await m.load(file("orphans.zip",a))).ok,true);const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.imported,1);assert.equal(z.data.unmatched,1);
  const row=m.list().candidates[0],note=d.get("note",row.recordId);assert.equal(row.orphanOriginal,true);assert.equal(note.title,"未関連資料：孤立.pdf");assert.equal(note.importSource.path,"資料/孤立.pdf");assert.equal(note.attachments.length,1);assert.equal(Buffer.from(d.media.bytes(note.attachments[0].attachmentId)).toString(),"%PDF-standalone");assert.equal(d.get("folder",note.folderId).name,"資料");assert.deepEqual(m.list().unmatched,["unsupported.bin"]);
  assert.equal((await m.load(file("orphans-again.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).data.imported,1);assert.equal(m.list().candidates[0].recordId,note.id);
 });
 await test("HEICとMOVとM4Aを一括移行・別利用者の原本読戻し",async()=>{
 const ftyp=b=>Buffer.concat([Buffer.from([0,0,0,16,102,116,121,112]),Buffer.from(b),Buffer.alloc(4)]),formats=[["heic","heic","image/heic"],["mov","qt  ","video/quicktime"],["m4a","M4A ","audio/mp4"]];
 const archive=zip([{path:"formats.md",raw:formats.map(([e])=>"![資料](sample."+e+")").join("\n")},...formats.map(([e,b])=>({path:"sample."+e,raw:ftyp(b),method:0}))]),m=createConnectedImport(d);
 assert.equal((await m.load(file("formats.zip",archive))).ok,true);const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);
 const note=d.get("note",m.list().candidates[0].recordId);assert.equal(note.attachments.length,3);
 const member=createConnectedData({client:await client("member"),uuid:randomUUID});assert.equal((await member.refresh()).ok,true);
 for(const [index,a] of note.attachments.entries()){const [ext,brand,mime]=formats[index],r=await member.media.load(a.attachmentId);assert.equal(r.ok,true,r.code);assert.equal(r.data.mime,mime);assert.equal(r.data.ext,ext);assert.deepEqual(Buffer.from(member.media.bytes(a.attachmentId)),ftyp(brand))}member.disconnect();
 });
 await test("終了後の再開は確定済み記録を再送せず、後からの編集を保持する",async()=>{
 const a=zip([{path:"resume.md",raw:"架空の再開用本文\n![資料](resume.pdf)"},{path:"resume.pdf",raw:"%PDF-resume",method:0}]),m=createConnectedImport(d);
 assert.equal((await m.load(file("resume.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);const n=d.get("note",m.list().candidates[0].recordId);
 assert.equal((await d.save("note",{title:"後から整理",scope:n.scope,hospitalId:null,folderId:null,tagIds:[],body:"編集済み"},n)).ok,true);m.clear();
 const fresh=createConnectedData({client:c,uuid:randomUUID});assert.equal((await fresh.refresh()).ok,true);const resume=createConnectedImport(fresh);assert.equal((await resume.load(file("resume.zip",a))).ok,true);const before=sent.length;
 assert.equal((await resume.commitAll({confirmed:true})).ok,true);assert.equal(fresh.get("note",n.id).title,"後から整理");assert.equal(resume.summary().verified,1);assert.equal(resume.summary().edited,1);assert.equal(sent.slice(before).filter(r=>["record.create","media.begin","media.chunk"].includes(r.action)).length,0);
 const changed=zip([{path:"resume.md",raw:"架空の再開用本文\n![資料](resume.pdf)"},{path:"resume.pdf",raw:"%PDF-changed",method:0}]);assert.equal((await resume.load(file("changed.zip",changed))).ok,true);assert.equal((await resume.commitAll({confirmed:true})).code,"OPERATION_MISMATCH");
 });
 await test("病院メモの単独日付・猫別記録・レギュラーと共通資料を診察記録へ移行",async()=>{
 const cats=d.list("cat").slice(0,2),[ca,cb]=cats;assert.equal(cats.length,2);
 const raw="## ▼診察めも\n\n2026/12/20\n共通の架空メモ\n"+ca.name+"\n　4.89kg\n　レギュラー＝肛門腺\n　![不足](missing.pdf)\n\n"+cb.name+"\n　レギュラー＝耳掃除\n　![原本](exam.pdf)\n\n字下げなしの続き\n";
 const a=zip([{path:"診察めも.md",raw},{path:"exam.pdf",raw:"%PDF-visit",method:0}]),m=createConnectedImport(d);
 assert.equal((await m.load(file("visit.zip",a))).ok,true);const candidate=m.list().candidates.find(x=>x.visitPlan);assert.ok(candidate);assert.deepEqual(candidate.visitPlan.cats.map(c=>c.regularCheck),["肛門腺絞り","耳掃除"]);
 const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");const row=m.list().candidates.find(x=>x.visitPlan),v=d.get("visit",row.recordId);assert.ok(v);assert.equal(v.hospitalId,null);assert.equal(v.date.value,"2026-12-20");assert.equal(v.cats[0].weightGrams,4890);assert.equal(v.cats[0].regularCheck,"肛門腺絞り");assert.equal(v.cats[1].regularCheck,"耳掃除");assert.ok(d.text(v.cats[0].body).includes("元のメモに添付あり"));assert.equal(v.cats[1].attachments.length,1);assert.equal(d.text(v.commonBody),"共通の架空メモ\n");assert.ok(d.text(v.cats[1].body).includes("字下げなしの続き"));assert.ok(!d.text(v.cats[0].body).startsWith(ca.name));assert.ok(!d.text(v.cats[0].body).startsWith("　"));assert.equal(v.importSource.path,"診察めも.md");
 assert.equal((await m.load(file("visit.zip",a))).ok,true);const before=sent.length;assert.equal((await m.commitAll({confirmed:true})).code,"IMPORT_INCOMPLETE");assert.equal(m.list().candidates.find(x=>x.visitPlan).recordId,v.id);assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);
 });
 await test("混在メモを診察・検査・気になること・自由メモへ分類し原文・期間を保持",async()=>{
 const cat=d.list("cat")[0],name=cat.name,raw="## ▼診察めも\n2026/12/20\n"+name+"\n　レギュラー＝歯磨き\n## 血液検査（"+name+"）\n2026/11/01-2026/11/30\n![資料](range.pdf)\n2026/12/20\n架空結果\n## 気になること\n架空の観察\n## 自由メモ\n自由な内容\n";
 const a=zip([{path:"混在病院めも.md",raw},{path:"range.pdf",raw:"%PDF-range",method:0}]),m=createConnectedImport(d);
 assert.equal((await m.load(file("mixed-medical.zip",a))).ok,true);const rows=m.list().candidates;assert.equal(rows.map(r=>r.raw).join(""),raw);assert.equal(rows.filter(r=>r.recordType==="examination").length,2);assert.equal(rows.filter(r=>r.recordType==="visit").length,1);assert.equal(rows.filter(r=>r.recordType==="concern").length,1);
 const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);const result=m.list().candidates;
 const range=d.get("examination",result.find(r=>r.medicalPlan?.period).recordId),exact=d.get("examination",result.find(r=>r.medicalPlan?.kind==="examination"&&!r.medicalPlan.period&&r.medicalPlan.date).recordId),concern=d.get("concern",result.find(r=>r.recordType==="concern").recordId);
 assert.deepEqual(range.importPeriod,{start:"2026-11-01",end:"2026-11-30"});assert.equal(range.date.value,"2026-11-30");assert.equal(range.hospitalId,null);assert.equal(d.date(range),"2026-11-30");assert.equal(range.title,"血液検査 2026-11-30");assert.equal(d.calendar("2026-11").some(x=>x.id===range.id),true);assert.ok(!d.medicalList("examination",[],"",{from:"2026-11-15",to:"2026-11-20"}).some(x=>x.id===range.id));assert.ok(d.medicalList("examination",[],"",{from:"2026-11-30",to:"2026-11-30"}).some(x=>x.id===range.id));assert.equal(range.attachments.length,1);assert.equal(Buffer.from(d.media.bytes(range.attachments[0].attachmentId)).toString(),"%PDF-range");assert.ok(d.body(range).includes("2026/11/01-2026/11/30"));assert.equal(exact.date.value,"2026-12-20");assert.deepEqual(concern.scope,{mode:"none",catIds:[]});assert.equal(concern.status,"unconfirmed");
 const changed=await d.save("examination",{catId:range.catId,date:range.date.value,hospitalId:null,examinationTypeId:range.examinationTypeId,title:"編集後",body:"編集後"},range);assert.equal(changed.ok,true,changed.code);assert.deepEqual(changed.item.importPeriod,range.importPeriod);assert.deepEqual(changed.item.importSource,range.importSource);assert.equal(changed.item.date.value,"2026-11-30");
 const before=sent.length;assert.equal((await m.load(file("mixed-medical.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);
 });
 await test("検査の片側期間と入院等のメモを別記録へ保全・注記付き確定日を検査へ登録",async()=>{
 const cat=d.list("cat")[0],title="血液検査（"+cat.name+"）",raw="# "+title+"\n2026/01/01-2026/02/01\n![前](before.pdf)\n-2026/03/01\n![期間不明](open.pdf)\n2026/04/01（救急病院）\n![検査](exact.pdf)\n2026/04/02\n夕方から入院\n",m=createConnectedImport(d),a=zip([{path:title+".md",raw},...["before","open","exact"].map(x=>({path:x+".pdf",raw:"%PDF-"+x,method:0}))]);
 assert.equal((await m.load(file("exam-boundaries.zip",a))).ok,true);
 const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);const rows=m.list().candidates;assert.equal(rows.map(r=>r.raw).join(""),raw);assert.equal(rows.filter(r=>r.recordType==="examination").length,2);
 const open=rows.find(r=>r.raw.startsWith("-2026/03/01")),exact=rows.find(r=>r.raw.startsWith("2026/04/01")),event=rows.find(r=>r.raw.startsWith("2026/04/02"));
 assert.equal(open.recordType,"note");assert.equal(event.recordType,"note");assert.equal(d.get("note",open.recordId).attachments.length,1);assert.deepEqual(d.get("note",event.recordId).scope,{mode:"selected",catIds:[cat.id]});assert.equal(d.get("examination",exact.recordId).date.value,"2026-04-01");
 const before=sent.length;assert.equal((await m.load(file("exam-boundaries.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);
 });
 await test("区切られた質問を個別の気になることとして登録し状態を独立管理",async()=>{
 const title="★気になることとか",raw="# "+title+"  \n  \n---  \n架空質問その一  \n補足  \n---  \n架空質問その二  \n---  \n",m=createConnectedImport(d),a=zip([{path:title+".md",raw}]);
 assert.equal((await m.load(file("concerns.zip",a))).ok,true);const rows=m.list().candidates;assert.equal(rows.length,2);assert.equal(rows.map(r=>r.raw).join(""),raw);
 const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);const saved=m.list().candidates.map(r=>d.get("concern",r.recordId));
 assert.equal(saved.length,2);assert.ok(saved.every(r=>r.status==="unconfirmed"&&r.scope.mode==="none"));assert.deepEqual(saved.map(r=>r.title),["架空質問その一","架空質問その二"]);assert.equal(saved.map(r=>d.body(r)).join(""),raw);
 const before=sent.length;assert.equal((await m.load(file("concerns.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);
 });
 await test("複数ZIPを一回の確認で順次取り込み・欠落のあるファイルの次も処理・再開冪等",async()=>{
 const m=createConnectedImport(d),a=file("one.zip",zip([{path:"batch-one.md",raw:"架空A"}])),b=file("two.zip",zip([{path:"batch-two.md",raw:"架空B\n![不足](missing.pdf)"}])),c=file("three.zip",zip([{path:"batch-three.md",raw:"架空C"}]));
 let reads=0;const last={...c,arrayBuffer:async()=>{reads++;return c.arrayBuffer()}};
 assert.equal((await m.loadMany([a,b,last])).ok,true);assert.equal(reads,0);assert.equal(m.batchState().fileCount,3);assert.equal((await m.commitBatch()).code,"SECRET_REVIEW_REQUIRED");
 const z=await m.commitBatch({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.completed,3);assert.deepEqual(z.data.results.map(r=>r.code),["OK","IMPORT_INCOMPLETE","OK"]);assert.equal(reads,1);assert.equal(z.data.results[1].attachmentsPending,1);
 assert.equal(d.list("note").filter(n=>n.importSource?.path?.startsWith("batch-")).length,3);
 const report=m.report();assert.equal(report.completedFiles,3);assert.equal(report.completed.reduce((n,x)=>n+x.verified,0),3);assert.equal(report.completed.reduce((n,x)=>n+x.missingReferences,0),1);assert.equal(report.originalBytesReReadAfterSave,false);assert.ok(!JSON.stringify(report).includes("架空A"));
 const before=sent.length;assert.equal((await m.loadMany([a,b,last])).ok,true);assert.equal((await m.commitBatch({confirmed:true})).code,"IMPORT_INCOMPLETE");assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);m.clear();assert.equal(m.batchState(),null);
 });
 await test("複数ZIPの読込異常で停止し未処理ファイルは登録しない",async()=>{
 const m=createConnectedImport(d),a=file("first.md",enc("架空先頭")),b={...file("bad.zip",enc("invalid")),arrayBuffer:async()=>{throw Error("read failed")}},c=file("last.md",enc("架空最後"));
 assert.equal((await m.loadMany([a,b,c])).ok,true);const z=await m.commitBatch({confirmed:true});assert.equal(z.ok,false);assert.equal(z.data.completed,1);assert.equal(z.data.index,1);assert.equal(z.data.loaded,false);assert.equal(m.list(),null);assert.equal(d.list("note").filter(n=>n.importSource?.path==="last.md").length,0);assert.equal((await m.commitBatch({confirmed:true})).ok,false);assert.equal(m.batchState().completed,1);
 });
 await test("認証情報の明示タイトルはラベルのない本文も保留・添付も送信しない",async()=>{
 const title="架空サービスアカウント",privateText="UNLABELED_SYNTHETIC_VALUE",raw=privateText+"\n![資料](account.pdf)",m=createConnectedImport(d),a=zip([{path:title+"/"+title+".md",raw},{path:title+"/account.pdf",raw:"%PDF-blocked",method:0},{path:"ordinary-note.md",raw:"架空の一般メモ"}]);
 assert.equal((await m.load(file("credentials.zip",a))).ok,true);assert.equal(m.summary().blocked,1);assert.equal(m.summary().total,2);assert.equal(JSON.stringify(m.list()).includes(privateText),false);assert.equal(JSON.stringify(m.list()).includes(title),false);
 const before=sent.length,z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.imported,1);assert.equal(sent.slice(before).some(x=>JSON.stringify(x).includes(privateText)),false);assert.equal(sent.slice(before).filter(r=>r.action==="media.begin").length,0);
 });
 await test("AppleDouble補助メタデータを原本と区別・非空resource forkや未対応は残す",async()=>{
 const sidecar=(resource=0)=>{const b=Buffer.alloc(82+resource);b.writeUInt32BE(0x00051607,0);b.writeUInt32BE(0x00020000,4);b.writeUInt16BE(2,24);b.writeUInt32BE(9,26);b.writeUInt32BE(50,30);b.writeUInt32BE(32,34);b.writeUInt32BE(2,38);b.writeUInt32BE(82,42);b.writeUInt32BE(resource,46);return b};
 const a=zip([{path:"資料/メモ.md",raw:"![資料](a.pdf)"},{path:"資料/a.pdf",raw:"%PDF-paired",method:0},{path:"__MACOSX/資料/._a.pdf",raw:sidecar()},{path:"資料/._unpaired.pdf",raw:sidecar()},{path:"資料/b.pdf",raw:"%PDF-resource",method:0},{path:"資料/._b.pdf",raw:sidecar(1)}]),m=createConnectedImport(d);
 assert.equal((await m.load(file("sidecars.zip",a))).ok,true);const j=m.list();assert.equal(j.capacity.archiveMetadataCount,1);assert.equal(j.capacity.archiveMetadataBytes,82);assert.equal(j.capacity.originalCount,4);assert.deepEqual(j.unmatched,["資料/._unpaired.pdf","資料/._b.pdf"]);
 const z=await m.commitAll({confirmed:true});assert.equal(z.code,"IMPORT_INCOMPLETE");assert.equal(z.data.imported,2);assert.equal(z.data.unmatched,2);
 const only=zip([{path:"note.md",raw:"![資料](a.pdf)"},{path:"a.pdf",raw:"%PDF-only",method:0},{path:"__MACOSX/._a.pdf",raw:sidecar()}]);assert.equal((await m.load(file("paired-only.zip",only))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);
 });
 await test("薬の種類は明示された薬だけ登録・既存の薬や投薬メモを上書きしない",async()=>{
 const raw="# お薬の種類\n### ⚫︎架空新薬\n説明A\n### ⚫︎サンプル薬\n説明B\n",cat=d.list("cat")[0],schedule=cat.name+"ちゃんお薬.md",a=zip([{path:"お薬の種類.md",raw},{path:schedule,raw:"架空の在庫と投薬メモ"}]),m=createConnectedImport(d);
 assert.equal((await m.load(file("medicine.zip",a))).ok,true);assert.equal(m.list().candidates.map(r=>r.recordType).filter(x=>x==="medicine").length,1);
 const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);const rows=m.list().candidates,drug=d.get("medicine",rows.find(r=>r.recordType==="medicine").recordId),dupe=d.get("note",rows.find(r=>r.duplicateMedicine).recordId),memo=d.get("note",rows.find(r=>r.sourcePath===schedule).recordId);
 assert.equal(drug.name,"架空新薬");assert.ok(d.body(drug).includes("説明A"));assert.ok(d.body(dupe).includes("説明B"));assert.equal(d.list("medicine").filter(x=>x.name==="サンプル薬").length,1);assert.deepEqual(memo.scope,{mode:"selected",catIds:[cat.id]});
 const before=sent.length;assert.equal((await m.load(file("medicine.zip",a))).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.equal(sent.slice(before).filter(r=>r.action==="record.create").length,0);
 });
 await test("同一記録の原本総量が一時保存上限を超えても個別確定・中断再開・非公開を維持",async()=>{
  const a=zip([{path:"stage-note.md",raw:"架空の大きい複数添付\n![A](stage-a.pdf)\n![B](stage-b.pdf)"},{path:"stage-a.pdf",raw:"%PDF-stage-a",method:0},{path:"stage-b.pdf",raw:"%PDF-stage-b",method:0}]);
  const actualLimits=d.mediaLimits;d.mediaLimits=()=>({...actualLimits(),maxStageBytes:18});
  const m=createConnectedImport(d);try{
   assert.equal((await m.load(file("stage.zip",a))).ok,true);
   let calls=0;const add=d.media.add;d.media.add=async(...args)=>{calls++;return calls===2?{ok:false,code:"SIMULATED_INTERRUPTION"}:add(...args)};
   let failed;try{failed=await m.commitAll({confirmed:true})}finally{d.media.add=add}
   assert.equal(failed.code,"SIMULATED_INTERRUPTION");assert.equal(failed.data.imported,0);
   const stage=d.importCheckpoints.items().find(r=>r.value?.kind==="migration-media-v1");assert.ok(stage);assert.equal(stage.value.originals.length,1);
   const other=createConnectedData({client:await client("member"),uuid:randomUUID});assert.equal((await other.refresh()).ok,true);assert.ok(!other.importCheckpoints.items().some(x=>x.id===stage.id));assert.ok(!d.drafts.items().some(x=>x.id===stage.id));assert.equal((await other.media.info(stage.value.originals[0].attachmentId)).code,"NOT_FOUND");other.disconnect();
   const fresh=createConnectedImport(d);assert.equal((await fresh.load(file("stage-again.zip",a))).ok,true);
   const done=await fresh.commitAll({confirmed:true});assert.equal(done.ok,true,done.code);
   const note=d.get("note",fresh.list().candidates[0].recordId);assert.equal(note.attachments.length,2);assert.equal(d.importCheckpoints.items().some(x=>x.id===stage.id),false);
   for(const [j,attachment] of note.attachments.entries()){assert.equal((await d.media.load(attachment.attachmentId)).ok,true);assert.equal(Buffer.from(d.media.bytes(attachment.attachmentId)).toString(),"%PDF-stage-"+["a","b"][j])}
   assert.equal(d.list("note").filter(r=>r.importSource?.path==="stage-note.md").length,1);
  }finally{d.mediaLimits=actualLimits}
 });
 await test("明示予約・検査予定の移行は原文と出典を保持し未確定は自由メモ",async()=>{
  const cat=d.list("cat")[0],hospital=d.list("hospital")[0],raw="# 通院予約（"+cat.name+"）\n2027/01/05 9:30\n病院："+hospital.name+"\n2027/01/06 10:00\n病院：未登録の架空病院\n2027/01/07\n病院："+hospital.name+"\n# 検査予定（"+cat.name+"）\n2027/02/03\n検査種類：血液検査\n",m=createConnectedImport(d),a=file("schedules.md",enc(raw));
  assert.equal((await m.load(a)).ok,true);assert.equal(m.list().candidates.filter(r=>r.recordType==="appointment").length,1);assert.equal(m.list().candidates.filter(r=>r.recordType==="examinationPlan").length,1);
  const z=await m.commitAll({confirmed:true});assert.equal(z.ok,true,z.code);
  const rows=m.list().candidates,appt=d.get("appointment",rows.find(r=>r.recordType==="appointment").recordId),plan=d.get("examinationPlan",rows.find(r=>r.recordType==="examinationPlan").recordId);
  assert.equal(appt.scheduled.date,"2027-01-05");assert.equal(appt.scheduled.time,"09:30");assert.equal(appt.hospitalId,hospital.id);assert.equal(plan.plannedDate.value,"2027-02-03");assert.equal(appt.importSource.path,"schedules.md");assert.equal(plan.importSource.path,"schedules.md");assert.equal(rows.map(r=>r.raw).join(""),raw);
  assert.equal(rows.find(r=>r.raw.includes("未登録の架空病院")).recordType,"note");
  const before=sent.length;assert.equal((await m.load(a)).ok,true);assert.equal((await m.commitAll({confirmed:true})).ok,true);assert.equal(sent.slice(before).filter(x=>x.action==="record.create").length,0);
 });
 await test("不正UTF-8・未対応拡張子・切断時の読込拒否",async()=>{assert.equal((await i.load(file("a.md",Buffer.from([0xff])))).ok,false);assert.equal((await i.load(file("a.html",enc("x")))).code,"IMPORT_FILE_TYPE");d.disconnect();assert.equal((await i.load(file("a.md",enc(raw)))).code,"REFRESH_REQUIRED")});
}finally{await h.close()}
console.table(tests);if(tests.some(x=>!x.ok))process.exitCode=1;
