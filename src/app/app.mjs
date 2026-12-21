import {createDemoData} from "./data.mjs";
const data=createDemoData(),$=id=>document.getElementById(id),view=$("view"),nav=$("nav"),header=$("header"),notice=$("notice");
const E=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const routeTypes={cats:"cat",hospitals:"hospital",visits:"visit",examinations:"examination",concerns:"concern",appointments:"appointment",membership:"membership",plans:"examinationPlan",events:"calendarEvent",notes:"note",medicine:"medicine",folders:"folder",tags:"tag",templates:"template",examtypes:"examinationType",purposes:"appointmentPurpose"};
const typeRoutes=Object.fromEntries(Object.entries(routeTypes).map(([k,v])=>[v,k]));
const names={home:"ホーム",add:"追加",menu:"メニュー",calendar:"カレンダー",search:"全体検索",favorites:"お気に入り",notifications:"通知",settings:"設定",booking:"病院の予約先",...Object.fromEntries(Object.entries(routeTypes).map(([k,v])=>[k,data.names[v]]))};
const icons={home:"⌂",concerns:"♡",add:"＋",calendar:"▦",menu:"☰",visits:"▤",examinations:"▧",notes:"▱",appointments:"◷",membership:"◇",medicine:"✚",hospitals:"＋",search:"⌕"};
const labels={unconfirmed:"未確認",confirmed:"確認済み",in_progress:"対応中",observing:"経過観察",resolved:"解決",unneeded:"対応不要"};
const closed=r=>["resolved","unneeded"].includes(r.status);
const today=(date=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",calendar:"gregory",numberingSystem:"latn",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
let state={route:"home",filter:[],q:"",month:today().slice(0,7),day:"",folder:"all",tags:[],concernMode:"open",unread:false},dirty=false,depth=0,editOp=null;
const btn=(label,action,value="",cls="",pressed=null)=>'<button type="button" class="'+E(cls)+'" data-action="'+E(action)+'" data-value="'+E(value)+'"'+(pressed===null?"":' aria-pressed="'+pressed+'"')+'>'+E(label)+'</button>';
const goBtn=(route,label=names[route])=>btn(label,"go",route);
const section=(title,body,right="")=>'<section class="section"><div class="section-head"><h2>'+E(title)+'</h2>'+right+'</div>'+body+'</section>';
const empty=(s="該当する記録はありません")=>'<p class="empty">'+E(s)+'</p>';
const catName=id=>data.get("cat",id)?.name??"不明";
const namesFor=ids=>ids.map(catName).join("・");
const stripes=ids=>'<span class="stripes" aria-hidden="true">'+(ids.length?ids:["neutral"]).map(id=>'<i class="'+E(id)+'"></i>').join("")+'</span>';
const item=(r,sub=null)=>'<button type="button" class="item" data-action="detail" data-value="'+E(r.type+"|"+r.id)+'">'+stripes(data.ids(r))+'<span><strong>'+E(data.title(r))+'</strong><small>'+E(sub??[data.date(r),namesFor(data.ids(r)),r.type==="concern"?labels[r.status]:""].filter(Boolean).join(" · "))+'</small></span><b>›</b></button>';
const rows=(rs,sub)=>rs.length?rs.map(r=>item(r,sub?.(r))).join(""):empty();
const links=rs=>'<div class="shortcuts">'+rs.map(r=>goBtn(r)).join("")+'</div>';
const avatar=c=>'<span class="avatar '+E(c.id)+'" aria-hidden="true">🐈</span>';
const catCards=()=>'<div class="cats">'+data.list("cat").map(c=>'<button class="catcard" data-action="detail" data-value="cat|'+E(c.id)+'">'+avatar(c)+'<strong>'+E(c.name)+'</strong>'+(c.death?'<small>思い出の記録</small>':'<small>プロフィール ›</small>')+'</button>').join("")+'</div>';
function head(title,right=""){return '<div class="heading"><h1>'+E(title)+'</h1>'+right+'</div>'}
function chips(){return '<div class="chips">'+btn("すべて","filter","", "",!state.filter.length)+data.list("cat").map(c=>btn("🐈 "+c.name,"filter",c.id,"",state.filter.includes(c.id))).join("")+'</div>'}
function searchBox(){return '<form id="search-form" class="search"><input name="query" type="search" placeholder="キーワード" aria-label="キーワード" value="'+E(state.q)+'"><button type="submit">検索</button></form>'}
function settings(){return data.settings()}
const freshState=(r="home",params={})=>({route:r,filter:[],q:"",month:today().slice(0,7),day:"",folder:"all",tags:[],concernMode:"open",unread:false,...params});
const navSession=crypto.randomUUID(),trail=new Map();let pending=null,restore=null,blockUntil=0;
const entry=()=>({nyanz:true,navSession,depth,state});
const url=()=>"#screen="+depth;
function remember(){trail.set(depth,state);history.replaceState(entry(),"",url())}
function changeState(patch){state={...state,...patch};remember();render()}
function cleanNav(){return !dirty||confirm("未保存の入力があります。破棄して移動しますか？")}
function clearPending(){if(pending){clearTimeout(pending.timer);pending=null}}
function arrive(target,at,{write=false}={}){clearPending();dirty=false;editOp=null;state=target;depth=at;trail.set(depth,state);if(write)remember();blockUntil=Date.now()+300;render();window.scrollTo(0,0)}
function route(r,params={}){
 if(pending||restore||!cleanNav())return;
 const next=freshState(r,params);
 if(state.route===next.route&&state.type===next.type&&state.id===next.id&&JSON.stringify(state.filter)===JSON.stringify(next.filter))return;
 dirty=false;editOp=null;for(const k of trail.keys())if(k>depth)trail.delete(k);
 state=next;depth++;trail.set(depth,state);history.pushState(entry(),"",url());render();window.scrollTo(0,0)
}
function back(){
 if(pending||restore||!cleanNav())return;
 dirty=false;editOp=null;
 if(depth<=0){arrive(freshState(),0,{write:true});return}
 const at=depth-1,target=trail.get(at)||freshState();
 pending={at,target,timer:setTimeout(()=>{if(pending)arrive(target,at,{write:true})},500)};
 try{history.back()}catch{arrive(target,at,{write:true})}
}
remember();
window.addEventListener("popstate",e=>{
 const h=e.state,valid=h?.nyanz&&h.navSession===navSession&&Number.isInteger(h.depth)&&h.depth>=0&&h.state?.route;
 if(restore){
  if(valid&&h.depth===restore.depth){clearTimeout(restore.timer);restore=null;return}
  clearTimeout(restore.timer);restore=null;remember();return;
 }
 if(pending){const p=pending;arrive(valid&&h.depth<=p.at?h.state:p.target,valid&&h.depth<=p.at?h.depth:p.at,{write:!valid||h.depth>p.at});return}
 if(valid&&h.depth===depth&&JSON.stringify(h.state)===JSON.stringify(state))return;
 if(dirty&&!confirm("未保存の入力があります。破棄して戻りますか？")){
  const delta=valid?depth-h.depth:1;
  restore={depth,timer:setTimeout(()=>{restore=null;remember()},500)};
  try{if(delta)history.go(delta);else{clearTimeout(restore.timer);restore=null;remember()}}catch{clearTimeout(restore.timer);restore=null;remember()}return
 }
 arrive(valid?h.state:freshState(),valid?h.depth:0,{write:!valid})
});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
function home(){const upcoming=data.list("appointment").filter(r=>data.date(r)>=today()).sort((a,b)=>(a.scheduled.date+a.scheduled.time).localeCompare(b.scheduled.date+b.scheduled.time));
const active=data.list("concern").filter(r=>!closed(r));
const blocks={cats:catCards(),appointments:section("次の通院予定",rows(upcoming.slice(0,3),r=>r.scheduled.date+" "+r.scheduled.time+" · "+namesFor(data.ids(r))),goBtn("appointments","一覧 ›")),concerns:section("気になること",rows(active.slice(0,3)),goBtn("concerns","一覧 ›")),booking:btn("病院の予約先を開く ›","go","booking","booking primary"),shortcuts:section("ショートカット",links(["visits","examinations","notes","membership","medicine","appointments"])),membership:section("健康診断・会員",rows(data.list("membership"))),recent:section("最近の追加・更新",rows(data.search().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,5)))};
return head("ホーム")+settings().homeSections.filter(x=>x.visible).sort((a,b)=>a.rank-b.rank).map(x=>blocks[x.key]).join("")}
function profile(c){const w=data.latest(c.id),rec=data.search([c.id]).filter(x=>x.type!=="cat"),up=data.list("appointment").filter(x=>data.ids(x).includes(c.id)&&data.date(x)>=today());return head(c.name,btn("編集","edit","cat|"+c.id))+section("プロフィール",'<div class="profile">'+avatar(c)+'<h2>'+E(c.name)+'</h2><p>'+E(data.body(c))+'</p><p class="muted">'+E(c.death?"思い出の記録":"")+'</p>'+(w?'<p>最新の診察時体重 <strong>'+E(w.weightGrams/1000)+' kg</strong><br><small>'+E(w.date)+'</small></p>':"")+'</div>')+(!c.death?section("次の通院予定",rows(up)):"")+section("記録を見る",'<div class="shortcuts">'+["visits","examinations","concerns","notes","appointments"].map(r=>btn(names[r],"catroute",r+"|"+c.id)).join("")+'</div>')+section("最近の記録",rows(rec.slice(0,8)))}
function listScreen(type){let rs=data.list(type).filter(r=>data.matches(r,state.filter,state.q));let extra="";
if(type==="concern"){extra='<div class="chips">'+[["open","未終了"],["closed","終了"],["all","すべて"]].map(([k,l])=>btn(l,"concernMode",k,"",state.concernMode===k)).join("")+'</div>';rs=rs.filter(r=>state.concernMode==="all"||(state.concernMode==="closed")===closed(r))}
if(type==="note"){extra='<div class="chips">'+btn("すべて","folder","all","",state.folder==="all")+btn("未分類","folder","","",state.folder==="")+data.list("folder").map(f=>btn(f.name,"folder",f.id,"",state.folder===f.id)).join("")+'</div><div class="chips">'+data.list("tag").map(t=>btn("#"+t.name,"tag",t.id,"",state.tags.includes(t.id))).join("")+'</div>';const result=data.noteQuery({keywords:state.q,catFilter:state.filter,tagIds:state.tags,...(state.folder==="all"?{}:{folderId:state.folder||null})});rs=result.ok?result.data:[]}
else rs.sort((a,b)=>type==="appointment"?data.date(a).localeCompare(data.date(b)):data.date(b).localeCompare(data.date(a)));
const format=type==="visit"?(state.visitMode??"full"):type==="examination"?(state.examMode??"material"):null;
if(format)extra+='<div class="chips">'+(type==="visit"?[["full","全文"],["list","一覧"],["card","カード"]]:[["material","資料"],["list","一覧"],["full","全文"]]).map(([k,l])=>btn(l,"format",k,"",format===k)).join("")+'</div>';
const add=editable.includes(type)?btn("＋ 追加","new",type,"primary"):"";
return head(data.names[type],add)+(["cat","hospital","medicine","folder","tag","template","examinationType","appointmentPurpose"].includes(type)?"":chips())+searchBox()+extra+(rs.length?rs.map(r=>section((type==="note"&&settings().notePins.some(x=>x.noteId===r.id)?"📌 ":"")+data.names[type],item(r)+((format==="full"||format==="card"||type==="note")?'<p class="record-body">'+E(format==="card"?data.body(r).slice(0,90):type==="note"?data.body(r).slice(0,160):data.body(r))+'</p>':format==="material"?'<p class="empty">資料なし（添付未接続）</p>':""))).join(""):section("記録",empty(state.q?"検索結果 0件":"記録なし")))}
function detail(r){if(!r)return head("記録が見つかりません")+empty();if(r.type==="cat")return profile(r);const isFav=settings().favorites.some(x=>x.target.type===r.type&&x.target.id===r.id);
let fields=[["日付",data.date(r)],["対象猫",namesFor(data.ids(r))],["病院",r.hospitalNameSnapshot],["担当医",r.doctor?.nameSnapshot],["時刻",r.scheduled?.time??r.time],["状態",labels[r.status]],["LINE済み",r.type==="concern"?(r.lineSent?"はい":"いいえ"):null],["検査種類",r.typeNameSnapshot],["かかりつけ",r.type==="hospital"?(r.isPrimary?"はい":"いいえ"):null],["担当医",r.primaryDoctorName]];
let body=fields.filter(([,v])=>v!==null&&v!==undefined&&v!=="").map(([l,v])=>'<p><small>'+E(l)+'</small><br>'+E(v)+'</p>').join("");
if(r.type==="visit")body+=r.cats.map(c=>'<div class="record-body"><h3>'+E(catName(c.catId))+'　'+E(c.weightGrams===null?"体重未入力":c.weightGrams/1000+" kg")+'</h3><p>'+E(data.text(c.body))+'</p></div>').join("")+'<h3>共通メモ</h3><p>'+E(data.text(r.commonBody))+'</p>';
else body+='<p class="record-body">'+E(data.body(r))+'</p>';
return head(data.names[r.type],'<div class="actions">'+btn(isFav?"★":"☆","favorite",r.type+"|"+r.id)+(editable.includes(r.type)?btn("編集","edit",r.type+"|"+r.id):"")+'</div>')+section(data.title(r),body+(r.type==="note"?btn(settings().notePins.some(x=>x.noteId===r.id)?"ピン解除":"ピン留め","pin",r.type+"|"+r.id):""))}
const editable=["cat","hospital","visit","examination","concern","appointment","note","calendarEvent","medicine","folder","tag","template","examinationType","appointmentPurpose"];
const field=(l,n,v="",type="text",req=false)=>'<label>'+E(l)+'<input name="'+E(n)+'" type="'+E(type)+'" value="'+E(v??"")+'"'+(req?" required":"")+'></label>';
const area=(l,n,v="")=>'<label>'+E(l)+'<textarea name="'+E(n)+'" rows="4">'+E(v)+'</textarea></label>';
const select=(l,n,opts,v="")=>'<label>'+E(l)+'<select name="'+E(n)+'">'+opts.map(([k,t])=>'<option value="'+E(k)+'"'+(k===v?" selected":"")+'>'+E(t)+'</option>').join("")+'</select></label>';
const check=(l,n,on=false,v="1")=>'<label class="check"><input type="checkbox" name="'+E(n)+'" value="'+E(v)+'"'+(on?" checked":"")+'>'+E(l)+'</label>';
const opts=t=>data.list(t).map(x=>[x.id,x.name??data.title(x)]);
const pd=v=>v?{value:v,precision:"day",estimated:false}:null;
function editor(){const type=state.type,r=state.id?data.get(type,state.id):null;if(!editable.includes(type)||state.id&&!r)return head("未対応の編集")+empty();
if(!editOp)editOp=crypto.randomUUID();const value=(k)=>r?.[k]??"",txt=k=>data.text(r?.[k]),selected=r?data.ids(r):state.filter;
let s="",scope=()=>'<fieldset><legend>対象猫</legend>'+select("対象の種類","scope",[["selected","猫を選択"],["all","全員共通"],...(["note","calendarEvent"].includes(type)?[["none","指定なし"]]:[])],r?.scope?.mode??(selected.length?"selected":type==="note"?"none":"selected"))+data.list("cat").map(c=>check(c.name,"cats",selected.includes(c.id),c.id)).join("")+'</fieldset>';
const hospital=(optional=false)=>select("病院","hospital",[...(optional?[["","未指定"]]:[]),...opts("hospital")],value("hospitalId")||(!optional?opts("hospital")[0]?.[0]:""));
if(type==="cat")s=field("名前","name",value("name"),"text",true)+field("誕生日（年月日）","birth",r?.birth?.precision==="day"?r.birth.value:"","date")+field("お迎え日（年月日）","arrival",r?.arrival?.precision==="day"?r.arrival.value:"","date")+field("命日（年月日）","death",r?.death?.precision==="day"?r.death.value:"","date")+area("メモ","memo",txt("memo"))+'<p class="muted">部分日付は既存値を維持。編集機能は後続。</p>';
else if(type==="hospital")s=field("病院名","name",value("name"),"text",true)+check("かかりつけ","primary",r?.isPrimary)+field("担当医名","doctor",value("primaryDoctorName"))+area("メモ","memo",txt("memo"));
else if(type==="visit")s=field("診察日","date",r?.date?.value??today(),"date",true)+hospital()+select("担当医","doctorKind",[["none","未指定"],["primary","かかりつけ医"],["other","その他"]],r?.doctor?.kind??"none")+field("担当医名","doctor",r?.doctor?.nameSnapshot??"")+'<fieldset><legend>猫別の診察記録</legend>'+data.list("cat").map(c=>{const x=r?.cats.find(x=>x.catId===c.id);return '<div class="record-body">'+check(c.name,"cats",selected.includes(c.id),c.id)+field("体重（kg）","weight-"+c.id,x?.weightGrams==null?"":x.weightGrams/1000)+area("猫別メモ","body-"+c.id,data.text(x?.body))+'</div>'}).join("")+'</fieldset>'+area("共通メモ","common",txt("commonBody"));
else if(type==="examination")s=field("検査日","date",r?.date?.value??today(),"date",true)+select("猫","cat",opts("cat"),value("catId")||selected[0]||opts("cat")[0]?.[0])+hospital()+select("検査種類","examtype",opts("examinationType"),value("examinationTypeId")||opts("examinationType")[0]?.[0])+field("タイトル","title",value("title"))+area("本文","body",txt("body"));
else if(type==="concern")s=field("タイトル","title",value("title"),"text",true)+scope()+select("状態","status",Object.entries(labels),r?.status??"unconfirmed")+field("状態の補足","reason",value("statusReason"))+check("LINE済み","line",r?.lineSent)+area("本文","body",txt("body"));
else if(type==="appointment")s=field("予約日","date",r?.scheduled?.date??today(),"date",true)+field("時間","time",r?.scheduled?.time??"10:00","time",true)+scope()+hospital()+select("担当医","doctorKind",[["none","未指定"],["primary","かかりつけ医"],["other","その他"]],r?.doctor?.kind??"none")+field("担当医名","doctor",r?.doctor?.nameSnapshot??"")+'<fieldset><legend>予約目的</legend>'+opts("appointmentPurpose").map(([id,name])=>check(name,"purposes",r?.purposes?.some(x=>x.purposeId===id),id)).join("")+'</fieldset>'+field("自由入力の目的","purpose",value("purposeText"))+area("メモ","body",txt("body"));
else if(type==="note")s=field("タイトル","title",value("title"))+scope()+hospital(true)+select("フォルダ","folder",[["","未分類"],...opts("folder")],value("folderId"))+'<fieldset><legend>タグ</legend>'+opts("tag").map(([id,name])=>check(name,"tags",r?.tagIds?.includes(id),id)).join("")+'</fieldset>'+area("本文","body",txt("body"));
else if(type==="calendarEvent")s=field("タイトル","title",value("title"),"text",true)+field("日付","date",value("eventDate")||state.day||today(),"date",true)+field("時刻（任意）","time",value("time"),"time")+scope()+area("メモ","body",txt("body"));
else if(type==="folder")s=field("名前","name",value("name"),"text",true)+select("親フォルダ","parent",[["","なし"],...opts("folder").filter(([id])=>id!==r?.id)],value("parentId"));
else if(type==="tag")s=field("名前","name",value("name"),"text",true)+field("色（任意、#RRGGBB）","color",value("color"));
else s=field("名前","name",value("name"),"text",true)+area("本文・メモ","body",txt(type==="template"?"body":"memo"));
return head(data.names[type]+(r?"の編集":"の追加"),btn("キャンセル","back"))+'<form id="edit-form" class="section">'+s+'<p id="form-error" class="error" role="alert"></p><button class="primary wide" type="submit">保存（架空データ）</button></form>'}
function saveForm(form){const f=new FormData(form),g=k=>String(f.get(k)??""),all=k=>f.getAll(k).map(String),has=k=>f.has(k),type=state.type,r=state.id?data.get(type,state.id):null;
const scope=()=>({mode:g("scope"),catIds:g("scope")==="selected"?all("cats"):[]});
let p;
if(type==="cat"){const d=k=>g(k)?pd(g(k)):r?.[k]&&r[k].precision!=="day"?r[k]:null;p={name:g("name"),birth:d("birth"),arrival:d("arrival"),death:d("death"),memo:g("memo")}}
else if(type==="hospital")p={name:g("name"),isPrimary:has("primary"),primaryDoctorName:g("doctor"),memo:g("memo")};
else if(type==="visit")p={date:g("date"),hospitalId:g("hospital"),doctorKind:g("doctorKind"),doctorName:g("doctor"),cats:all("cats").map(id=>{const w=g("weight-"+id).trim();if(w&&!/^\d+(\.\d{1,3})?$/.test(w))throw Error("体重はkgで小数第3位まで入力してください");return {catId:id,weightGrams:w?Math.round(Number(w)*1000):null,body:g("body-"+id)}}),commonBody:g("common")};
else if(type==="examination")p={catId:g("cat"),date:g("date"),hospitalId:g("hospital"),examinationTypeId:g("examtype"),title:g("title"),body:g("body")};
else if(type==="concern")p={scope:scope(),title:g("title"),body:g("body"),status:g("status"),statusReason:g("reason"),lineSent:has("line")};
else if(type==="appointment")p={scope:scope(),hospitalId:g("hospital"),date:g("date"),time:g("time"),doctor:{kind:g("doctorKind"),name:g("doctor")},purposeIds:all("purposes"),purposeText:g("purpose"),body:g("body")};
else if(type==="note")p={title:g("title"),scope:scope(),hospitalId:g("hospital")||null,folderId:g("folder")||null,tagIds:all("tags"),body:g("body")};
else if(type==="calendarEvent")p={scope:scope(),title:g("title"),eventDate:g("date"),time:g("time")||null,body:g("body")};
else if(type==="folder")p={name:g("name"),parentId:g("parent")||null};
else if(type==="tag")p={name:g("name"),color:g("color")||null};
else p=type==="template"?{name:g("name"),body:g("body")}:{name:g("name"),memo:g("body")};
const result=data.save(type,p,r,editOp);if(!result.ok){if(result.code==="CONFLICT")editOp=crypto.randomUUID();throw Error(result.code==="VALIDATION_ERROR"?"必須項目・入力値を確認してください。":result.code+"：入力は保持されています。")}
dirty=false;editOp=null;state={...state,route:"detail",type,id:result.item.id};remember();render();notice.textContent="架空データをメモリに保存しました";window.scrollTo(0,0)}
function calendar(){const [y,m]=state.month.split("-").map(Number),n=new Date(Date.UTC(y,m,0)).getUTCDate(),start=new Date(Date.UTC(y,m-1,1)).getUTCDay(),events=data.calendar(state.month,state.filter),key=d=>state.month+"-"+String(d).padStart(2,"0"),selected=events.filter(e=>!state.day||e.date===state.day);
return head("カレンダー",btn("＋ 自由予定","new","calendarEvent"))+chips()+section(y+"年"+m+"月",'<div class="calendar">'+["日","月","火","水","木","金","土"].map(x=>'<div class="weekday">'+x+'</div>').join("")+Array.from({length:start},()=>'<span></span>').join("")+Array.from({length:n},(_,i)=>{const d=i+1,k=key(d),ev=events.filter(x=>x.date===k);return '<button class="day" data-action="day" data-value="'+k+'" aria-pressed="'+(state.day===k)+'"><strong>'+d+'</strong>'+ev.slice(0,2).map(e=>'<small>'+stripes(e.catIds)+E([e.time,e.title].filter(Boolean).join(" "))+'</small>').join("")+(ev.length>2?'<small>ほか'+(ev.length-2)+'件</small>':"")+'</button>'}).join("")+'</div>',btn("‹","month","-1")+btn("›","month","1"))+section(state.day||"今月の予定",selected.length?selected.map(e=>item(data.get(e.type,e.id),e.date+" "+(e.time||"")+" · "+namesFor(e.catIds))).join(""):empty("予定なし"))}
function notifications(){const list=data.notifications.list(data.actor,state.unread).data;return head("通知",btn("すべて既読","readAll"))+'<div class="chips">'+btn("全件","unread","0","",!state.unread)+btn("未読 "+list.unreadCount,"unread","1","",state.unread)+'</div>'+section("通知一覧",list.items.length?list.items.map(n=>'<button class="item '+(!n.readAt?"unread":"")+'" data-action="notification" data-value="'+E(n.id)+'"><span>'+E(n.readAt?"":"●")+'</span><span><strong>'+E(n.summary)+'</strong><small>'+E(n.createdAt.slice(0,10))+'</small></span><b>›</b></button>').join(""):empty())}
function settingsScreen(){const s=settings(),keys=["cats","appointments","concerns","booking","shortcuts","membership","recent"],labels=["猫プロフィール","次の通院予定","気になること","病院予約ボタン","ショートカット","健康診断・会員期限","最近の追加・更新"],choices=Object.keys(icons).filter(k=>!["home","menu"].includes(k)).map(k=>[k,names[k]]);
return head("設定")+section("個人設定",'<form id="settings-form">'+select("明暗モード","theme",[["system","端末に合わせる"],["light","ライト"],["dark","ダーク"]],s.appearance.colorMode)+'<h3>ホームの表示項目</h3>'+keys.map((k,i)=>check(labels[i],"home",s.homeSections.find(x=>x.key===k)?.visible,k)).join("")+'<h3>下部メニュー（中央3枠）</h3>'+[1,2,3].map(i=>select(i+"枠目","nav"+i,choices,s.bottomNav[i])).join("")+'<p id="settings-error" class="error"></p><button class="primary wide" type="submit">設定を保存</button></form>')}
function render(){notice.textContent="";document.body.dataset.theme=settings().appearance.colorMode;const unread=data.notifications.list(data.actor).data.unreadCount;header.innerHTML='<div class="actions">'+((depth||state.route==="edit")?btn("‹ 戻る","back","","ghost"):"")+'<strong>Nyanz Manager</strong></div><div class="actions">'+btn("☆","go","favorites","ghost")+btn("検索","go","search","ghost")+btn("通知"+(unread?" "+unread:""),"go","notifications","ghost")+'</div>';
const r=state.route;nav.hidden=r==="edit";nav.innerHTML=settings().bottomNav.map(k=>'<button data-action="go" data-value="'+E(k)+'" aria-current="'+(r===k?"page":"false")+'"><b>'+E(icons[k]||"·")+'</b>'+E(names[k])+'</button>').join("");
let content;if(r==="home")content=home();else if(r==="detail")content=detail(data.get(state.type,state.id));else if(r==="edit")content=editor();else if(routeTypes[r])content=listScreen(routeTypes[r]);else if(r==="calendar")content=calendar();else if(r==="search")content=head("全体検索")+chips()+searchBox()+section("検索結果",rows(data.search(state.filter,state.q)));else if(r==="favorites")content=head("お気に入り")+section("登録済み",rows(settings().favorites.map(x=>data.get(x.target.type,x.target.id)).filter(Boolean)));else if(r==="notifications")content=notifications();else if(r==="settings")content=settingsScreen();else if(r==="booking")content=head("病院の予約先")+section("病院",rows(data.list("hospital"))+'<p class="muted">予約先URL・電話の登録は未接続です。外部予約は行いません。</p>');else if(r==="add")content=head("追加")+section("記録を追加",'<div class="shortcuts">'+["visit","examination","concern","appointment","note","calendarEvent","cat","hospital"].map(t=>btn(data.names[t],"new",t)).join("")+'</div>');else if(r==="menu")content=head("メニュー")+section("記録・管理",links(["cats","visits","examinations","concerns","appointments","calendar","notes","membership","plans","medicine","hospitals"]))+section("マスタ管理",links(["folders","tags","templates","examtypes","purposes"]))+section("個人設定",links(["settings","favorites","search","notifications"]))+section("準備中",'<p class="muted">認証・Drive保存・添付資料・ごみ箱・バックアップ・Appleメモ移行は本体接続前です。</p>');else content=empty("画面未実装");view.innerHTML=content}
document.addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(!b)return;const a=b.dataset.action,v=b.dataset.value;if(pending||restore)return;if(Date.now()<blockUntil&&["new","edit","detail","catroute"].includes(a))return;if(a==="go")route(v);else if(a==="back")back();else if(a==="detail"){const [type,id]=v.split("|");route("detail",{type,id})}else if(a==="new")route("edit",{type:v,filter:state.filter,day:state.day});else if(a==="edit"){const [type,id]=v.split("|");route("edit",{type,id})}else if(a==="catroute"){const [r,id]=v.split("|");route(r,{filter:[id]})}else if(a==="filter")changeState({filter:!v?[]:state.filter.includes(v)?state.filter.filter(x=>x!==v):[...state.filter,v]});else if(a==="folder")changeState({folder:v});else if(a==="tag")changeState({tags:state.tags.includes(v)?state.tags.filter(x=>x!==v):[...state.tags,v]});else if(a==="concernMode")changeState({concernMode:v});else if(a==="format")changeState(state.route==="visits"?{visitMode:v}:{examMode:v});else if(a==="favorite"||a==="pin"){const [t,id]=v.split("|");const result=data.mark(data.get(t,id),a);render();notice.textContent=result.ok?"設定を更新しました":result.code}else if(a==="month"){const [y,m]=state.month.split("-").map(Number);changeState({month:new Date(Date.UTC(y,m-1+Number(v),1)).toISOString().slice(0,7),day:""})}else if(a==="day")changeState({day:state.day===v?"":v});else if(a==="unread")changeState({unread:v==="1"});else if(a==="readAll"){data.notifications.markAll(data.actor);render()}else if(a==="notification"){const n=data.notifications.mark(data.actor,v);if(n.ok&&n.data.target&&data.get(n.data.target.type,n.data.target.id))route("detail",n.data.target);else render()}});
document.addEventListener("input",e=>{if(e.target.closest("#edit-form"))dirty=true});
document.addEventListener("change",e=>{if(e.target.closest("#edit-form"))dirty=true});
document.addEventListener("submit",e=>{e.preventDefault();const f=e.target;if(f.id==="search-form"){changeState({q:String(new FormData(f).get("query")??"")});return}if(f.id==="edit-form"){try{saveForm(f)}catch(err){$("form-error").textContent=err.message}return}if(f.id==="settings-form"){const x=new FormData(f),s=settings(),visible=x.getAll("home"),r=data.updateSettings({appearance:{colorMode:x.get("theme")},homeSections:s.homeSections.map(h=>({...h,visible:visible.includes(h.key)})),bottomNav:["home",x.get("nav1"),x.get("nav2"),x.get("nav3"),"menu"]});if(r.ok){render();notice.textContent="個人設定を更新しました"}else $("settings-error").textContent="同じ機能を複数の下部メニューに設定できません。"}});
render();
