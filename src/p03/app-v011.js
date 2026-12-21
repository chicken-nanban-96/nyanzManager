import {createP03,fixture} from "./core.js";
import {checks} from "./checks.js";
import {createNavigation,swipeStart,swipeBack} from "./navigation.js";
import {navigationChecks} from "./navigation-checks.js";
const api=createP03();fixture(api);
const root=document.getElementById("app"),status=document.getElementById("status");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const text=api.text,cat=id=>api.list("cat").find(c=>c.id===id),hospital=id=>api.list("hospital").find(h=>h.id===id);
const kg=n=>n==null?"未入力":n/1000+" kg",pd=p=>p?.value?(p.estimated?"推定 ":"")+p.value:"未登録",icon=c=>c.death?"🐈‍⬛":"🐈";
const button=(label,a,id="",cls="")=>`<button type="button" data-act="${esc(a)}" data-id="${esc(id)}" class="${cls}">${esc(label)}</button>`;
const head=(title,action="")=>`<div class="row"><h1>${esc(title)}</h1>${action}</div>`;
const card=(body)=>`<section class="card">${body}</section>`;
const field=(title,name,value="",attrs="")=>`<label>${title}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const area=(title,name,value="")=>`<label>${title}<textarea name="${name}" rows="3">${esc(value)}</textarea></label>`;
const check=(title,name,on)=>`<label class="check"><input type="checkbox" name="${name}" ${on?"checked":""}>${esc(title)}</label>`;
const opts=(values,current)=>values.map(([v,l])=>`<option value="${esc(v)}" ${v===current?"selected":""}>${esc(l)}</option>`).join("");
const sel=(title,name,values,current)=>`<label>${title}<select name="${name}">${opts(values,current)}</select></label>`;
let route="home",id="",dirty=false,filter=[],query="",editing=null,testResults=[],notice="",failed=false;
const view=()=>({route,id,filter:[...filter],query,scroll:window.scrollY||0});
const canLeave=()=>!dirty||confirm("未保存の試作入力を破棄しますか？");
let nextNotice="";
function show(v){route=v.route;id=v.id||"";filter=[...(v.filter||[])];query=v.query||"";editing=null;dirty=false;notice=nextNotice;nextNotice="";render();scrollTo(0,v.scroll||0)}
const navigation=createNavigation({history,instance:crypto.randomUUID(),read:view,show,canLeave});
history.scrollRestoration="manual";
window.addEventListener("popstate",e=>navigation.pop(e.state));
function go(r,i=""){if(r===route&&i===id)return;navigation.go({route:r,id:i,filter:[...filter],query,scroll:0})}
function back(){navigation.back()}
let touch=null;
document.addEventListener("touchstart",e=>{
 touch=null;if(!navigation.canBack()||navigation.busy()||e.touches.length!==1||e.target.closest?.("input,textarea,select,button,[contenteditable]"))return;
 const t=e.touches[0];if(!swipeStart(t.clientX,innerWidth))return;
 touch={x:t.clientX,y:t.clientY,time:Date.now(),claimed:false};
},{passive:true});
document.addEventListener("touchmove",e=>{
 if(!touch||e.touches.length!==1){touch=null;return}
 const t=e.touches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y;
 if(!touch.claimed&&(dx< -10||Math.abs(dy)>20&&Math.abs(dy)>dx)){touch=null;return}
 if(dx>15&&Math.abs(dy)<dx*.65&&e.cancelable){touch.claimed=true;e.preventDefault()}
},{passive:false});
document.addEventListener("touchend",e=>{
 const start=touch;touch=null;if(!start?.claimed||e.changedTouches.length!==1)return;
 const t=e.changedTouches[0];if(swipeBack(t.clientX-start.x,t.clientY-start.y,Date.now()-start.time)){if(e.cancelable)e.preventDefault();back()}
},{passive:false});
document.addEventListener("touchcancel",()=>{touch=null},{passive:true});
function catcard(c){const w=api.latest(c.id);return card(`<div class="row"><div><h2>${icon(c)} ${esc(c.name)}</h2><small>${c.death?"思い出の記録も大切に保管":"プロフィール"}${w?" · "+esc(kg(w.weightGrams)):""}</small></div>${button("詳細","cat",c.id)}</div>`)}
function visitcard(v){return card(`<div class="row"><h2>${esc(v.date.value)}　${esc(v.hospitalNameSnapshot)}</h2>${button("編集","edit-visit",v.id)}</div><p class="muted">${esc(v.doctor?.nameSnapshot||"担当医未入力")}</p>${v.cats.map(c=>`<div class="body"><strong>${esc(cat(c.catId)?.name||"不明")}　${esc(kg(c.weightGrams))}</strong><p>${esc(text(c.body))}</p></div>`).join("")}<div class="body"><small>共通メモ</small><p>${esc(text(v.commonBody))}</p></div><small>revision ${v.revision}</small>`)}
function dateFields(label,key,p){return `<fieldset><legend>${label}</legend>${sel("日付の精度",key+"-precision",[["unknown","未登録・不明"],["day","年月日"],["month","年月"],["year","年"]],p?.precision||"unknown")}${field("日付（例：2020-05-01 / 2020-05 / 2020）",key+"-value",p?.value||"")}${check("推定の日付",key+"-estimated",p?.estimated)}</fieldset>`}
function form(type,r){editing={type,id:r?.id||null,revision:r?.revision||0,operationId:crypto.randomUUID()};let b="";
 if(type==="cat")b=field("名前","name",r?.name,"required maxlength=200")+dateFields("誕生日","birth",r?.birth)+dateFields("お迎え日","arrival",r?.arrival)+dateFields("命日","death",r?.death)+area("メモ","memo",text(r?.memo));
 if(type==="hospital")b=field("病院名","name",r?.name,"required maxlength=200")+check("かかりつけ病院","isPrimary",r?.isPrimary)+field("かかりつけの先生（任意）","primaryDoctorName",r?.primaryDoctorName)+area("メモ","memo",text(r?.memo));
 if(type==="visit"){const d=new Date(),today=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");b=field("診察日","date",r?.date.value||today,'type="date" required')+sel("病院","hospitalId",[["","選択してください"],...api.list("hospital").map(h=>[h.id,h.name])],r?.hospitalId||api.list("hospital").find(h=>h.isPrimary)?.id||"")+sel("担当医","doctorKind",[["none","未入力"],["primary","かかりつけの先生"],["other","その他"]],r?.doctor?.kind||"none")+field("その他の先生の名前（任意）","doctorName",r?.doctor?.kind==="other"?r.doctor.nameSnapshot:"")+api.list("cat").map(c=>{const v=r?.cats.find(x=>x.catId===c.id);return `<fieldset><legend>${esc(c.name)}</legend>${check("今回の対象猫","c-"+c.id,!!v||(!r&&filter.includes(c.id)))}${field("体重 kg（任意）","w-"+c.id,v?.weightGrams==null?"":v.weightGrams/1000,'inputmode="decimal"')}${area("猫別メモ","b-"+c.id,text(v?.body))}</fieldset>`}).join("")+area("共通メモ","commonBody",text(r?.commonBody))}
 return head(({cat:"猫プロフィール",hospital:"病院",visit:"診察記録"})[type]+(r?"を編集":"を追加"))+`<form id="edit" class="card">${b}<p id="form-error" class="error" role="alert"></p><button type="submit" class="primary">デモに保存</button> ${button("戻る","cancel")}</form>`;
}
function render(){status.textContent=notice;document.querySelectorAll("nav button").forEach(b=>{const selected=b.dataset.go===route||(route==="cat"&&b.dataset.go==="cats");if(selected)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});let s="";
 if(route==="home"){s=head("ホーム")+card('<h2>みんなのプロフィール</h2><div class="grid">'+api.list("cat").map(c=>`<button class="cat" data-act="cat" data-id="${c.id}"><span class="avatar">${icon(c)}</span><strong>${esc(c.name)}</strong><br><small>プロフィール ›</small></button>`).join("")+'</div>')+card('<h2>最近の診察</h2>'+api.visits().slice(0,3).map(v=>`<p>${esc(v.date.value)}　${esc(v.hospitalNameSnapshot)}　${esc(v.cats.map(c=>cat(c.catId)?.name).join("・"))}</p>`).join("")+button("診察一覧","go","visits"))+card('<h2>ショートカット</h2><div class="chips">'+button("診察を追加","edit-visit")+button("猫を追加","edit-cat")+button("病院を管理","go","hospitals")+'</div><p class="muted">予約・検査・自由メモ等は後続工程</p>')}
 if(route==="cats")s=head("猫プロフィール",button("＋ 追加","edit-cat","","primary"))+api.list("cat").map(catcard).join("");
 if(route==="cat"){const c=cat(id);if(!c){navigation.replace({route:"cats",id:"",filter:[],query:"",scroll:0});return}const w=api.latest(c.id);s=head(c.name,button("編集","edit-cat",c.id))+card(`<div class="avatar">${icon(c)}</div><p>誕生日：${esc(pd(c.birth))}</p><p>お迎え日：${esc(pd(c.arrival))}</p><p>命日：${esc(pd(c.death))}</p><p>最新の診察時体重：${w?esc(kg(w.weightGrams)+"（"+w.date+"）"):"記録なし"}</p><p>${esc(text(c.memo))}</p>`)+head("診察記録")+api.visits([c.id]).map(visitcard).join("")}
 if(route==="hospitals")s=head("病院",button("＋ 追加","edit-hospital","","primary"))+api.list("hospital").map(h=>card(`<div class="row"><h2>${esc(h.name)}</h2>${button("編集","edit-hospital",h.id)}</div><p>${h.isPrimary?"かかりつけ病院":""}</p><p>${esc(h.primaryDoctorName||"担当医未登録")}</p><p>${esc(text(h.memo))}</p>`)).join("");
 if(route==="visits"){const vs=api.visits(filter,query);s=head("診察記録",button("＋ 新規","edit-visit","","primary"))+`<div class="chips"><button data-act="all" aria-pressed="${!filter.length}">すべて</button>${api.list("cat").map(c=>`<button data-act="filter" data-id="${c.id}" aria-pressed="${filter.includes(c.id)}">${esc(c.name)}</button>`).join("")}</div><div class="row"><input id="query" aria-label="検索" placeholder="キーワード検索" value="${esc(query)}">${button("検索","search")}</div><p class="muted">${vs.length}件</p>`+vs.map(visitcard).join("")}
 if(route.startsWith("edit-")){const type=route.slice(5);s=form(type,api.list(type).find(r=>r.id===id))}
 if(route==="tests"){const snap=api.snapshot();s=head("開発試験")+card(`<p>メモリ上の世代: ${snap.generation}</p><p>変更履歴: ${snap.history.length}件 / 競合控え: ${snap.conflicts.length}件</p><p>保存先: メモリのみ</p>${button("自動試験を実行","tests","","primary")} ${button("次の保存を失敗させる","fail")}<p class="muted">故障注入は次の保存時だけ。入力を保持します。</p>${testResults.length?`<h2>${testResults.filter(x=>x.ok).length}/${testResults.length} 合格</h2><pre>${esc(testResults.map(x=>(x.ok?"OK ":"NG ")+x.name).join("\n"))}</pre>`:""}`)}
 root.innerHTML=(navigation.canBack()?`<div class="backline">${button("‹ 戻る","back","","back-button")}</div>`:"")+(s||card("準備中"));
}
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.go){go(b.dataset.go);return}const a=b.dataset.act,i=b.dataset.id||"";if(!a)return;
 if(a==="go")go(i);else if(a==="cat"||a.startsWith("edit-"))go(a,i);else if(a==="cancel"||a==="back")back();
 else if(a==="filter"){filter=filter.includes(i)?filter.filter(x=>x!==i):[...filter,i];render()}else if(a==="all"){filter=[];render()}else if(a==="search"){query=document.getElementById("query").value;render()}else if(a==="tests"){testResults=[...checks(createP03,fixture),...navigationChecks(createNavigation,swipeStart,swipeBack)];render()}else if(a==="fail"){api.failNext();notice="次の保存で模擬エラーを発生させます。";render()}});
root.addEventListener("input",e=>{if(e.target.closest("#edit"))dirty=true});
root.addEventListener("change",e=>{if(e.target.closest("#edit"))dirty=true});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
root.addEventListener("submit",e=>{if(e.target.id!=="edit")return;e.preventDefault();const f=new FormData(e.target),v=k=>String(f.get(k)??""),d=k=>v(k+"-precision")==="unknown"?null:{value:v(k+"-value").trim(),precision:v(k+"-precision"),estimated:f.has(k+"-estimated")};let p;
 try{if(editing.type==="cat")p={name:v("name"),birth:d("birth"),arrival:d("arrival"),death:d("death"),memo:v("memo")};
 if(editing.type==="hospital")p={name:v("name"),isPrimary:f.has("isPrimary"),primaryDoctorName:v("primaryDoctorName"),memo:v("memo")};
 if(editing.type==="visit")p={date:v("date"),hospitalId:v("hospitalId"),doctorKind:v("doctorKind"),doctorName:v("doctorName"),cats:api.list("cat").filter(c=>f.has("c-"+c.id)).map(c=>({catId:c.id,weightGrams:api.weight(v("w-"+c.id)),body:v("b-"+c.id)})),commonBody:v("commonBody")};
 const r=api.save({...editing,payload:p});if(!r.ok){if(r.code==="CONFLICT")editing.operationId=crypto.randomUUID();throw Error(({VALIDATION_ERROR:"入力内容を確認してください。対象猫・病院・日付・担当医の選択も確認してください。",SIMULATED_WRITE_FAILURE:"模擬保存失敗。保存前のデータと入力は保持されています。再試行できます。",CONFLICT:"競合が発生。両方の内容は控えに保存されました。"})[r.code]||r.code)}
 dirty=false;const type=editing.type;nextNotice="デモ保存・再取得 OK";
 if(type==="cat"&&!editing.id)navigation.replace({route:"cat",id:r.item.id,filter:[...filter],query,scroll:0});
 else if(!navigation.back())navigation.replace({route:type==="cat"?"cat":type==="hospital"?"hospitals":"visits",id:type==="cat"?r.item.id:"",filter:[...filter],query,scroll:0});
 }catch(err){document.getElementById("form-error").textContent=err.message}});
render();
