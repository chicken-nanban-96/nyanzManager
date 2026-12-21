import {createMedical,fixtureCats as cats,fixtureHospitals as hospitals,seedMedical} from "./medical.mjs";
import {medicalChecks} from "./medical-checks.mjs";
import {createNavigation,swipeStart,swipeBack} from "./navigation.js";
const api=createMedical({cats,hospitals});seedMedical(api);
const A="fixture-admin",root=document.getElementById("app"),status=document.getElementById("status");
const E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels={examination:"検査記録",concern:"気になること",appointment:"通院予約",membership:"健康診断・会員",examinationPlan:"検査計画",calendarEvent:"自由予定",medicine:"薬名マスタ",examinationType:"検査種類",appointmentPurpose:"予約目的"};
const st={unconfirmed:"未確認",confirmed:"確認済み",in_progress:"対応中",observing:"経過観察中",resolved:"解決済み",unneeded:"不要"};
const types=Object.keys(labels),cat=id=>cats.find(c=>c.id===id)?.name||"不明",hos=id=>hospitals.find(c=>c.id===id)?.name||"未指定",txt=api.text;
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const title=(s,a="")=>`<div class="row"><h1>${E(s)}</h1>${a}</div>`,card=s=>`<section class="card">${s}</section>`;
const btn=(s,a,id="",cls="")=>`<button type="button" class="${cls}" data-act="${E(a)}" data-id="${E(id)}">${E(s)}</button>`;
const field=(l,n,v="",attrs="")=>`<label>${E(l)}<input name="${E(n)}" value="${E(v)}" ${attrs}></label>`;
const area=(l,n,v="")=>`<label>${E(l)}<textarea name="${E(n)}" rows="3">${E(v)}</textarea></label>`;
const chk=(l,n,on)=>`<label class="check"><input type="checkbox" name="${E(n)}" ${on?"checked":""}>${E(l)}</label>`;
const select=(l,n,vs,v)=>`<label>${E(l)}<select name="${E(n)}">${vs.map(([k,s])=>`<option value="${E(k)}" ${k===v?"selected":""}>${E(s)}</option>`).join("")}</select></label>`;
const opts=t=>api.list(t).map(r=>[r.id,r.name]),catOpts=cats.map(c=>[c.id,c.name]),hospitalOpts=hospitals.map(h=>[h.id,h.name]);
const row=(l,v)=>`<p><small>${E(l)}</small>　${E(v)}</p>`,part=p=>p?.value||"未定",scopeLabel=s=>s?.mode==="all"?"全員":s?.mode==="none"?"対象なし":s?.catIds?.map(cat).join("・")||"";
const scopeFields=(s,none=false)=>select("対象","scopeMode",[["selected","猫を選択"],["all","全員"],...(none?[["none","対象なし"]]:[])],s?.mode||"selected")+cats.map(c=>chk(c.name,"cat-"+c.id,s?.catIds?.includes(c.id))).join("");
const dateFields=(l,n,p,year=false)=>select(l+"の精度",n+"-precision",[["unknown","未定"],["day","年月日"],["month","年月"],...(year?[["year","年"]]:[])],p?.precision||"unknown")+field(l,n+"-value",p?.value||"")+chk("推定の日付",n+"-estimated",p?.estimated);
const docFields=d=>select("担当医","doctorKind",[["none","未入力"],["primary","かかりつけの先生"],["other","その他"]],d?.kind||"none")+field("その他の先生（任意）","doctorName",d?.kind==="other"?d.nameSnapshot:"");
let route="home",id="",dirty=false,query="",filter=[],month=today().slice(0,7),day="",notice="",nextNotice="",editing=null,results=[];
const read=()=>({route,id,query,filter:[...filter],month,day,scroll:scrollY});
const navigation=createNavigation({history,instance:crypto.randomUUID(),read,canLeave:()=>!dirty||confirm("未保存の入力を破棄しますか？"),show:v=>{route=v.route;id=v.id||"";query=v.query||"";filter=v.filter||[];month=v.month||today().slice(0,7);day=v.day||"";editing=null;dirty=false;notice=nextNotice;nextNotice="";render();scrollTo(0,v.scroll||0)}});
history.scrollRestoration="manual";addEventListener("popstate",e=>navigation.pop(e.state));addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
function go(r,i=""){if(r!==route||i!==id)navigation.go({...read(),route:r,id:i,query:"",scroll:0})}
function back(){navigation.back()}
let touch=null;document.addEventListener("touchstart",e=>{touch=null;if(!navigation.canBack()||navigation.busy()||e.touches.length!==1||e.target.closest?.("input,textarea,select,button,[contenteditable]"))return;const t=e.touches[0];if(swipeStart(t.clientX,innerWidth))touch={x:t.clientX,y:t.clientY,at:Date.now(),claimed:false}},{passive:true});
document.addEventListener("touchmove",e=>{if(!touch||e.touches.length!==1){touch=null;return}const t=e.touches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y;if(!touch.claimed&&(dx< -10||Math.abs(dy)>20&&Math.abs(dy)>dx)){touch=null;return}if(dx>15&&Math.abs(dy)<dx*.65&&e.cancelable){touch.claimed=true;e.preventDefault()}},{passive:false});
document.addEventListener("touchend",e=>{const t=touch;touch=null;if(t?.claimed&&e.changedTouches.length===1&&swipeBack(e.changedTouches[0].clientX-t.x,e.changedTouches[0].clientY-t.y,Date.now()-t.at)){if(e.cancelable)e.preventDefault();back()}},{passive:false});document.addEventListener("touchcancel",()=>touch=null,{passive:true});
function itemTitle(r){return r.title||r.courseName||r.purposeText||r.purposes?.map(x=>x.nameSnapshot).join("・")||r.typeNameSnapshot||r.name||labels[r.type]}
function item(r){
 let s=`<div class="row"><h2>${E(itemTitle(r))}</h2>${btn("編集","edit",r.type+"|"+r.id)}</div>`;
 if(r.catId)s+=row("猫",cat(r.catId));if(r.scope)s+=row("対象",scopeLabel(r.scope));if(r.hospitalNameSnapshot)s+=row("病院",r.hospitalNameSnapshot);
 if(r.date)s+=row("日付",part(r.date));if(r.scheduled)s+=row("予約",r.scheduled.date+" "+r.scheduled.time);if(r.eventDate)s+=row("日付",r.eventDate+" "+(r.time||""));if(r.plannedDate)s+=row("予定",part(r.plannedDate));
 if(r.type==="concern")s+=row("状態",st[r.status])+row("LINE",r.lineSent?"送信済み":"未送信")+r.entries.map(e=>`<div class="body"><small>${E(e.occurredAt||e.createdAt.slice(0,10))}</small><p>${E(txt(e.body))}</p></div>`).join("")+btn("経過を追記","entry",r.id);
 if(r.type==="membership")s+=row("有効期限",part(r.expiryDate))+api.remaining(r.id).map(b=>`<p class="body">${E(b.nameSnapshot)}　残り ${b.remaining}/${b.allowedCount} 回</p>`).join("")+btn("特典を使う","benefit",r.id)+btn("会員更新","renew",r.id);
 return card(s+`<p>${E(txt(r.body||r.memo))}</p><small>revision ${r.revision}</small>`);
}
function benefitFields(r,renew){const rows=r?.benefits||[];return `<fieldset><legend>特典（個別登録）</legend><p class="muted">空欄の行は未登録。使用済み特典は消せません。</p>${Array.from({length:Math.max(rows.length+2,3)},(_,i)=>{const b=rows[i];return field("特典名","benefit-name-"+i,b?.nameSnapshot||"")+field("回数","benefit-count-"+i,b?.allowedCount||"",'type="number" min="1" step="1"')+select("関連検査（任意）","benefit-type-"+i,[["","未指定"],...opts("examinationType")],b?.examinationTypeId||"")}).join("")}</fieldset>`}
function form(t,r,renew=false){
 editing={type:t,id:renew?null:r?.id||null,revision:renew?0:r?.revision||0,operationId:crypto.randomUUID(),source:r,renew};
 let b="";
 if(["medicine","examinationType","appointmentPurpose"].includes(t))b=field("名前","name",r?.name,"required")+area("メモ","memo",txt(r?.memo));
 if(t==="examination")b=select("猫","catId",catOpts,r?.catId)+field("検査日","date",r?.date.value||today(),'type="date" required')+select("病院","hospitalId",hospitalOpts,r?.hospitalId)+select("検査種類","examinationTypeId",opts("examinationType"),r?.examinationTypeId)+field("タイトル（任意）","title",r?.title)+area("メモ","body",txt(r?.body));
 if(t==="concern")b=scopeFields(r?.scope)+field("タイトル","title",r?.title,"required")+select("状態","status",Object.entries(st),r?.status||"unconfirmed")+area("状態の補足","statusReason",r?.statusReason)+chk("LINE送信済み","lineSent",r?.lineSent)+area("本文","body",txt(r?.body));
 if(t==="appointment")b=scopeFields(r?.scope)+select("病院","hospitalId",hospitalOpts,r?.hospitalId)+field("日付","date",r?.scheduled.date||today(),'type="date" required')+field("時刻","time",r?.scheduled.time||"",'type="time" required step="60"')+docFields(r?.doctor)+`<fieldset><legend>予約目的（複数可）</legend>${api.list("appointmentPurpose").map(p=>chk(p.name,"purpose-"+p.id,r?.purposes?.some(x=>x.purposeId===p.id))).join("")}</fieldset>`+field("その他の目的","purposeText",r?.purposeText)+area("メモ","body",txt(r?.body));
 if(t==="examinationPlan")b=select("猫","catId",catOpts,r?.catId)+select("病院（任意）","hospitalId",[["","未指定"],...hospitalOpts],r?.hospitalId||"")+select("検査種類","examinationTypeId",opts("examinationType"),r?.examinationTypeId)+dateFields("予定日","plannedDate",r?.plannedDate)+field("タイトル","title",r?.title)+area("メモ","body",txt(r?.body));
 if(t==="calendarEvent")b=scopeFields(r?.scope,true)+field("タイトル","title",r?.title,"required")+field("日付","eventDate",r?.eventDate||today(),'type="date" required')+field("時刻（任意）","time",r?.time||"",'type="time" step="60"')+area("メモ","body",txt(r?.body));
 if(t==="membership")b=select("猫","catId",catOpts,r?.catId)+select("病院","hospitalId",hospitalOpts,r?.hospitalId)+field("コース名","courseName",r?.courseName)+dateFields("入会日","joinedDate",renew?null:r?.joinedDate,true)+dateFields("更新日","renewalDate",renew?null:r?.renewalDate,true)+dateFields("有効期限","expiryDate",renew?null:r?.expiryDate,true)+field("会費（円・任意）","feeYen",r?.feeYen??"",'type="number" min="0" step="1"')+field("会員番号（架空のみ）","membershipNo",renew?"":r?.membershipNo)+benefitFields(r,renew)+area("メモ","body",renew?"":txt(r?.body));
 return title(labels[t]+(renew?"を更新":r?"を編集":"を追加"))+`<form id="form" class="card">${b}<p id="error" class="error" role="alert"></p><button class="primary" type="submit">デモに保存</button> ${btn("戻る","back")}</form>`;
}
function render(){
 status.textContent=notice;document.querySelectorAll("nav button").forEach(b=>{if(b.dataset.go===route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
 let s="";
 if(route==="home")s=title("ホーム")+card('<h2>次の通院予定</h2>'+api.list("appointment").filter(x=>x.scheduled.date>=today()).sort((a,b)=>(a.scheduled.date+a.scheduled.time).localeCompare(b.scheduled.date+b.scheduled.time)).map(x=>`<p>${E(x.scheduled.date+" "+x.scheduled.time)}　${E(scopeLabel(x.scope))}</p>`).join("")+btn("予約一覧","go","appointment"))+card('<h2>気になること</h2>'+api.list("concern").filter(x=>!["resolved","unneeded"].includes(x.status)).map(x=>`<p>${E(x.title+" · "+st[x.status])}</p>`).join("")+btn("一覧","go","concern"))+card('<h2>診察・プロフィール</h2><p>別工程のP03試作で確認できます。本画面とは未統合です。</p>');
 if(route==="menu"||route==="add")s=title(route==="menu"?"メニュー":"追加")+card('<div class="grid">'+types.map(t=>btn(labels[t],route==="add"?"edit":"go",route==="add"?t+"|":t)).join("")+'</div>')+(route==="menu"?card(btn("開発試験","go","tests")):"");
 if(types.includes(route)){const rows=api.search(route,query);s=title(labels[route],btn("＋ 新規","edit",route+"|","primary"))+`<div class="row"><input id="query" value="${E(query)}" placeholder="検索" aria-label="検索">${btn("検索","search")}</div><p class="muted">${rows.length}件</p>`+rows.map(item).join("")}
 if(route==="edit"||route==="renew"){const [t,rid]=id.split("|");s=form(t,api.list(t).find(x=>x.id===rid),route==="renew")}
 if(route==="entry"){const r=api.list("concern").find(x=>x.id===id);editing={type:"entry",source:r,operationId:crypto.randomUUID()};s=title("経過を追記")+card(`<form id="form"><h2>${E(r.title)}</h2>${field("日付（任意）","occurredAt","",'type="date"')}${area("経過","body")}<p id="error" class="error"></p><button type="submit" class="primary">追記する</button></form>`)}
 if(route==="benefit"){const r=api.list("membership").find(x=>x.id===id);editing={type:"benefit",source:r,operationId:crypto.randomUUID()};s=title("特典を使う")+card(`<form id="form"><h2>${E(r.courseName)}</h2>${api.remaining(r.id).map(b=>`<label class="check"><input type="checkbox" name="use-${E(b.id)}" ${b.remaining===0?"disabled":""}>${E(b.nameSnapshot)}（残り${b.remaining}回）</label>`).join("")}${field("利用日","usedDate",today(),'type="date" required')}${area("メモ","memo")}<p id="error" class="error"></p><button type="submit" class="primary">選んだ特典を消化</button></form>`)}
 if(route==="calendar"){const [y,m]=month.split("-").map(Number),first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),n=new Date(Date.UTC(y,m,0)).getUTCDate(),events=api.calendar(month,filter);
 s=title("カレンダー",btn("＋ 自由予定","edit","calendarEvent|"))+`<div class="chips"><button data-act="all" aria-pressed="${!filter.length}">すべて</button>${cats.map(c=>`<button data-act="filter" data-id="${c.id}" aria-pressed="${filter.includes(c.id)}">${E(c.name)}</button>`).join("")}</div>`+card(`<div class="row">${btn("‹","month","-1")}<h2>${y}年${m}月</h2>${btn("›","month","1")}</div><div class="calendar">${["日","月","火","水","木","金","土"].map(x=>`<small>${x}</small>`).join("")}${'<span></span>'.repeat(first)}${Array.from({length:n},(_,i)=>{const k=month+"-"+String(i+1).padStart(2,"0"),e=events.filter(x=>x.date===k);return `<button data-act="day" data-id="${k}" aria-pressed="${day===k}">${i+1}${e.length?`<small>${e.length}件</small>`:""}</button>`}).join("")}</div>`)+card('<h2>'+E(day||"今月の予定")+'</h2>'+events.filter(x=>!day||x.date===day).map(x=>`<div class="body"><p>${E(x.date+" "+(x.time||"")+"　"+x.title)}</p><small>${E(x.catIds.map(cat).join("・")||"対象なし")}</small> ${btn("詳細","edit",x.type+"|"+x.id)}</div>`).join(""));
 }
 if(route==="tests")s=title("開発試験")+card(btn("自動試験","tests","","primary")+btn("次回の保存失敗","fault")+(results.length?`<p>${results.filter(x=>x.ok).length}/${results.length} 合格</p><pre>${E(results.map(x=>(x.ok?"OK ":"NG ")+x.name).join("\n"))}</pre>`:""));
 root.innerHTML=(navigation.canBack()?'<div class="backline">'+btn("‹ 戻る","back","","back-button")+'</div>':"")+s;
}
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.go){go(b.dataset.go);return}const a=b.dataset.act,i=b.dataset.id||"";
 if(a==="go")go(i);else if(["edit","entry","benefit"].includes(a))go(a,i);else if(a==="renew")go("renew","membership|"+i);else if(a==="back")back();else if(a==="search"){query=document.getElementById("query").value;render()}else if(a==="filter"){filter=filter.includes(i)?filter.filter(x=>x!==i):[...filter,i];render()}else if(a==="all"){filter=[];render()}else if(a==="day"){day=day===i?"":i;render()}else if(a==="month"){const [y,m]=month.split("-").map(Number),d=new Date(Date.UTC(y,m-1+Number(i),1));month=d.toISOString().slice(0,7);day="";render()}else if(a==="tests"){results=medicalChecks(createMedical,cats,hospitals,seedMedical);render()}else if(a==="fault"){api.failNext();notice="次の保存を失敗させます";render()}});
for(const event of ["input","change"])root.addEventListener(event,e=>{if(e.target.closest("#form"))dirty=true});
root.addEventListener("submit",e=>{if(e.target.id!=="form")return;e.preventDefault();const f=new FormData(e.target),v=k=>String(f.get(k)??""),pdate=k=>({value:v(k+"-precision")==="unknown"?null:v(k+"-value"),precision:v(k+"-precision"),estimated:f.has(k+"-estimated")}),optional=k=>v(k+"-precision")==="unknown"?null:pdate(k),scope=()=>({mode:v("scopeMode"),catIds:v("scopeMode")==="selected"?cats.filter(c=>f.has("cat-"+c.id)).map(c=>c.id):[]}),doc=()=>({kind:v("doctorKind"),name:v("doctorName")});
 const t=editing.type,o=editing.source;let p,r;
 try{
 if(["medicine","examinationType","appointmentPurpose"].includes(t))p={name:v("name"),memo:v("memo")};
 if(t==="examination")p={catId:v("catId"),date:v("date"),hospitalId:v("hospitalId"),examinationTypeId:v("examinationTypeId"),title:v("title"),body:v("body")};
 if(t==="concern")p={scope:scope(),title:v("title"),body:v("body"),status:v("status"),statusReason:v("statusReason"),lineSent:f.has("lineSent")};
 if(t==="appointment")p={scope:scope(),hospitalId:v("hospitalId"),date:v("date"),time:v("time"),doctor:doc(),purposeIds:api.list("appointmentPurpose").filter(x=>f.has("purpose-"+x.id)).map(x=>x.id),purposeText:v("purposeText"),body:v("body")};
 if(t==="examinationPlan")p={catId:v("catId"),hospitalId:v("hospitalId")||null,examinationTypeId:v("examinationTypeId"),plannedDate:pdate("plannedDate"),title:v("title"),body:v("body")};
 if(t==="calendarEvent")p={scope:scope(),title:v("title"),eventDate:v("eventDate"),time:v("time")||null,body:v("body")};
 if(t==="membership"){const benefits=[];for(let i=0;f.has("benefit-name-"+i);i++){if(!v("benefit-name-"+i)&&!v("benefit-count-"+i))continue;benefits.push({id:editing.renew?null:o?.benefits[i]?.id||null,name:v("benefit-name-"+i),examinationTypeId:v("benefit-type-"+i)||null,allowedCount:Number(v("benefit-count-"+i))})}p={catId:v("catId"),hospitalId:v("hospitalId"),courseName:v("courseName"),joinedDate:optional("joinedDate"),renewalDate:optional("renewalDate"),expiryDate:optional("expiryDate"),feeYen:v("feeYen")===""?null:Number(v("feeYen")),membershipNo:v("membershipNo"),previousMembershipId:editing.renew?o.id:o?.previousMembershipId||null,benefits,body:v("body")}}
 if(t==="entry")r=api.appendConcern(A,{operationId:editing.operationId,id:o.id,revision:o.revision,body:v("body"),occurredAt:v("occurredAt")||null});
 else if(t==="benefit")r=api.useBenefits(A,{operationId:editing.operationId,membershipId:o.id,benefitIds:o.benefits.filter(b=>f.has("use-"+b.id)).map(b=>b.id),usedDate:v("usedDate"),memo:v("memo")});
 else r=api.save(A,{type:t,id:editing.id,revision:editing.revision,operationId:editing.operationId,payload:p});
 if(!r.ok){if(r.code==="CONFLICT")editing.operationId=crypto.randomUUID();throw Error(({VALIDATION_ERROR:"入力内容を確認してください。",BENEFIT_LIMIT:"利用回数の上限に達しています。登録していません。",WRITE_FAILED:"模擬保存に失敗。入力を保持しました。",CONFLICT:"競合控えを保存しました。"})[r.code]||r.code)}
 dirty=false;nextNotice="デモ保存 OK";const dest=t==="entry"?"concern":t==="benefit"?"membership":t;navigation.replace({...read(),route:dest,id:"",scroll:0});
 }catch(err){document.getElementById("error").textContent=err.message}});
render();
