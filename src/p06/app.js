import {createEditor,validateRich,fromText,plainText,cloneDocument,safeLink} from "./editor.mjs";
import {editorChecks} from "./editor-checks.mjs";
const ed=createEditor({value:fromText("サンプルの診察メモ\n\n次回の相談事項")});
const root=document.getElementById("app"),status=document.getElementById("status"),E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const btn=(s,a,i="",c="")=>`<button type="button" data-act="${E(a)}" data-id="${E(i)}" class="${c}">${E(s)}</button>`;
const card=s=>`<section class="card">${s}</section>`;
const fixtures={"sample-photo":{name:"架空の写真",kind:"photo"},"sample-pdf":{name:"架空の検査PDF",kind:"pdf"},"sample-video":{name:"架空の動画",kind:"video"}};
let block=0,preview=null,revision=0,results=[],message="";
function ensure(ok){if(!ok)throw Error("操作できませんでした。")}
function fileView(a){const f=fixtures[a.attachmentId]||{name:"資料",kind:"pdf"},label=E(a.displayName||f.name);return `<div class="attachment size-${E(a.previewSize)}"><button class="file" data-act="open" data-id="${E(a.id)}">${a.displayMode==="preview"&&f.kind==="photo"?'<img src="sample.svg" alt="架空の猫のイラスト">':"<span>"+({photo:"▧",pdf:"PDF",video:"▷"})[f.kind]+"</span>"}<strong>${label}</strong><small>架空資料 · ${E(a.previewSize)}</small></button><div class="chips">${btn("小","size",a.id+"|small")}${btn("中","size",a.id+"|medium")}${btn("大","size",a.id+"|large")}${btn(a.displayMode==="preview"?"カード表示":"プレビュー","mode",a.id)}${btn("参照を外す","remove",a.id)}</div></div>`}
function render(){const s=ed.snapshot(),blocks=s.value.doc.content;block=Math.max(0,Math.min(block,blocks.length-1));status.textContent=message|| (ed.dirty()?"未保存の編集あり":"未保存の変更なし");
let body=blocks.map((b,i)=>card(`<div class="row"><strong>段落 ${i+1}</strong>${btn(block===i?"選択中":"選択","select",i,block===i?"primary":"")}</div><div class="paragraph">${b.content.map((n,j)=>n.type==="attachment"?fileView(s.attachments.find(a=>a.id===n.attrs.useId)):`<div class="run"><textarea rows="2" aria-label="段落${i+1}の本文" data-run="${i}|${j}">${E(n.text||"")}</textarea><div class="chips">${["bold","italic","underline","strike"].map((k,l)=>btn(["太字","斜体","下線","取消"][l],"mark",i+"|"+j+"|"+k,n.marks?.some(m=>m.type===k)?"primary":"")).join("")}</div><p class="text-preview ${(n.marks||[]).map(m=>m.type).join(" ")}">${E(n.text)}</p></div>`).join("")||btn("文字を追加","text",i)}<div class="chips">${btn("文字を追加","text",i)}${btn("直後に写真","inline",i+"|sample-photo")}${btn("直後にPDF","inline",i+"|sample-pdf")}</div></div>`)).join("");
root.innerHTML='<div class="row"><h1>共通エディター</h1>'+btn("Undo","undo")+btn("Redo","redo")+'</div>'+card('<p>段落・添付の順序を確認できます。文字単位の装飾と自由カーソル位置の挿入は本番エディターで実装予定。</p>')+body+btn("＋ 段落","paragraph")+card('<h2>本文外の資料</h2>'+s.attachments.filter(a=>a.placement==="standalone").sort((a,b)=>a.rank-b.rank).map(fileView).join("")+btn("写真","standalone","sample-photo")+btn("PDF","standalone","sample-pdf")+btn("動画","standalone","sample-video"))+card('<h2>保存の試験</h2>'+btn("保存成功","save","","primary")+btn("保存失敗","fail")+btn("応答消失","lost")+btn("自動試験","tests")+(results.length?"<p>"+results.filter(x=>x.ok).length+"/"+results.length+" 合格</p><pre>"+E(results.map(x=>(x.ok?"OK ":"NG ")+x.name).join("\n"))+"</pre>":""))+(preview?card('<h2>資料プレビュー（架空）</h2><p>'+E(preview.name)+'</p>'+(preview.kind==="photo"?'<img class="large-preview" src="sample.svg" alt="架空の猫のイラスト">':'<p>実PDF・動画プレーヤーは後続工程で検証します。</p>')+btn("閉じる","close")):"");
}
root.addEventListener("change",e=>{if(!e.target.matches("textarea[data-run]"))return;const [i,j]=e.target.dataset.run.split("|").map(Number),v=e.target.value;ensure(ed.edit(s=>{const p=s.value.doc.content[i];if(v)p.content[j].text=v;else p.content.splice(j,1)}));status.textContent=ed.dirty()?"未保存の編集あり":"未保存の変更なし"});
root.addEventListener("click",e=>{const b=e.target.closest("button[data-act]");if(!b)return;const a=b.dataset.act,k=b.dataset.id||"";message="";try{
if(a==="select")block=Number(k);else if(a==="undo")ed.undo();else if(a==="redo")ed.redo();
else if(a==="paragraph")ensure(ed.edit(s=>s.value.doc.content.push({type:"paragraph",content:[]})));
else if(a==="text")ensure(ed.edit(s=>s.value.doc.content[Number(k)].content.push({type:"text",text:"入力してください"})));
else if(a==="mark"){const [i,j,t]=k.split("|");ensure(ed.edit(s=>{const n=s.value.doc.content[Number(i)].content[Number(j)];const m=n.marks||[];n.marks=m.some(x=>x.type===t)?m.filter(x=>x.type!==t):[...m,{type:t}]}))}
else if(a==="inline"){const [i,id]=k.split("|");ensure(ed.insertAttachment({attachmentId:id,blockIndex:Number(i),nodeIndex:ed.snapshot().value.doc.content[Number(i)].content.length,displayName:fixtures[id].name}))}
else if(a==="standalone")ensure(ed.insertAttachment({attachmentId:k,placement:"standalone",displayName:fixtures[k].name}));
else if(a==="size"){const [id,size]=k.split("|");ensure(ed.updateAttachment(id,{previewSize:size}))}
else if(a==="mode"){const x=ed.snapshot().attachments.find(x=>x.id===k);ensure(ed.updateAttachment(k,{displayMode:x.displayMode==="preview"?"card":"preview"}))}
else if(a==="remove")ensure(ed.removeAttachment(k));else if(a==="open"){preview=fixtures[ed.snapshot().attachments.find(x=>x.id===k).attachmentId]}
else if(a==="close")preview=null;
else if(a==="save"){const p=ed.prepareSave(crypto.randomUUID());revision++;ensure(ed.confirmSave(p.operationId,revision));message="模擬保存 OK。送信後の追加編集は未保存のまま。"}
else if(a==="fail"||a==="lost"){const p=ed.prepareSave(crypto.randomUUID());ed.failSave(p.operationId,a==="fail");message=a==="fail"?"保存失敗。下書きは保持。":"応答消失。再送は同じ操作ID。"}
else if(a==="tests")results=editorChecks(createEditor,validateRich,fromText,plainText,cloneDocument,safeLink);
render();}catch(err){status.textContent=err.message}});
addEventListener("beforeunload",e=>{if(ed.dirty()){e.preventDefault();e.returnValue=""}});render();
