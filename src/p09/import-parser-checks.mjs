function importChecks(path,inventory,scan,make){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const entry=(path,byteSize=10,compressedBytes=10)=>({path,byteSize,compressedBytes,kind:"file",encrypted:false});
 const sourceHash="a".repeat(64),raw="冒頭のメモ\r\n\r\n# 2026/12/01\r\nソラ 4.5kg\r\n![写真](Attachments/a.jpg)\r\n# 2026年12月2日？\nムギ\n![不足](Attachments/missing.pdf)\n",inv=inventory([entry("notes/record.md"),entry("notes/Attachments/a.jpg")]).data;
 const parse=(extra={})=>scan({sourcePath:"notes/record.md",raw,inventory:inv,aliases:{ソラ:"cat-a",ムギ:"cat-c"},sourceHash,reviewedForSecrets:true,...extra});
 const decision={kind:"unclassified",allowMissing:true,duplicateAcknowledged:false};
 function setup(){let n=0;const j=make({uuid:()=>"id-"+ ++n}),c=parse().data.candidates,x=j.start({sourceHash,candidates:c});return {j,id:x.data.jobId,c}}
 test("危険なパス拒否",()=>["../a","a/../b","/a","C:/a","a\\b","a//b","a/./b"].every(x=>path(x)===null));
 test("Unicode正規化重複拒否",()=>inventory([entry("a/é"),entry("a/e\u0301")]).code==="AMBIGUOUS_PATH");
 test("大小文字の曖昧な重複拒否",()=>inventory([entry("A.jpg"),entry("a.jpg")]).code==="AMBIGUOUS_PATH");
 test("暗号化・symlink拒否",()=>!inventory([{...entry("a"),encrypted:true}]).ok&&!inventory([{...entry("b"),kind:"symlink"}]).ok);
 test("展開容量と比率制限",()=>!inventory([entry("a",100000,1)],{maxRatio:100}).ok&&!inventory([entry("a",200,200)],{maxTotalBytes:100}).ok);
 test("約1GBの目録は内容を読み込まず集計",()=>inventory(Array.from({length:1000},(_,i)=>entry("a/"+i,1024**2,1024**2))).data.totalBytes===1000*1024**2);
 test("秘密区画レビュー必須",()=>parse({reviewedForSecrets:false}).code==="SECRET_REVIEW_REQUIRED");
 test("原文・改行・順序を維持",()=>parse().data.candidates.map(x=>x.raw).join("")===raw);
 test("冒頭は未整理・日付不明",()=>parse().data.candidates[0].date===null&&parse().data.candidates[0].flags.includes("DATE_REVIEW"));
 test("猫・体重・添付位置候補",()=>{const c=parse().data.candidates[1];return c.date.value==="2026-12-01"&&c.catIds[0]==="cat-a"&&c.weights[0].grams===4500&&c.attachments[0].status==="found"&&raw.slice(c.attachments[0].offset,c.attachments[0].offset+c.attachments[0].length)===c.attachments[0].token});
 test("疑問符・資料欠落を警告",()=>{const c=parse().data.candidates[2];return c.date.review&&c.flags.includes("ATTACHMENT_REVIEW")&&c.attachments[0].status==="missing"});
 test("HTML添付と通常リンクが混在しても欠落を検出・外部リンクのみは警告しない",()=>{const r='![写真](Attachments/a.jpg)\n<attachment id="scan" />\n<img src="scan.pdf">\n[病院](https://example.invalid/)\n',c=parse({raw:r}).data.candidates[0],external=parse({raw:'[病院](https://example.invalid/)\n<img src="https://example.invalid/a.png">'}).data.candidates[0];return c.raw===r&&c.attachments.map(a=>a.status).join()==="found,missing,missing"&&c.attachments.every(a=>r.slice(a.offset,a.offset+a.length)===a.token)&&c.flags.includes("ATTACHMENT_REVIEW")&&!external.attachments.length&&!external.flags.includes("LINK_REVIEW")});
 test("年なし日付は推測しない",()=>parse({raw:"# 12/1\n架空\n"}).data.candidates[0].date.precision==="unknown");
 test("診察の不確実な日付は直前の診察に混ぜない",()=>{const r="## ▼診察めも\n2026/12/01\nソラ\n　レギュラー＝爪切り\n2026/12/02？\nムギ\n　レギュラー＝耳掃除\n2026/12/03\nムギ\n　レギュラー＝歯磨き\n",cs=parse({raw:r,visitSource:true}).data.candidates;return cs.map(x=>x.raw).join("")===r&&cs.filter(x=>x.visitPlan).length===2&&cs[1].visitPlan.cats.length===1&&cs[1].visitPlan.cats[0].regularCheck==="爪切り"&&cs[2].date.review&&cs[2].visitPlan===null&&cs[3].visitPlan.cats[0].regularCheck==="歯磨き"});
 test("猫名の敬称表記を照合・同名候補を推測しない",()=>{const r="## ▼診察めも\n2026/12/01\nソラちゃん\n　レギュラー＝爪切り\n";const x=parse({raw:r,visitSource:true,aliases:{ソラ:"cat-a"}}).data.candidates;const y=parse({raw:r,visitSource:true,aliases:{ソラ:"cat-a",ソラさん:"cat-b"}}).data.candidates;const z=parse({raw:"在庫メモ",sourceTitle:"ソラちゃんお薬",aliases:{ソラ:"cat-a"}}).data.candidates;return x.some(c=>c.visitPlan?.cats[0]?.catId==="cat-a")&&!y.some(c=>c.visitPlan)&&z[0].explicitCatIds.join()==="cat-a"});
 test("検査日注記・片側期間・検査ではない明示イベントを混同しない",()=>{const r="# 血液検査（ソラ）\n2026/01/01-2026/02/01\n![検査](Attachments/a.jpg)\n-2026/03/01\n![資料](Attachments/missing.pdf)\n2026/04/01（救急病院）\n![検査](Attachments/a.jpg)\n2026/04/02（？）\n不明\n2026/04/03\n夕方から入院\n2026/04/04\n19:05 永眠\n2026/04/05\n架空検査結果\n",cs=parse({raw:r,sourceTitle:"血液検査（ソラ）"}).data.candidates;return cs.map(c=>c.raw).join("")===r&&cs.length===8&&cs[1].medicalPlan.period.end==="2026-02-01"&&cs[1].medicalPlan.date==="2026-02-01"&&cs[1].attachments.length===1&&cs[2].date.review&&!cs[2].medicalPlan&&cs[2].attachments.length===1&&cs[3].medicalPlan.date==="2026-04-01"&&cs[4].date.review&&!cs[4].medicalPlan&&!cs[5].medicalPlan&&!cs[6].medicalPlan&&cs[7].medicalPlan.date==="2026-04-05"&&cs[6].explicitCatIds.join()==="cat-a"});
 test("気になることの明示区切りで個別質問化・原文を完全保持",()=>{const r="# ★気になることとか  \r\n  \r\n---  \r\n質問その一  \r\n補足  \r\n  \r\n---  \r\n質問その二  \r\n  \r\n---  \r\n  \r\n",cs=parse({raw:r,sourceTitle:"★気になることとか"}).data.candidates;return cs.map(c=>c.raw).join("")===r&&cs.length===2&&cs.every(c=>c.medicalPlan?.kind==="concern")&&cs.map(c=>c.medicalPlan.title).join()==="質問その一,質問その二"&&cs.every(c=>c.medicalPlan.catIds.length===0)});
 test("複数月検査表は末日だけを検査日に採用・原文期間保持・不確定末日は採用しない",()=>{const r="# 血液検査（ソラ）\n## 2026/01/02〜2026/05/09\n![資料](Attachments/a.jpg)\n2026/05/09～2026/09/20\n![資料](Attachments/a.jpg)\n# 2026/09/20〜2026/12/31（？）\n架空\n# 2026/12/31〜\n架空\n# 2026/12/31〜2026/01/01\n架空\n",cs=parse({raw:r,sourceTitle:"血液検査（ソラ）"}).data.candidates;return cs.map(c=>c.raw).join("")===r&&cs.filter(c=>c.medicalPlan).map(c=>c.medicalPlan.date).join()==="2026-05-09,2026-09-20"&&cs[1].medicalPlan.period.start==="2026-01-02"&&cs[1].medicalPlan.period.end==="2026-05-09"&&cs.slice(3).every(c=>c.date.review&&!c.medicalPlan)});
 test("実在しない日付拒否",()=>parse({raw:"# 2025/02/29\n架空\n"}).data.candidates[0].date.value===null);
 test("秘密除外区画を返さない",()=>{const r="除外対象\n# 2026/12/01\n架空\n";const x=parse({raw:r,excludedRanges:[{start:0,end:r.indexOf("#")}]});return x.ok&&!JSON.stringify(x).includes("除外対象")&&x.data.candidates[0].raw.startsWith("#")});
 test("行途中の除外拒否",()=>parse({excludedRanges:[{start:1,end:4}]}).code==="INVALID_EXCLUSION");
 test("リンクのパストラバーサル拒否",()=>parse({raw:"# 2026/12/01\n![x](%2e%2e/evil)\n"}).data.candidates[0].attachments[0].status==="unsafe");
 test("同一ソースのジョブ再開",()=>{const s=setup();return s.j.start({sourceHash,candidates:s.c}).data.jobId===s.id});
 test("未確認候補の取り込み拒否",()=>{const s=setup();return s.j.prepare(s.id,[s.c[0].key]).code==="REVIEW_REQUIRED"});
 test("欠落許可を明示",()=>{const s=setup();return s.j.review(s.id,s.c[2].key,{...decision,allowMissing:false}).code==="MISSING_ATTACHMENT"});
 test("再開時に同じ操作ID",()=>{const s=setup(),k=s.c[1].key;s.j.review(s.id,k,decision);const a=s.j.prepare(s.id,[k]),b=s.j.prepare(s.id,[k]);return a.data[0].operationId===b.data[0].operationId});
 test("取り込み完了の冪等確認",()=>{const s=setup(),k=s.c[1].key;s.j.review(s.id,k,decision);const p=s.j.prepare(s.id,[k]).data[0];return s.j.acknowledge(s.id,k,p.operationId,"record1").ok&&s.j.acknowledge(s.id,k,p.operationId,"record1").ok&&s.j.acknowledge(s.id,k,p.operationId,"record2").code==="OPERATION_MISMATCH"});
 test("同じ登録先への二重確認拒否",()=>{const s=setup(),keys=s.c.slice(0,2).map(c=>c.key);for(const k of keys)s.j.review(s.id,k,decision);const p=s.j.prepare(s.id,keys).data;s.j.acknowledge(s.id,keys[0],p[0].operationId,"record1");return s.j.acknowledge(s.id,keys[1],p[1].operationId,"record1").code==="DUPLICATE_DESTINATION"});
 return out;
}
export {importChecks};
