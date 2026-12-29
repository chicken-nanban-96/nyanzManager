import {loadPdfEngine} from "./pdf-engine.mjs";
// One open PDF at a time on mobile. Original bytes are fetched from their
// authorized URL only, never uploaded to a PDF conversion service.
const MAX_BYTES=64*1024*1024,MAX_PIXELS=4_000_000,MAX_SIDE=2400;
let active=null;
export function pageScale(viewport,width,dpr=1){
 const w=viewport.width,h=viewport.height;
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("PDF_PAGE_SIZE");
 return Math.min(Math.max(320,width||340)*Math.min(2.5,Math.max(1,dpr||1))/w,MAX_SIDE/Math.max(w,h),Math.sqrt(MAX_PIXELS/(w*h)));
}
export function mountInlinePdf(target,{src,size,nativeLink,engineLoader=loadPdfEngine}){
 active?.dispose(true);
 const root=document.createElement("div");root.className="nyanz-pdf-viewer";
 const status=document.createElement("p");status.className="nyanz-pdf-status";status.setAttribute("role","status");status.textContent="PDFを読み込み中…";
 const pageBox=document.createElement("div");pageBox.className="nyanz-pdf-page";
 const controls=[],countLabels=[];
 const makeButton=(label,delta)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.disabled=true;b.addEventListener("click",()=>{if(!busy&&doc)void draw(number+delta)});return b};
 function makeControls(){const el=document.createElement("div");el.className="nyanz-pdf-controls";el.hidden=true;const prev=makeButton("‹ 前へ",-1),next=makeButton("次へ ›",1),count=document.createElement("span");count.className="nyanz-pdf-count";count.setAttribute("aria-live","polite");controls.push({el,prev,next});countLabels.push(count);el.append(prev,count,next);return el}
 root.append(makeControls(),status,pageBox,makeControls(),nativeLink);target.replaceChildren(root);
 const abort=new AbortController();let doc=null,task=null,renderTask=null,canvas=null,number=0,busy=true,disposed=false,observer=null;
 function sync(){for(const {el,prev,next} of controls){el.hidden=!doc||doc.numPages<=1;prev.disabled=busy||number<=1;next.disabled=busy||!doc||number>=doc.numPages}for(const c of countLabels)c.textContent=doc?number+" / "+doc.numPages+" ページ":""}
 function releaseCanvas(c){if(c){c.width=1;c.height=1}}
 function dispose(restore=false){
  if(disposed)return;disposed=true;observer?.disconnect();abort.abort();try{renderTask?.cancel()}catch{}try{const p=task?.destroy();p?.catch?.(()=>{})}catch{}releaseCanvas(canvas);canvas=null;doc=null;
  if(active===controller)active=null;
  if(restore&&root.isConnected){const p=document.createElement("p");p.className="attachment-placeholder";p.textContent="PDF · 本文内で表示";target.replaceChildren(p,nativeLink)}
 }
 const controller={dispose};active=controller;
 if(typeof MutationObserver==="function"){observer=new MutationObserver(()=>{if(!root.isConnected)dispose()});observer.observe(document.body,{childList:true,subtree:true})}
 async function draw(n){
  if(disposed||!doc||n<1||n>doc.numPages)return;
  busy=true;sync();status.hidden=false;status.textContent=n+"ページ目を表示中…";let fresh=null,p=null;
  try{
   p=await doc.getPage(n);if(disposed)return;
   const v0=p.getViewport({scale:1}),width=Math.max(target.clientWidth||340,340),scale=pageScale(v0,width,window.devicePixelRatio);
   const viewport=p.getViewport({scale}),w=Math.max(1,Math.floor(viewport.width)),h=Math.max(1,Math.floor(viewport.height));
   fresh=document.createElement("canvas");fresh.width=w;fresh.height=h;fresh.setAttribute("role","img");fresh.setAttribute("aria-label","PDF "+n+"ページ目");
   renderTask=p.render({canvas:fresh,canvasContext:fresh.getContext("2d",{alpha:false}),viewport});
   await renderTask.promise;if(disposed)return;
   releaseCanvas(canvas);canvas=fresh;fresh=null;pageBox.replaceChildren(canvas);number=n;status.hidden=true;
   // Single-page PDFs still show their page count, without redundant buttons.
   if(doc.numPages===1){status.textContent="1 / 1 ページ";status.hidden=false}
  }catch{if(!disposed){status.hidden=false;status.textContent="このページを表示できませんでした。原本のビューアでも確認できます。"}}
  finally{releaseCanvas(fresh);try{p?.cleanup()}catch{}renderTask=null;busy=false;if(!disposed)sync()}
 }
 async function start(){
  try{
   if(!Number.isSafeInteger(size)||size<=0||size>MAX_BYTES)throw Error("PDF_TOO_LARGE");
   const url=new URL(src,location.href);
   if(!(url.protocol==="blob:"&&url.origin===location.origin)&&!(url.origin==="https://storage.googleapis.com"&&!url.username&&!url.password))throw Error("PDF_SOURCE");
   const loading=engineLoader();
   // Parallel engine and file fetch. The size is bounded before the read.
   const reading=fetch(src,{credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:abort.signal}).then(async r=>{if(!r.ok)throw Error("PDF_FETCH");const b=new Uint8Array(await r.arrayBuffer());if(b.byteLength!==size)throw Error("PDF_SIZE");return b});
   const [engine,bytes]=await Promise.all([loading,reading]);if(disposed)return;
   task=engine.getDocument({data:bytes,...engine.options,isEvalSupported:false,disableFontFace:true,enableXfa:false,stopAtErrors:false});
   doc=await task.promise;if(disposed)return;
   if(!Number.isSafeInteger(doc.numPages)||doc.numPages<1)throw Error("PDF_EMPTY");
   await draw(1);
  }catch(e){if(!disposed){abort.abort();busy=false;status.hidden=false;status.textContent=e?.message==="PDF_TOO_LARGE"?"大きなPDFは端末のビューアで開いてください。":"本文内でPDFを表示できませんでした。端末のビューアで開いてください。";sync();try{task?.destroy()?.catch?.(()=>{})}catch{}}}
 }
 void start();return controller
}
