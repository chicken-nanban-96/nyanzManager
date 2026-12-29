// On-demand, entirely local document scanning. No camera permission or network
// request until the user's native capture or file picker is used.
const MAX_SIDE=3000,MAX_PIXELS=9_000_000,MAX_PAGES=12,MAX_BYTES=48*1024*1024;
const wait=()=>new Promise(r=>setTimeout(r,0));
const enc=new TextEncoder();
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const cross=(a,b,c)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
export function validQuad(p,w,h){
 return p.length===4&&p.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.x>=0&&q.y>=0&&q.x<=w-1&&q.y<=h-1)&&p.every((a,i)=>cross(a,p[(i+1)%4],p[(i+2)%4])>w*h*0.008);
}
export function projection(p){
 const [a,b,c,d]=p,dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x,dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y,det=dx1*dy2-dx2*dy1;
 if(Math.abs(det)<1e-9)throw Error("invalid corners");
 const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 const ax=b.x-a.x+g*b.x,bx=d.x-a.x+h*d.x,ay=b.y-a.y+g*b.y,by=d.y-a.y+h*d.y;
 return (u,v)=>{const z=g*u+h*v+1;return {x:(ax*u+bx*v+a.x)/z,y:(ay*u+by*v+a.y)/z}};
}
function full(w,h){return [{x:0,y:0},{x:w-1,y:0},{x:w-1,y:h-1},{x:0,y:h-1}]}
function canvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
function ctx(c){return c.getContext("2d",{willReadFrequently:true})}
function release(c){if(c){c.width=1;c.height=1}}
async function decode(file){
 if(!file||file.size>32*1024*1024)throw Error("写真は1枚32MBまでです。");
 let img=null,url=null;
 try{
  if(typeof createImageBitmap==="function")try{img=await createImageBitmap(file)}catch{}
  if(!img){url=URL.createObjectURL(file);img=new Image();await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error("画像を読み込めません。")),15000);img.onload=()=>{clearTimeout(t);ok()};img.onerror=()=>{clearTimeout(t);no(Error("この画像形式は端末で読み込めません。"))};img.src=url})}
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h||w*h>64_000_000)throw Error("画像が大きすぎます。");
  const scale=Math.min(1,MAX_SIDE/Math.max(w,h),Math.sqrt(MAX_PIXELS/(w*h)));
  const c=canvas(Math.max(2,Math.round(w*scale)),Math.max(2,Math.round(h*scale)));ctx(c).drawImage(img,0,0,c.width,c.height);return c;
 }finally{img?.close?.();if(url)URL.revokeObjectURL(url)}
}
// Conservative bright-paper proposal; a dark or cluttered background can
// defeat this heuristic, so always present four movable corners before commit.
function propose(src){
 const ratio=Math.min(1,240/Math.max(src.width,src.height)),c=canvas(Math.max(2,Math.round(src.width*ratio)),Math.max(2,Math.round(src.height*ratio))),x=ctx(c);x.drawImage(src,0,0,c.width,c.height);
 try{
  const w=c.width,h=c.height,b=x.getImageData(0,0,w,h).data,lum=(i)=>.299*b[i]+.587*b[i+1]+.114*b[i+2];
  let edge=0,n=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||y===0||x===w-1||y===h-1){edge+=lum((y*w+x)*4);n++}
  edge/=n;if(edge>155)return full(src.width,src.height);
  const threshold=Math.max(155,edge+45);let count=0;const q=[null,null,null,null],scores=[Infinity,-Infinity,-Infinity,Infinity];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){if(lum((y*w+x)*4)<threshold)continue;count++;const v=[x+y,x-y,x+y,x-y];for(let k=0;k<4;k++)if(k===0||k===3?v[k]<scores[k]:v[k]>scores[k]){scores[k]=v[k];q[k]={x:x*(src.width-1)/(w-1),y:y*(src.height-1)/(h-1)}}}
  if(count<w*h*.2||count>w*h*.97||q.some(z=>!z)||!validQuad(q,src.width,src.height))return full(src.width,src.height);
  return q;
 }finally{release(c)}
}
async function correct(src,p,bright){
 if(!validQuad(p,src.width,src.height))throw Error("四隅を用紙の順番どおりに指定してください。");
 const w=Math.max(2,Math.round(Math.max(dist(p[0],p[1]),dist(p[3],p[2])))),h=Math.max(2,Math.round(Math.max(dist(p[0],p[3]),dist(p[1],p[2])))),factor=Math.min(1,MAX_SIDE/Math.max(w,h),Math.sqrt(MAX_PIXELS/(w*h)));
 const out=canvas(Math.max(2,Math.round(w*factor)),Math.max(2,Math.round(h*factor))),outCtx=ctx(out),source=ctx(src).getImageData(0,0,src.width,src.height).data,image=outCtx.createImageData(out.width,out.height),b=image.data,at=projection(p);
 try{
  for(let y=0;y<out.height;y++){
   const v=y/(out.height-1);for(let x=0;x<out.width;x++){
    const q=at(x/(out.width-1),v),xx=Math.max(0,Math.min(src.width-1,q.x)),yy=Math.max(0,Math.min(src.height-1,q.y)),x0=Math.floor(xx),y0=Math.floor(yy),x1=Math.min(src.width-1,x0+1),y1=Math.min(src.height-1,y0+1),u=xx-x0,t=yy-y0,j=(y*out.width+x)*4,a=(y0*src.width+x0)*4,c=(y0*src.width+x1)*4,d=(y1*src.width+x0)*4,e=(y1*src.width+x1)*4;
    for(let k=0;k<3;k++){const value=(source[a+k]*(1-u)+source[c+k]*u)*(1-t)+(source[d+k]*(1-u)+source[e+k]*u)*t;b[j+k]=bright?Math.min(255,value*1.09+4):value}b[j+3]=255;
   }
   if(y%64===0)await wait();
  }
  outCtx.putImageData(image,0,0);
  const blob=await new Promise(r=>out.toBlob(r,"image/jpeg",.94));if(!blob)throw Error("画像を作成できません。");
  return {blob,width:out.width,height:out.height};
 }finally{release(out)}
}
export function pagesPdf(pages){
 if(!pages.length||pages.length>MAX_PAGES)throw Error("ページ数が不正です。");
 const parts=[],offsets=[0];let length=0;
 const push=v=>{const b=typeof v==="string"?enc.encode(v):v;parts.push(b);length+=b instanceof Blob?b.size:b.byteLength};
 const obj=(id,...v)=>{offsets[id]=length;push(id+" 0 obj\n");v.forEach(push);push("\nendobj\n")};
 push("%PDF-1.4\n");
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
 obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
 pages.forEach((p,i)=>{const id=3+i*3,scale=842/Math.max(p.width,p.height),w=(p.width*scale).toFixed(3),h=(p.height*scale).toFixed(3),draw="q\n"+w+" 0 0 "+h+" 0 0 cm\n/Im0 Do\nQ\n";
  obj(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+w+" "+h+"] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");
  obj(id+1,"<< /Type /XObject /Subtype /Image /Width "+p.width+" /Height "+p.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+p.blob.size+" >>\nstream\n",p.blob,"\nendstream");
  obj(id+2,"<< /Length "+enc.encode(draw).length+" >>\nstream\n"+draw+"endstream");
 });
 const xref=length;push("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
 push("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
 return new Blob(parts,{type:"application/pdf"})
}
export async function openDocumentScanner({imageOnly=false}={}){
 const dialog=document.createElement("dialog");dialog.className="document-scan";dialog.setAttribute("aria-label","書類スキャン");
 dialog.innerHTML='<div class="section-head"><strong>書類スキャン</strong><button type="button" data-scan="cancel">閉じる</button></div><p class="scan-status" role="status">用紙を1枚ずつ撮影してください。</p><div class="scan-actions"><label class="attachment-source-choice">写真を撮る<input type="file" accept="image/*" capture="environment" data-scan-input></label><label class="attachment-source-choice">画像を選ぶ<input type="file" accept="image/*,.heic,.heif" data-scan-input></label></div><section data-crop hidden><p>四隅の印を用紙の角に合わせてください。印を選んでから画像上をタップ、または印をドラッグできます。</p><canvas class="scan-canvas" aria-label="用紙の切り抜き範囲"></canvas><div class="scan-corners">'+["左上","右上","右下","左下"].map((n,i)=>'<button type="button" data-corner="'+i+'">'+n+'</button>').join("")+'</div><div class="scan-actions"><button type="button" data-scan="auto">自動候補</button><button type="button" data-scan="full">全体</button><label><input type="checkbox" data-bright> 明るさ補正</label></div><div class="scan-actions"><button type="button" class="primary" data-scan="keep">このページを追加</button><button type="button" data-scan="discard">撮り直す</button></div></section><div class="section-head"><strong data-count>0ページ</strong></div><div class="scan-pages"></div><div class="scan-actions"><button type="button" class="primary" data-scan="images" disabled>画像でまとめて添付</button>'+(imageOnly?'':'<button type="button" data-scan="pdf" disabled>1つのPDFで添付</button>')+'</div>';
 document.body.append(dialog);
 const $=q=>dialog.querySelector(q),preview=$("canvas"),crop=$("[data-crop]"),status=$(".scan-status"),pages=[];let src=null,points=[],selected=0,busy=false,result=null,done=false;
 function refresh(){const p=$(".scan-pages");p.replaceChildren();pages.forEach((x,i)=>{const d=document.createElement("div");d.className="scan-page";const img=document.createElement("img");img.src=x.url;img.alt="ページ "+(i+1);d.append(img,document.createTextNode((i+1)+"ページ "));for(const [action,label] of [["up","↑"],["down","↓"],["remove","削除"]]){const b=document.createElement("button");b.type="button";b.dataset.scan=action;b.dataset.index=String(i);b.textContent=label;b.disabled=busy||action==="up"&&i===0||action==="down"&&i===pages.length-1;d.append(b)}p.append(d)});
  $("[data-count]").textContent=pages.length+"ページ";
  for(const b of dialog.querySelectorAll("[data-scan=images],[data-scan=pdf]"))b.disabled=busy||!!src||!pages.length;
  for(const b of dialog.querySelectorAll("[data-scan-input]"))b.disabled=busy||!!src||pages.length>=MAX_PAGES;
 }
 function paint(){if(!src)return;const scale=Math.min(1,900/Math.max(src.width,src.height));preview.width=Math.round(src.width*scale);preview.height=Math.round(src.height*scale);const c=ctx(preview);c.drawImage(src,0,0,preview.width,preview.height);const q=points.map(p=>({x:p.x*(preview.width-1)/(src.width-1),y:p.y*(preview.height-1)/(src.height-1)}));c.strokeStyle="#29f4b4";c.lineWidth=3;c.beginPath();q.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.stroke();q.forEach((p,i)=>{c.fillStyle=i===selected?"#ffcc44":"#29f4b4";c.beginPath();c.arc(p.x,p.y,9,0,Math.PI*2);c.fill();c.strokeStyle="#222";c.stroke()});for(const b of dialog.querySelectorAll("[data-corner]"))b.setAttribute("aria-pressed",String(Number(b.dataset.corner)===selected))}
 function clearSource(){release(src);src=null;release(preview);crop.hidden=true;refresh()}
 function setBusy(v){busy=v;for(const b of dialog.querySelectorAll("[data-crop] button,[data-bright]"))b.disabled=v;refresh()}
 function point(e){const r=preview.getBoundingClientRect();return {x:Math.max(0,Math.min(src.width-1,(e.clientX-r.left)/r.width*(src.width-1))),y:Math.max(0,Math.min(src.height-1,(e.clientY-r.top)/r.height*(src.height-1)))}}
 let drag=null;
 preview.addEventListener("pointerdown",e=>{if(!src||busy)return;const p=point(e),r=preview.getBoundingClientRect();let near=-1,best=Infinity;points.forEach((q,i)=>{const d=Math.hypot((p.x-q.x)*r.width/src.width,(p.y-q.y)*r.height/src.height);if(d<best){best=d;near=i}});if(best<28)selected=near;drag=e.pointerId;preview.setPointerCapture?.(drag);points[selected]=p;paint()});
 preview.addEventListener("pointermove",e=>{if(src&&drag===e.pointerId&&!busy){points[selected]=point(e);paint()}});for(const name of ["pointerup","pointercancel"])preview.addEventListener(name,()=>{drag=null});
 dialog.addEventListener("change",async e=>{if(!e.target.matches("[data-scan-input]")||busy||src)return;const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);status.textContent="画像を読み込んでいます…";try{src=await decode(file);if(done){release(src);src=null;return}points=propose(src);selected=0;crop.hidden=false;paint();status.textContent="切り抜く範囲を確認してください。"}catch(err){status.textContent=err.message;clearSource()}finally{if(!done)setBusy(false)}});
 dialog.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b||busy)return;const a=b.dataset.scan;
  if(b.hasAttribute("data-corner")){selected=Number(b.dataset.corner);paint();return}
  if(a==="cancel"){dialog.close();return}if(a==="auto"&&src){points=propose(src);paint();return}if(a==="full"&&src){points=full(src.width,src.height);paint();return}if(a==="discard"){clearSource();status.textContent="もう一度撮影してください。";return}
  if(a==="keep"&&src){setBusy(true);status.textContent="用紙の補正中…";try{const p=await correct(src,points,$("[data-bright]").checked);if(done)return;if(pages.reduce((n,x)=>n+x.blob.size,0)+p.blob.size>MAX_BYTES)throw Error("まとめて添付できる容量は48MBまでです。");pages.push({...p,url:URL.createObjectURL(p.blob)});clearSource();status.textContent="続けて撮影するか、まとめて添付してください。"}catch(err){status.textContent=err.message}finally{if(!done)setBusy(false)}return}
  const i=Number(b.dataset.index);if(a==="remove"&&pages[i]){URL.revokeObjectURL(pages[i].url);pages.splice(i,1);refresh();return}if(a==="up"&&i>0||a==="down"&&i<pages.length-1){const j=i+(a==="up"?-1:1);[pages[i],pages[j]]=[pages[j],pages[i]];refresh();return}
  if((a==="images"||a==="pdf"&&!imageOnly)&&pages.length&&!src){const stamp=new Date().toISOString().slice(0,10);result=a==="pdf"?[new File([pagesPdf(pages)],"書類-"+stamp+".pdf",{type:"application/pdf"})]:pages.map((p,i)=>new File([p.blob],"書類-"+stamp+"-"+String(i+1).padStart(2,"0")+".jpg",{type:"image/jpeg"}));dialog.close()}
 });
 return new Promise(resolve=>{dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault()});dialog.addEventListener("close",()=>{done=true;release(src);release(preview);for(const p of pages)URL.revokeObjectURL(p.url);dialog.remove();resolve(result)},{once:true});refresh();dialog.showModal()})
}
