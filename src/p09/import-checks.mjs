function importChecks(make){
 const out=[];const A="fixture-admin",B="fixture-member",H="a".repeat(64),M="b".repeat(64),F="c".repeat(64);
 function test(name,f){try{out.push({name,ok:!!f()})}catch(e){out.push({name,ok:false,error:e.message})}}
 const entries=[{path:"notes/n.md",size:100,compressedSize:80,sha256:M,type:"file"},{path:"notes/a.pdf",size:1000,compressedSize:1000,sha256:F,type:"file"}];
 const fresh=()=>{const x=make(),id=x.open(A,{sourceHash:H,entries}).data.jobId;return {x,id}};
 const block=(extra={})=>({sourcePath:"notes/n.md",index:0,text:"# 2026/12/21\r\n  架空猫 4.2kg\r\n![資料](a.pdf)\r\n",classification:"safe",catNames:["架空猫"],...extra});
 const stage=(x,id,extra={})=>x.stage(A,id,block(extra));
 const approve=(x,id,c,extra={})=>x.review(A,id,c.id,{revision:c.revision,type:"visit",...extra});
 test("相対パス安全検査",()=>!make().inventory([{...entries[0],path:"../escape"}]).ok);
 test("絶対・Windowsパス拒否",()=>["/a","C:\\a","a\\b","a/%2e%2e/b"].every(path=>!make().inventory([{...entries[0],path}]).ok));
 test("正規化後重複拒否",()=>!make().inventory([{...entries[0],path:"é"},{...entries[0],path:"e\u0301"}]).ok);
 test("symlink拒否",()=>!make().inventory([{...entries[0],type:"symlink"}]).ok);
 test("圧縮比上限",()=>!make().inventory([{...entries[0],size:999999,compressedSize:1}]).ok);
 test("展開総量上限",()=>!make().inventory(entries,{maxBytes:100}).ok);
 test("再選択で同一ジョブ",()=>{const {x,id}=fresh();return x.open(A,{sourceHash:H,entries}).data.jobId===id});
 test("異なる台帳で再開拒否",()=>{const {x}=fresh();return x.open(A,{sourceHash:H,entries:entries.slice(0,1)}).code==="SOURCE_MISMATCH"});
 test("別利用者のジョブ拒否",()=>{const {x,id}=fresh();return x.list(B,id).code==="FORBIDDEN"});
 test("原文・CRLF・字下げ完全保持",()=>{const {x,id}=fresh();return stage(x,id).data.originalText===block().text});
 test("日付・猫・体重は候補のみ",()=>{const {x,id}=fresh(),c=stage(x,id).data;return c.proposedType==="unclassified"&&c.proposedFields.dates[0]==="2026/12/21"&&c.proposedFields.cats[0]==="架空猫"&&c.proposedFields.weights[0].raw==="4.2kg"});
 test("添付参照・位置・hash保持",()=>{const {x,id}=fresh(),c=stage(x,id).data;return c.attachments[0].state==="matched"&&c.attachments[0].sourceHash===F&&+c.attachments[0].placementKey===block().text.indexOf("![")});
 test("部分日付を補完しない",()=>{const {x,id}=fresh();return stage(x,id,{text:"# 2026/12？\n"}).data.proposedFields.dates[0]==="2026/12？"});
 test("同日複数を統合しない",()=>{const {x,id}=fresh();stage(x,id);stage(x,id,{index:1});return x.list(A,id).data.candidates.length===2});
 test("秘密区画を保持しない",()=>{const {x,id}=fresh();stage(x,id,{classification:"exclude",text:"dummy-secret"});return x.list(A,id).data.excluded===1&&!JSON.stringify(x.list(A,id)).includes("dummy-secret")});
 test("不明区画は確認必須",()=>{const {x,id}=fresh();return stage(x,id,{classification:"uncertain"}).code==="SCREENING_REQUIRED"});
 test("明示資格情報の二次拒否",()=>{const {x,id}=fresh();return stage(x,id,{text:"password: synthetic"}).code==="SCREENING_REQUIRED"});
 test("欠落の明示と承認",()=>{const {x,id}=fresh(),c=stage(x,id,{text:"![x](missing.pdf)"}).data;return c.attachments[0].state==="missing"&&approve(x,id,c).code==="MISSING_ATTACHMENTS"&&approve(x,id,c,{allowMissing:true}).ok});
 test("危険リンクを添付として取得しない",()=>{const {x,id}=fresh(),c=stage(x,id,{text:"![x](../a.pdf)\n![y](https://invalid.test/a.pdf)"}).data;return c.attachments.every(a=>a.state==="missing")});
 test("未承認候補の確定拒否",()=>{const {x,id}=fresh(),c=stage(x,id).data;return x.commit(A,id,[c.id]).code==="NOT_APPROVED"});
 test("原文と編集項目の分離",()=>{const {x,id}=fresh(),c=stage(x,id).data;approve(x,id,c,{fields:{memo:"edited"}});return x.list(A,id).data.candidates[0].originalText===block().text});
 test("レビュー競合",()=>{const {x,id}=fresh(),c=stage(x,id).data;approve(x,id,c);return approve(x,id,c).code==="STALE_REVISION"});
 test("候補再取得の冪等性",()=>{const {x,id}=fresh();return stage(x,id).data.id===stage(x,id).data.id&&stage(x,id,{text:"changed"}).code==="BLOCK_MISMATCH"});
 test("確定再送は同一記録",()=>{const {x,id}=fresh(),c=stage(x,id).data;approve(x,id,c);const a=x.commit(A,id,[c.id]).data[0],b=x.commit(A,id,[c.id]).data[0];return a.targetRef.id===b.targetRef.id&&b.state==="already_imported"});
 test("同一ソースを別利用者が確定しても重複しない",()=>{const {x,id}=fresh(),c=stage(x,id).data;approve(x,id,c);const a=x.commit(A,id,[c.id]).data[0];const j=x.open(B,{sourceHash:H,entries}).data.jobId,d=x.stage(B,j,block()).data;x.review(B,j,d.id,{revision:1,type:"visit"});return x.commit(B,j,[d.id]).data[0].targetRef.id===a.targetRef.id});
 test("未整理として承認・保持",()=>{const {x,id}=fresh(),c=stage(x,id,{text:"日付不明"}).data;approve(x,id,c,{type:"unclassified"});return x.commit(A,id,[c.id]).data[0].targetRef.type==="unclassified"});
 test("1GB相当は台帳のみ検査",()=>make().inventory([{...entries[0],size:1024**3,compressedSize:1024**3}]).data.total===1024**3);
 return out;
}
export {importChecks};
