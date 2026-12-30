// Safari Shortcuts: Run JavaScript on Web Page.
// Read-only diagnostic. No request, click, form submission, credentials or
// session values in output. Only control structure and known route numbers.
(()=>{
 const host="https://www.wizoo.co.jp";
 const paths=["/yoyaku/index.cgi","/yoyaku_shinkamagaya/index.cgi"];
 if(location.origin!==host||!paths.includes(location.pathname)){completion("予約サイトの画面ではありません");return}
 const safeName=s=>/^[A-Za-z_][A-Za-z0-9_.:-]{0,39}$/.test(s||"")?s:"";
 const route=(s,base=location.href)=>{
  try{const u=new URL(s||base,base);if(u.origin!==host||!paths.includes(u.pathname))return {other:true};
   const keys=[...new Set(u.searchParams.keys())].filter(safeName);
   return {path:u.pathname,keys,P:/^\d{1,3}$/.test(u.searchParams.get("P")||"")?u.searchParams.get("P"):null};
  }catch{return {other:true}}
 };
 const handler=s=>{const m=String(s||"").match(/^\s*(?:javascript:\s*)?(?:return\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(/);return m?safeName(m[1]):null};
 const form=f=>({method:f.method||"get",action:route(f.getAttribute("action")||location.href),fields:[...f.elements].slice(0,40).map(e=>({name:safeName(e.name),type:safeName(e.type),...(e.name==="P"&&/^\d{1,3}$/.test(e.value)?{P:e.value}:{})})).filter(x=>x.name)});
 const controls=[];
 for(const e of document.querySelectorAll("a,button,input[type=submit],input[type=button],input[type=image]")){
  const t=(e.textContent||e.value||e.alt||"").trim().replace(/\s+/g," ");
  const kind=/^[○〇]$/.test(t)?"available":/^(ミャー|みゃー|こし)$/.test(t)?"pet":/^(定期受診|お薬の処方|ケガや病気の再診|ワクチンなど予防診療)$/.test(t)?"reason":null;
  if(!kind||controls.filter(x=>x.kind===kind).length>=4)continue;
  const href=e.getAttribute("href"),onclick=e.getAttribute("onclick"),f=e.form||e.closest("form");
  controls.push({kind,tag:e.tagName.toLowerCase(),name:safeName(e.name),href:href&&!/^javascript:/i.test(href)?route(href):null,handler:handler(onclick||href),form:f?form(f):null});
 }
 completion(JSON.stringify({page:route(location.href),controls},null,2));
})();
