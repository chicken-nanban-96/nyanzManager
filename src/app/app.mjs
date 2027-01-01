import {createMaintenance} from "./maintenance.mjs?v=0.1.30";
import {fixtureName,marks,editableDoc,packetFromRows,mediaStore} from "./rich.mjs?v=0.1.16";
import {createDemoData} from "./data.mjs?v=0.1.31";
import {getConnectedAppData} from "./app-context.mjs";
import {createConnectedImport} from "./connected-import.mjs";
import {createLocalNotifications} from "./local-notifications.mjs";
import {createPushClient} from "./push-client.mjs";
const data=(typeof getConnectedAppData==="function"&&getConnectedAppData())||createDemoData(),connected=data.mode==="CONNECTED_SYNTHETIC_ONLY",maintenance=connected?null:createMaintenance(data),$=id=>document.getElementById(id),view=$("view"),nav=$("nav"),header=$("header"),notice=$("notice");
const accountLogout=$("google-logout"),accountParking=$("account-parking");
const connectedImport=connected?createConnectedImport(data):null,localNotices=connected?createLocalNotifications():null;
const pushClient=connected&&data.push?createPushClient({api:data.push}):null;
let pushSummary=null;
const activeMedia=connected?data.media:mediaStore,mediaName=id=>activeMedia.get(id)?.name??fixtureName(id),mediaLookup=connected?id=>activeMedia.get(id):null;
const E=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const routeTypes={cats:"cat",hospitals:"hospital",visits:"visit",examinations:"examination",concerns:"concern",appointments:"appointment",membership:"membership",plans:"examinationPlan",events:"calendarEvent",notes:"note",medicine:"medicine",folders:"folder",tags:"tag",templates:"template",examtypes:"examinationType",purposes:"appointmentPurpose"};
const typeRoutes=Object.fromEntries(Object.entries(routeTypes).map(([k,v])=>[v,k]));
const names={attachments:"添付ファイル一覧",conflicts:"競合した記録",catAppearance:"猫の表示設定",relationPicker:"関連記録を追加",recordHistory:"編集履歴",tagMerge:"タグ統合",notificationSettings:"通知設定",ics:"カレンダー出力",trash:"ごみ箱",backup:"バックアップ",migration:"Appleメモ移行",home:"ホーム",add:"追加",menu:"メニュー",calendar:"カレンダー",search:"全体検索",favorites:"お気に入り",notifications:"通知",settings:"設定",booking:"病院の予約先",allBooking:"ALL動物病院の予約",...Object.fromEntries(Object.entries(routeTypes).map(([k,v])=>[k,data.names[v]]))};
const icons={home:"⌂",concerns:"▤",add:"＋",calendar:"▦",menu:"☰",visits:"▤",examinations:"▧",notes:"▱",appointments:"◷",membership:"◇",medicine:"✚",hospitals:"＋",search:"⌕"};

const shellPaths={"home":"<path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z\"/>","concerns":"<rect x=\"6\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M3 7h5M3 12h5M3 17h5M11 8h6m-6 4h6m-6 4h4\"/>","add":"<path d=\"M12 3v18M3 12h18\"/>","calendar":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 3v4m10-4v4M3 10h18m-13 4h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01M16 17h.01\"/>","menu":"<path d=\"M3 5h18M3 12h18M3 19h18\"/>","back":"<path d=\"m15 18-6-6 6-6\"/>","favorites":"<path d=\"m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9z\"/>","drafts":"<path d=\"M12 20H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l5 5v4M13 2v6h5m-4 14 1-4 5-5 3 3-5 5z\"/>","search":"<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\"/><path d=\"m16 16 5 5\"/>","notifications":"<path d=\"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4\"/>","visits":"<rect x=\"4\" y=\"5\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"M9 3h6v4H9zM8 12h8m-8 4h6\"/>","examinations":"<path d=\"M9 3h6M10 3v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 16h10\"/>","notes":"<path d=\"M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h5\"/>","appointments":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 6v6l4 2\"/>","membership":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M3 10h18M7 15h4\"/>","medicine":"<path d=\"M8 3h8v5h5v8h-5v5H8v-5H3V8h5z\"/>","hospitals":"<path d=\"M4 21V3h16v18M2 21h20M9 8h6m-3-3v6M9 21v-6h6v6\"/>"};
Object.assign(shellPaths,{"cats":"<path d=\"M4 11V4l6 4h4l6-4v7c1 2 1 7-3 9H7c-4-2-4-7-3-9Z\"/><path d=\"M8 13h.01M16 13h.01M11 16h2m-1 0v2\"/>","plans":"<rect x=\"4\" y=\"5\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"M8 3v4m8-4v4M4 10h16m-12 5 2 2 5-5\"/>","events":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 3v4m10-4v4M3 10h18m5 5h-4m-2-2v4\"/>","folders":"<path d=\"M3 6h7l2 2h9v12H3z\"/>","tags":"<path d=\"M3 4h8l10 10-7 7L3 10Z\"/><circle cx=\"7.5\" cy=\"8\" r=\"1\"/>","templates":"<rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M8 7h8M8 11h8M8 15h4\"/>","examtypes":"<path d=\"M5 3h14M8 3v8l-3 7a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-3-7V3M7 16h10\"/>","purposes":"<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"m7 11 2 2 4-4m1 3h3m-10 4h10\"/>","settings":"<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M10 3h4l1 3 3 1 3 3v4l-3 1-1 3-3 3h-4l-1-3-3-1-3-3v-4l3-1 1-3z\"/>","trash":"<path d=\"M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7\"/>","backup":"<path d=\"M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5\"/>","attachments":"<path d=\"m8 13 7-7a4 4 0 0 1 6 6L11 22a6 6 0 0 1-8-8L13 4a2 2 0 0 1 3 3l-9 9\"/>","migration":"<rect x=\"3\" y=\"3\" width=\"12\" height=\"18\" rx=\"2\"/><path d=\"M6 7h6m-6 4h6m4 5h6m-3-3 3 3-3 3\"/>","conflicts":"<path d=\"M12 3 2 20h20zM12 9v5m0 3h.01\"/>","booking":"<path d=\"M13 4h7v7m0-7-9 9m8 0v7H4V5h7\"/>"});
shellPaths.allBooking=shellPaths.booking;
const shellIcon=k=>'<svg class="shell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(shellPaths[k]||shellPaths.menu)+'</svg>';
const shellButton=(k,label,action="go",value=k,count=0,current=null)=>'<button type="button" class="shell-button" data-action="'+E(action)+'" data-value="'+E(value)+'" aria-label="'+E(label+(count?'（'+count+'件）':''))+'" title="'+E(label)+'"'+(current===null?'':' aria-current="'+(current?'page':'false')+'"')+'>'+shellIcon(k)+(count?'<span class="shell-count" aria-hidden="true">'+(count>99?'99+':count)+'</span>':'')+'</button>';
const labels={unconfirmed:"未確認",confirmed:"確認済み",in_progress:"対応中",observing:"経過観察中",resolved:"解決済み",unneeded:"不要"};
const closed=r=>["resolved","unneeded"].includes(r.status);
const today=(date=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",calendar:"gregory",numberingSystem:"latn",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
let state={route:"home",filter:[],q:"",month:today().slice(0,7),day:"",folder:"all",tags:[],concernMode:"open",unread:false},dirty=false,depth=0,editOp=null;
// A non-interactive, screen-reader-hidden indicator distinguishes selection
// controls from action buttons even when the selection is off.
const selectionIndicator='<i class="selection-indicator" aria-hidden="true"></i>';
// These choices are mutually exclusive. Other pressed buttons are independent
// toggles/multi-select filters. Keep the existing interaction and ARIA states.
const radioIndicator='<i class="selection-indicator selection-radio" aria-hidden="true"></i>';
const radioActions=new Set(["noteSort","medicineSort","listSort","appointmentMode","concernMode","tagMode","format","medicineFormat","mediaSize","calendarMode","calendarRange","calendarSpan","unread","attachmentKind","attachmentSort","backupSchedule"]);
const btn=(label,action,value="",cls="",pressed=null)=>'<button type="button" class="'+E(cls)+'" data-action="'+E(action)+'" data-value="'+E(value)+'"'+(pressed===null?"":' aria-pressed="'+pressed+'"')+'>'+(pressed===null?"":radioActions.has(action)?radioIndicator:selectionIndicator)+E(label)+'</button>';
const goBtn=(route,label=names[route])=>btn(label,"go",route);
const section=(title,body,right="")=>'<section class="section'+(title==="記録の管理"?' record-management':'')+'"><div class="section-head"><h2>'+E(title)+'</h2>'+right+'</div>'+body+'</section>';
const empty=(s="該当する記録はありません")=>'<p class="empty">'+E(s)+'</p>';
const catName=id=>data.get("cat",id)?.name??"不明";
const namesFor=ids=>ids.map(catName).join("・");
const palette=["#6b8975","#ba865c","#8794b2","#b66d79","#977eb4","#498e99","#b49a43","#6b6b6b"];
const catColor=id=>{const n=palette.indexOf(data.get("cat",id)?.color);return n<0?"neutral":"color-"+n};
const stripes=ids=>'<span class="stripes" aria-hidden="true">'+(ids.length?ids:["neutral"]).map(id=>'<i class="'+catColor(id)+'"></i>').join("")+'</span>';
function displayDate(value,a=settings().appearance){
 const m=/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(String(value??""));if(!m)return value??"";
 const [,y,mo,d]=m;if(!mo)return a.dateFormat==="japanese"?y+"年":y;
 let result=a.dateFormat==="japanese"?y+"年"+Number(mo)+"月"+(d?Number(d)+"日":""):[y,mo,d].filter(Boolean).join(a.dateFormat==="hyphen"?"-":"/");
 if(d&&a.weekday){const date=new Date(value+"T00:00:00Z");if(Number.isFinite(+date)&&date.toISOString().slice(0,10)===value)result+="（"+"日月火水木金土"[date.getUTCDay()]+"）"}return result;
}
const appearanceThemes=[["natural_simple","ナチュラル×シンプル"],["natural","ナチュラル"],["simple","シンプル"],["dark","ダーク"]];
function appearanceDataset(a){return {theme:a.theme==="dark"?"dark":a.colorMode,palette:a.theme,font:a.fontSize,bodyFont:a.bodyFontSize,density:a.density,thumbnail:a.thumbnailSize}}
function appearanceInput(x){return {theme:x.get("appearanceTheme"),colorMode:x.get("theme"),fontSize:x.get("fontSize"),bodyFontSize:x.get("bodyFontSize"),density:x.get("density"),thumbnailSize:x.get("thumbnailSize"),dateFormat:x.get("dateFormat"),weekday:x.has("weekday"),relativeDate:x.has("relativeDate")}}
function previewAppearance(form){const p=$("appearance-preview");if(!p)return;const a=appearanceInput(new FormData(form));Object.assign(p.dataset,appearanceDataset(a));const d=$("appearance-preview-date");if(d)d.textContent=displayDate("2026-12-20",a)}
const defaultAppearance=()=>({theme:"natural_simple",colorMode:"system",fontSize:"standard",bodyFontSize:"standard",density:"standard",thumbnailSize:"standard",dateFormat:"slash",weekday:true,relativeDate:true});
const isFavorite=r=>settings().favorites.some(x=>x.target.type===r.type&&x.target.id===r.id);
const favoriteAction=r=>{const isFav=isFavorite(r);return '<button type="button" class="favorite-action" data-action="favorite" data-value="'+E(r.type+"|"+r.id)+'" aria-pressed="'+isFav+'" aria-label="'+(isFav?"お気に入りから解除":"お気に入りに登録")+'" title="'+(isFav?"お気に入りから解除":"お気に入りに登録")+'">'+(isFav?"★":"☆")+'</button>'};
const favoriteMark=r=>isFavorite(r)?'<span class="record-favorite-mark" role="img" aria-label="お気に入り" title="お気に入り">★</span>':"";
const item=(r,sub=null,prefix="")=>'<button type="button" class="item" data-action="detail" data-value="'+E(r.type+"|"+r.id)+'">'+stripes(data.ids(r))+'<span><strong>'+E(prefix+data.title(r))+favoriteMark(r)+'</strong><small>'+E(sub??[displayDate(data.date(r)),namesFor(data.ids(r)),r.type==="concern"?[labels[r.status],r.lineSent?"LINE済み":""].filter(Boolean).join(" · "):""].filter(Boolean).join(" · "))+'</small></span><b>›</b></button>';
const rows=(rs,sub)=>rs.length?rs.map(r=>item(r,sub?.(r))).join(""):empty();
const featureButton=(route,label=names[route],action="go",value=route)=>'<button type="button" class="feature-button" data-action="'+E(action)+'" data-value="'+E(value)+'">'+shellIcon(route)+'<span>'+E(label)+'</span></button>';
const links=(rs,extra="")=>'<div class="shortcuts">'+rs.map(r=>featureButton(r)).join("")+extra+'</div>';
function previewMarkup(m,name,cls="",placeholder=""){if(!m?.mime.startsWith("image/"))return placeholder;const src=connected?activeMedia.thumbnailUrl(m.id):activeMedia.url(m.id);const img=src?'<img class="'+E(cls)+'" src="'+E(src)+'" alt="'+E(name)+'" loading="lazy">':"";return connected&&(!src||activeMedia.thumbnailNeedsSync(m.id))?'<span data-lazy-preview="'+E(m.id)+'" data-preview-class="'+E(cls)+'" data-preview-alt="'+E(name)+'">'+(img||placeholder)+'</span>':img||placeholder}
 const avatar=(c,photoId=c.representativeUseId)=>{const a=(c.photos||[]).find(x=>x.id===photoId)||c.photos?.[0],m=a&&activeMedia.get(a.attachmentId),framing=c.photoFraming||{},mode=framing.mode==="contain"?"contain":"cover",position=["center","top","bottom","left","right"].includes(framing.position)?framing.position:"center";return '<span class="avatar '+catColor(c.id)+' shape-'+E(["round","square","rounded"].includes(c.photoShape)?c.photoShape:"rounded")+'" aria-hidden="true">'+previewMarkup(m,"","photo-"+mode+" photo-"+position,"🐈")+'</span>'};
const catCards=()=>'<div class="cats">'+data.list("cat").map(c=>'<button class="catcard" data-action="detail" data-value="cat|'+E(c.id)+'">'+avatar(c)+'<strong>'+E(c.name)+favoriteMark(c)+'</strong>' +'</button>').join("")+'</div>';
function head(title,right=""){
 const aliases={hospitalBatch:"hospitals",doctorBatch:"hospitals",notificationSettings:"notifications",pushSettings:"notifications",notificationDetail:"notifications",catAppearance:"cats",profileSettings:"cats",recordHistory:"drafts",recordTags:"tags",tagMerge:"tags",ics:"calendar",relationPicker:"add"};
 const key=["edit","detail","reader"].includes(state.route)?typeRoutes[state.type]||({chartNumber:"cats",benefitUse:"membership"})[state.type]:aliases[state.route]||state.route;
 const show=key&&Object.hasOwn(shellPaths,key);
 return '<div class="heading"><h1'+(show?' class="feature-heading" data-feature-icon="'+E(key)+'"':'')+'>'+(show?shellIcon(key):"")+'<span>'+E(title)+'</span></h1>'+right+'</div>'
}
function chips(){return '<div class="chips">'+btn("すべて","filter","", "",!state.filter.length)+data.list("cat").map(c=>'<button type="button" class="cat-filter" data-action="filter" data-value="'+E(c.id)+'" aria-pressed="'+state.filter.includes(c.id)+'">'+selectionIndicator+avatar(c)+'<span>'+E(c.name)+'</span></button>').join("")+'</div>'}
function searchBox(){return '<form id="search-form" class="search"><input name="query" type="search" placeholder="キーワード" aria-label="キーワード" value="'+E(state.q)+'"><button type="submit">検索</button></form>'}
function settings(){return data.settings()}
const defaultHomeShortcuts=()=>["visits","examinations","notes","membership","medicine","appointments"];
const allHomeShortcuts=[...defaultHomeShortcuts(),"concerns","calendar","hospitals","plans","events"];
const defaultHomeSections=()=>["cats","appointments","concerns","booking","shortcuts","membership","recent"].map((key,rank)=>({key,rank,visible:rank<5}));
const resumeRoutes=["home","menu","calendar","visits","examinations","notes","appointments","membership","medicine","hospitals","concerns","cats","plans","events","favorites","notifications","search","booking","allBooking"];
function localRouteKey(){return "nyanz-last-screen-v1:"+String(window.location?.pathname||"")+":"+data.actor}
function resumeRoute(){try{if(connected){const f=JSON.parse(sessionStorage.getItem("nyanz-reservation-flow-v1-"+data.actor)||"null")?.flow;if(["pending","second","cancel","done"].includes(f?.phase))return "allBooking"}if(settings().startMode==="resume"){const r=window.localStorage?.getItem(localRouteKey());if(resumeRoutes.includes(r))return r}}catch{}return "home"}
function rememberRoute(){try{if(settings().startMode==="resume"&&resumeRoutes.includes(state.route)&&!state.id)window.localStorage?.setItem(localRouteKey(),state.route)}catch{}}
const collapsedMenu=new Set();
function menuSection(key,title,body){return '<details class="section menu-category" data-menu-category="'+E(key)+'"'+(collapsedMenu.has(key)?"":" open")+'><summary>'+E(title)+'</summary><div class="menu-category-body">'+body+'</div></details>'}
const freshState=(r="home",params={})=>({route:r,filter:[],q:"",month:today().slice(0,7),day:"",folder:"all",tags:[],concernMode:"open",unread:false,...params});
const navSession=crypto.randomUUID(),trail=new Map(),scrollTrail=new Map();let pending=null,restore=null,swipeDecision=null;
// The page itself is fixed; Safari's native restoration does not cover our inner main pane.
try{history.scrollRestoration="manual"}catch{}
const scrollPane=()=>document.querySelector?.("main");
function scrollScreen(top=0,smooth=false){
 const pane=scrollPane(),behavior=smooth&&!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches?"smooth":"instant";
 if(pane?.scrollTo){if(smooth)pane.scrollTo({top,behavior});else pane.scrollTo(0,top)}
 else if(typeof window.scrollTo==="function"){if(smooth)window.scrollTo({top,behavior});else window.scrollTo(0,top)}
}
function captureScreenScroll(anchor=null){
 const pane=scrollPane(),top=Math.max(0,Number(pane?.scrollTop??window.scrollY)||0),saved={top};
 // Keep the selected row at its old viewport offset if its position changes while editing.
 if(pane?.getBoundingClientRect&&anchor?.getBoundingClientRect&&anchor.dataset?.value&&view.contains?.(anchor)){
  const p=pane.getBoundingClientRect(),r=anchor.getBoundingClientRect();
  if(r.bottom>p.top&&r.top<p.bottom)saved.anchor={action:anchor.dataset.action,value:anchor.dataset.value,offset:r.top-p.top}
 }
 scrollTrail.set(depth,saved);
 const panel=view.querySelector?.("[data-medical-filter-details]");
 if(panel&&["visits","examinations"].includes(state.route)){state={...state,medicalDetailsOpen:panel.open===true};trail.set(depth,state)}
}
function restoreScreenScroll(){
 const saved=scrollTrail.get(depth);if(!saved){scrollScreen();return}
 scrollScreen(saved.top);
 const pane=scrollPane(),a=saved.anchor;
 if(a&&pane?.getBoundingClientRect&&view.querySelectorAll){
  const row=Array.from(view.querySelectorAll("button[data-action][data-value]")).find(el=>el.dataset.action===a.action&&el.dataset.value===a.value);
  if(row?.getBoundingClientRect){const top=pane.scrollTop+row.getBoundingClientRect().top-pane.getBoundingClientRect().top-a.offset;scrollScreen(Math.max(0,top))}
 }
}
const entry=()=>({nyanz:true,navSession,depth,state});
const url=()=>"#screen="+depth;
function remember(){trail.set(depth,state);try{history.replaceState(entry(),"",url())}catch{}}
function changeState(patch){const panel=view.querySelector?.("[data-medical-filter-details]");state={...state,...(panel&&["visits","examinations"].includes(state.route)?{medicalDetailsOpen:panel.open===true}:{}),...(Object.hasOwn(patch,"recordPage")?{}:{recordPage:0}),...patch};remember();render()}
// Bound the DOM for long lists. Filtering/sorting still covers the complete loaded view.
const recordPageSize=30;
function recordPage(rs){const pages=Math.max(1,Math.ceil(rs.length/recordPageSize)),page=Math.min(pages-1,Math.max(0,Number.isSafeInteger(state.recordPage)?state.recordPage:0)),start=page*recordPageSize,end=Math.min(rs.length,start+recordPageSize);const controls=pages>1?'<div class="toolbar" aria-label="ページ移動">'+(page?btn("前の30件","recordPage",String(page-1)):"")+'<span>'+String(start+1)+'〜'+end+' / '+rs.length+'件</span>'+(page+1<pages?btn("次の30件","recordPage",String(page+1)):"")+'</div>':"";return {items:rs.slice(start,end),controls};}

 // Old drafts remain private, read-only recovery data; no ordinary draft editor.
 let editBase=null;
 function currentBase(){return state.id?data.get(state.type,state.id)?.revision??null:null}
 function draftsScreen(){return head("以前の保存済み入力")+section("旧版の保存済み入力",'<p class="muted">以前の入力を読み取り専用で保全しています。必要な内容をコピーして通常の編集画面で保存してください。</p>'+((connected?data.drafts.items():[]).map(row=>'<div class="record-body"><p>'+E(row.updatedAt)+'</p><textarea readonly rows="8" aria-label="以前の保存済み入力">'+E(JSON.stringify(row.value,null,2))+'</textarea></div>').join("")||empty("保存済み入力なし")))}
 
function cleanNav(){if(mediaLoading){notice.textContent="資料の読み込みが完了してから移動してください。";return false}if(!dirty)return true;return confirm("未保存の変更があります。保存せずに移動しますか？\nキャンセルすると編集を続けられます。")}
function clearPending(){if(pending){clearTimeout(pending.timer);pending=null}}
function arrive(target,at,{write=false,reset=false}={}){captureScreenScroll();if(reset)scrollTrail.delete(at);if(state.route==="backup"&&target.route!=="backup")backupZipReady=null;dirty=false;editOp=null;state=target;depth=at;trail.set(depth,state);if(write)remember();render();restoreScreenScroll()}
function route(r,params={},anchor=null){
 if(connected&&data.state().phase!=="ready")return connectionNotice();
 if(pending||restore||!cleanNav())return;

 const next=freshState(r,params);
 if(state.route===next.route&&state.type===next.type&&state.id===next.id&&state.mode===next.mode&&state.entryId===next.entryId&&JSON.stringify(state.filter)===JSON.stringify(next.filter))return;
 captureScreenScroll(anchor);remember();dirty=false;editOp=null;for(const k of trail.keys())if(k>depth)trail.delete(k);for(const k of scrollTrail.keys())if(k>depth)scrollTrail.delete(k);
 if(state.route==="backup"&&next.route!=="backup")backupZipReady=null;state=next;depth++;trail.set(depth,state);try{history.pushState(entry(),"",url())}catch{remember()}render();(document.querySelector?.("main")?.scrollTo?document.querySelector("main").scrollTo(0,0):window.scrollTo(0,0))
}
function back(){
 if(connected&&data.state().phase!=="ready")return connectionNotice();
 if(pending||restore||!cleanNav())return;
 if(depth<=0){arrive(freshState(),0,{write:true,reset:true});return}
 const at=depth-1,target=trail.get(at)||freshState();
 // The app stack is authoritative. Render now even if Safari omits popstate.
 arrive(target,at);
 pending={at,timer:setTimeout(()=>{clearPending();remember()},350)};
 try{history.back()}catch{clearPending();remember()}
}
remember();
// On native history traversal the URL has already moved. Keep the live form
// until a decision is made, and restore the browser entry rather than replacing
// the previous page if the user chooses to continue editing.
function restoreNativeEntry(h,valid){
 const delta=valid?depth-h.depth:0;
 const recover=()=>{if(restore){clearTimeout(restore.timer);restore=null}try{const current=history.state;if(current?.nyanz&&current.navSession===navSession&&current.depth===depth){remember();return}history.pushState(entry(),"",url());trail.set(depth,state)}catch{remember()}};
 if(!delta){recover();return}
 restore={timer:setTimeout(recover,700)};
 try{history.go(delta)}catch{recover()}
}
function acceptNativeEntry(h,valid){
 const at=valid?h.depth:Math.max(0,depth-1);
 arrive(valid?(trail.get(at)||h.state):(trail.get(at)||freshState()),at,{write:!valid||JSON.stringify(trail.get(at))!==JSON.stringify(h.state)})
}
const discardMessage="まだ保存していない入力があります。入力を破棄して前の画面に戻りますか？";
const askDiscard=()=>confirmTrash(discardMessage,"破棄して戻る","入力の破棄","入力を続ける");
window.addEventListener("popstate",e=>{
 const h=e.state,valid=h?.nyanz&&h.navSession===navSession&&Number.isInteger(h.depth)&&h.depth>=0&&h.state?.route;
 if(restore){
  if(valid&&h.depth===depth){clearTimeout(restore.timer);restore=null;remember()}return
 }
 if(pending){
  const expected=pending.at;clearPending();
  if(!valid||h.depth!==expected||JSON.stringify(h.state)!==JSON.stringify(state))remember();
  return
 }
 if(valid&&h.depth===depth&&JSON.stringify(h.state)===JSON.stringify(state))return;
 if(swipeDecision){swipeDecision.h=h;swipeDecision.valid=valid;return}
 if(mediaLoading||connected&&(uiBusy||data.state().phase!=="ready")){
  restoreNativeEntry(h,valid);notice.textContent="保存・通信が終わってから戻ってください。";return
 }
 if(dirty){
  if(!document.createElement||!document.body?.append){if(cleanNav())acceptNativeEntry(h,valid);else restoreNativeEntry(h,valid);return}
  
  const decision={h,valid};swipeDecision=decision;
  askDiscard().then(ok=>{
   if(swipeDecision!==decision)return;
   swipeDecision=null;
   if(ok)acceptNativeEntry(decision.h,decision.valid);else restoreNativeEntry(decision.h,decision.valid)
  }).catch(()=>{if(swipeDecision===decision){swipeDecision=null;restoreNativeEntry(decision.h,decision.valid)}});
  return
 }
 acceptNativeEntry(h,valid)
});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
function home(){const upcoming=data.list("appointment").filter(r=>data.date(r)>=today()).sort((a,b)=>(a.scheduled.date+a.scheduled.time).localeCompare(b.scheduled.date+b.scheduled.time));
const active=data.list("concern").filter(r=>!closed(r));
const blocks={cats:catCards(),appointments:section("次の通院予定",rows(upcoming.slice(0,3),r=>displayDate(r.scheduled.date)+" "+r.scheduled.time+" · "+namesFor(data.ids(r))),goBtn("appointments","一覧 ›")),concerns:section("気になること",rows(active.slice(0,3)),goBtn("concerns","一覧 ›")),booking:btn(connected?"ALL動物病院の予約 ›":"病院の予約先を開く ›","go",connected?"allBooking":"booking","booking primary"),shortcuts:section("ショートカット",links(settings().homeShortcuts??defaultHomeShortcuts())),membership:section("健康診断・会員",rows(data.list("membership"))),recent:section("最近の追加・更新",rows(data.search().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,5)))};
return head("ホーム")+settings().homeSections.filter(x=>x.visible).sort((a,b)=>a.rank-b.rank).map(x=>blocks[x.key]).join("")}
function catBasics(c){const fields=[["性別",({male:"男の子",female:"女の子",unknown:"不明"})[c.sex]],["誕生日",c.birth?.value?partialLabel(c.birth):""],["お迎え日",c.arrival?.value?partialLabel(c.arrival):""],["命日",c.death?.value?partialLabel(c.death):""],["猫種",c.breed],["毛柄",c.coat],["避妊・去勢",c.neutered==null?"":c.neutered?"済":"未"],["マイクロチップ番号",c.microchip],["持病・既往歴",data.text(c.medicalHistory)],["アレルギー・副作用歴",data.text(c.allergies)]];return section("基本情報",fields.filter(([,v])=>v).map(([k,v])=>'<p><small>'+E(k)+'</small><br>'+E(v)+'</p>').join("")||empty("基本情報は未登録です"))}
function ageLabel(c){const birth=c.birth;if(!birth?.value)return "";const until=c.death?.value?c.death:{value:today(),precision:"day",estimated:false},a=birth.value.split("-").map(Number),b=until.value.split("-").map(Number);let years=b[0]-a[0];if(a.length===3&&b.length===3&&(b[1]<a[1]||b[1]===a[1]&&b[2]<a[2]))years--;if(years<0)return "";return (birth.estimated||until.estimated||birth.precision!=="day"||until.precision!=="day"?"約":"")+years+"歳"}
function chartSection(r){const isCat=r.type==="cat",records=data.list("chartNumber").filter(x=>isCat?x.catId===r.id:x.hospitalId===r.id);return section("診察券番号",records.map(x=>item(x,(isCat?data.get("hospital",x.hospitalId)?.name:catName(x.catId))+" · "+x.number)).join("")||empty("未登録"),btn("＋ 追加","chartFor",r.type+"|"+r.id))}
const profileLabels={basics:"基本情報",chart:"診察券番号",photos:"プロフィール写真",previous:"前回の通院",next:"次の通院予定",concerns:"未解決の気になること",shortcuts:"記録を見る",recent:"最近の記録",materials:"関連資料"};
function profile(c){
 const w=data.latest(c.id),rec=data.search([c.id]).filter(x=>x.type!=="cat"),up=data.list("appointment").filter(x=>data.ids(x).includes(c.id)&&data.date(x)>=today()).sort((a,b)=>data.date(a).localeCompare(data.date(b))),prev=data.list("visit").filter(x=>data.ids(x).includes(c.id)&&data.date(x)<=today()).sort((a,b)=>data.date(b).localeCompare(data.date(a))),concerns=data.list("concern").filter(x=>data.ids(x).includes(c.id)&&!closed(x)),materials=data.catMaterials(c.id);
 const photos=c.photos||[],photo=photos.find(x=>x.id===state.profilePhotoId)||photos.find(x=>x.id===c.representativeUseId)||photos[0],pos=photos.indexOf(photo),sex=({male:"男の子",female:"女の子",unknown:""})[c.sex]||"";
 const gallery=photos.length>1?'<div class="toolbar">'+btn("‹ 前の写真","profilePhoto",photos[(pos+photos.length-1)%photos.length].id)+'<span>'+String(pos+1)+' / '+photos.length+'</span>'+btn("次の写真 ›","profilePhoto",photos[(pos+1)%photos.length].id)+'</div>':"";
 const blocks={basics:catBasics(c),chart:chartSection(c),photos:photos.length?section("プロフィール写真",photos.map(mediaCard).join("")):"",previous:prev.length?section("前回の通院",rows(prev.slice(0,1))):"",next:!c.death&&up.length?section("次の通院予定",rows(up.slice(0,1))):"",concerns:!c.death&&concerns.length?section("未解決の気になること",rows(concerns)):"",shortcuts:section("記録を見る",'<div class="shortcuts">'+["visits","examinations","concerns","notes","appointments"].map(r=>featureButton(r,names[r],"catroute",r+"|"+c.id)).join("")+'</div>'),recent:rec.length?section("最近の記録",rows(rec.slice(0,8))):"",materials:materials.length?section("関連資料",materials.map(x=>'<article class="record-body">'+item(x.record)+mediaCard(x.attachment)+'</article>').join("")):""};
 return head(c.name,'<div class="actions">'+favoriteAction(c)+btn("編集","edit","cat|"+c.id)+'</div>')+section("プロフィール",'<div class="profile">'+avatar(c,photo?.id)+gallery+'<h2>'+E(c.name)+'</h2><p>'+E([ageLabel(c),sex].filter(Boolean).join(" · "))+'</p><p>'+E(data.body(c))+'</p><p class="muted">'+E(c.death?"思い出の記録":"")+'</p>'+(w?'<p>最新の診察時体重 <strong>'+E(w.weightGrams/1000)+' kg</strong><br><small>'+E(displayDate(w.date))+'</small></p>':"")+'</div>')+settings().profileSections.filter(x=>x.visible).sort((a,b)=>a.rank-b.rank).map(x=>blocks[x.key]||"").join("")+recordTagSection(c)+section("記録の管理",btn("編集履歴","openHistory","cat|"+c.id)+btn("表示設定","openCatAppearance",c.id)+btn("プロフィール項目","profileSettings",c.id))
}
function profileSettingsScreen(){const sections=settings().profileSections;return head("プロフィールの表示項目",btn("キャンセル","back"))+section("個人設定",'<form id="profile-settings-form"><p class="muted">全猫共通の個人設定です。記録や代表写真は変更しません。</p>'+sections.slice().sort((a,b)=>a.rank-b.rank).map(x=>'<div class="home-setting">'+check(profileLabels[x.key],"profileSection",x.visible,x.key)+select("順番","profile-"+x.key,sections.map((_,i)=>[String(i),String(i+1)]),String(x.rank))+'</div>').join("")+'<p id="profile-settings-error" class="error"></p><button class="primary wide" type="submit">保存</button></form>')}

function medicalFilters(type){const f=state.recordFilters||{};return '<details data-medical-filter-details'+(state.medicalDetailsOpen===true?" open":"")+'><summary>期間・病院'+(type==="examination"?"・検査種類":"")+'で絞り込む</summary><form id="medical-filter-form">'+field("開始日","from",f.from||"","date")+field("終了日","to",f.to||"","date")+select("病院","hospital",[["","すべて"],...opts("hospital")],f.hospitalId||"")+(type==="examination"?select("検査種類","examtype",[["","すべて"],...opts("examinationType")],f.examTypeId||""):"")+'<div class="toolbar"><button type="submit">適用</button>'+btn("解除","clearMedicalFilters")+'</div><p id="medical-filter-error" role="alert" class="error"></p></form></details>'}
// Imported visit headings are preserved in the original editable body; hide
// only a redundant, exact leading date on the read-only display.
function visitCommonView(r){
 const value=r.commonBody,rows=value?.doc?.content,attachments=r.commonAttachments??[];
 let shown=value;
 if(r.importSource&&Array.isArray(rows)&&rows.length){
  const first=rows[0],nodes=first?.content??[];
  if(first.type==="paragraph"&&nodes.length&&nodes.every(n=>n.type==="text")){
   const m=nodes.map(n=>n.text).join("").trim().normalize("NFKC").match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
   if(m&&m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0")===r.date?.value){
    let i=1;while(i<rows.length&&rows[i].type==="paragraph"&&!(rows[i].content??[]).length)i++;
    if(i===rows.length&&!attachments.length)return "";
    shown={...value,doc:{...value.doc,content:rows.slice(i)}};
   }
  }
 }
 return '<div class="record-body visit-common visit-memo-block"><h3>共通メモ</h3>'+richView(shown,attachments)+'</div>';
}
// Hide only a complete first line matching the medicine name; never strip descriptions or attachments.
function medicineMemoValue(r){
 const value=r?.memo??"",name=String(r?.name??"").trim().normalize("NFKC");
 // Match the same decorative heading prefixes used by the Apple Notes importer.
 const clean=s=>String(s??"").normalize("NFKC").replace(/^[\s#◾■★⚫●▼・\uFE0E\uFE0F]+/u,"").replace(/^\*\*(.*?)\*\*$/u,"$1").replace(/^__(.*?)__$/u,"$1").trim().replace(/\s+/gu,"");
 const matches=s=>!!name&&clean(s)===clean(name);
 if(typeof value==="string"){const lines=value.split(/\r?\n/);const i=lines.findIndex(x=>x.trim());if(i>=0&&matches(lines[i])){lines.splice(0,i+1);while(lines.length&&!lines[0].trim())lines.shift();return lines.join("\n")}return value}
 const blocks=value?.doc?.content;if(!Array.isArray(blocks)||!blocks.length)return value;
 const blank=b=>b?.type==="paragraph"&&(!b.content?.length||b.content.every(n=>n.type==="text"&&!String(n.text??"").trim()));
 let i=0;while(i<blocks.length&&blank(blocks[i]))i++;
 const first=blocks[i];if(!first||!["paragraph","heading"].includes(first.type))return value;
 const nodes=first.content??[];let line="",rest=null;
 for(let j=0;j<nodes.length;j++){
  const n=nodes[j];
  if(n.type==="hardBreak"){rest=nodes.slice(j+1);break}
  if(n.type!=="text")return value;
  const text=String(n.text??""),cut=text.indexOf("\n");
  if(cut>=0){line+=text.slice(0,cut);const tail=text.slice(cut+1);rest=[...(tail?[{...n,text:tail}]:[]),...nodes.slice(j+1)];break}
  line+=text;
 }
 if(!matches(line))return value;
 let remaining=rest?.length?[{...first,content:rest},...blocks.slice(i+1)]:blocks.slice(i+1);
 while(remaining.length&&blank(remaining[0]))remaining=remaining.slice(1);
 return {...value,doc:{...value.doc,content:remaining}}
}
const medicineFormats=[["full","全文"],["list","一覧"],["card","カード"]];
function medicineFormatKey(){return "nyanz-medicine-format-v1:"+String(window.location?.pathname||"")+":"+data.actor}
function medicineFormat(){let value=state.medicineFormat;try{value=value||window.localStorage?.getItem(medicineFormatKey())}catch{}return medicineFormats.some(([k])=>k===value)?value:"full"}
function setMedicineFormat(value){if(!medicineFormats.some(([k])=>k===value))return;try{window.localStorage?.setItem(medicineFormatKey(),value)}catch{}changeState({medicineFormat:value})}
function medicineRows(rs,format){
 if(!rs.length)return section("記録",empty("検索結果 0件"));
 const title=r=>'<button type="button" class="item medicine-title" data-action="detail" data-value="'+E("medicine|"+r.id)+'"><span><strong>'+E(data.title(r))+favoriteMark(r)+'</strong></span><b>›</b></button>';
 if(format==="list")return '<section class="section medicine-list">'+rs.map(title).join("")+'</section>';
 return rs.map(r=>{const value=medicineMemoValue(r),attachments=r.attachments??[],text=data.text(value),snippet=Array.from(text).slice(0,120).join(""),truncated=Array.from(text).length>120;
 const content=format==="card"?(snippet?'<p class="medicine-snippet">'+E(snippet+(truncated?"…":""))+'</p>':"")+(attachments.length?'<p class="muted">添付 '+attachments.length+' 件</p>':""):typeof value==="string"?'<p class="medicine-snippet">'+E(value)+'</p>'+richView(null,attachments):richView(value,attachments);
 return '<section class="section medicine-card">'+title(r)+(content?'<div class="record-body medicine-body">'+content+'</div>':"")+'</section>'}).join("")
}

function visitCatView(c,exams=[]){return '<div class="record-body visit-memo-block" data-visit-cat="'+E(c.catId)+'"><h3><span class="visit-cat-heading">'+stripes([c.catId])+E(catName(c.catId))+'</span><small class="visit-weight">'+E(c.weightGrams==null?"体重未入力":c.weightGrams/1000+" kg")+'</small></h3>'+regularDisplay(c)+richView(solensiaBody(c.body),c.attachments)+visitCatExamLinks(exams)+'</div>'}
function recordFull(r,exams=null){if(r.type!=="visit")return richView(r.body,r.attachments);const byCat=new Map();for(const e of exams??visitExamLookup()(r)){if(!byCat.has(e.catId))byCat.set(e.catId,[]);byCat.get(e.catId).push(e)}return r.cats.map(c=>visitCatView(c,byCat.get(c.catId)??[])).join("")+visitCommonView(r)}
// Derived from already-loaded records; no extra API, relation writes or file reads.
function visitExamLookup(){
 const byDate=new Map(),byId=new Map();
 for(const e of data.list("examination")){if(e.deletedAt)continue;byId.set(e.id,e);const day=e.date?.value;if(e.date?.precision!=="day"||!/^\d{4}-\d{2}-\d{2}$/.test(day??""))continue;if(!byDate.has(day))byDate.set(day,[]);byDate.get(day).push(e)}
 return v=>{if(v?.type!=="visit")return [];const day=v.date?.value,cats=new Set(data.ids(v)),out=new Map();
  if(v.date?.precision==="day"&&/^\d{4}-\d{2}-\d{2}$/.test(day??""))for(const e of byDate.get(day)??[]){if(cats.has(e.catId))out.set(e.id,e)}
  for(const l of data.relations(v)){if(l.kind!=="visit_examination"||l.from.type!=="visit"||l.from.id!==v.id||l.to.type!=="examination")continue;const e=byId.get(l.to.id);if(e&&cats.has(e.catId))out.set(e.id,e)}
  return [...out.values()].sort((a,b)=>data.date(b).localeCompare(data.date(a))||String(a.catId).localeCompare(String(b.catId))||a.id.localeCompare(b.id))
 }
}
function visitCatExamLinks(es){return es.length?'<div class="visit-cat-exam-links"><h4>検査結果（'+es.length+'件）</h4>'+rows(es,e=>[e.typeNameSnapshot,displayDate(data.date(e))].filter(Boolean).join(" · "))+'</div>':""}
function medicalRows(type,rs,format,examLookup=null){if(!rs.length)return section("記録",empty("検索結果 0件"));const lookup=type==="visit"?(examLookup??visitExamLookup()):()=>[],matched=new Map(rs.map(r=>[r.id,lookup(r)])),sub=r=>{const n=matched.get(r.id).length;return [medicalSub(r),n?"▧ 検査結果あり（"+n+"件）":""].filter(Boolean).join(" · ")};if(format==="list")return section("記録 "+rs.length+" 件",rows(rs,r=>[displayDate(data.date(r)),sub(r)].filter(Boolean).join(" · ")));return rs.map(r=>section(displayDate(data.date(r)),item(r,sub(r))+(format==="material"?(r.attachments?.length?r.attachments.map(mediaCard).join(""):empty("資料なし")):format==="card"?'<p class="record-body">'+E((r.type==="visit"?[data.text(r.commonBody),...r.cats.map(c=>data.text(solensiaBody(c.body)))].filter(Boolean).join("\n"):data.body(r)).slice(0,120))+'</p><p class="muted">'+E((r.commonAttachments||[]).length+(r.cats||[]).reduce((n,c)=>n+(c.attachments||[]).length,0))+' 件の資料</p>':recordFull(r,matched.get(r.id))))).join("")}
function recordFormat(type,format){if(!["visit","examination"].includes(type))return {ok:false};return data.updateSettings({recordFormats:{...settings().recordFormats,[type]:format}})}
const fixedSortModes=[["name","名前順"],["recent","更新日順"],["created","登録日順"]];
function fixedSortMode(type){const m=type==="note"?state.noteSort:type==="medicine"?state.medicineSort:state.listSort?.[type];return fixedSortModes.some(([k])=>k===m)?m:type==="note"?"recent":"name"}
function fixedSortBar(type){const mode=fixedSortMode(type),action=type==="note"?"noteSort":type==="medicine"?"medicineSort":"listSort";return '<div class="chips" aria-label="表示順">'+fixedSortModes.map(([k,l])=>btn(l,action,type==="note"||type==="medicine"?k:type+"|"+k,"",mode===k)).join("")+'</div>'}
function sortFixed(rs,type){const mode=fixedSortMode(type),pins=type==="note"?new Set(settings().notePins.map(x=>x.noteId)):new Set();return rs.slice().sort((a,b)=>Number(pins.has(b.id))-Number(pins.has(a.id))||(pins.has(a.id)&&pins.has(b.id)?0:mode==="name"?String(data.title(a)).localeCompare(String(data.title(b)),"ja",{numeric:true}):mode==="recent"?String(b.updatedAt??"").localeCompare(String(a.updatedAt??"")):String(b.createdAt??"").localeCompare(String(a.createdAt??"")))||(pins.has(a.id)&&pins.has(b.id)?0:a.id.localeCompare(b.id)))}
// A single-type list already has a page title; use the actual record title
// rather than repeating the type as a heading on every card.
function recordListCard(r,type){
 const pinned=type==="note"&&settings().notePins.some(x=>x.noteId===r.id);
 const text=type==="note"?data.body(r).trim():"",chars=Array.from(text),snippet=chars.slice(0,160).join("")+(chars.length>160?"…":"");
 const count=type==="note"?(r.attachments?.length??0):0;
 const preview=(snippet?'<p class="record-list-snippet">'+E(snippet)+'</p>':"")+(count?'<p class="muted record-list-attachment">添付 '+count+' 件</p>':"");
 return '<section class="section record-list-card">'+item(r,null,pinned?"📌 ":"")+(preview?'<div class="record-list-preview">'+preview+'</div>':"")+'</section>'
}
// Owner-initiated one-time correction, using the authenticated record API.
const hospitalBatchName="ALL動物病院 行徳";
const hospitalBatchNorm=s=>String(s??"").normalize("NFKC").replace(/\s+/gu,"").toLowerCase();
function hospitalBatchTarget(){const hs=data.list("hospital").filter(h=>hospitalBatchNorm(h.name)===hospitalBatchNorm(hospitalBatchName));return hs.length===1?hs[0]:null}
function hospitalBatchRows(h){return ["visit","examination"].flatMap(type=>data.list(type)).filter(r=>!h||r.hospitalId!==h.id)}
function hospitalBatchFields(r,h){
 const packet=(v,attachments=[])=>editableDoc(v,attachments,mediaLookup);
 if(r.type==="visit"){
  // Preserve the clinician name and keep the primary classification when
  // it is consistent with the destination hospital. Never invent a doctor.
  const name=r.doctor?.nameSnapshot??"",kind=!r.doctor?"none":r.doctor.kind==="primary"&&name&&name===h.primaryDoctorName?"primary":"other";
  return {date:r.date.value,hospitalId:h.id,doctorKind:kind,doctorName:name,cats:r.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:packet(c.body,c.attachments)})),commonBody:packet(r.commonBody,r.commonAttachments)}
 }
 if(r.type==="examination")return {catId:r.catId,date:r.date?.value??null,hospitalId:h.id,examinationTypeId:r.examinationTypeId,title:r.title,body:packet(r.body,r.attachments)};
 throw Error("対象外の記録です。")
}
// This data correction is a one-off, not a permanent management feature.
let hospitalBatchClosed=false;
function hospitalBatchMenuVisible(){
 const key="nyanz-hospital-correction-complete-v1:"+data.actor;
 if(hospitalBatchClosed)return false;
 try{if(window.localStorage?.getItem(key)==="1"){hospitalBatchClosed=true;return false}}catch{}
 const target=hospitalBatchTarget();
 if(target&&!hospitalBatchRows(target).length){
  hospitalBatchClosed=true;
  try{window.localStorage?.setItem(key,"1")}catch{}
  return false
 }
 return true
}
let hospitalBatchResult=null;
function hospitalBatchScreen(){
 if(!connected||data.actor!=="fixture-admin")return head("病院の一括変更")+empty("管理者のみ利用できます。");
 const h=hospitalBatchTarget(),rs=hospitalBatchRows(h),n=rs.filter(r=>r.type==="visit").length,m=rs.length-n;
 const status=hospitalBatchResult?'<p class="muted">'+E(hospitalBatchResult)+'</p>':"";
 return head("病院の一括変更")+section("変更先",'<p><strong>'+E(hospitalBatchName)+'</strong></p>'+(h?'<p>変更対象：診察記録 '+n+' 件・検査記録 '+m+' 件</p><p class="muted">ごみ箱の記録、予約、病院マスタは変更しません。本文・添付・診察日・体重を維持し、担当医名も保持します。変更前の病院は編集履歴に残ります。</p>'+(rs.length&&hospitalBatchMenuVisible()?btn("行徳に一括変更","hospitalBatchApply","","primary"):empty(rs.length?"今回の一括変更は終了しました。":"対象の記録はすべて行徳です。")):'<p class="error">変更先の病院を一意に特定できません。病院マスタの名称をご確認ください。</p>'+goBtn("hospitals"))+'<p id="hospital-batch-progress" role="status"></p>'+status);
}
async function applyHospitalBatch(){
 if(!connected||data.actor!=="fixture-admin"||!hospitalBatchMenuVisible())return;
 const h=hospitalBatchTarget();if(!h){render();return}
 const rs=hospitalBatchRows(h);if(!rs.length){render();return}
 if(!await confirmTrash(rs.length+"件の診察・検査記録の病院を「"+h.name+"」に変更します。本文・添付は保持します。よろしいですか？","一括変更","病院の一括変更"))return;
 let done=0,failed=[],halted=false;
 const progress=$("hospital-batch-progress");
 for(let i=0;i<rs.length;i++){
  if(progress)progress.textContent=(i+1)+" / "+rs.length+" 件を確認中（変更済み "+done+" 件）";
  const original=rs[i],r=data.get(original.type,original.id);
  if(!r||r.revision!==original.revision){failed.push(data.title(original)+"：更新競合");continue}
  if(r.hospitalId===h.id){done++;continue}
  let payload;try{payload=hospitalBatchFields(r,h)}catch{failed.push(data.title(r)+"：本文・添付を確認できません");continue}
  const z=await data.save(r.type,payload,r);
  if(z.ok&&!z.refreshRequired&&data.get(r.type,r.id)?.hospitalId===h.id){done++;continue}
  failed.push(data.title(r)+"："+(z.code==="LINKED_HOSPITAL_MISMATCH"?"関連記録と病院が一致しません":z.refreshRequired?"最新状態の再確認が必要":z.code||"変更結果を確認できません"));
  if(z.refreshRequired||data.state().phase!=="ready"||z.code==="OUTCOME_UNKNOWN"){halted=true;break}
 }
 hospitalBatchResult="変更確認済み "+done+" / "+rs.length+" 件。"+(failed.length?"未確認・変更できなかった記録 "+failed.length+" 件：\n"+failed.join("\n"):"")+(halted?"\n通信・保存結果の確認が必要なため中断しました。再接続後に残りを確認してください。":"");
 if(data.state().phase==="ready"){const complete=!hospitalBatchMenuVisible();if(complete)hospitalBatchResult+="\n全件確認済みのため、一括変更メニューを終了しました。";render();notice.textContent=hospitalBatchResult;notice.scrollIntoView?.({block:"start"})}else{connectionNotice();if(progress)progress.textContent=hospitalBatchResult}
}
// One-time correction for existing Gyotoku visits with an explicitly
// selected "other" clinician without a name, or no saved clinician (same editor display).
function doctorBatchTarget(){
 const h=hospitalBatchTarget();
 return h&&h.primaryDoctorName&&/^荻野(?:直孝)?(?:先生)?$/.test(hospitalBatchNorm(h.primaryDoctorName))?h:null
}
function doctorBatchEligible(r,h){return !!h&&r?.type==="visit"&&!r.deletedAt&&r.hospitalId===h.id&&(r.doctor==null||r.doctor.kind==="other"&&!String(r.doctor.nameSnapshot??"").trim())}
function doctorBatchRows(h){return h?data.list("visit").filter(r=>doctorBatchEligible(r,h)):[]}
function doctorBatchFields(r,h){
 if(!doctorBatchEligible(r,h)||!/^荻野(?:直孝)?(?:先生)?$/.test(hospitalBatchNorm(h.primaryDoctorName)))throw Error("担当医の変更対象ではありません。");
 return {...hospitalBatchFields(r,h),doctorKind:"primary",doctorName:""}
}
let doctorBatchResult="";
function doctorBatchMenuVisible(){const h=doctorBatchTarget();return !h||doctorBatchRows(h).length>0}
// Read-only classification of every active visit; never expands correction targets.
function doctorBatchReview(h){
 const visits=data.list("visit"),hospitals=new Map(data.list("hospital").map(x=>[x.id,x.name]));
 const categories=new Map(),totals={otherBlank:0,none:0,named:0,primary:0,otherHospitals:0};
 for(const r of visits){
  const hospital=r.hospitalId===h.id?h.name:(hospitals.get(r.hospitalId)||r.hospitalNameSnapshot||"病院未特定");
  const doctor=!r.doctor?"未指定":r.doctor.kind==="other"?String(r.doctor.nameSnapshot??"").trim()?"その他（名前あり）":"その他（名前なし）":r.doctor.kind==="primary"?"かかりつけ":"その他の状態";
  const key=JSON.stringify([r.hospitalId??null,hospital,doctor]),row=categories.get(key)||{hospital,doctor,dates:[]};
  row.dates.push(String(r.date?.value??"日付未特定"));categories.set(key,row);
  if(r.hospitalId!==h.id)totals.otherHospitals++;else if(doctor==="その他（名前なし）")totals.otherBlank++;else if(doctor==="未指定")totals.none++;else if(doctor==="かかりつけ")totals.primary++;else totals.named++;
 }
 const count=(label,n)=>'<p class="muted">'+E(label)+'：'+n+' 件</p>';
 const rows=[...categories.values()].sort((a,b)=>a.hospital.localeCompare(b.hospital,"ja")||a.doctor.localeCompare(b.doctor,"ja"));
 return '<div class="doctor-batch-review"><h3>変更対象の内訳（確認用）</h3>'+count("全診察記録（ごみ箱を除く）",visits.length)+count("行徳・その他の先生・名前なし（変更対象）",totals.otherBlank)+count("行徳・担当医未指定（変更対象）",totals.none)+count("行徳・その他（名前あり等）",totals.named)+count("行徳・かかりつけ",totals.primary)+count("他院・病院未特定",totals.otherHospitals)+ '<details><summary>病院・担当医区分ごとの日付一覧</summary>'+rows.map(row=>'<p><strong>'+E(row.hospital)+' ／ '+E(row.doctor)+'：'+row.dates.length+' 件</strong><br>'+E(row.dates.sort().join("、"))+'</p>').join("")+'</details><p class="muted">この一覧は読み取り専用です。変更対象の条件は従来どおりです。</p></div>';
}
function doctorBatchScreen(){
 if(!connected||data.actor!=="fixture-admin")return head("担当医の一括変更")+empty("管理者のみ利用できます。");
 const h=doctorBatchTarget(),rs=doctorBatchRows(h);
 return head("担当医の一括変更")+section("変更先",'<p><strong>ALL動物病院 行徳</strong></p>'+(h?'<p>かかりつけの先生（'+E(h.primaryDoctorName)+'）</p><p>変更対象：診察記録 '+rs.length+' 件</p><p class="muted">行徳の編集画面で「その他の先生・名前なし」と表示される記録が対象です（内部の担当医未指定を含む）。日付、体重、レギュラーチェック、ソレンシア、本文、添付を保持します。名前登録済み・他院・ごみ箱の記録は変更しません。完了済みは再実行時に対象外です。</p>'+(rs.length&&doctorBatchMenuVisible()?btn("荻野先生に一括変更","doctorBatchApply","","primary"):empty("今回の一括変更は終了しました。")):'<p class="error">行徳の病院マスタで、かかりつけの先生が荻野先生と設定されていることを確認してください。</p>'+goBtn("hospitals"))+(h?doctorBatchReview(h):"")+'<p id="doctor-batch-progress" role="status"></p>'+(doctorBatchResult?'<p class="muted">'+E(doctorBatchResult)+'</p>':""));
}
async function applyDoctorBatch(){
 if(!connected||data.actor!=="fixture-admin"||!doctorBatchMenuVisible())return;
 const h=doctorBatchTarget(),rs=doctorBatchRows(h);if(!h||!rs.length){render();return}
 if(!await confirmTrash(rs.length+"件の担当医を「かかりつけの先生（"+h.primaryDoctorName+"）」に変更します。本文・添付等は保持します。","一括変更","担当医の一括変更"))return;
 let done=0,failed=[],halted=false;const progress=$("doctor-batch-progress");
 for(let i=0;i<rs.length;i++){
  if(progress)progress.textContent=(i+1)+" / "+rs.length+" 件を処理中（変更済み "+done+" 件）";
  const original=rs[i],r=data.get("visit",original.id),currentH=doctorBatchTarget();
  if(!currentH||currentH.id!==h.id||currentH.primaryDoctorName!==h.primaryDoctorName){halted=true;break}
  if(!r||r.revision!==original.revision){failed.push(data.title(original)+"：更新競合");continue}
  let p;try{p=doctorBatchFields(r,currentH)}catch{failed.push(data.title(r)+"：変更条件・本文・添付を確認できません");continue}
  const z=await data.save("visit",p,r),after=data.get("visit",r.id);
  if(z.ok&&!z.refreshRequired&&after?.doctor?.kind==="primary"&&after.doctor.nameSnapshot===h.primaryDoctorName&&after.hospitalId===h.id){done++;continue}
  failed.push(data.title(r)+"："+(z.refreshRequired?"最新状態の再確認が必要":z.code||"変更結果を確認できません"));
  if(z.refreshRequired||data.state().phase!=="ready"||z.code==="OUTCOME_UNKNOWN"){halted=true;break}
 }
 doctorBatchResult="変更確認済み "+done+" / "+rs.length+" 件。"+(failed.length?"\n未確認・変更できなかった記録：\n"+failed.join("\n"):"")+(halted?"\n処理を中断しました。再接続後に残りを確認してください。":"");
 if(data.state().phase==="ready"){
  if(!doctorBatchMenuVisible())doctorBatchResult+="\n全件確認済みのため、一括変更メニューを終了しました。";
  render();notice.textContent=doctorBatchResult;notice.scrollIntoView?.({block:"start"})
 }else{connectionNotice();if(progress)progress.textContent=doctorBatchResult}
}
function listScreen(type){if(type==="membership")return membershipScreen();let rs=["note","visit","examination"].includes(type)?[]:data.filterRecords(data.list(type),state.filter,state.q);let extra="";if(type==="appointment"){const mode=state.appointmentMode||"upcoming";extra+='<div class="chips">'+[["upcoming","今後"],["past","過去"],["all","すべて"]].map(([k,l])=>btn(l,"appointmentMode",k,"",mode===k)).join("")+'</div>';rs=rs.filter(r=>mode==="all"||(mode==="upcoming"?data.date(r)>=today():data.date(r)<today()))}
if(type==="concern"){extra='<div class="chips">'+[["open","未終了"],["closed","終了"],["all","すべて"]].map(([k,l])=>btn(l,"concernMode",k,"",state.concernMode===k)).join("")+'</div>';rs=rs.filter(r=>state.concernMode==="all"||(state.concernMode==="closed")===closed(r))}
if(type==="note"){extra='<details'+(state.tags.length?' open':'')+'><summary>タグ'+(state.tags.length?'（'+state.tags.length+'件選択）':'')+'</summary><div class="chips tag-wrap">'+data.list("tag").map(t=>btn("#"+t.name,"tag",t.id,"",state.tags.includes(t.id))).join("")+btn("解除","clearTags")+'</div><div class="chips">'+btn("すべて一致","tagMode","all","",(state.tagMode||"all")==="all")+btn("いずれか一致","tagMode","any","",state.tagMode==="any")+'</div></details>';const result=data.noteQuery({keywords:state.q,catFilter:state.filter,tagIds:state.tags,tagMode:state.tagMode||"all",sort:"recent"});rs=sortFixed(result.ok?result.data:[],type);extra+=fixedSortBar(type)}
else if(["medicine","cat","hospital","folder","tag","template","examinationType","appointmentPurpose","concern"].includes(type)){rs=sortFixed(rs,type);extra+=fixedSortBar(type)}
else rs.sort((a,b)=>type==="appointment"?(state.appointmentMode==="past"?-1:1)*(a.scheduled.date+a.scheduled.time).localeCompare(b.scheduled.date+b.scheduled.time):data.date(b).localeCompare(data.date(a)));
const format=["visit","examination"].includes(type)?settings().recordFormats[type]:null;
if(format)extra+='<div class="chips">'+(type==="visit"?[["full","全文"],["list","一覧"],["card","カード"]]:[["material","資料"],["list","一覧"],["full","全文"]]).map(([k,l])=>btn(l,"format",k,"",format===k)).join("")+'</div>';
const add=editable.includes(type)?btn("＋ 追加","new",type,"primary"):"";
if(type==="medicine"){const mode=medicineFormat(),page=recordPage(rs),switcher='<div class="chips" aria-label="表示形式">'+medicineFormats.map(([k,l])=>btn(l,"medicineFormat",k,"",mode===k)).join("")+'</div>';return head(data.names[type],add)+searchBox()+extra+switcher+page.controls+medicineRows(page.items,mode)+page.controls}
if(format){rs=data.medicalList(type,state.filter,state.q,state.recordFilters);const solensiaOnly=type==="visit"&&!!state.recordFilters?.solensiaOnly,examOnly=type==="visit"&&!!state.recordFilters?.examOnly;let examLookup=null;if(type==="visit"){rs=solensiaFilter(rs,state.filter,solensiaOnly);if(examOnly){const lookup=visitExamLookup(),memo=new Map();examLookup=r=>{if(!memo.has(r.id))memo.set(r.id,lookup(r));return memo.get(r.id)};rs=rs.filter(r=>examLookup(r).some(e=>!state.filter.length||state.filter.includes(e.catId)))}}const page=recordPage(rs),injection=type==="visit"?'<div class="chips" aria-label="診察内容で絞り込み">'+btn("ソレンシア実施","solensiaFilter","","",solensiaOnly)+btn("検査結果あり","examFilter","","",examOnly)+'</div>':"";return head(data.names[type],add)+chips()+searchBox()+injection+medicalFilters(type)+extra+page.controls+medicalRows(type,page.items,format,examLookup)+page.controls}
const page=recordPage(rs);return head(data.names[type],add)+(["cat","hospital","medicine","folder","tag","template","examinationType","appointmentPurpose"].includes(type)?"":chips())+searchBox()+extra+page.controls+(rs.length?page.items.map(r=>recordListCard(r,type)).join(""):section("記録",empty(state.q?"検索結果 0件":"記録なし")))+page.controls}

function partialLabel(p){return p?.value?displayDate(p.value)+(p.estimated?"（推定）":""):"未定"}
function membershipScreen(){
 const cs=data.list("cat").filter(c=>!state.filter.length||state.filter.includes(c.id));
 return head("健康診断・会員",btn("＋ 会員追加","new","membership","primary"))+chips()+searchBox()+cs.map(c=>{
 const ms=data.list("membership").filter(r=>r.catId===c.id&&data.matches(r,[],state.q)).sort((a,b)=>(b.expiryDate?.value||"").localeCompare(a.expiryDate?.value||""));
 const ps=data.list("examinationPlan").filter(r=>r.catId===c.id&&data.matches(r,[],state.q));
 return section(c.name,(ms.length?ms.map(m=>item(m,"期限 "+partialLabel(m.expiryDate))+data.remaining(m.id).map(b=>'<p class="muted">'+E(b.nameSnapshot)+"　残 "+b.remaining+" / "+b.allowedCount+'</p>').join("")).join(""):empty("会員情報なし"))+'<h3>検査計画</h3>'+rows(ps,r=>partialLabel(r.plannedDate)+" · "+data.planStatus(r))+'<div class="toolbar">'+btn("＋ 検査予定","planFor",c.id)+btn("＋ 会員登録","memberFor",c.id)+'</div>');
 }).join("")
}
function actorLabel(id){return data.publicProfile?.(id)?.displayName|| (id===data.actor?"本人（試験）":id===data.otherActor?"共有者（試験）":"記録者不明")}
function userAvatar(id){const p=data.publicProfile?.(id);return '<span class="user-avatar" aria-hidden="true">'+(p?.kind==="photo"?previewMarkup(activeMedia.get(p.attachmentId),"","user-photo","●"):p?.kind==="emoji"?E(p.emoji):"●")+'</span>'}
function userProfilePanel(){
 const p=data.publicProfile?.(data.actor)||{displayName:"",kind:"none",emoji:"",attachmentId:null};
 return section("利用者プロフィール",'<div class="user-profile-preview">'+userAvatar(data.actor)+'<strong>'+E(actorLabel(data.actor))+'</strong></div><form id="user-profile-form">'+field("表示名","displayName",p.displayName||actorLabel(data.actor),"text",true)+select("アイコン","avatarKind",[["none","未設定"],["emoji","絵文字"],["photo","写真・画像"]],p.kind)+field("絵文字","avatarEmoji",p.emoji||"")+avatarPicker()+'<p class="muted">画像を選ぶと写真・画像が選択されます。画像を選ばず写真のまま保存すると現在の画像を維持します。表示名とアイコンは招待済みの共有者に表示されます。認証情報・過去の記録の作成者IDは変更しません。</p><p id="user-profile-error" class="error" role="alert"></p><button class="primary wide" type="submit">プロフィールを保存</button></form>');
}
async function saveUserProfile(form){
 const x=new FormData(form),displayName=String(x.get("displayName")||"").trim(),kind=String(x.get("avatarKind")||""),emoji=kind==="emoji"?String(x.get("avatarEmoji")||"").trim():"";let attachmentId=null;
 const fail=msg=>{const e=$("user-profile-error");if(e)e.textContent=msg;else notice.textContent=msg};
 if(!displayName||displayName.length>40||!["none","emoji","photo"].includes(kind)||kind==="emoji"&&!emoji){fail("表示名とアイコンの入力を確認してください。");return}
 if(kind==="photo"){const f=Array.from(form.querySelectorAll('[data-avatar-source]')).map(e=>e.files?.[0]).find(Boolean);if(f){const z=await activeMedia.add(f,{imageOnly:true});if(!z.ok){fail("画像を追加できません（"+z.code+"）。");return}attachmentId=z.data.id}else attachmentId=data.publicProfile?.(data.actor)?.attachmentId??null;if(!attachmentId){fail("写真を選んでください。");return}}
 const z=await data.updateSettings({userProfile:{displayName,kind,emoji,...(kind==="photo"?{attachmentId}:{})}});
 if(z.ok&&!z.refreshRequired){dirty=false;render();notice.textContent="プロフィールを保存しました。"}else if(connected&&data.state().phase!=="ready")connectionNotice();else fail("プロフィールを保存できません（"+z.code+"）。");
}
function recordedAt(value){if(value===null||value===undefined||value==="")return "";const date=new Date(value);if(!Number.isFinite(date.getTime()))return "";return new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date)}
function medicalDetail(r){
 if(r.type==="appointment"){const linked=data.relations(r).filter(x=>x.kind==="appointment_visit");return section("予約から診察記録",linked.length?rows(linked.map(x=>data.get("visit",x.to.id)).filter(Boolean)):btn("診察記録を作成","visitFromAppointment",r.id,"primary")+'<p class="muted">予約は受診実績ではありません。実際の診察後に記録を作成してください。</p>')}
 if(r.type==="concern"){const entries=[...(r.entries||[])].sort((a,b)=>(a.occurredAt||a.createdAt?.slice(0,10)||"").localeCompare(b.occurredAt||b.createdAt?.slice(0,10)||"")||(a.createdAt||"").localeCompare(b.createdAt||""));const changes=data.historyFor("concern",r.id).filter(h=>h.before&&h.before.status!==h.after.status);return section("経過・追記",entries.map(x=>'<article class="record-body"><div class="section-head"><strong>'+E(x.occurredAt?displayDate(x.occurredAt):"日付未指定")+'</strong>'+btn("編集","editEntry",r.id+"|"+x.id)+'</div><small>'+E(actorLabel(x.createdBy))+' · '+E(recordedAt(x.createdAt))+'</small>'+richView(x.body,x.attachments)+(x.updatedAt!==x.createdAt?'<p class="muted">更新 '+E(recordedAt(x.updatedAt))+' · '+E(actorLabel(x.updatedBy))+'</p>':"")+'</article>').join("")||empty("追記なし"),btn("＋ 追記","medicalEdit","entry|"+r.id))+section("状態の変更履歴",changes.map(h=>'<p><small>'+E(recordedAt(h.at))+' · '+E(actorLabel(h.actor))+'</small><br>'+E(labels[h.before.status])+' → '+E(labels[h.after.status])+(h.after.statusReason?'<br>'+E(h.after.statusReason):"")+'</p>').join("")||empty("状態変更なし"))}
 if(r.type==="membership"){const bs=data.remaining(r.id),uses=data.benefitUses(r.id);return section("会員情報",[['入会日',partialLabel(r.joinedDate)],['更新日',partialLabel(r.renewalDate)],['期限',partialLabel(r.expiryDate)],['会費',r.feeYen===null?'未入力':r.feeYen.toLocaleString()+' 円'],['会員番号',r.membershipNo||'未入力']].map(([k,v])=>'<p><small>'+E(k)+'</small><br>'+E(v)+'</p>').join("")+'<div class="toolbar">'+btn("次の会員期間を登録","medicalEdit","renew|"+r.id)+'</div>')+section("特典の利用状況",bs.length?bs.map(b=>'<article class="record-body benefit-status" data-benefit-id="'+E(b.id)+'" data-remaining="'+E(b.remaining)+'"><div class="benefit-heading"><strong>'+E(b.nameSnapshot)+'</strong><span class="benefit-count">残 <b>'+E(b.remaining)+'</b> / '+E(b.allowedCount)+' 回</span></div><p class="muted benefit-used">利用 '+E(b.usedCount)+' 回</p>'+uses.filter(u=>u.benefitId===b.id).map(u=>item(u,[u.usedDate,data.text(u.memo),data.relations(u).length?"検査記録あり":"検査記録未関連"].filter(Boolean).join(" · "))).join("")+'</article>').join(""):empty("特典なし"),bs.some(b=>b.remaining>0)?btn("特典利用登録","medicalEdit","benefit|"+r.id):"")}
 if(r.type==="examinationPlan"){const ls=data.relations(r),a=ls.some(x=>x.kind==="plan_appointment"),e=ls.some(x=>x.kind==="plan_examination");return section("予定時期",'<p>'+E(partialLabel(r.plannedDate))+' · '+E(data.planStatus(r))+'</p><div class="toolbar">'+(!a?btn("予約を登録","fromPlan","appointment|"+r.id):"")+(!e?btn("検査結果を登録","fromPlan","examination|"+r.id):"")+'</div><p class="muted">予約は実際に取得した日時を登録してください。検査結果との関連付けで実施済みになります。</p>')}
 return "";
}

// These links are user-initiated only. The stored URL policy deliberately
// excludes query strings/fragments, credentials and non-HTTPS schemes.
function publicHospitalUrl(v){return typeof v==="string"&&/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::443)?(?:\/[a-z0-9._~!$&'()*+,;=:@%/-]*)?$/i.test(v)?v:null}
function externalAnchor(label,href){return '<a class="external-link" href="'+E(href)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+E(label)+'</a>'}
function hospitalLinks(r,{booking=false}={}){
 const parts=[],reserved=publicHospitalUrl(r.reservationUrl),official=publicHospitalUrl(r.officialUrl),phone=typeof r.phone==="string"&&/^[0-9+() -]{3,40}$/.test(r.phone)?r.phone.replace(/[() -]/g,""):"";
 if(reserved)parts.push(externalAnchor("予約サイトを開く",reserved));
 if(phone&&/^\+?\d{3,20}$/.test(phone))parts.push('<a class="external-link" href="tel:'+E(phone)+'">電話をかける</a>');
 if(!booking&&official)parts.push(externalAnchor("公式サイトを開く",official));
 if(!booking&&r.address)parts.push(externalAnchor("地図を開く","https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(r.address)));
 return parts.length?'<div class="toolbar">'+parts.join("")+'</div>':"";
}
function hospitalInfo(r){if(r.type!=="hospital")return "";const fields=[["住所",r.address],["電話番号",r.phone],["診療時間",r.hours],["休診日",r.closedDays],["公式サイト",r.officialUrl],["予約先",r.reservationUrl],["予約方法・注意事項",data.text(r.reservationInstructions)]];return section("病院情報",fields.filter(([,v])=>v).map(([k,v])=>'<p><small>'+E(k)+'</small><br>'+E(v)+'</p>').join("")+hospitalLinks(r)||empty("病院情報は未登録です"))+chartSection(r)}
function allBookingScreen(){return head("ALL動物病院の予約")+'<section class="section" id="reservation-search-panel"><p>予約空き枠検索を読み込み中…</p></section>'}
function bookingScreen(){return head("病院の予約先")+data.list("hospital").slice().sort((a,b)=>Number(b.isPrimary)-Number(a.isPrimary)).map(r=>section(r.name,(r.phone?'<p>電話番号 '+E(r.phone)+'</p>':"")+(r.reservationUrl?'<p>予約先 '+E(r.reservationUrl)+'</p>':empty("予約先未登録"))+hospitalLinks(r,{booking:true})+(data.text(r.reservationInstructions)?'<p>'+E(data.text(r.reservationInstructions))+'</p>':"")+item(r,"病院情報・編集"))).join("")+'<p class="muted">予約先は外部サイト・電話です。予約取得後ににゃんまねへ手動で登録してください。アプリ内操作だけで病院の予約は確定・変更されません。</p>'}
function recordTagSection(r){if(!data.visible.includes(r.type))return "";const tags=data.recordTags(r);return section("タグ",tags.length?'<div class="chips tag-wrap record-tag-links">'+tags.map(id=>data.get("tag",id)).filter(Boolean).map(t=>btn("#"+t.name,"searchTag",t.id)).join("")+'</div>':empty("未設定"),r.type==="note"?btn("編集","edit",r.type+"|"+r.id):btn("編集","editRecordTags",r.type+"|"+r.id))}
// Tags are independent choices, laid out in a wrapping row with native checkboxes.
const tagCheck=(l,n,on=false,v="1")=>'<label class="check tag-check"><input type="checkbox" name="'+E(n)+'" value="'+E(v)+'"'+(on?" checked":"")+'><span>'+E(l)+'</span></label>';
function tagPicker(name,selected=[]){return '<fieldset data-tag-picker="'+E(name)+'"><legend>タグ</legend><div class="tag-wrap" data-tag-rows>'+data.list("tag").map(t=>tagCheck(t.name,name,selected.includes(t.id),t.id)).join("")+'</div><div class="tag-quick-add"><label>タグを追加<input type="text" data-quick-tag-name maxlength="200" placeholder="新しいタグ名"></label>'+btn("追加・選択","quickTag")+'</div></fieldset>'}
async function quickTag(form){
 const box=form?.querySelector("[data-tag-picker]"),input=box?.querySelector("[data-quick-tag-name]"),rows=box?.querySelector("[data-tag-rows]"),name=input?.value.trim();
 if(!box||!rows||!name||name.length>200)return {ok:false,code:"VALIDATION_ERROR"};
 const norm=s=>s.normalize("NFKC").trim().toLowerCase(),matches=data.list("tag").filter(t=>norm(t.name)===norm(name));if(matches.length>1)return {ok:false,code:"AMBIGUOUS_TAG"};
 let tag=matches[0];if(!tag){const z=await data.save("tag",{name,color:"#6b8975"});if(!z.ok||z.refreshRequired)return z.refreshRequired?{ok:false,code:"REFRESH_REQUIRED"}:z;tag=z.item??z.data}
 if(!tag?.id)return {ok:false,code:"INVALID_RESPONSE"};
 const field=box.dataset.tagPicker,existing=[...rows.querySelectorAll('input[type="checkbox"]')].find(t=>t.value===tag.id);
 if(existing)existing.checked=true;else rows.insertAdjacentHTML("beforeend",tagCheck(tag.name,field,true,tag.id));
 input.value="";dirty=true;return {ok:true};
}
function recordTagsScreen(){const r=data.get(state.type,state.id);if(!r||r.type==="note"||!data.visible.includes(r.type))return head("記録が見つかりません",btn("戻る","back"));const a=data.tagAssignment(r);return head("タグを編集",btn("キャンセル","back"))+section(data.title(r),'<form id="record-tags-form"><input type="hidden" name="revision" value="'+(a?.revision??0)+'">'+tagPicker("tags",a?.tagIds??[])+'<p id="record-tags-error" role="alert" class="error"></p><button class="primary wide" type="submit">保存</button></form>')}
function recordReader(){const r=data.get(state.type,state.id);if(!r)return head("記録が見つかりません",btn("戻る","back"));let body=r.type==="visit"?recordFull(r):r.type==="medicine"?richView(medicineMemoValue(r),r.attachments??[]):richView(r.body??r.memo,r.attachments??[]);if(!body&&r.type==="medicine")body='<p class="record-body">'+E(data.text(medicineMemoValue(r)))+'</p>';if(!body)body="<p class=\"record-body\">"+E(data.body(r))+"</p>";return head("本文全画面",btn("戻る","back"))+section(data.title(r),body)+(r.type==="concern"?medicalDetail(r)+(r.lineAttachments?.length?section("LINEの送信・返信画像",r.lineAttachments.map(mediaCard).join("")):""):"")}
function detail(r){if(!r)return head("記録が見つかりません")+empty();if(r.type==="cat")return profile(r);if(r.type==="benefitUse"){const m=data.get("membership",r.membershipId);return head("特典利用記録",btn("編集","edit",r.type+"|"+r.id))+section(data.title(r),'<div class="benefit-use-info"><p><small>利用日</small><br><strong>'+E(displayDate(r.usedDate))+'</strong></p><p><small>対象猫</small><br>'+E(namesFor(data.ids(r)))+'</p></div>'+(data.text(r.memo)?'<div class="record-body"><small>メモ</small><p>'+E(data.text(r.memo))+'</p></div>':"")+(m?item(m,"会員情報へ"):""))+relationSection(r)+section("記録の管理",btn("編集履歴","openHistory",r.type+"|"+r.id)+btn("利用を取り消す","trashRecord",r.type+"|"+r.id)+'<p class="muted">取消後は残回数が戻ります。ごみ箱から復元できます。関連検査がある場合は先に関連を解除してください。</p>')}
let fields=[["日付",r.importPeriod&&!r.date?.value?displayDate(r.importPeriod.start)+"〜"+displayDate(r.importPeriod.end)+"（資料期間）":displayDate(data.date(r))],["対象猫",namesFor(data.ids(r))],["病院",r.type==="chartNumber"?data.get("hospital",r.hospitalId)?.name:r.hospitalNameSnapshot],["診察券番号",r.type==="chartNumber"?r.number:null],["担当医",r.doctor?.nameSnapshot],["時刻",r.scheduled?.time??r.time],["状態",labels[r.status]],["状態の補足",r.type==="concern"?r.statusReason:null],["LINE済み",r.type==="concern"&&r.lineSent?"はい":null],["登録日時",r.type==="concern"?recordedAt(r.createdAt):null],["記録者",r.type==="concern"?actorLabel(r.createdBy):null],["検査種類",r.typeNameSnapshot],["かかりつけ",r.type==="hospital"?(r.isPrimary?"はい":"いいえ"):null],["担当医",r.primaryDoctorName]];
let body=fields.filter(([,v])=>v!==null&&v!==undefined&&v!=="").map(([l,v])=>'<p><small>'+E(l)+'</small><br>'+E(v)+'</p>').join("");

if(r.type==="visit")body+=recordFull(r);
else if(r.type==="hospital")body+=richView(r.memo,r.attachments??[]);
else if(r.type==="medicine")body+=richView(medicineMemoValue(r),r.attachments??[]);
else if(r.type==="appointment")body+='<div class="appointment-memo"><p><small>備考</small></p>'+(r.body?richView(r.body,r.attachments??[]):'<p class="record-body">未入力</p>')+'</div>';
else body+=r.body?richView(r.body,r.attachments??[]):'<p class="record-body">'+E(data.body(r))+'</p>';
return head(data.names[r.type],'<div class="actions">'+favoriteAction(r)+(editable.includes(r.type)?btn("編集","edit",r.type+"|"+r.id):"")+'</div>')+section(data.title(r),body+((r.type==="visit"||r.body||r.memo)?btn("本文全画面","readFull",r.type+"|"+r.id):"")+(r.type==="note"?btn(settings().notePins.some(x=>x.noteId===r.id)?"ピン解除":"ピン留め","pin",r.type+"|"+r.id)+btn("複製","duplicateNote",r.id):""))+recordTagSection(r)+medicalDetail(r)+(r.type==="concern"&&r.lineAttachments?.length?section("LINEの送信・返信画像",r.lineAttachments.map(mediaCard).join("")):"")+hospitalInfo(r)+relationSection(r)+(r.type==="appointment"&&r.scheduled?.date&&r.scheduled?.time?section("連携",'<div id="reservation-manual-post"><p class="muted">LINE・カレンダー連携を読み込み中…</p></div>'):"")+((["calendarEvent","examinationPlan"].includes(r.type)||r.type==="appointment"&&!r.scheduled?.time)&&/^\d{4}-\d{2}-\d{2}$/.test(data.date(r))?section("カレンダー連携",btn("ICSを作成","openIcs",r.type+"|"+r.id)):"")+section("記録の管理",btn("編集履歴","openHistory",r.type+"|"+r.id)+(data.trashTypes.includes(r.type)?btn("ごみ箱に移動","trashRecord",r.type+"|"+r.id):"")+(r.type==="folder"?btn("フォルダを整理・削除","removeFolder",r.id):"")+(r.type==="tag"?btn("別のタグに統合","openTagMerge",r.id)+btn("タグを削除","removeTag",r.id):"")+(r.type==="template"?btn("定型文を削除","removeTemplate",r.id):""))}
const editable=["benefitUse","cat","hospital","chartNumber","visit","examination","concern","appointment","note","calendarEvent","medicine","folder","tag","template","examinationType","appointmentPurpose","membership","examinationPlan"];
const field=(l,n,v="",type="text",req=false)=>'<label>'+E(l)+'<input name="'+E(n)+'" type="'+E(type)+'" value="'+E(v??"")+'"'+(req?" required":"")+'></label>';
const area=(l,n,v="")=>'<label>'+E(l)+'<textarea name="'+E(n)+'" rows="4">'+E(v)+'</textarea></label>';
const select=(l,n,opts,v="")=>'<label>'+E(l)+'<select name="'+E(n)+'">'+opts.map(([k,t])=>'<option value="'+E(k)+'"'+(k===v?" selected":"")+'>'+E(t)+'</option>').join("")+'</select></label>';
const regularChoices=["爪切り","肛門腺絞り","耳掃除","歯磨き"];
const regularControls=(id,value)=>'<div class="regular-check"><span class="muted">レギュラーチェック（任意）</span><div class="regular-options" role="group" aria-label="レギュラーチェック">'+regularChoices.map(v=>'<label><input type="checkbox" name="regular-'+E(id)+'" value="'+E(v)+'" data-regular'+(v===value?' checked':'')+'><span>'+radioIndicator+E(v)+'</span></label>').join("")+'</div></div>';
// Persist the explicit per-cat injection flag as a dedicated rich memo paragraph.
 // This uses the existing authenticated save schema, without a GAS migration.
const solensiaMarker="【ソレンシア実施】";
const solensiaBlock=b=>b?.type==="paragraph"&&b.content?.length===1&&b.content[0].type==="text"&&b.content[0].text===solensiaMarker&&!b.content[0].marks?.length;
function solensiaDone(c){const v=c?.body;return typeof v==="string"?v.split("\n").some(x=>x===solensiaMarker):!!v?.doc?.content?.some(solensiaBlock)}
function solensiaBody(v){
 if(typeof v==="string")return v.split("\n").filter(x=>x!==solensiaMarker).join("\n");
 if(!v?.doc?.content?.some(solensiaBlock))return v;
 return {...v,doc:{...v.doc,content:v.doc.content.filter(b=>!solensiaBlock(b))}}
}
function solensiaPacket(packet,on){
 if(typeof packet==="string"){const v=solensiaBody(packet);return on?(v?v+"\n":"")+solensiaMarker:v}
 if(!packet?.value?.doc)throw Error("猫別メモを確認してください。");
 const v=solensiaBody(packet.value),rows=v.doc.content;
 return {...packet,value:{...v,doc:{...v.doc,content:on?[...rows,{type:"paragraph",content:[{type:"text",text:solensiaMarker}]}]:rows.length?rows:[{type:"paragraph",content:[]}]}}}
}
const solensiaControls=(id,on)=>'<div class="regular-check solensia-check"><div class="regular-options solensia-options" role="group" aria-label="投薬"><label><input type="checkbox" name="solensia-'+E(id)+'" value="1"'+(on?' checked':'')+'><span>'+selectionIndicator+'ソレンシア</span></label></div></div>';
const solensiaNames=(r,selected=[])=>r.type==="visit"?r.cats.filter(c=>solensiaDone(c)&&(!selected.length||selected.includes(c.catId))).map(c=>catName(c.catId)):[];
const solensiaFilter=(rs,selected,enabled)=>enabled?rs.filter(r=>solensiaNames(r,selected).length):rs;
const medicalSub=r=>[namesFor(data.ids(r)),r.hospitalNameSnapshot,r.doctor?.nameSnapshot,...(solensiaNames(r).length?["ソレンシア："+solensiaNames(r).join("・")]:[])].filter(Boolean).join(" · ");
const regularDisplay=c=>(c.regularCheck?'<p class="muted">レギュラー：'+E(c.regularCheck)+'</p>':"")+(solensiaDone(c)?'<p class="solensia-status">✓ ソレンシア実施</p>':"");
const check=(l,n,on=false,v="1")=>'<label class="check"><input type="checkbox" name="'+E(n)+'" value="'+E(v)+'"'+(on?" checked":"")+'>'+E(l)+'</label>';
const opts=t=>data.list(t).map(x=>[x.id,x.name??data.title(x)]);
const pd=v=>v?{value:v,precision:"day",estimated:false}:null;

function partialField(label,name,p,estimate=false){return '<fieldset><legend>'+E(label)+'</legend>'+select("精度",name+"-precision",[["unknown","未定・未入力"],["day","年月日"],["month","年月のみ"],["year","年のみ"]],p?.precision??"unknown")+field("日付（YYYY-MM-DD / YYYY-MM / YYYY）",name,p?.value??"")+(estimate?check("推定日",name+"-estimated",!!p?.estimated):"")+'</fieldset>'}
function readPartial(f,name,allowed=["day","month","year","unknown"]){const precision=String(f.get(name+"-precision")??""),v=String(f.get(name)??"").trim();if(!allowed.includes(precision))throw Error("日付の精度を確認してください");if(precision==="unknown"){if(v)throw Error("未定の場合は日付を空欄にしてください");return null}const re=precision==="day"?/^\d{4}-\d{2}-\d{2}$/:precision==="month"?/^\d{4}-\d{2}$/:/^\d{4}$/;const full=precision==="day"?v:precision==="month"?v+"-01":v+"-01-01";if(!re.test(v)||v.startsWith("0000")||!Number.isFinite(Date.parse(full+"T00:00:00Z"))||new Date(full+"T00:00:00Z").toISOString().slice(0,10)!==full)throw Error("日付の形式・実在する日付を確認してください");return {value:v,precision,estimated:f.has(name+"-estimated")}}
function benefitRow(b=null){return '<fieldset class="benefit-row"><legend>特典</legend><input type="hidden" name="benefit-id" value="'+E(b?.id??"")+'">'+field("名称","benefit-name",b?.nameSnapshot??"")+field("利用可能回数","benefit-count",b?.allowedCount??"","number")+select("検査種類（任意）","benefit-exam",[["","未指定"],...opts("examinationType")],b?.examinationTypeId??"")+'<p class="muted">空欄の新規行は登録しません。既存の特典を削除する場合は名称・回数を空欄にします。使用済み特典は削除できません。</p></fieldset>'}


const markLabels={bold:"太字",italic:"斜体",underline:"下線",strike:"取消線"};
function validStyleMark(m){return !!m&&typeof m==="object"&&(["textStyle","highlight"].includes(m.type)?/^#[0-9a-fA-F]{6}$/.test(m.attrs?.color??""):m.type==="link"&&validRichLink(m.attrs?.href))}
function validRichLink(href){return typeof href==="string"&&href.length<=2048&&/^https?:\/\/[^\s\u0000-\u001f\\]+$/i.test(href)&&!/^https?:\/\/[^/]*@/i.test(href)}
function richTextRow(n={text:"",marks:[]}){
 const m=type=>n.marks?.find(x=>x.type===type),color=m("textStyle")?.attrs?.color,highlight=m("highlight")?.attrs?.color,href=m("link")?.attrs?.href;
 return '<div class="rich-node" data-kind="text"><textarea rows="'+Math.max(3,Math.min(18,(n.text??"").split("\n").length+1))+'" aria-label="本文">'+E(n.text??"")+'</textarea><div class="toolbar">'+marks.map(k=>'<label class="rich-mark"><input type="checkbox" value="'+k+'" '+(m(k)?"checked":"")+'>'+markLabels[k]+'</label>').join("")+btn("削除","richRemove")+'</div><details class="rich-style"'+(color||highlight||href?" open":"")+'><summary>文字色・マーカー・リンク</summary><div class="rich-color-row"><label class="check"><input type="checkbox" data-color-enabled '+(color?"checked":"")+'>文字色</label><input type="color" data-rich-color aria-label="文字色" value="'+E(color||"#25392e")+'"><label class="check"><input type="checkbox" data-highlight-enabled '+(highlight?"checked":"")+'>マーカー</label><input type="color" data-rich-highlight aria-label="マーカーの色" value="'+E(highlight||"#fff0a0")+'"></div><label>リンク（任意）<input type="url" data-rich-link value="'+E(href||"")+'" placeholder="https://"></label><small>この文章欄全体に適用します。</small></details></div>'
}
function readRichText(n,strict=true){
 const extraMarks=[];if(n.querySelector("[data-color-enabled]")?.checked)extraMarks.push({type:"textStyle",attrs:{color:n.querySelector("[data-rich-color]").value}});
 if(n.querySelector("[data-highlight-enabled]")?.checked)extraMarks.push({type:"highlight",attrs:{color:n.querySelector("[data-rich-highlight]").value}});
 const href=n.querySelector("[data-rich-link]")?.value?.trim();if(href)extraMarks.push({type:"link",attrs:{href}});
 if(strict&&!extraMarks.every(validStyleMark))throw Error("文字色・マーカー・リンクの指定を確認してください。");
 return {kind:"text",text:n.querySelector("textarea").value,marks:[...n.querySelectorAll("input:checked")].map(x=>x.value).filter(x=>marks.includes(x)),extraMarks};
}
// Native file inputs retain the browser's user gesture. Never access the camera until a user selects a capture option.
function attachmentPicker({line=false,replace=false,avatar=false}={}){
 const imageTypes="image/png,image/jpeg,image/gif,image/heic,image/heif,image/avif,.heic,.heif",allTypes=imageTypes+",application/pdf,video/mp4,video/quicktime,audio/mp4,.mov,.m4a",onlyImage=line||avatar;
 const attr=avatar?'name="avatarFile" data-avatar-source':replace?'data-replace-media':'data-local-media="'+(line?"line":"body")+'"',multiple=!replace&&!avatar;
 const choice=(source,label,icon,accept,capture=false)=>'<label class="attachment-source-choice" data-source-choice="'+source+'"><span class="attachment-source-icon" aria-hidden="true">'+icon+'</span><span>'+label+'</span><input type="file" '+attr+' data-media-source="'+source+'" aria-label="'+label+'" accept="'+accept+'"'+(capture?' capture="environment"':multiple?' multiple':'')+'></label>';
 return '<details class="attachment-source-menu"><summary class="attachment-source-trigger">'+(replace?"資料を差し替える":avatar?"写真を追加":"＋ 添付")+'</summary><div class="attachment-source-options'+(onlyImage?' image-only':'')+'">'+choice("file",onlyImage?"写真・画像を選ぶ":"ファイル・写真・動画を選ぶ","<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" focusable=\"false\"><path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h8\"/></svg>",onlyImage?imageTypes:allTypes)+choice("photo","写真を撮る","<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" focusable=\"false\"><path d=\"M14 4h-4L8 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4z\"/><circle cx=\"12\" cy=\"14\" r=\"3.5\"/></svg>","image/*",true)+(onlyImage?"":choice("video","動画を撮る","<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" focusable=\"false\"><rect x=\"2.5\" y=\"5\" width=\"13\" height=\"14\" rx=\"2\"/><path d=\"m15.5 10 6-4v12l-6-4\"/></svg>","video/*",true))+(!replace&&!avatar?'<button type="button" class="attachment-source-choice" data-source-choice="scan" data-action="scanDocument"><span class="attachment-source-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4m0 8v4a1 1 0 0 1-1 1h-4M3 16v4a1 1 0 0 0 1 1h4"/><path d="M8 6h5l3 3v9H8zM13 6v3h3M10 12h4m-4 3h4"/></svg></span><span>書類スキャン</span></button>':"")+'</div>'+(avatar?'<p class="muted" data-avatar-selection aria-live="polite"></p>':'')+'</details>'
}
function closeAttachmentPicker(input){const menu=input.closest?.(".attachment-source-menu");if(menu)menu.open=false}
let avatarPreviewUrl=null;
function clearAvatarPreview(){if(avatarPreviewUrl){URL.revokeObjectURL(avatarPreviewUrl);avatarPreviewUrl=null}}
function avatarPicker(){return '<div class="avatar-picker"><label class="avatar-file-label">写真・画像を選ぶ<input type="file" name="avatarFile" data-avatar-source data-media-source="library" accept="image/*,.heic,.heif" aria-label="プロフィール写真を選ぶ"></label><div class="avatar-selection"><img data-avatar-preview alt="選んだプロフィール写真" hidden><span data-avatar-selection role="status"></span></div></div>'}
function avatarSelection(input){
 if(!input.files?.length)return;
 const form=input.closest?.("#user-profile-form");if(!form)return;
 const file=input.files[0],status=form.querySelector("[data-avatar-selection]"),img=form.querySelector("[data-avatar-preview]"),kind=form.querySelector('[name="avatarKind"]');
 clearAvatarPreview();if(img){img.hidden=true;img.removeAttribute("src")}
 if(!file.type.startsWith("image/")&&!/\.(?:heic|heif|jpg|jpeg|png|gif|avif)$/i.test(file.name)){if(status)status.textContent="画像ファイルを選んでください。";input.value="";return}
 if(kind)kind.value="photo";
 if(status)status.textContent="写真を選択済み："+file.name+"（プロフィールを保存すると反映）";
 if(img){try{avatarPreviewUrl=URL.createObjectURL(file);img.src=avatarPreviewUrl;img.hidden=false;img.onerror=()=>{img.hidden=true}}catch{}}
 dirty=true
}
function nativeEditAttachment(a,withMode,plain){
 const m=activeMedia.get(a.attachmentId),size=attachmentSize(a,true),kind=mediaKind(m);
 return '<div class="rich-node rich-file native-edit-file'+(plain?' plain-file':'')+'" data-kind="attachment" data-use="'+E(a.id??"")+'" data-original="'+E(a.attachmentId)+'" data-display-mode="preview"><strong class="attachment-edit-kind">'+E(kind)+'</strong><input type="hidden" data-file-name value="'+E(a.displayName??mediaName(a.attachmentId)??"")+'"><input type="hidden" data-file-size value="'+size+'">'+(withMode?'<input type="hidden" data-file-mode value="preview">':'')+(plain?'<input type="hidden" data-file-description value="'+E(a.description??"")+'">':'<label>説明メモ<textarea data-file-description rows="2">'+E(a.description??"")+'</textarea></label>')+liveMediaCard(a,m,true)+'<div class="toolbar">'+(plain?"":btn("上へ","richMoveUp")+btn("下へ","richMoveDown"))+btn("参照を外す","richRemove")+'</div>'+(!plain?attachmentPicker({line:!withMode,replace:true}):'')+'</div>'
}
function richFileRow(a,withMode=true){if(nativeAttachmentUI())return nativeEditAttachment(a,withMode,false);return '<div class="rich-node rich-file" data-kind="attachment" data-use="'+E(a.id??"")+'" data-original="'+E(a.attachmentId)+'" data-display-mode="'+E(a.displayMode??"preview")+'"><strong>▧ '+E(mediaName(a.attachmentId))+'</strong><label>表示名<input data-file-name value="'+E(a.displayName??mediaName(a.attachmentId))+'"></label><label>説明メモ<textarea data-file-description rows="2">'+E(a.description??"")+'</textarea></label><label>表示サイズ<select data-file-size>'+["small","medium","large"].map((x,i)=>'<option value="'+x+'" '+(a.previewSize===x?"selected":"")+'>'+["小","中","大"][i]+'</option>').join("")+'</select></label>'+(withMode?'<label>表示方法<select data-file-mode><option value="preview" '+((a.displayMode??"preview")==="preview"?"selected":"")+'>プレビュー</option><option value="card" '+(a.displayMode==="card"?"selected":"")+'>ファイルカード</option></select></label>':"")+'<div class="toolbar">'+btn("上へ","richMoveUp")+btn("下へ","richMoveDown")+btn("参照を外す","richRemove")+'</div>'+attachmentPicker({line:!withMode,replace:true})+'</div>'}
function localFileInput(line=false){return attachmentPicker({line})}
let mediaLoading=0;
function attachmentFailure(result){
 const code=result?.code||"UPLOAD_FAILED",d=result?.detail;
 if(code==="DIRECT_UPLOAD_FAILED"||code==="DIRECT_UPLOAD_UNAVAILABLE")return "Driveへの直接転送に失敗しました。添付を再選択してください。";
 if(code==="FILE_SIZE"&&Number.isSafeInteger(d?.fileBytes)&&Number.isSafeInteger(d?.maxFile))return code+"：選択 "+(d.fileBytes/1000000).toFixed(2)+" MB／サーバー上限 "+(d.maxFile/1000000).toFixed(2)+" MB"+(d.largeUploads===false?"（大容量機能が未反映）":"");
 if(code==="EMPTY_FILE")return code+"：端末から受け取ったファイルが0バイトです";
 if(code==="FILE_READ_UNSUPPORTED")return code+"：端末から原本を読み取れません";
 return code
}
function attachmentActivity(input,total){
 const menu=input.closest(".attachment-source-menu"),parent=menu?.parentElement;
 if(!menu||!parent)return {show(){},progress(){},finish(){}};
 const old=parent.querySelector(":scope > .attachment-transfer");old?.remove();
 const status=document.createElement("div");status.className="attachment-transfer";status.setAttribute("role","status");
 const image=document.createElement("img");image.alt="選択した写真";image.hidden=true;
 const message=document.createElement("span");status.append(image,message);menu.after(status);
 let url=null,currentIndex=0;
 function clear(){if(url){URL.revokeObjectURL(url);url=null}image.removeAttribute("src");image.hidden=true}
 function show(file,index){
  clear();currentIndex=index;status.dataset.pending="true";message.textContent="選択済み・添付中 "+index+" / "+total+" 件";
  if(file.type?.startsWith("image/")&&file.size<=24*1024*1024){try{url=URL.createObjectURL(file);image.hidden=false;image.src=url}catch{clear()}}
 }
 function finish(failures){clear();delete status.dataset.pending;if(!failures.length){status.remove();return}status.dataset.failed="true";message.textContent=failures.length+" 件の添付を追加できませんでした（"+failures.join("、")+"）。元の記録・添付は保持しています。"}
 image.addEventListener("error",clear);
 function progress(p){if(!p||!Number.isFinite(p.n)||!Number.isFinite(p.total)||p.total<=0)return;message.textContent=(p.phase==="verify"?"保存結果確認中 ":p.phase==="hash"?"原本確認中 ":"送信中 ")+currentIndex+" / "+total+" 件・"+Math.min(100,Math.floor(p.n/p.total*100))+"%"}
 return {show,progress,finish}
}
function mediaBusy(active){document.body.dataset.mediaBusy=String(active);const form=$("edit-form");if(form)for(const b of form.querySelectorAll('button[type="submit"]'))b.disabled=active}

async function addLocalFiles(input,selected=null){
 const list=Array.from(selected??input.files??[]),isLine=input.dataset.localMedia==="line",root=input.closest(isLine?".line-editor":".rich-paragraph");
 if(!list.length||!root)return;if(mediaLoading){input.value="";notice.textContent="添付を処理中です。終わってから追加してください。";return}closeAttachmentPicker(input);const ed=root.closest("[data-rich]");historyState(ed);input.disabled=true;mediaLoading++;mediaBusy(true);dirty=true;notice.textContent="添付を保存しています…";const failures=[],activity=attachmentActivity(input,list.length);let index=0;
 try{for(const file of list){if(!root.isConnected)break;activity.show(file,++index);await new Promise(resolve=>setTimeout(resolve,0));let result;try{result=await activeMedia.add(file,{imageOnly:isLine,progress:activity.progress})}catch{result={ok:false,code:"UPLOAD_FAILED"}}if(!result.ok){failures.push(attachmentFailure(result));continue}if(!root.isConnected)continue;const target=root.querySelector(isLine?".line-nodes":".rich-nodes");if(target){const a={id:crypto.randomUUID(),attachmentId:result.data.id,displayName:result.data.name,displayMode:result.data.mime?.startsWith("image/")||nativeAttachmentUI()?"preview":"card",previewSize:"medium"};target.insertAdjacentHTML("beforeend",root.hasAttribute("data-cat-photos")?catPhotoRow(a,false):root.closest("[data-plain]")?plainFileRow(a):richFileRow(a,!isLine))}}
 if(root.isConnected){dirty=true;notice.textContent=failures.length?"追加できないファイルがあります（"+failures.join(", ")+"）。"+"添付欄に詳細を表示しています。":(connected?"試験用の仮資料をサーバーに転送しました。正式保存前に確認してください。":"試験ファイルを端末のメモリに追加しました。保存前に確認してください。")}
 }finally{activity.finish(failures);input.value="";input.disabled=false;mediaLoading--;mediaBusy(mediaLoading>0);if(root.isConnected){recordHistoryEdit(ed);if(connected)startPreviewScan()}}
}
async function scanDocuments(button){
 const menu=button.closest(".attachment-source-menu"),input=menu?.querySelector("input[data-local-media]");
 if(!input||mediaLoading)return;
 menu.open=false;
 try{
  const {openDocumentScanner}=await import("./document-scan.mjs");
  const files=await openDocumentScanner({imageOnly:input.dataset.localMedia==="line"});
  if(files?.length&&input.isConnected)await addLocalFiles(input,files);
 }catch{notice.textContent="書類スキャンを開けませんでした。写真・ファイル選択は引き続き使えます。"}
}
async function replaceLocalFile(input){
 const node=input.closest(".rich-file"),file=input.files?.[0];if(!node||!file)return;if(mediaLoading){input.value="";notice.textContent="添付を処理中です。終わってから追加してください。";return}closeAttachmentPicker(input);
 const ed=node.closest("[data-rich]");historyState(ed);const imageOnly=!!node.closest(".line-editor");input.disabled=true;mediaLoading++;mediaBusy(true);dirty=true;const activity=attachmentActivity(input,1);activity.show(file,1);let failed=["UPLOAD_FAILED"];
 try{await new Promise(resolve=>setTimeout(resolve,0));let r;try{r=await activeMedia.add(file,{imageOnly,progress:activity.progress})}catch{r={ok:false,code:"UPLOAD_FAILED"}}if(!node.isConnected)return;if(!r.ok){failed=[attachmentFailure(r)];notice.textContent="差し替えできません（"+r.code+"）。元の資料は保持しました。";return}node.dataset.original=r.data.id;node.querySelector("strong").textContent=nativeAttachmentUI()?mediaKind(r.data):"▧ "+r.data.name;node.querySelector("[data-file-name]").value=r.data.name;if(nativeAttachmentUI()){const old=node.querySelector(".native-attachment");if(old)old.outerHTML=liveMediaCard({id:node.dataset.use,attachmentId:r.data.id,previewSize:node.querySelector("[data-file-size]").value},r.data,true)}failed=[];notice.textContent="資料を差し替えました。保存前に確認してください。"}
 finally{activity.finish(failed);input.value="";input.disabled=false;mediaLoading--;mediaBusy(mediaLoading>0);if(node.isConnected){recordHistoryEdit(ed);if(connected)startPreviewScan()}}
}
function catPhotoRow(a,representative){return richFileRow(a,false).replace(/<\/div>$/,'<label class="check"><input type="radio" name="representativePhoto" value="'+E(a.id)+'" '+(representative?"checked":"")+'>代表写真</label></div>')}
function catPhotoArea(r){const f=r?.photoFraming||{mode:"cover",position:"center"};return '<fieldset class="rich-editor line-editor" data-line-files data-cat-photos><legend>プロフィール写真</legend><div class="line-nodes">'+(r?.photos||[]).map(a=>catPhotoRow(a,a.id===r?.representativeUseId)).join("")+'</div>'+localFileInput(true)+select("表示方法","photoMode",[["cover","枠いっぱい"],["contain","画像全体"]],f.mode)+select("表示位置","photoPosition",[["center","中央"],["top","上"],["bottom","下"],["left","左"],["right","右"]],f.position)+'<p class="muted">代表写真を選択できます。未選択の場合は先頭の写真を使います。元画像は変更しません。</p></fieldset>'}
function lineArea(r){return '<fieldset class="rich-editor line-editor" data-line-files><legend>LINEの送信・返信画像</legend><div class="line-nodes">'+(r?.lineAttachments||[]).map(a=>richFileRow(a,false)).join("")+'</div>'+localFileInput(true)+'<p class="muted">複数画像を追加できます。LINE済みのチェックとは独立です。</p></fieldset>'}
function readLineFiles(form){const root=[...form.querySelectorAll("[data-line-files]")][0];if(!root)return undefined;return [...root.querySelectorAll(".rich-file")].map((n,rank)=>({id:n.dataset.use,attachmentId:n.dataset.original,placement:"standalone",displayMode:"preview",previewSize:n.querySelector("[data-file-size]").value,displayName:n.querySelector("[data-file-name]").value,description:n.querySelector("[data-file-description]").value,rank}))}
const attachmentViewSizes=new Map();
function nativeAttachmentUI(){return connected&&data.mediaLimits?.().nativeOriginals===true}
function mediaKind(m){return m?.mime==="application/pdf"?"PDF":m?.mime?.startsWith("image/")?"画像":m?.mime?.startsWith("video/")?"動画":m?.mime?.startsWith("audio/")?"音声":"添付資料"}
function attachmentSize(a,editing=false){const k=a.id||a.attachmentId,chosen=!editing&&attachmentViewSizes.get(k);return ["small","medium","large"].includes(chosen||a.previewSize)?chosen||a.previewSize:"medium"}
function sizeChoices(size){return '<div class="attachment-sizes" role="group" aria-label="資料の表示サイズ">'+["small","medium","large"].map((s,i)=>btn(["小","中","大"][i],"mediaSize",s,"",s===size)).join("")+'</div>'}
function liveMediaCard(a,m,editing=false){
 const size=attachmentSize(a,editing),kind=mediaKind(m),desc=a.description&&!editing?'<p class="muted">'+E(a.description)+'</p>':"",id=a.id||a.attachmentId;
 if(!m)return '<div class="file-preview native-attachment size-'+size+'"><span class="attachment-placeholder">原本未取得</span>'+desc+'</div>';
 const canThumb=m.mime.startsWith("image/")||m.mime==="application/pdf"||m.mime.startsWith("video/"),thumb=activeMedia.thumbnailUrl(m.id),placeholder='<span class="attachment-placeholder">'+E(kind)+(canThumb?' · プレビュー取得中':'')+'</span>';
 const image=thumb?'<img src="'+E(thumb)+'" alt="'+E(kind)+'のプレビュー" loading="lazy">':placeholder;
 const preview='<div class="attachment-content"'+(canThumb&&(!thumb||activeMedia.thumbnailNeedsSync(m.id))?' data-lazy-preview="'+E(m.id)+'" data-preview-class="" data-preview-alt="'+E(kind)+'" data-attachment-preview="1"':'')+'>'+image+'</div>';
 const inline=m.mime==="application/pdf"||m.mime.startsWith("video/")||m.mime.startsWith("audio/");
 return '<div class="file-preview native-attachment size-'+size+'" data-preview-use="'+E(id)+'" data-preview-original="'+E(m.id)+'" data-preview-kind="'+E(kind)+'">'+preview+'<div class="attachment-toolbar">'+sizeChoices(size)+(inline?btn(m.mime==="application/pdf"?"本文内で表示":"再生","mediaInline",m.id):"")+btn("原本","mediaOpen",m.id)+'</div>'+desc+'</div>'
}
function mediaCard(a){const m=activeMedia.get(a.attachmentId);if(nativeAttachmentUI())return liveMediaCard(a,m);const desc=a.description?'<p class="muted">'+E(a.description)+'</p>':"";if(connected&&!m&&a.attachmentId?.startsWith("local-"))return '<span class="file-preview">▧ '+E(a.displayName||"保存済み資料")+btn("原本を取得","mediaOpen",a.attachmentId)+'</span>';if(!m)return '<span class="file-preview size-'+E(a.previewSize)+'">▧ '+E(a.displayName||mediaName(a.attachmentId))+'<small>架空資料</small>'+desc+'</span>';const name=a.displayName||m.name,thumb=a.displayMode==="card"?'▧':previewMarkup(m,name,"",'▧');return '<div class="file-preview size-'+E(a.previewSize)+'">'+thumb+'<span>'+E(name)+'</span>'+desc+'<small>'+E(Math.ceil(m.size/1024))+' KB · '+(connected?'接続試験':'端末内試験')+'</small>'+btn(m.mime==="application/pdf"?"PDFを表示・保存":"表示・原本保存","mediaOpen",m.id)+'</div>'}
function setAttachmentSize(button,size){
 if(!["small","medium","large"].includes(size))return;const card=button.closest(".native-attachment");if(!card)return;card.classList.remove("size-small","size-medium","size-large");card.classList.add("size-"+size);for(const b of card.querySelectorAll('[data-action="mediaSize"]'))b.setAttribute("aria-pressed",String(b.dataset.value===size));
 const row=card.closest(".rich-file"),field=row?.querySelector("[data-file-size]");if(field){field.value=size;dirty=true;recordHistoryEdit(row.closest("[data-rich]"));}else{if(attachmentViewSizes.size>500)attachmentViewSizes.clear();attachmentViewSizes.set(card.dataset.previewUse,size)}
}
function driveViewerError(z){
 const messages={GCS_DIRECT_UNAVAILABLE:"Cloud Storageの直接取得が利用できません。この原本が未移行か、読み取り設定が有効になっていない可能性があります。",GCS_INVALID_RESPONSE:"原本の取得先を確認できませんでした。",GCS_BUDGET_LIMIT:"通信量または保存容量の設定上限に達しました。",GCS_SIGN_DENIED:"原本の閲覧URLを発行できませんでした。",GCS_UNVERIFIED:"原本の保存確認が完了していません。",GCS_ACCESS:"保存先に接続できませんでした。",GCS_OUTCOME_UNKNOWN:"保存先との通信が完了しませんでした。",GCS_HASH_MISMATCH:"原本の内容が保存時の確認値と一致しません。",INTEGRITY_ERROR:"原本を取得できませんでした。通信や保存先の確認が必要です。"};
 const detail={NOT_FOUND:"登録された原本が見つかりません。",FORBIDDEN:"原本の閲覧権限を確認できません。",INVALID_MEDIA:"原本の管理情報と取得結果が一致しません。",BUSY:"別の処理が実行中です。",OUTCOME_UNKNOWN:"通信が完了しませんでした。",THUMBNAIL_NOT_FOUND:"プレビューは未生成です。",FILE_SIZE:"原本が現在の取得上限を超えています。",CANCELLED:"処理が中断されました。"};const code=typeof z?.code==="string"&&/^[A-Z_0-9]{1,80}$/.test(z.code)?z.code:"UNKNOWN";return (messages[code]||detail[code]||"資料を開けませんでした。")+"（"+code+"）";
}
function mediaOperationError(id,message,target=null){
 if(target?.isConnected){
  const card=target.closest(".native-attachment")||target;card.querySelector("[data-media-error]")?.remove();
  const p=document.createElement("p");p.dataset.mediaError="1";p.className="error";p.setAttribute("role","alert");p.textContent=message;card.append(p);return;
 }
 const d=$("media-dialog");if(!d||typeof d.showModal!=="function"){alert(message);return}
 d.innerHTML='<div class="section-head"><strong>'+E(mediaKind(activeMedia.get(id)))+'</strong>'+btn("閉じる","mediaClose")+'</div><p class="error" role="alert">'+E(message)+'</p>';if(!d.open)d.showModal();
}
function mediaTransferError(id,z,target=null){
 mediaOperationError(id,driveViewerError(z),target);
 if(!activeMedia.signedAvailable?.(id)||!["GCS_DIRECT_UNAVAILABLE","GCS_INVALID_RESPONSE","GCS_SIGN_DENIED","GCS_ACCESS","GCS_OUTCOME_UNKNOWN","OUTCOME_UNKNOWN","BUSY","MAINTENANCE"].includes(z.code))return;
 const host=target?.isConnected?(target.closest(".native-attachment")||target):$("media-dialog");if(!host)return;
 host.querySelector("[data-media-recovery]")?.remove();const controls=document.createElement("div");controls.className="toolbar";controls.dataset.mediaRecovery="1";
 controls.innerHTML=btn("再試行","mediaOpen",id)+btn("従来方式で原本を開く","mediaLegacy",id);host.append(controls);
}
function mediaProgress(target){let legacy=false;return ({phase,n,total})=>{if(!target?.isConnected)return;if(phase==="prepare"){target.textContent="原本を開く準備中…";return}if(phase==="link"){target.textContent="Cloud Storageの閲覧URLを取得中…";return}if(phase==="direct"){target.textContent="Cloud Storageから直接表示します…";return}if(phase==="legacy")legacy=true;if(!Number.isFinite(n)||!Number.isFinite(total)||total<=0)return;target.textContent=(legacy?"従来方式で原本を取得中 ":"原本を取得中 ")+Math.min(100,Math.floor(100*n/total))+"%（"+(n/1048576).toFixed(1)+" / "+(total/1048576).toFixed(1)+" MB）"}}
async function loadMediaWithDialog(id,{legacyOnly=false}={}){
 const d=$("media-dialog"),controller=new AbortController(),stop=()=>controller.abort();let target=null;
 if(d&&typeof d.showModal==="function"){
  d.innerHTML='<div class="section-head"><strong>'+E(mediaKind(activeMedia.get(id)))+'</strong><button type="button" data-media-cancel>キャンセル</button></div><p data-original-progress role="status">原本を取得中…</p>';if(!d.open)d.showModal();target=d.querySelector("[data-original-progress]");d.querySelector("[data-media-cancel]")?.addEventListener("click",stop,{once:true});d.addEventListener("close",stop,{once:true});
 }
 try{return await data.media.load(id,undefined,mediaProgress(target),controller.signal,{legacy:legacyOnly})}finally{d?.removeEventListener("close",stop);if(controller.signal.aborted&&d?.open)d.close()}
}
function watchMediaFailure(el,id,target){if(el.tagName==="VIDEO"&&connected&&!activeMedia.thumbnailUrl(id)){const generate=()=>{if(el.isConnected&&!activeMedia.thumbnailUrl(id))void (activeMedia.generateOpenedVideoThumbnail?.(id)??activeMedia.preview(id)).catch(()=>{})};if(el.readyState>=2)queueMicrotask(generate);else el.addEventListener("loadeddata",generate,{once:true})}el.addEventListener("error",()=>{if(!el.isConnected)return;const c=el.error?.code;if(activeMedia.signedUrl?.(id)&&c!==3&&c!==4){activeMedia.forgetSigned?.(id);mediaTransferError(id,{code:"GCS_OUTCOME_UNKNOWN"},target);return}const msg=c===4?"この端末では動画・音声の形式に対応していない可能性があります。":c===3?"取得した動画・音声をデコードできませんでした。":"再生できませんでした。";mediaOperationError(id,msg+"（MEDIA_"+(c||"UNKNOWN")+"）",target)},{once:true})}
function startNativePlayback(el){try{const p=el.play();if(p?.catch)p.catch(err=>{if(err?.name==="NotAllowedError"&&el.isConnected){const tip=document.createElement("small");tip.dataset.playTip="1";tip.textContent="動画の準備ができました。再生ボタンを押してください。";if(!el.parentElement?.querySelector("[data-play-tip]"))el.after(tip)}})}catch{}}
function pdfNativeLink(src){const a=document.createElement("a");a.className="external-link";a.href=src;a.target="_blank";a.rel="noopener noreferrer";a.referrerPolicy="no-referrer";a.textContent="PDFを端末のビューアで開く";return a}
async function inlineMedia(button,id){
 const card=button.closest(".native-attachment"),target=card?.querySelector(".attachment-content");if(!target)return;notice.textContent="";card.querySelector("[data-media-error]")?.remove();button.disabled=true;
 // Stop the pending lazy preview from replacing the player or its progress.
 delete target.dataset.lazyPreview;previewObserver?.unobserve(target);
 try{if(!activeMedia.url(id)){target.textContent="原本を取得中…";const z=await loadMediaWithDialog(id);const d=$("media-dialog");if(d?.open)d.close();if(!z.ok){if(target.isConnected)target.textContent=mediaKind(activeMedia.get(id))+(z.code==="CANCELLED"?" · 取得を中止しました":" · 取得できませんでした");if(z.code!=="CANCELLED")mediaTransferError(id,z,target);return}}if(!target.isConnected)return;const m=activeMedia.get(id),src=activeMedia.url(id);if(!m||!src)return;
  if(m.mime==="application/pdf"){target.textContent="PDFを読み込み中…";try{const {mountInlinePdf}=await import("./inline-pdf.mjs");if(target.isConnected)mountInlinePdf(target,{src,size:m.size,nativeLink:pdfNativeLink(src)})}catch{if(target.isConnected){target.textContent="本文内でPDFを表示できませんでした。";target.append(pdfNativeLink(src))}}}
  else{const tag=m.mime.startsWith("audio/")?"audio":"video",el=document.createElement(tag);el.controls=true;el.preload="auto";if(tag==="video"){el.playsInline=true;el.setAttribute("playsinline","")}watchMediaFailure(el,id,target);el.src=src;target.replaceChildren(el);startNativePlayback(el)}
  delete target.dataset.lazyPreview;
 }finally{button.disabled=false}
}
async function downloadMedia(id){if(connected&&!activeMedia.url(id)){const z=await loadMediaWithDialog(id);if(!z.ok){if(z.code!=="CANCELLED")mediaTransferError(id,z);return}}const m=activeMedia.get(id),src=activeMedia.url(id);if(!m||!src){notice.textContent="原本を取得してください。";return}const a=document.createElement("a");a.href=src;a.download=m.name;if(activeMedia.signedUrl?.(id)){a.target="_blank";a.rel="noopener noreferrer";a.referrerPolicy="no-referrer"}document.body.appendChild(a);a.click();a.remove();if($("media-dialog")?.querySelector("[data-original-progress]"))$("media-dialog").close()}
async function openMedia(id,options={}){notice.textContent="";if(!connected)return showMedia(id);if(options.legacyOnly)activeMedia.forgetSigned?.(id);if(!activeMedia.url(id)){const z=await loadMediaWithDialog(id,options);if(!z.ok){if(z.code!=="CANCELLED")mediaTransferError(id,z);return}}showMedia(id)}
function showMedia(id){const m=activeMedia.get(id);if(!m)return;const src=activeMedia.url(id);if(!src){notice.textContent="原本を取得してください。";return}const d=$("media-dialog");if(!d||typeof d.showModal!=="function"){notice.textContent="この端末では拡大表示に対応していません。";return}d.innerHTML='<div class="section-head"><strong>'+E(nativeAttachmentUI()?mediaKind(m):m.name)+'</strong>'+btn("原本を保存","mediaDownload",m.id)+btn("閉じる","mediaClose")+'</div>'+(m.mime==="application/pdf"?'<p>端末標準のPDFビューアで開きます。</p><a class="external-link" href="'+E(src)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">PDFを開く</a>':m.mime.startsWith("image/")?'<img src="'+E(src)+'" alt="'+E(m.name)+'">':m.mime.startsWith("audio/")?'<audio src="'+E(src)+'" controls preload="metadata"></audio>':'<video src="'+E(src)+'" controls playsinline preload="metadata"></video>');if(!d.open)d.showModal();const player=d.querySelector("video,audio");if(player)watchMediaFailure(player,id,d);const image=d.querySelector("img");if(image&&connected&&!activeMedia.signedUrl?.(id)&&!activeMedia.thumbnailUrl(id))image.addEventListener("load",()=>{if(image.isConnected)void activeMedia.preview(id).catch(()=>{})},{once:true});if(image)image.addEventListener("error",()=>{if(!image.isConnected)return;if(activeMedia.signedUrl?.(id)){activeMedia.forgetSigned?.(id);mediaTransferError(id,{code:"GCS_OUTCOME_UNKNOWN"})}else mediaOperationError(id,"原本の画像形式を表示できませんでした。原本の保存は可能です。",d)},{once:true})}
function templateControls(){const ts=data.list("template").filter(t=>state.type!=="template"||t.id!==state.id);return ts.length?'<details class="template-picker"><summary>定型文を挿入</summary><label>定型文<select data-template-choice>'+ts.map(t=>'<option value="'+E(t.id)+'">'+E(t.name)+'</option>').join("")+'</select></label><div class="toolbar">'+btn("この段落の前へ","richTemplate","beforebegin")+btn("この段落の後へ","richTemplate","afterend")+'</div></details>':""}
function templatePacket(id,uuid=()=>crypto.randomUUID()){
 const t=data.get("template",id);if(!t)return null;const p=editableDoc(t.body,t.attachments||[],mediaLookup),ids=new Map();
 for(const a of p.attachments){const old=a.id;a.id=uuid();ids.set(old,a.id)}
 function remap(n){if(n.type==="attachment")n.attrs.useId=ids.get(n.attrs.useId);for(const x of n.content||[])remap(x)}remap(p.value.doc);
 return p
}
function templateHTML(id){const p=templatePacket(id);if(!p)return null;const uses=new Map(p.attachments.map(a=>[a.id,a]));return richDocumentHTML(p,uses)}
function plainFileRow(a){if(nativeAttachmentUI())return nativeEditAttachment(a,false,true);return '<div class="rich-node rich-file plain-file" data-kind="attachment" data-use="'+E(a.id??"")+'" data-original="'+E(a.attachmentId)+'" data-display-mode="'+E(a.displayMode??"card")+'"><span class="plain-file-name">'+E(a.displayName||mediaName(a.attachmentId)||"添付ファイル")+'</span><input type="hidden" data-file-name value="'+E(a.displayName??mediaName(a.attachmentId)??"")+'"><input type="hidden" data-file-description value="'+E(a.description??"")+'"><input type="hidden" data-file-size value="'+E(a.previewSize??"medium")+'"><button class="plain-remove" type="button" data-action="richRemove" aria-label="'+E((a.displayName||mediaName(a.attachmentId)||"添付ファイル")+"の参照を外す")+'">×</button></div>'}
function plainTemplateControls(){const ts=data.list("template").filter(t=>state.type!=="template"||t.id!==state.id);return ts.length?'<details><summary>定型文を挿入</summary><label>定型文<select data-template-choice>'+ts.map(t=>'<option value="'+E(t.id)+'">'+E(t.name)+'</option>').join("")+'</select></label>'+btn("末尾に追加","plainTemplate")+'</details>':""}
function plainArea(l,n,v,attachments=[]){const text=typeof v==="string"?v:data.text(v);return '<fieldset class="rich-editor plain-editor'+(n==="common"?" visit-common-editor":"")+'" data-rich="'+E(n)+'" data-plain><legend>'+E(l)+'</legend><div class="rich-paragraphs"><div class="rich-paragraph plain-paragraph"><div class="rich-nodes"><div class="rich-node" data-kind="text"><textarea class="plain-memo" rows="7" aria-label="本文">'+E(text??"")+'</textarea></div>'+attachments.map(plainFileRow).join("")+'</div>'+localFileInput()+'<small class="plain-hint">複数選択・追加できます</small>'+plainTemplateControls()+'</div></div></fieldset>'}
function fitMemo(t){if(!t||!t.offsetWidth)return;t.style.height="auto";t.style.height=Math.max(168,t.scrollHeight+2)+"px"}
function fitMemos(root){root?.querySelectorAll?.(".plain-memo")?.forEach(fitMemo)}
function appendPlain(root,text,attachments=[]){const t=root?.querySelector(".plain-memo"),nodes=root?.querySelector(".rich-nodes");if(!t||!nodes)return false;if(text)t.value+=(t.value?"\n\n":"")+text;for(const a of attachments)nodes.insertAdjacentHTML("beforeend",plainFileRow(a));fitMemo(t);dirty=true;return true}
function visitCatPanel(c,x,selected){return '<details class="visit-cat"'+(selected?' open':'')+'><summary>'+check(c.name,"cats",selected,c.id)+'</summary><div class="visit-cat-content">'+field("体重（kg）","weight-"+c.id,x?.weightGrams==null?"":x.weightGrams/1000)+regularControls(c.id,x?.regularCheck)+solensiaControls(c.id,solensiaDone(x))+plainArea("猫別メモ","body-"+c.id,solensiaBody(x?.body??""),x?.attachments??[])+'</div></details>'}
const blockTypes=[["paragraph","段落"],["heading1","見出し 1"],["heading2","見出し 2"],["heading3","見出し 3"]];
const listTypes={bulletList:"箇条書き",orderedList:"番号付きリスト",taskList:"チェックリスト"};
function blockSelect(type,level,nested){
 const choices=nested?blockTypes.slice(0,1):blockTypes,value=type==="heading"?"heading"+level:"paragraph";
 return '<label class="rich-block-select">段落形式<select data-paragraph-kind>'+choices.map(([k,l])=>'<option value="'+E(k)+'"'+(k===value?" selected":"")+'>'+E(l)+'</option>').join("")+'</select></label>'
}
function richParagraph(nodes="",b={},nested=false){
 const type=b.type||"paragraph",indent=b.attrs?.indent??b.indent??0,level=b.attrs?.level??b.level??1;
 return '<div class="rich-paragraph"><div class="rich-block-settings">'+blockSelect(type,level,nested)+'<label>字下げ<select data-paragraph-indent>'+Array.from({length:9},(_,i)=>'<option value="'+i+'"'+(i===indent?" selected":"")+'>'+i+'</option>').join("")+'</select></label></div><div class="rich-nodes">'+(nodes||richTextRow())+'</div><div class="toolbar">'+btn("＋ 文章","richText")+btn("上へ","richBlockUp")+btn("下へ","richBlockDown")+btn("段落を削除","richRemoveParagraph")+'</div>'+localFileInput()+(nested?"":templateControls())+'</div>'
}
function editorParagraphs(content){
 const out=[];let run=[];
 function flush(){if(run.length){out.push({type:"paragraph",content:[{type:"text",text:run.join("\n")}]});run=[]}}
 for(const p of content){if(p.type==="paragraph"&&!p.attrs&&p.content.every(n=>n.type==="text"&&!n.marks?.length)){run.push(p.content.map(n=>n.text).join(""));continue}flush();out.push(p)}
 flush();return out;
}
function richBreakRow(){return '<div class="rich-node rich-break" data-kind="hardBreak"><span>改行</span>'+btn("削除","richRemove")+'</div>'}
function richItemHTML(item,type,children){
 return '<div class="rich-list-item-edit">'+(type==="taskList"?'<label class="check"><input type="checkbox" data-task-checked'+(item.checked||item.attrs?.checked?" checked":"")+'>完了</label>':'')+'<div class="rich-item-blocks">'+children+'</div><div class="toolbar">'+btn("＋ 項目内段落","richAddItemParagraph")+btn("項目を削除","richRemoveItem")+'</div></div>'
}
function richListHTML(type,start,items){return '<div class="rich-list-edit" data-list-type="'+E(type)+'"><div class="rich-block-settings"><strong>'+E(listTypes[type])+'</strong>'+(type==="orderedList"?'<label>開始番号<input data-list-start type="number" min="1" max="999999999" value="'+E(start??1)+'"></label>':"")+'</div><div class="rich-list-items">'+items+'</div><div class="toolbar">'+btn("＋ 項目","richAddListItem")+btn("上へ","richBlockUp")+btn("下へ","richBlockDown")+btn("リストを削除","richRemoveList")+'</div></div>'}
function documentBlockHTML(b,uses,nested=false){
 if(Object.hasOwn(listTypes,b.type))return richListHTML(b.type,b.attrs?.start,b.content.map(i=>richItemHTML(i,b.type,i.content.map(p=>documentBlockHTML(p,uses,true)).join(""))).join(""));
 return richParagraph(b.content.map(x=>x.type==="text"?richTextRow(x):x.type==="hardBreak"?richBreakRow():richFileRow(uses.get(x.attrs.useId))).join(""),b,nested)
}
function richDocumentHTML(p,uses=new Map(p.attachments.map(a=>[a.id,a]))){
 const standalone=p.attachments.filter(a=>a.placement==="standalone").sort((a,b)=>a.rank-b.rank);
 return (editorParagraphs(p.value.doc.content).map(b=>documentBlockHTML(b,uses)).join("")||richParagraph())+(standalone.length?'<div class="rich-standalone"><strong>本文外の資料</strong><div class="rich-nodes">'+standalone.map(a=>richFileRow(a)).join("")+'</div></div>':"")
}
function richArea(l,n,v,attachments=[]){const p=editableDoc(v,attachments,mediaLookup);return '<fieldset class="rich-editor" data-rich="'+E(n)+'"><legend>'+E(l)+'</legend><p class="muted">架空の試験ファイルのみ。PNG/JPEG・PDF・MP4（1件12MiB、全体24MiBの暫定上限）。実データ禁止。ファイルは試験領域に保持します。</p><div class="toolbar rich-history">'+btn("元に戻す","richUndo")+btn("やり直す","richRedo")+'</div><div class="rich-paragraphs">'+richDocumentHTML(p)+'</div><div class="toolbar">'+btn("＋ 段落","richParagraph")+Object.entries(listTypes).map(([k,l])=>btn("＋ "+l,"richAddList",k)).join("")+'</div></fieldset>'}
function readFileMode(n){const v=n.querySelector("[data-file-mode]")?.value??n.dataset.displayMode;return v==="preview"?"preview":"card"}
function readAttachmentRow(n){return {kind:"attachment",id:n.dataset.use,attachmentId:n.dataset.original,displayName:n.querySelector("[data-file-name]").value,description:n.querySelector("[data-file-description]").value,previewSize:n.querySelector("[data-file-size]").value,displayMode:readFileMode(n)}}
function readInlineRows(p,strict=true){return [...p.querySelectorAll(".rich-node")].map(n=>n.dataset.kind==="text"?readRichText(n,strict):n.dataset.kind==="hardBreak"?{kind:"hardBreak"}:readAttachmentRow(n))}
function readEditorRows(root,strict=true){
 function blocks(container){return [...container.children].map(p=>{
  if(p.classList.contains("rich-list-edit")){
   const type=p.dataset.listType,start=Number(p.querySelector("[data-list-start]")?.value??1);
   return {type,...(type==="orderedList"?{start}:{}),items:[...p.querySelector(".rich-list-items").children].map(i=>({checked:!!i.querySelector(":scope > label [data-task-checked]")?.checked,blocks:blocks(i.querySelector(".rich-item-blocks"))}))}
  }
  if(p.classList.contains("rich-standalone"))return {type:"standalone",nodes:readInlineRows(p,strict)};
  const kind=p.querySelector("[data-paragraph-kind]")?.value||"paragraph",indent=Number(p.querySelector("[data-paragraph-indent]")?.value??0);
  return {type:kind.startsWith("heading")?"heading":"paragraph",...(kind.startsWith("heading")?{level:Number(kind.slice(7))}:indent?{indent}:{}),nodes:readInlineRows(p,strict)}
 })}
 const holder=root.querySelector?.(".rich-paragraphs");
 return holder?.children?blocks(holder):[...root.querySelectorAll(".rich-paragraph")].map(p=>({nodes:readInlineRows(p,strict)}))
}
function readRich(form,k){
 const root=[...form.querySelectorAll("[data-rich]")].find(x=>x.dataset.rich===k);if(!root)return null;
 const rows=readEditorRows(root);
 if(root.hasAttribute?.("data-plain")&&state.id&&state.mode!=="renew"&&state.mode!=="entry"){
  const r=data.get(state.type,state.id);let value,attachments;
  if(r?.type==="visit"){const c=r.cats.find(x=>k==="body-"+x.catId);value=k==="common"?r.commonBody:solensiaBody(c?.body);attachments=k==="common"?r.commonAttachments:c?.attachments}
  else if(k==="entryBody"){const e=r?.entries?.find(x=>x.id===state.entryId);value=e?.body;attachments=e?.attachments}
  else if(r){value=r.type==="medicine"?medicineMemoValue(r):r.type==="hospital"?r.memo:r.body;attachments=r.attachments}
  if(value&&typeof value==="object"){
   const nodes=rows.flatMap(p=>p.nodes??[]),files=nodes.filter(n=>n.kind==="attachment"),text=nodes.filter(n=>n.kind==="text").map(n=>n.text).join("\n"),original=attachments??[];
   const fields=n=>[n.id,n.attachmentId,n.displayName??mediaName(n.attachmentId)??"",n.description??"",n.previewSize??"medium",n.displayMode??"card"];
   if(text===data.text(value)&&JSON.stringify(files.map(fields))===JSON.stringify(original.map(fields)))return editableDoc(value,original,mediaLookup);
  }
 }
 return packetFromRows(rows,()=>crypto.randomUUID(),mediaLookup)
}
function rowHTML(row,nested=false){
 const nodes=()=>row.nodes.map(n=>n.kind==="text"?richTextRow({text:n.text,marks:[...n.marks.map(type=>({type})),...(n.extraMarks||[])]}):n.kind==="hardBreak"?richBreakRow():richFileRow(n)).join("");
 if(Object.hasOwn(listTypes,row.type))return richListHTML(row.type,row.start,row.items.map(i=>richItemHTML(i,row.type,i.blocks.map(p=>rowHTML(p,true)).join(""))).join(""));
 if(row.type==="standalone")return '<div class="rich-standalone"><strong>本文外の資料</strong><div class="rich-nodes">'+nodes()+'</div></div>';
 return richParagraph(nodes(),row,nested)
}
// In-memory edit history per actual editor element. No persistent draft or DOM clone.
const richHistory=new WeakMap();
function historyState(ed){if(!ed?.matches?.("[data-rich]:not([data-plain])"))return null;let h=richHistory.get(ed);if(!h){h={undo:[],redo:[],last:readEditorRows(ed,false),group:null};richHistory.set(ed,h)}return h}
function recordHistoryEdit(ed,group=null){
 const h=historyState(ed);if(!h)return;
 const next=readEditorRows(ed,false);if(JSON.stringify(h.last)===JSON.stringify(next))return;
 if(!group||h.group!==group){h.undo.push(h.last);if(h.undo.length>30)h.undo.shift()}
 h.redo=[];h.last=next;h.group=group;updateRichHistory(ed,h);
}
function updateRichHistory(ed,h){const u=ed.querySelector('[data-action="richUndo"]'),r=ed.querySelector('[data-action="richRedo"]');if(u)u.disabled=!h.undo.length;if(r)r.disabled=!h.redo.length}
function applyRichHistory(ed,redo){
 const h=historyState(ed);if(!h)return;const from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;
 to.push(h.last);h.last=from.pop();h.group=null;ed.querySelector(".rich-paragraphs").innerHTML=h.last.map(p=>rowHTML(p)).join("")||richParagraph();updateRichHistory(ed,h);dirty=true;
}
function initRichHistories(){for(const ed of view.querySelectorAll?.("[data-rich]:not([data-plain])")||[]){const h=historyState(ed);if(h)updateRichHistory(ed,h)}}
// Clipboard HTML is parsed in an inert template, never inserted into the live DOM.
function clipboardSpans(html,plain){
 if(typeof html!=="string"||typeof plain!=="string"||!plain||html.length>100000||plain.length>10000)return null;
 const template=document.createElement("template");template.innerHTML=html;
 const tags=new Set(["B","STRONG","I","EM","U","S","STRIKE","DEL","SPAN","A","MARK","BR","FONT","DIV","P"]),out=[];
 const hex=value=>{if(/^#[0-9a-f]{6}$/i.test(value))return value.toLowerCase();const m=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(value);return m&&m.slice(1).every(x=>Number(x)<=255)?"#"+m.slice(1).map(x=>Number(x).toString(16).padStart(2,"0")).join(""):null};
 let count=0;
 function push(text,m){if(!text)return;const marks=[...m.values()],last=out.at(-1);if(last&&JSON.stringify(last.marks)===JSON.stringify(marks))last.text+=text;else out.push({text,marks})}
 function walk(n,inherited,depth){
  if(++count>500||depth>20)throw Error("clipboard limit");
  if(n.nodeType===3){push(n.nodeValue||"",inherited);return}
  if(n.nodeType!==1){if(n.nodeType!==8)throw Error("clipboard node");return}
  const tag=n.tagName;if(!tags.has(tag))throw Error("clipboard tag");const m=new Map(inherited),add=type=>m.set(type,{type});
  if(["B","STRONG"].includes(tag)||n.style.fontWeight==="bold"||Number(n.style.fontWeight)>=600)add("bold");
  if(["I","EM"].includes(tag)||n.style.fontStyle==="italic")add("italic");
  if(tag==="U"||n.style.textDecorationLine.includes("underline"))add("underline");
  if(["S","STRIKE","DEL"].includes(tag)||n.style.textDecorationLine.includes("line-through"))add("strike");
  const color=hex(n.style.color||n.getAttribute("color")||""),highlight=hex(n.style.backgroundColor||"")||(tag==="MARK"?"#fff59d":null);
  if(color)m.set("textStyle",{type:"textStyle",attrs:{color}});if(highlight)m.set("highlight",{type:"highlight",attrs:{color:highlight}});
  if(tag==="A"){const href=n.getAttribute("href");if(validRichLink(href))m.set("link",{type:"link",attrs:{href}})}
  if(tag==="BR"){push("\n",m);return}
  for(const x of n.childNodes)walk(x,m,depth+1);
 }
 try{for(const n of template.content.childNodes)walk(n,new Map(),0)}catch{return null}
 // If the supported subset cannot reproduce the clipboard's visible plain text exactly, use native text paste.
 if(out.length>100||out.map(x=>x.text).join("").replace(/\r\n?/g,"\n")!==plain.replace(/\r\n?/g,"\n")||!out.some(x=>x.marks.length))return null;
 return out
}
function handleRichPaste(e){
 const t=e.target,n=t.closest?.('.rich-node[data-kind="text"]'),ed=n?.closest("[data-rich]:not([data-plain])");
 if(!ed||t.tagName!=="TEXTAREA"||t!==n.querySelector("textarea")||mediaLoading||uiBusy||!e.clipboardData)return;
 let spans;try{spans=clipboardSpans(e.clipboardData.getData("text/html"),e.clipboardData.getData("text/plain"))}catch{return}if(!spans)return;
 const old=readRichText(n,false),originalMarks=[...old.marks.map(type=>({type})),...old.extraMarks],prefix=t.value.slice(0,t.selectionStart),suffix=t.value.slice(t.selectionEnd),parts=[...(prefix?[{text:prefix,marks:originalMarks}]:[]),...spans,...(suffix?[{text:suffix,marks:originalMarks}]:[])];
 if(!historyState(ed))return;e.preventDefault();n.insertAdjacentHTML("beforebegin",parts.map(richTextRow).join(""));const caretRow=suffix?n.previousElementSibling?.previousElementSibling:n.previousElementSibling;n.remove();dirty=true;recordHistoryEdit(ed);const caret=caretRow?.querySelector("textarea");if(caret){caret.focus();caret.setSelectionRange(caret.value.length,caret.value.length)}
}
function richAction(b,a,v){const ed=b.closest(".rich-editor"),p=b.closest(".rich-paragraph"),n=b.closest(".rich-node"),list=b.closest(".rich-list-edit"),item=b.closest(".rich-list-item-edit");if(!ed)return;
 if(a==="richUndo"||a==="richRedo"){applyRichHistory(ed,a==="richRedo");return}
 historyState(ed);
 if(a==="plainTemplate"){try{const id=p?.querySelector("[data-template-choice]")?.value,packet=id?templatePacket(id):null;if(packet)appendPlain(ed,data.text(packet.value),packet.attachments)}catch{notice.textContent="定型文を挿入できませんでした。"}return}
 if(a==="richTemplate"){const id=p?.querySelector("[data-template-choice]")?.value;if(!id||!["beforebegin","afterend"].includes(v))return;try{const html=templateHTML(id);if(html!==null)p.insertAdjacentHTML(v,html);else return}catch{notice.textContent="定型文を挿入できませんでした。元の入力は変更していません。";return}}
 else if(a==="richParagraph")ed.querySelector(".rich-paragraphs").insertAdjacentHTML("beforeend",richParagraph());
 else if(a==="richAddList"&&Object.hasOwn(listTypes,v))ed.querySelector(".rich-paragraphs").insertAdjacentHTML("beforeend",richListHTML(v,1,richItemHTML({},v,richParagraph("",{},true))));
 else if(a==="richAddListItem"&&list)list.querySelector(".rich-list-items").insertAdjacentHTML("beforeend",richItemHTML({},list.dataset.listType,richParagraph("",{},true)));
 else if(a==="richAddItemParagraph"&&item)item.querySelector(".rich-item-blocks").insertAdjacentHTML("beforeend",richParagraph("",{},true));
 else if(a==="richRemoveItem"&&item){if(item.parentNode.children.length===1)list.remove();else item.remove()}
 else if(a==="richRemoveList"&&list)list.remove();
 else if(a==="richBlockUp"||a==="richBlockDown"){const block=p||list,parent=block?.parentNode,other=a==="richBlockUp"?block?.previousElementSibling:block?.nextElementSibling;if(!other||!parent||other.classList.contains("rich-standalone"))return;if(parent.classList.contains("rich-item-blocks")&&((a==="richBlockUp"&&other===parent.firstElementChild&&!block.classList.contains("rich-paragraph"))||(a==="richBlockDown"&&block===parent.firstElementChild&&!other.classList.contains("rich-paragraph"))))return;if(a==="richBlockUp")parent.insertBefore(block,other);else parent.insertBefore(other,block)}
 else if(a==="richText")p.querySelector(".rich-nodes").insertAdjacentHTML("beforeend",richTextRow());
 else if(a==="richMoveUp"){if(n?.previousElementSibling)n.parentNode.insertBefore(n,n.previousElementSibling)}
 else if(a==="richMoveDown"){if(n?.nextElementSibling)n.parentNode.insertBefore(n.nextElementSibling,n)}
 else if(a==="richRemove")n.remove();
 else if(a==="richRemoveParagraph"){if(item&&p.parentNode.firstElementChild===p&&(!p.nextElementSibling||!p.nextElementSibling.classList.contains("rich-paragraph"))){notice.textContent="項目の先頭段落は削除できません。項目全体を削除してください。";return}p.remove();if(!ed.querySelector(".rich-paragraph"))ed.querySelector(".rich-paragraphs").insertAdjacentHTML("beforeend",richParagraph())}
 dirty=true;recordHistoryEdit(ed);
}
function richView(value,attachments=[]){
 const standalone=attachments.filter(a=>a.placement==="standalone").slice().sort((a,b)=>a.rank-b.rank).map(mediaCard).join("");
 if(!value?.doc)return standalone;const uses=new Map(attachments.map(a=>[a.id,a]));
 function node(n){
  if(n.type==="text"){
   let t=E(n.text);for(const m of n.marks||[]){const tag={bold:"strong",italic:"em",underline:"u",strike:"s"}[m.type];
    if(tag)t="<"+tag+">"+t+"</"+tag+">";
    else if(validStyleMark(m)){if(m.type==="link")t='<a href="'+E(m.attrs.href)+'" target="_blank" rel="noopener noreferrer">'+t+'</a>';else t='<span '+(m.type==="textStyle"?"data-view-color":"data-view-highlight")+'="'+E(m.attrs.color)+'">'+t+'</span>'}
   }return t;
  }
  if(n.type==="attachment"){const a=uses.get(n.attrs.useId);return a?mediaCard(a):"<span>資料参照なし</span>"}
  if(n.type==="hardBreak")return "<br>";
  const body=(n.content||[]).map(node).join("");
  if(n.type==="paragraph"){const indent=Number.isInteger(n.attrs?.indent)&&n.attrs.indent>=0&&n.attrs.indent<=8?n.attrs.indent:0;return '<div class="rich-line rich-indent-'+indent+'">'+(body||"&nbsp;")+'</div>'}
  if(n.type==="heading"){const tag="h"+([1,2,3].includes(n.attrs?.level)?n.attrs.level+1:3);return '<'+tag+' class="rich-heading">'+(body||"&nbsp;")+'</'+tag+'>'}
  if(n.type==="bulletList")return '<ul class="rich-list">'+body+'</ul>';
  if(n.type==="orderedList"){const start=Number.isSafeInteger(n.attrs?.start)&&n.attrs.start>=1?n.attrs.start:1;return '<ol class="rich-list" start="'+start+'">'+body+'</ol>'}
  if(n.type==="taskList")return '<ul class="rich-list rich-task-list">'+body+'</ul>';
  if(n.type==="listItem")return '<li>'+body+'</li>';
  if(n.type==="taskItem")return '<li><span class="rich-task-state" aria-label="'+(n.attrs?.checked?"完了":"未完了")+'">'+(n.attrs?.checked?"☑":"☐")+'</span>'+body+'</li>';
  return body;
 }
 return '<div class="rich-view">'+node(value.doc)+'</div>'+standalone
}

function concernImportOptions(r){if(r?.type!=="visit")return "";const linked=data.relations(r).filter(x=>x.kind==="visit_concern");return linked.length?section("関連する気になることを取り込む",linked.map(rel=>{const c=data.get("concern",rel.to.id);if(!c)return "";return '<details><summary>'+E(c.title)+'</summary>'+data.concernParts(r,c.id).map(p=>'<div class="record-body"><strong>'+E(p.label)+'</strong><p>'+E(p.text)+'</p>'+btn("この内容を共通メモへ追加","importConcernText",c.id+"|"+p.id)+'</div>').join("")+'</details>'}).join("")+'<p class="muted">選んだ文章だけを共通メモの末尾に追加します。既存入力と元の記録は変更しません。資料は関連先から参照してください。保存前に文章を編集できます。</p>'):""}
function concernImportHTML(visit,concernId,partId){const z=data.concernExcerpt(visit,concernId,partId);if(!z.ok)return null;return richParagraph(richTextRow({text:z.data}))}
function concernCats(r,selected){return '<fieldset id="concern-cats"><legend>対象猫</legend><div class="cat-checks">'+data.list("cat").map(c=>check(c.name,"cats",selected.includes(c.id),c.id)).join("")+'</div></fieldset>'}
function concernScope(f,imported=false){const ids=f.getAll("cats").map(String);if(!ids.length&&!imported)throw Error("対象猫を1匹以上選択してください。");return {mode:ids.length?"selected":"none",catIds:ids}}
function doctorDefaults(hospitalId,previous=null){const h=data.get("hospital",hospitalId),name=previous?.kind==="primary"?previous.nameSnapshot:h?.primaryDoctorName;return {kind:previous?previous.kind==="primary"&&name?"primary":"other":name?"primary":"other",primaryName:name||"",otherName:previous?.kind==="other"?previous.nameSnapshot||"":""}}
function appointmentPurposePicker(r){const choices=opts("appointmentPurpose");return '<fieldset class="purpose-picker"><legend>予約目的（任意・複数選択可）</legend><div data-purpose-rows>'+(choices.length?choices.map(([id,name])=>check(name,"purposes",r?.purposes?.some(x=>x.purposeId===id),id)).join(""):'<p class="muted" data-purpose-empty>まだ予約目的が登録されていません。定期診察・ワクチンなど、よく使う目的を登録できます。</p>')+'</div><div class="tag-quick-add"><label>新しい予約目的<input data-quick-purpose-name type="text" maxlength="200" placeholder="例：定期診察"></label>'+btn("追加・選択","quickPurpose")+'</div></fieldset>'}
async function quickPurpose(form){
 const box=form?.querySelector(".purpose-picker"),input=box?.querySelector("[data-quick-purpose-name]"),rows=box?.querySelector("[data-purpose-rows]"),name=input?.value.trim();
 if(!name||!rows||name.length>200)return {ok:false,code:"VALIDATION_ERROR"};
 const norm=s=>s.normalize("NFKC").trim().toLowerCase();let purpose=data.list("appointmentPurpose").find(x=>norm(x.name)===norm(name));
 if(!purpose){const z=await data.save("appointmentPurpose",{name,memo:""});if(!z.ok||z.refreshRequired)return z;purpose=z.item??z.data}
 if(!purpose?.id)return {ok:false,code:"INVALID_RESPONSE"};
 rows.querySelector("[data-purpose-empty]")?.remove();
 const existing=[...rows.querySelectorAll('input[name="purposes"]')].find(x=>x.value===purpose.id);if(existing)existing.checked=true;else rows.insertAdjacentHTML("beforeend",check(purpose.name,"purposes",true,purpose.id));
 input.value="";dirty=true;return {ok:true}
}
function doctorControls(hospitalId,previous=null){const d=doctorDefaults(hospitalId,previous);return '<fieldset data-doctor-controls><legend>担当医</legend>'+select("担当医","doctorKind",[...(d.primaryName?[["primary","かかりつけの先生（"+d.primaryName+"）"]]:[]),["other","その他の先生"]],d.kind)+'<div data-other-doctor'+(d.kind==="primary"?" hidden":"")+'>'+field("担当医名（任意）","doctor",d.otherName)+'</div></fieldset>'}
function syncDoctorControls(form,reset=false){const box=form.querySelector("[data-doctor-controls]");if(!box)return;const h=form.querySelector('select[name="hospital"]'),kind=box.querySelector('select[name="doctorKind"]'),other=box.querySelector("[data-other-doctor]");if(!h||!kind||!other)return;if(reset){const d=doctorDefaults(h.value);kind.innerHTML=(d.primaryName?'<option value="primary">かかりつけの先生（'+E(d.primaryName)+'）</option>':"")+'<option value="other">その他の先生</option>';kind.value=d.kind;const input=other.querySelector("input");if(input)input.value=""}other.hidden=kind.value==="primary"}
function hasRemoteOriginal(x){return !!x&&typeof x==="object"&&(typeof x.attachmentId==="string"&&x.attachmentId.startsWith("local-")||Object.values(x).some(hasRemoteOriginal))}
const settle=(z,fn)=>z&&typeof z.then==="function"?z.then(fn):fn(z);
let uiBusy=false,deferredSave=null;
function setUiLocked(locked){if(!connected)return;const phase=data.state().phase;document.body.dataset.appPhase=phase;document.body.dataset.appBusy=String(locked&&phase!=="disconnected"&&(uiBusy||phase==="saving"||phase==="loading"));for(const el of [view,header,nav])el.inert=locked}
function connectionNotice(){
 if(!connected)return;
 const s=data.state();
 if(s.phase==="disconnected"){scrollTrail.clear();collapsedMenu.clear();localNotices?.clear();conflictList=null;conflictDetail=null;backupSummary=null;backupZipReady=null;storageAuditSummary=null;remoteHistory=null;restoreCatalogue=null;restoreSelected.clear();restorePreview=null;connectedImport.clear();deferredSave=null;view.innerHTML="";header.innerHTML="";nav.innerHTML="";nav.hidden=true;const d=$("media-dialog");if(d){if(d.open)d.close();d.innerHTML=""}notice.textContent="認証が失効しました。専用試験画面を起動し直してください。";setUiLocked(true);return}
 if(s.phase==="ready"){setUiLocked(uiBusy);return}
 setUiLocked(true);
 notice.innerHTML='<p class="error">'+(s.phase==="unknown"?"保存結果が未確定です。再登録せずに結果を確認してください。":s.phase==="stale"?"最新データを取得できません。入力を保持しています。":"通信中です。")+'</p>'+(!["saving","loading"].includes(s.phase)?btn("保存状態・最新データを確認","connectionRefresh"):"");
}
async function recoverConnection(){
 const s=data.state();let z;
 if(s.phase==="unknown"){
  if(s.pending?.operationId){z=await data.resolveUnknown();if(!z.ok&&z.code!=="NOT_FOUND"&&z.code!=="CONFLICT"){connectionNotice();return}if(z.code==="NOT_FOUND"){if(!confirm("保存結果が未登録です。同じ操作ID・同じ入力内容で再送しますか？ 重複登録や他の人の更新の上書きはしません。"))return;z=await data.retryUnknown();if(!z.ok&&data.state().phase==="ready")deferredSave=null}else if(z.code==="CONFLICT"){deferredSave=null}}
  else {if(!confirm("保存結果を画面の最新状態で照合します。自動再送はしません。よろしいですか？"))return;z=await data.acknowledgeUnknown();deferredSave=null}
 }else z=await data.refresh();
 if(z?.ok&&s.phase==="unknown"&&deferredSave&&z.refreshRequired)deferredSave.result={...z,item:z.data,refreshRequired:false};
 if(data.state().phase!=="ready"){connectionNotice();return}
 const d=deferredSave;deferredSave=null;
 if(d&&(d.result?.ok||z.ok)){d.finish(d.result?{...d.result,refreshRequired:false}:{...z,item:z.data,refreshRequired:false});return}
 if(state.route!=="edit"||!dirty)render();notice.textContent=z?.ok?"最新状態を確認しました。入力内容を確認してください。":"保存できませんでした（"+(z?.code??"不明")+"）。入力内容を確認してください。";
}
function uiEvent(fn){return e=>{
 // Do not lock native submit buttons, form controls or unrelated clicks before their default action.
 if(e.type==="click"&&!e.target.closest?.("button[data-action]"))return;
 if(e.type==="submit"||e.target?.tagName==="FORM")e.preventDefault?.();
 if(!connected)return fn(e);
 if(uiBusy||mediaLoading||swipeDecision){e.preventDefault?.();return}
 uiBusy=true;setUiLocked(true);
 return Promise.resolve().then(()=>fn(e)).catch(err=>{notice.textContent=err.message||"操作できませんでした。入力を保持しています。"}).finally(()=>{uiBusy=false;connectionNotice();if(data.state().phase==="ready")startPreviewScan()})
}}
function quickHospital(form){const input=form?.querySelector('[name="quickHospitalName"]'),selectBox=form?.querySelector('select[name="hospital"]');if(!input||!selectBox)return {ok:false,code:"NOT_FOUND"};const name=input.value.trim();if(!name||name.length>200)return {ok:false,code:"VALIDATION_ERROR"};const norm=s=>s.normalize("NFKC").trim().toLowerCase();let h=data.list("hospital").find(x=>norm(x.name)===norm(name)),created=false;const finish=()=>{if(!Array.from(selectBox.options).some(x=>x.value===h.id))selectBox.insertAdjacentHTML("beforeend",'<option value="'+E(h.id)+'">'+E(h.name)+'</option>');const changed=selectBox.value!==h.id;selectBox.value=h.id;input.value="";if(changed)syncDoctorControls(form,true);dirty=true;return {ok:true,item:h,created}};if(h)return finish();return settle(data.save("hospital",{name,isPrimary:false,primaryDoctorName:"",memo:""}),z=>{if(!z.ok||z.refreshRequired)return z.refreshRequired?{ok:false,code:"REFRESH_REQUIRED"}:z;h=z.item;created=true;return finish()})}
function editor(){const type=state.type,r=state.id?data.get(type,state.id):null;if(!editable.includes(type)||state.id&&!r||type==="benefitUse"&&!r)return head("未対応の編集")+empty();
if(!editOp){editOp=crypto.randomUUID();editBase=currentBase()}const source=type==="visit"&&!r&&state.appointmentId?data.get("appointment",state.appointmentId):null;if(state.appointmentId&&(!source||source.revision!==state.appointmentRevision))return head("元の予約が更新されています",btn("戻る","back"));const plan=state.planId?data.get("examinationPlan",state.planId):null;if(state.planId&&(!plan||plan.revision!==state.planRevision))return head("元の検査予定が更新されています",btn("戻る","back"));const value=(k)=>r?.[k]??"",txt=k=>data.text(r?.[k]),selected=r?data.ids(r):source?data.ids(source):plan?[plan.catId]:state.filter;
let s="",scope=()=>'<fieldset><legend>対象猫</legend><div class="cat-checks">'+data.list("cat").map(c=>check(c.name,"cats",selected.includes(c.id),c.id)).join("")+'</div></fieldset>';
const selectedHospital=["visit","examination"].includes(r?.type)&&r.importSource&&r.hospitalId===null?"":value("hospitalId")||source?.hospitalId||plan?.hospitalId||opts("hospital")[0]?.[0]||"";
const hospital=(optional=false)=>'<div data-hospital-field>'+select("病院","hospital",source?opts("hospital").filter(x=>x[0]===source.hospitalId):[...(optional?[["","未指定"]]:[]),...opts("hospital")],optional&&!value("hospitalId")&&!source?"":selectedHospital)+(source?"":'<details><summary>＋ 病院を簡易登録</summary>'+field("新しい病院名","quickHospitalName")+btn("登録して選択","quickHospital")+'<p class="muted">病院名だけを先に登録します。詳細は後から編集できます。元の入力をキャンセルしても病院は残ります。</p></details>')+'</div>';
if(["entry","entryEdit"].includes(state.mode)&&r?.type==="concern"){const entry=state.mode==="entryEdit"?r.entries.find(x=>x.id===state.entryId):null;if(state.mode==="entryEdit"&&!entry)return head("追記が見つかりません",btn("戻る","back"));s=field("日付","occurred",entry?entry.occurredAt??"":today(),"date")+plainArea("経過・追記","entryBody",entry?.body??"",entry?.attachments??[])}
else if(state.mode==="benefit"&&r?.type==="membership")s=field("利用日","usedDate",today(),"date",true)+data.remaining(r.id).map(b=>b.remaining>0?check(b.nameSnapshot+"（残 "+b.remaining+" 回）","benefitIds",false,b.id):'<p class="muted">'+E(b.nameSnapshot)+"（残 0 回・選択不可）</p>").join("")+area("メモ","benefitMemo");
else if(type==="cat")s=field("名前","name",value("name"),"text",true)+select("性別","sex",[["unknown","不明"],["male","男の子"],["female","女の子"]],r?.sex??"unknown")+partialField("誕生日","birth",r?.birth,true)+partialField("お迎え日","arrival",r?.arrival,true)+partialField("命日","death",r?.death,true)+field("猫種","breed",value("breed"))+field("毛柄","coat",value("coat"))+select("避妊・去勢","neutered",[["unknown","不明"],["yes","済"],["no","未"]],r?.neutered==null?"unknown":r.neutered?"yes":"no")+field("マイクロチップ番号","microchip",value("microchip"))+area("持病・既往歴","medicalHistory",txt("medicalHistory"))+area("アレルギー・副作用歴","allergies",txt("allergies"))+area("メモ","memo",txt("memo"))+catPhotoArea(r)+'<p class="muted">診察券番号はプロフィールの診察券番号欄から追加できます。架空情報のみ入力してください。</p>';
else if(type==="chartNumber"){const cats=opts("cat"),hospitals=opts("hospital");s=select("猫","cat",r?cats.filter(x=>x[0]===r.catId):cats,r?.catId||selected[0]||cats[0]?.[0])+select("病院","hospital",r?hospitals.filter(x=>x[0]===r.hospitalId):hospitals,r?.hospitalId||state.hospitalId||hospitals[0]?.[0])+field("診察券番号","number",r?.number??"","text",true)+'<p class="muted">猫と病院の組ごとに1件。番号の先頭の0も保持します。架空番号のみ入力してください。</p>'}
else if(type==="benefitUse")s=field("利用日","usedDate",r.usedDate,"date",true)+area("メモ","benefitMemo",data.text(r.memo))+'<p class="muted">利用した特典は変更しません。別の特典に訂正する場合は、利用取消後に改めて登録してください。</p>';
else if(type==="hospital")s=field("病院名","name",value("name"),"text",true)+check("かかりつけ","primary",r?.isPrimary)+field("担当医名","doctor",value("primaryDoctorName"))+field("住所","address",value("address"))+field("電話番号","phone",value("phone"),"tel")+field("公式サイトURL","officialUrl",value("officialUrl"),"url")+field("予約先URL","reservationUrl",value("reservationUrl"),"url")+field("診療時間","hours",value("hours"))+field("休診日","closedDays",value("closedDays"))+area("予約方法・注意事項","reservationInstructions",txt("reservationInstructions"))+plainArea("メモ・写真・資料","memo",r?.memo??"",r?.attachments??[])+'<p class="muted">URLはHTTPSの公開ページのみ。ログイン情報・個人用トークン・クエリ文字列・フラグメントは入力しないでください。開発版では架空情報のみ。</p>';
else if(type==="visit")s=(source?'<p class="muted">予約から作成：'+E(data.title(source))+'。実際の診察日と内容を確認してください。</p>':"")+field("診察日","date",r?.date?.value??source?.scheduled.date??(state.day||today()),"date",true)+hospital(!!r?.importSource)+doctorControls(selectedHospital,r? r.doctor??{kind:"other",nameSnapshot:null}:source?source.doctor??{kind:"other",nameSnapshot:null}:null)+'<fieldset><legend>猫別の診察記録</legend>'+data.list("cat").map(c=>{const x=r?.cats.find(x=>x.catId===c.id);return visitCatPanel(c,x,selected.includes(c.id))}).join("")+'</fieldset>'+plainArea("共通メモ","common",r?.commonBody??"",r?.commonAttachments??[])+concernImportOptions(r);
else if(type==="examination")s=(plan?'<p class="muted">検査予定から実績登録：'+E(data.title(plan))+'</p>':"")+field("検査日","date",r?.importPeriod&&!r.date?.value?"":r?.date?.value??(state.day||today()),"date",!r?.importPeriod)+select("猫","cat",opts("cat"),value("catId")||selected[0]||opts("cat")[0]?.[0])+hospital(!!r?.importSource)+select("検査種類","examtype",opts("examinationType"),value("examinationTypeId")||plan?.examinationTypeId||opts("examinationType")[0]?.[0])+field("タイトル","title",value("title"))+plainArea("本文","body",r?.body??"",r?.attachments??[]);
else if(type==="concern")s=field("タイトル","title",value("title"),"text",true)+concernCats(r,selected)+select("状態","status",Object.entries(labels),r?.status??"unconfirmed")+field("状態の補足","reason",value("statusReason"))+check("LINE済み","line",r?.lineSent)+plainArea("本文","body",r?.body??"",r?.attachments??[])+lineArea(r);
else if(type==="appointment")s=(plan?'<p class="muted">検査予定から登録：'+E(data.title(plan))+'。取得済みの予約日時を指定してください。</p>':"")+field("予約日","date",r?.scheduled?.date??(plan?.plannedDate?.precision==="day"?plan.plannedDate.value:state.day||today()),"date",true)+field("時間","time",r?.scheduled?.time??"10:00","time",true)+scope()+hospital()+doctorControls(selectedHospital,r?r.doctor??{kind:"other",nameSnapshot:null}:null)+appointmentPurposePicker(r)+field("自由入力の目的","purpose",value("purposeText"))+plainArea("備考","body",r?.body??"",r?.attachments??[]);
else if(type==="note")s=field("タイトル","title",value("title"))+plainArea("本文","body",r?.body??"",r?.attachments??[])+scope()+hospital(true)+tagPicker("tags",r?.tagIds??[]);
else if(type==="membership"){const renew=state.mode==="renew";s=select("猫","cat",opts("cat"),r?.catId||selected[0]||opts("cat")[0]?.[0])+hospital()+field("コース・制度","course",value("courseName"),"text",true)+partialField("入会日","joined",renew?null:r?.joinedDate)+partialField("更新日","renewal",renew?null:r?.renewalDate)+partialField("有効期限","expiry",renew?null:r?.expiryDate)+field("会費（円）","fee",r?.feeYen??"","number")+field("会員番号","number",value("membershipNo"))+'<div id="benefit-rows">'+(r?.benefits??[]).map(b=>benefitRow(renew?{...b,id:null}:b)).join("")+benefitRow()+'</div>'+btn("＋ 特典を追加","addBenefit")+plainArea("メモ","body",r?.body??"",r?.attachments??[])+(renew?'<p class="muted">別の会員期間として登録します。前の期間の利用実績は保持します。</p>':"")}
else if(type==="examinationPlan")s=select("猫","cat",opts("cat"),r?.catId||selected[0]||opts("cat")[0]?.[0])+hospital(true)+select("検査種類","examtype",opts("examinationType"),value("examinationTypeId")||opts("examinationType")[0]?.[0])+partialField("予定時期","planned",r?.plannedDate)+field("タイトル","title",value("title"))+plainArea("メモ","body",r?.body??"",r?.attachments??[]);
else if(type==="calendarEvent")s=field("タイトル","title",value("title"),"text",true)+field("日付","date",value("eventDate")||state.day||today(),"date",true)+field("時刻（任意）","time",value("time"),"time")+scope()+plainArea("メモ","body",r?.body??"",r?.attachments??[]);
else if(type==="folder")s=field("名前","name",value("name"),"text",true)+select("親フォルダ","parent",[["","なし"],...opts("folder").filter(([id])=>id!==r?.id)],value("parentId"));
else if(type==="tag")s=field("名前","name",value("name"),"text",true)+field("色（任意、#RRGGBB）","color",value("color"));
else if(type==="template")s=field("名前","name",value("name"),"text",true)+plainArea("定型文","body",r?.body??"",r?.attachments??[]);
else s=field("名前","name",value("name"),"text",true)+(type==="medicine"?plainArea("本文・メモ","body",medicineMemoValue(r),r?.attachments??[]):area("本文・メモ","body",txt("memo")));
return head(state.mode==="entryEdit"?"経過を編集":state.mode==="entry"?"経過を追記":state.mode==="benefit"?"特典利用登録":state.mode==="renew"?"次の会員期間を登録":data.names[type]+(r?"の編集":"の追加"),btn("キャンセル","back"))+'<form id="edit-form" class="section">'+s+(connected&&!r&&!source&&!plan&&!state.mode&&type!=="note"&&data.visible.includes(type)?tagPicker("initialTagIds"):"")+'<p id="form-error" class="error" role="alert"></p><button class="primary wide" type="submit">保存（架空データ）</button></form>'}
function saveForm(form){if(state.route==="edit"&&state.id&&currentBase()!==editBase)throw Error("元の記録が更新されています。入力は保持されます。");if(mediaLoading)throw Error("ファイルを読み込み中です。読み込みが完了してから保存してください。");const f=new FormData(form),g=k=>String(f.get(k)??""),body=k=>readRich(form,k)??g(k),all=k=>f.getAll(k).map(String),has=k=>f.has(k),type=state.type,r=state.id?data.get(type,state.id):null;
const scope=()=>{const catIds=all("cats");if(!catIds.length&&type==="appointment")throw Error("対象猫を1匹以上選択してください。");return {mode:catIds.length?"selected":"none",catIds}};
let p,result;
if(state.mode==="entryEdit"){result=data.editConcernEntry(r,state.entryId,body("entryBody"),g("occurred")||null,editOp)}
else if(state.mode==="entry"){result=data.appendConcern(r,body("entryBody"),g("occurred")||null,editOp)}
else if(state.mode==="benefit"){const d=g("usedDate"),start=r.renewalDate??r.joinedDate,end=r.expiryDate;if((start?.precision==="day"&&d<start.value)||(end?.precision==="day"&&d>end.value)){if(!confirm("会員期間外の利用日です。登録しますか？"))return}result=data.useBenefits(r,all("benefitIds"),d,g("benefitMemo"),editOp)}
else if(type==="cat"){const birth=readPartial(f,"birth"),arrival=readPartial(f,"arrival"),death=readPartial(f,"death");const bounds=p=>!p?.value?null:p.precision==="day"?[p.value,p.value]:p.precision==="month"?[p.value+"-01",p.value+"-31"]:[p.value+"-01-01",p.value+"-12-31"];const invalid=(a,b)=>bounds(a)&&bounds(b)&&bounds(a)[0]>bounds(b)[1];if(invalid(birth,arrival)||invalid(birth,death)||invalid(arrival,death)){if(!confirm("日付の前後関係に矛盾があります。入力内容を確認しましたか？"))return}p={name:g("name"),birth,arrival,death,memo:g("memo"),sex:g("sex"),breed:g("breed"),coat:g("coat"),neutered:g("neutered")==="unknown"?null:g("neutered")==="yes",microchip:g("microchip"),medicalHistory:g("medicalHistory"),allergies:g("allergies")};const photos=readLineFiles(form);if(photos!==undefined){p.photos=photos;p.representativeUseId=photos.some(a=>a.id===g("representativePhoto"))?g("representativePhoto"):photos[0]?.id??null;p.photoFraming={mode:g("photoMode")||"cover",position:g("photoPosition")||"center"}}}
else if(type==="chartNumber"){if(!g("number").trim())throw Error("診察券番号を入力してください。");p={catId:g("cat"),hospitalId:g("hospital"),number:g("number")};if(data.list("chartNumber").some(x=>x.id!==r?.id&&x.catId===p.catId&&x.hospitalId===p.hospitalId))throw Error("この猫と病院の診察券番号は登録済みです。既存の番号を編集してください。")}
else if(type==="benefitUse"){const membership=data.get("membership",r.membershipId),d=g("usedDate"),start=membership?.renewalDate??membership?.joinedDate,end=membership?.expiryDate;if((start?.precision==="day"&&d<start.value)||(end?.precision==="day"&&d>end.value)){if(!confirm("会員期間外の利用日です。訂正しますか？"))return}p={usedDate:d,memo:g("benefitMemo")}}
else if(type==="hospital")p={name:g("name"),isPrimary:has("primary"),primaryDoctorName:g("doctor"),memo:body("memo"),address:g("address"),phone:g("phone"),officialUrl:g("officialUrl"),reservationUrl:g("reservationUrl"),hours:g("hours"),closedDays:g("closedDays"),reservationInstructions:g("reservationInstructions")};
else if(type==="visit")p={date:g("date"),hospitalId:g("hospital")||null,doctorKind:g("doctorKind"),doctorName:g("doctor"),cats:all("cats").map(id=>{const w=g("weight-"+id).trim();if(w&&!/^\d+(\.\d{1,3})?$/.test(w))throw Error("体重はkgで小数第3位まで入力してください");return {catId:id,weightGrams:w?Math.round(Number(w)*1000):null,regularCheck:g("regular-"+id)||null,body:solensiaPacket(body("body-"+id),has("solensia-"+id))}}),commonBody:body("common")};
else if(type==="examination")p={catId:g("cat"),date:g("date")||null,hospitalId:g("hospital")||null,examinationTypeId:g("examtype"),title:g("title"),body:body("body")};
else if(type==="concern"){const line=readLineFiles(form);p={scope:concernScope(f,!!r?.importSource),title:g("title"),body:body("body"),status:g("status"),statusReason:g("reason"),lineSent:has("line"),...(line===undefined?{}:{lineAttachments:line})}}
else if(type==="appointment")p={scope:scope(),hospitalId:g("hospital"),date:g("date"),time:g("time"),doctor:{kind:g("doctorKind"),name:g("doctor")},purposeIds:all("purposes"),purposeText:g("purpose"),body:body("body")};
else if(type==="note")p={title:g("title"),scope:scope(),hospitalId:g("hospital")||null,folderId:r?.folderId??null,tagIds:all("tags"),body:body("body")};
else if(type==="membership"){const ids=all("benefit-id"),names=all("benefit-name"),counts=all("benefit-count"),exams=all("benefit-exam"),benefits=[];for(let i=0;i<ids.length;i++){if(!names[i].trim()&&!counts[i])continue;if(!names[i].trim()||!/^\d+$/.test(counts[i])||Number(counts[i])<1)throw Error("特典名と正の整数の回数を入力してください");benefits.push({id:ids[i]||null,name:names[i],allowedCount:Number(counts[i]),examinationTypeId:exams[i]||null})}
const joinedDate=readPartial(f,"joined"),renewalDate=readPartial(f,"renewal"),expiryDate=readPartial(f,"expiry"),start=renewalDate??joinedDate;if(start?.precision==="day"&&expiryDate?.precision==="day"&&start.value>expiryDate.value)throw Error("会員期限が開始日より前です");if(state.mode==="renew"&&(g("cat")!==r.catId||g("hospital")!==r.hospitalId))throw Error("更新元と同じ猫・病院を選んでください");p={catId:g("cat"),hospitalId:g("hospital"),courseName:g("course"),joinedDate,renewalDate,expiryDate,feeYen:g("fee")?Number(g("fee")):null,membershipNo:g("number"),previousMembershipId:state.mode==="renew"?r.id:r?.previousMembershipId??null,benefits,body:body("body")}}
else if(type==="examinationPlan"){const plannedDate=readPartial(f,"planned",["day","month","unknown"])??{value:null,precision:"unknown",estimated:false};p={catId:g("cat"),hospitalId:g("hospital")||null,examinationTypeId:g("examtype"),plannedDate,title:g("title"),body:body("body")}}
else if(type==="calendarEvent")p={scope:scope(),title:g("title"),eventDate:g("date"),time:g("time")||null,body:body("body")};
else if(type==="folder")p={name:g("name"),parentId:g("parent")||null};
else if(type==="tag")p={name:g("name"),color:g("color")||null};
else p=type==="template"?{name:g("name"),body:body("body")}:{name:g("name"),memo:type==="medicine"?body("body"):g("body")};
if(!result){
 if(state.planId)result=data.createFromPlan(state.planId,state.planRevision,type,p,editOp);
 else if(type==="visit"&&state.appointmentId)result=data.visitFromAppointment(state.appointmentId,state.appointmentRevision,p,editOp);
 else {const old=state.mode==="renew"?null:r,initialTagIds=connected&&!old&&type!=="note"?all("initialTagIds"):[];result=initialTagIds.length?data.createTagged(type,p,initialTagIds,editOp):data.save(type,p,old,editOp)}
}
const finish=result=>{
if(connected&&(result.refreshRequired&&result.ok||result.code==="OUTCOME_UNKNOWN")){deferredSave={finish,result:result.ok?result:null};connectionNotice();return result}
if(!result.ok){if(["CONFLICT","STALE_REVISION"].includes(result.code))editOp=crypto.randomUUID();throw Error(result.code==="STALE_REVISION"?"同じ記録が別の操作で更新されました。入力は保持しています。最新版を確認してから編集してください。":result.code==="BUSY"?"保存サーバーが混み合っています。入力は保持しています。もう一度保存してください。":result.code==="VALIDATION_ERROR"?"必須項目・入力値を確認してください。":result.code==="LINKED_CAT_MISMATCH"?"関連する記録と対象猫が一致しません。先に関連を解除してください。":["LINKED_HOSPITAL_MISMATCH","HOSPITAL_MISMATCH"].includes(result.code)?"関連する記録と病院が一致しません。":["LINKED_EXAM_MISMATCH","EXAMINATION_TYPE_MISMATCH"].includes(result.code)?"関連する検査種類が一致しません。":result.code==="CAT_MISMATCH"?"検査予定の対象猫を選んでください。":result.code==="LINKED_BENEFIT_MISMATCH"?"特典の利用日・対象猫・病院・検査種類が一致しません。先に関連を解除してください。":result.code==="UNLINK_FIRST"?"すでに関連する記録があります。先に関連を解除してください。":result.code==="APPOINTMENT_MISMATCH"?"予約と同じ病院・対象猫を選んでください。別の診察は新規登録してください。":result.code==="APPOINTMENT_ALREADY_LINKED"?"この予約にはすでに診察記録があります。":result.code+"：入力は保持されています。")}
dirty=false;editOp=null;const savedId=result.item?.id??result.data?.id??r?.id,parent=trail.get(depth-1);if(parent?.route==="detail"&&parent.type===type&&parent.id===savedId){back()}else{state={...state,route:"detail",mode:null,entryId:null,appointmentId:null,appointmentRevision:null,planId:null,planRevision:null,type,id:savedId};remember();render();(document.querySelector?.("main")?.scrollTo?document.querySelector("main").scrollTo(0,0):window.scrollTo(0,0))}notice.textContent=connected?"架空データを保存しました":"架空データをメモリに保存しました";return result};return settle(result,finish)}
const calendarKinds={appointment:"予約",visit:"診察",examination:"検査実績",examinationPlan:"検査予定",membership:"会員期限",calendarEvent:"自由予定",anniversary:"記念日"};
function calendar(){
 const [y,m]=state.month.split("-").map(Number),n=new Date(Date.UTC(y,m,0)).getUTCDate(),start=new Date(Date.UTC(y,m-1,1)).getUTCDay(),kinds=state.calendarKinds||[],events=data.calendar(state.month,state.filter,kinds),key=d=>state.month+"-"+String(d).padStart(2,"0"),mode=state.calendarMode||"month",range=state.calendarRange||"all",span=mode==="list"?(state.calendarSpan||3):1,months=Array.from({length:span},(_,i)=>new Date(Date.UTC(y,m-1+i,1)).toISOString().slice(0,7)),listEvents=mode==="list"?months.flatMap(k=>data.calendar(k,state.filter,kinds)):events,selected=listEvents.filter(e=>mode==="month"?(!state.day||e.date===state.day):range==="all"||range==="upcoming"&&e.date>=today()||range==="past"&&e.date<today());
 if(mode==="list"&&range==="past")selected.reverse();
 const nav='<div class="calendar-month-nav"><button type="button" data-action="month" data-value="-1" aria-label="前の月" title="前の月">‹</button><button type="button" data-action="month" data-value="1" aria-label="次の月" title="次の月">›</button></div>',toolbar='<div class="chips">'+btn("月間","calendarMode","month","",mode==="month")+btn("一覧","calendarMode","list","",mode==="list")+'</div><details'+(kinds.length?" open":"")+'><summary>予定の種類'+(kinds.length?"（"+kinds.length+"種類）":"")+'</summary><div class="chips">'+btn("すべて","calendarKind","","",!kinds.length)+Object.entries(calendarKinds).map(([k,l])=>btn(l,"calendarKind",k,"",kinds.includes(k))).join("")+'</div></details>';
 const grid=mode==="month"?'<div class="calendar">'+["日","月","火","水","木","金","土"].map((x,i)=>'<div class="weekday'+(i===0?' sunday':i===6?' saturday':'')+'">'+x+'</div>').join("")+Array.from({length:start},()=>'<span></span>').join("")+Array.from({length:n},(_,i)=>{const d=i+1,k=key(d),ev=events.filter(x=>x.date===k);return '<button type="button" class="day'+((start+i)%7===0?' sunday':(start+i)%7===6?' saturday':'')+'" data-action="day" data-value="'+k+'" aria-pressed="'+(state.day===k)+'"'+(k===today()?' aria-current="date"':'')+' aria-label="'+k+' 予定'+ev.length+'件"><strong class="day-number">'+d+'</strong><span class="day-events">'+ev.slice(0,2).map(e=>'<small>'+stripes(e.catIds)+E([e.time,e.title,e.status].filter(Boolean).join(" "))+'</small>').join("")+(ev.length>2?'<small>+'+(ev.length-2)+'件</small>':"")+'</span></button>'}).join("")+'</div>':'<div class="chips">'+[["all","すべて"],["upcoming","今後"],["past","過去"]].map(([k,l])=>btn(l,"calendarRange",k,"",range===k)).join("")+'</div><div class="chips">'+[1,3,6,12].map(n=>btn(n+"か月","calendarSpan",String(n),"",span===n)).join("")+'</div>';
 const itemFor=e=>{const days=Math.round((Date.parse(e.date+"T00:00:00Z")-Date.parse(today()+"T00:00:00Z"))/86400000),relative=days===0?"今日":days>0?"あと"+days+"日":-days+"日前";return '<button type="button" class="item" data-action="detail" data-value="'+E(e.type+"|"+e.id)+'">'+stripes(e.catIds)+'<span><strong>'+E(e.title)+favoriteMark(e)+'</strong><small>'+E([displayDate(e.date),e.time,namesFor(e.catIds),e.status,settings().appearance.relativeDate?relative:""].filter(Boolean).join(" · "))+'</small></span><b>›</b></button>'};
 const partial=[...new Map(months.flatMap(k=>data.calendarPartial(k,state.filter,kinds)).map(r=>[r.type+"|"+r.id,r])).values()];
 return head("カレンダー")+'<div class="calendar-add">'+featureButton("appointments","＋ 通院予定","new","appointment")+featureButton("events","＋ 自由予定","new","calendarEvent")+'</div>'+chips()+toolbar+section(y+"年"+m+"月"+(span>1?"から"+span+"か月":""),grid,nav)+section(mode==="month"&&state.day?displayDate(state.day)+" の予定":span>1?"期間内の予定":"今月の予定",selected.length?selected.map(itemFor).join(""):empty("予定なし"))+(partial.length?section("年月のみ・日付未確定",rows(partial,r=>r.type==="membership"?partialLabel(r.expiryDate)+" · 会員期限":partialLabel(r.plannedDate)+" · "+data.planStatus(r))):"")
}

// System notifications have no record target. Give them an actual destination.
const backupNoticeKinds=new Set(["backup_success","backup_failure"]);
function notificationById(id){return data.notifications.list(data.actor,false).data?.items?.find(n=>n.id===id)}
function notificationDay(n){const day=String(n?.dedupeKey??"").split(":").at(-1);return /^\d{4}-\d{2}-\d{2}$/.test(day)?day:null}
function notificationDetailPanel(n,s=null){
 if(!n)return section("通知の詳細",empty("通知が見つかりません"));
 const day=notificationDay(n),jstDay=at=>{const d=new Date(at);return at!=null&&Number.isFinite(d.getTime())?new Date(d.getTime()+9*3600000).toISOString().slice(0,10):null};
 let body='<p><strong>'+E(n.summary)+'</strong></p><p><small>通知日時</small><br>'+E(recordedAt(n.createdAt)||"不明")+'</p>';
 if(backupNoticeKinds.has(n.kind)&&day){
  body+='<p><small>対象日</small><br>'+E(day)+'</p>';
  if(s&&n.kind==="backup_success"){
   const matches=(s.history||[]).filter(x=>jstDay(x.at)===day);
   body+=matches.length?matches.map(x=>'<p><small>対象日の完了日時</small><br>'+E(recordedAt(x.at))+'<br>原本 '+E(x.originals??"不明")+' 件</p>').join(""):'<p class="muted">対象日の完了履歴は現在の一覧にありません。下に最新の状態を表示します。</p>';
  }
  if(s&&n.kind==="backup_failure"&&jstDay(s.lastStep?.at)===day&&s.lastStep.code!=="OK"&&s.lastStep.code!=="BUSY")body+='<p><small>対象日の最終処理結果</small><br>'+E(s.lastStep.code)+'</p>';
 }
 return section("通知の詳細",body);
}
async function openNotification(id){
 const n=notificationById(id);if(!n){render();notice.textContent="通知が見つかりません。";return}
 if(!n.readAt){const z=await data.notifications.mark(data.actor,id);if(!z.ok||z.refreshRequired){if(!connected||data.state().phase==="ready"){render();notice.textContent="既読にできません（"+(z.code||"REFRESH_REQUIRED")+"）。"}else connectionNotice();return}}
 if(n.target&&data.get(n.target.type,n.target.id)){route("detail",n.target);return}
 if(connected&&backupNoticeKinds.has(n.kind)){backupSummary=null;route("backup",{id:n.id});if(state.route==="backup")await backupAction(false);return}
 route("notificationDetail",{id:n.id});
}
function notificationDetailScreen(){return head("通知")+notificationDetailPanel(notificationById(state.id))}
function notifications(){const list=data.notifications.list(data.actor,state.unread).data;return head("通知",btn("すべて既読","readAll"))+section("通知の管理",goBtn("notificationSettings")+(connected?btn("最新の通知を取得","refreshShared"):btn("予定通知を試す","previewNotifications"))+'<p class="muted">'+(connected?"共有記録の更新は相手のアプリ内通知に反映します。定期通知は所有者の設定が必要です。":"予定通知の手動試験です。")+' 端末への通知や通知時刻は「通知設定」で変更できます。</p>')+'<div class="chips">'+btn("全件","unread","0","",!state.unread)+btn("未読 "+list.unreadCount,"unread","1","",state.unread)+'</div>'+section("通知一覧",list.items.length?list.items.map(n=>'<button class="item '+(!n.readAt?"unread":"")+'" data-action="notification" data-value="'+E(n.id)+'"><span>'+E(n.readAt?"":"●")+'</span><span><strong>'+E(n.summary)+'</strong><small>'+E(n.createdAt.slice(0,10))+'</small></span><b>›</b></button>').join(""):empty())}

function pushQuotaSummary(s){
 if(!s?.quotaConfigured)return "";
 const q=s.quotaStatus;
 if(!q)return '<p class="muted">使用量の取得結果はまだ確認できていません。</p>';
 const names={reads:"読み取り",writes:"書き込み",deletes:"削除",storage:"保存容量"};
 const rows=Object.keys(names).map(k=>{const v=q.metrics?.find(x=>x.key===k);return '<li>'+E(names[k])+'：'+E(v?Math.floor(v.value/v.limit*100)+"％":"未取得")+'</li>'}).join("");
 return '<p class="muted">最終確認：'+E(recordedAt(q.at))+'（'+E(q.code==="OK"?"取得成功":q.code==="PARTIAL"?"一部未取得":"取得できませんでした")+'）</p><ul class="muted">'+rows+'</ul>';
}
function pushSettingsScreen(){return notificationSettings()}
function pushDeviceSection(s){
 return section("端末通知",'<p>'+E(!s?"端末の状態を取得してください。":!s.configured?"配信サーバーが未設定です。":s.registered?"登録済み（アプリ終了中も配信対象）":"未登録")+'</p><div class="toolbar">'+btn("状態を確認","pushStatus")+(s?.configured?(s.registered?btn("テスト通知","pushTest")+btn("この端末を解除","pushRemove"):btn("通知を許可・登録","pushEnable","","primary")):"")+'</div><p class="muted">各利用者につき1台。別端末の登録で以前の端末への配信は停止します。iPhoneのホーム画面から起動して許可してください。</p>'+(s?.last?'<p class="muted">配信サーバーの最終結果：'+E(s.last.code)+' '+E(recordedAt(s.last.at))+'</p>':""));
}
function pushPreferenceSections(s){
 const p=s?.prefs;if(!p)return "";
 return '<input type="hidden" name="push-prefs-loaded" value="1">'+section("毎日の備忘",'<div class="notification-time-row">'+check("みゃーのトイレ掃除","toilet",p.toilet)+field("通知時刻（日本時間）","toiletTime",p.toiletTime,"time",true)+'</div>')+(data.actor==="fixture-admin"?section("クラウド利用状況",'<div class="notification-time-row">'+check("クラウド利用額（今月の累計）","billing",p.billing)+field("通知時刻（日本時間）","billingTime",p.billingTime,"time",true)+'</div><p class="muted">'+E(s.billingConfigured?"請求データの反映時点の金額です。":"請求データ連携は未設定です。")+'</p>'+check("Firestore無料枠の目安（80・90・100％）","quota",p.quota)+'<p class="muted">'+E(s.quotaConfigured?"読み取り・書き込み・削除回数、保存容量を約1時間ごとに確認します。課金回数とは一致しない場合があります。":"使用量監視は未設定です。")+'</p>'+pushQuotaSummary(s)):"");
}
const isNotificationSettings=()=>["notificationSettings","pushSettings"].includes(state.route);
async function pushAction(action){
 if(!pushClient)return;
 if(dirty){notice.textContent="先に変更を保存してください。";return}
 const actor=data.actor;
 let z;
 if(action==="pushEnable")z=await pushClient.enable(pushSummary?.value?.config);
 else if(action==="pushRemove")z=await pushClient.disable();
 else if(action==="pushTest")z=await pushClient.test();
 else z=await pushClient.status();
 if(!z.ok&&z.code==="NOT_IMPLEMENTED"&&action==="pushStatus"&&data.actor===actor&&isNotificationSettings()){pushSummary={actor,value:{configured:false}};render();notice.textContent="端末通知はクラウド側の初期設定後に利用できます。";return}
 if(z.ok&&data.actor===actor&&isNotificationSettings()){pushSummary={actor,value:z.data};render();notice.textContent=action==="pushTest"?"テスト通知を送信しました。端末で受信を確認してください。":action==="pushEnable"?"端末を登録しました。":"状態を取得しました。"}
 else if(!z.ok)notice.textContent="端末通知の操作ができません（"+z.code+"）。";
}
const notificationLabels={appointment:"通院予約",examination_plan:"検査予定",membership_expiry:"会員期限",unused_benefit:"未利用特典",concern:"気になること",other_update:"相手の更新",anniversary:"記念日",backup_success:"バックアップ成功",backup_failure:"バックアップ失敗",storage_warning:"容量警告"};
const timedKinds=["appointment","examination_plan","membership_expiry","unused_benefit","concern","anniversary"];
function notificationSettings(){
 const settings=data.notifications.getSettings(data.actor).data,s=pushSummary?.actor===data.actor?pushSummary.value:null;
 const rows=Object.entries(settings).map(([k,v])=>'<div class="notification-kind"><strong>'+E(notificationLabels[k])+'</strong><div class="notification-options">'+check("アプリ内",k+"-app",v.app)+check("端末",k+"-push",v.push)+'</div>'+(timedKinds.includes(k)?'<label class="notification-lead">何分前に通知するか<input type="number" name="'+E(k)+'-lead" value="'+E(v.leadMinutes)+'" min="0" max="525600" step="1" required><span>分前</span></label>':"")+'</div>').join("");
 return head("通知設定",btn("キャンセル","back"))+(pushClient?pushDeviceSection(s):connected&&localNotices.supported()?section("端末通知",btn("テスト通知","localNoticeTest")):"")+'<form id="notification-form">'+section("通院・予定などの通知",rows+'<p class="muted">0分は予定時刻。日付のみの予定は日本時間9時を基準とします。完了済みの予約・検査予定は対象外です。</p>')+(pushClient?pushPreferenceSections(s):"")+'<p class="muted">端末通知はiPhoneの通知許可が必要です。定期配信は15分ごとの処理です。</p><p class="error" id="notification-error" role="alert"></p><div class="toolbar">'+btn("予定等の通知を初期値に戻す","resetNotifications")+'<button type="submit" class="primary">保存</button></div></form>';
}
async function saveUnifiedNotifications(f){
 const x=new FormData(f),actor=data.actor,patch={},before=data.notifications.getSettings(actor).data;
 const error=msg=>{const el=$("notification-error");if(el)el.textContent=msg;notice.textContent=msg};
 for(const k of Object.keys(before)){
  const raw=x.get(k+"-lead"),leadMinutes=timedKinds.includes(k)?Number(raw):0;
  if(timedKinds.includes(k)&&(raw===null||String(raw).trim()===""||!Number.isInteger(leadMinutes)||leadMinutes<0||leadMinutes>525600)){error("通知時刻は0〜525600分の整数で指定してください。");return}
  patch[k]={app:x.has(k+"-app"),push:x.has(k+"-push"),leadMinutes};
 }
 const changed=Object.keys(patch).some(k=>["app","push","leadMinutes"].some(p=>patch[k][p]!==before[k][p]));
 const p=pushSummary?.actor===actor?pushSummary.value?.prefs:null;
 let prefs=null;
 if(x.has("push-prefs-loaded")&&pushClient&&p){
  prefs={toilet:x.has("toilet"),toiletTime:String(x.get("toiletTime")||""),billing:actor==="fixture-admin"&&x.has("billing"),billingTime:actor==="fixture-admin"?String(x.get("billingTime")||""):p.billingTime,quota:actor==="fixture-admin"&&x.has("quota")};
  if(![prefs.toiletTime,prefs.billingTime].every(v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))){error("毎日の通知時刻を確認してください。");return}
 }
 const pushChanged=prefs&&Object.keys(prefs).some(k=>prefs[k]!==p[k]);
 if(changed){
  const z=await data.notifications.setMany(actor,patch);
  if(!z.ok||data.actor!==actor){error("予定等の通知設定を保存できませんでした（"+z.code+"）。");return}
 }
 if(pushChanged){
  const z=await pushClient.savePrefs(prefs);
  if(!z.ok||data.actor!==actor){error((changed?"予定等の通知は保存済みです。":"")+"毎日の通知設定を保存できませんでした（"+z.code+"）。再度保存してください。");return}
  pushSummary={actor,value:z.data};
 }
 dirty=false;render();notice.textContent=changed||pushChanged?"通知設定を保存しました":"設定に変更はありません。";
}
const sizes=[["small","小"],["standard","標準"],["large","大"]];
let storageSummary=null,storageAuditSummary=null;
// Read-only catalogue of original IDs referenced by current shared records, including trash.
function attachmentInventory(records=data.allRecords(),lookup=id=>activeMedia.get(id)){
 const files=new Map();
 function walk(x,r){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"){
  const id=x.attachmentId,m=lookup(id),row=files.get(id)||{id,name:m?.name||x.displayName||"名称不明",mime:m?.mime||null,size:Number.isSafeInteger(m?.size)&&m.size>=0?m.size:null,refs:[],lastReferencedAt:""};
  if(!row.refs.some(y=>y.type===r.type&&y.id===r.id)){row.refs.push({type:r.type,id:r.id,title:data.title(r),deleted:!!r.deletedAt});const at=r.createdAt||"";if(at>row.lastReferencedAt)row.lastReferencedAt=at}
  files.set(id,row);
 }for(const y of Object.values(x))walk(y,r)}
 for(const r of records)walk(r,r);
 return [...files.values()].map(f=>({...f,kind:f.mime?.startsWith("image/")?"image":f.mime==="application/pdf"?"pdf":f.mime?.startsWith("video/")?"video":f.mime?"other":"unknown",trashOnly:f.refs.every(r=>r.deleted)}));
}
function thumbnailWarmupPanel(){
 if(!connected)return "";
 const s=backupSummary?.actor===data.actor?backupSummary.value?.thumbnailWarmup:null;
 return section("サムネイル",btn("生成・確認状況を取得","thumbnailStatus")+(s?'<p>対象 '+E(s.total)+' 件 · 確認 '+E(s.checked)+' 件</p><p>プレビューあり '+E(s.cached+s.native)+' 件 ／ 未生成・取得不可 '+E(s.unavailable)+' 件</p>'+(s.total>0?'<progress aria-label="サムネイル確認件数" value="'+E(s.checked)+'" max="'+E(s.total)+'"></progress>':"")+'<p class="muted">確認日時 '+E(recordedAt(s.at))+(s.current?"":"（確認時の世代）")+'。原本の変更・削除は行いません。</p>':'<p class="muted">所有者の一括確認結果があれば表示します。</p>')+'<p class="muted">未生成の資料も原本は保持されています。画像・PDF・動画のうちDriveがプレビューを提供するものを確認します。</p>');
}
function attachmentScreen(){
 const files=attachmentInventory(),kinds={all:"すべて",image:"画像",pdf:"PDF",video:"動画",other:"その他",unknown:"種類不明"},kind=Object.hasOwn(kinds,state.attachmentKind)?state.attachmentKind:"all",sort=state.attachmentSort==="newest"?"newest":"size";
 const size=n=>n===null?"容量不明":n>=1024**2?(n/1024**2).toFixed(2)+" MiB":Math.ceil(n/1024)+" KiB";
 const summary=rows=>rows.length+"件 · "+size(rows.reduce((n,f)=>n+(f.size??0),0))+(rows.some(f=>f.size===null)?"（容量不明を除く）":"");
 const counts=Object.entries(kinds).filter(([k])=>k!=="all").map(([k,l])=>'<p>'+E(l)+'：'+E(summary(files.filter(f=>f.kind===k)))+'</p>').join("");
 const filtered=files.filter(f=>kind==="all"||f.kind===kind).sort((a,b)=>(sort==="newest"?b.lastReferencedAt.localeCompare(a.lastReferencedAt):(b.size??-1)-(a.size??-1))||a.name.localeCompare(b.name,"ja")||a.id.localeCompare(b.id)),page=recordPage(filtered);
 return head("添付ファイル一覧")+thumbnailWarmupPanel()+section("記録から参照される原本",'<p>共有原本IDで重複を除いた集計：'+E(summary(files))+'</p>'+counts+'<p>ごみ箱だけから参照：'+E(summary(files.filter(f=>f.trashOnly)))+'</p><p class="muted">現在の記録とごみ箱を集計します。履歴のみの原本・利用者アイコン・一時領域・バックアップ等は含まないため、Drive使用量とは一致しません。資料そのものの変更・削除は元の記録で行います。</p>')+section("一覧",'<div class="chips">'+Object.entries(kinds).map(([k,l])=>btn(l,"attachmentKind",k,"",kind===k)).join("")+'</div><div class="chips">'+btn("容量順","attachmentSort","size","",sort==="size")+btn("参照記録の登録日順","attachmentSort","newest","",sort==="newest")+'</div>'+page.controls+(page.items.length?page.items.map(f=>'<article class="record-body attachment-row"><strong>'+E(nativeAttachmentUI()?kinds[f.kind]:f.name)+'</strong><p class="muted">'+E(kinds[f.kind])+' · '+E(size(f.size))+' · '+f.refs.length+'記録</p>'+f.refs.map(r=>r.deleted?'<p class="muted">'+E(r.title)+'（ごみ箱）</p>':(data.get(r.type,r.id)?item(data.get(r.type,r.id),data.names[r.type]||"元の記録"):btn(r.title||data.names[r.type]||"元の記録","detail",r.type+"|"+r.id))).join("")+(f.refs.some(r=>r.deleted)?btn("ごみ箱へ","go","trash"):"")+'</article>').join(""):empty("該当する資料はありません"))+page.controls);
}
function storagePanel(){
 const z=storageSummary?.actor===data.actor?storageSummary.value:null;
 const size=b=>b>=1024**3?(b/1024**3).toFixed(2)+" GiB":b>=1024**2?(b/1024**2).toFixed(2)+" MiB":Math.ceil(b/1024)+" KiB";
 const a=storageAuditSummary?.actor===data.actor?storageAuditSummary.value:null,labels={current:"現在の保存世代",staging:"一時保存",thumbnails:"サムネイル",olderCandidates:"旧世代等の候補",other:"その他"};
 const audit=btn("容量内訳を確認","storageAudit")+(a?'<p class="muted">集計日時 '+E(recordedAt(a.at))+' · '+(a.complete?"全件":"最大1000件の途中集計")+'</p>'+Object.entries(a.categories).map(([k,x])=>'<p>'+E(labels[k])+'：'+E(x.count)+'ファイル · '+E(size(x.bytes))+'</p>').join("")+(a.missingReferenced?'<p class="error">参照ファイルの欠落が検出されました。所有者確認が必要です。</p>':"")+'<p class="muted">旧世代候補は現在の参照に含まれないファイルの概算です。削除可能と判定したものではありません。</p>':'<p class="muted">未集計の場合は所有者の容量集計実行が必要です。</p>');
 return section("保存容量",'<div class="toolbar storage-actions">'+goBtn("attachments")+btn("容量を確認","checkStorage")+'</div>'+(z?'<p>保存済み原本 '+z.committedCount+' 件 · '+E(size(z.committedBytes))+'</p><p class="muted">原本の合計です。履歴・仮保存・旧世代・バックアップ等の実ファイル容量とは異なります。</p><p>現在の試験上限 '+E(size(z.limits.maxCommittedBytes))+' / '+z.limits.maxCommittedCount+' 件</p><p>原本1件の上限 '+E(size(z.limits.maxFile))+'</p>'+(z.drive?'<p>専用Google Driveの使用量 '+E(size(z.drive.used))+' / '+E(size(z.drive.limit))+'</p><p>空き容量 '+E(size(z.drive.free))+'</p>':'<p class="muted">Drive全体の容量は取得できませんでした。</p>')+'<p class="muted">確認日時 '+E(recordedAt(z.checkedAt))+'</p>':'<p class="muted">必要なときだけ最新の使用量を取得します。</p>')+audit);
}
// Validate each settings group independently. A home shortcut may also
// be present in the bottom navigation; only duplicates within a group are invalid.
function settingsFormPatch(x,s){
 const visible=x.getAll("home"),shortcuts=x.has("shortcut-0")?Array.from({length:allHomeShortcuts.length},(_,i)=>x.get("shortcut-"+i)).filter(Boolean):s.homeShortcuts??defaultHomeShortcuts();
 const bottomNav=["home",x.get("nav1"),x.get("nav2"),x.get("nav3"),"menu"],homeSections=s.homeSections.map(h=>({...h,visible:visible.includes(h.key),rank:Number(x.get("rank-"+h.key))}));
 const duplicate=arr=>arr.find((v,i)=>arr.indexOf(v)!==i);
 const desired={appearance:appearanceInput(x),...(x.has("startMode")?{startMode:x.get("startMode")}:{}),homeShortcuts:shortcuts,homeSections,bottomNav};
 const prior={...s,homeShortcuts:s.homeShortcuts??defaultHomeShortcuts()};
 const patch=Object.fromEntries(Object.entries(desired).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(prior[k])));
 if(Object.hasOwn(patch,"bottomNav")){const dup=duplicate(bottomNav);if(dup!==undefined)return {error:"下部メニュー内で「"+(names[dup]||dup)+"」が重複しています。"};if(bottomNav.some(k=>!Object.hasOwn(icons,k)))return {error:"下部メニューの項目を選択してください。"}}
 if(Object.hasOwn(patch,"homeShortcuts")){const dup=duplicate(shortcuts);if(dup!==undefined)return {error:"ホームのショートカット内で「"+(names[dup]||dup)+"」が重複しています。"}}
 if(Object.hasOwn(patch,"homeSections")){const dup=duplicate(homeSections.map(h=>h.rank));if(dup!==undefined)return {error:"ホームの表示順 "+(dup+1)+" が重複しています。"}}
 return {patch}
}
function settingsSaveError(code){return ({BUSY:"保存サーバーが混み合っています。選択内容は保持しています。もう一度保存してください。",STALE_REVISION:"別の設定更新が反映されています。選択内容を確認して再度保存してください。",REFRESH_REQUIRED:"最新状態の確認が必要です。",OUTCOME_UNKNOWN:"保存結果を確認できません。最新状態を確認してください。",VALIDATION_ERROR:"サーバーが設定値を受け付けませんでした。重複以外の設定も含めて確認が必要です。"})[code]||"設定を保存できません（"+(code||"不明")+"）。"}
function settingsScreen(){const s=settings(),labels={cats:"猫プロフィール",appointments:"次の通院予定",concerns:"気になること",booking:"ALL動物病院の予約ボタン",shortcuts:"ショートカット",membership:"健康診断・会員期限",recent:"最近の追加・更新"},choices=Object.keys(icons).filter(k=>!["home","menu"].includes(k)).map(k=>[k,names[k]]),a=s.appearance;
return head("設定",btn("キャンセル","back"))+userProfilePanel()+section("個人設定",'<form id="settings-form">'+select("テーマ","appearanceTheme",appearanceThemes,a.theme)+select("明暗モード","theme",[["system","端末に合わせる"],["light","ライト"],["dark","ダーク"]],a.colorMode)+select("文字サイズ","fontSize",sizes,a.fontSize)+select("本文文字サイズ","bodyFontSize",sizes,a.bodyFontSize)+select("表示密度","density",[["compact","コンパクト"],["standard","標準"],["comfortable","ゆったり"]],a.density)+select("添付サムネイルサイズ","thumbnailSize",sizes,a.thumbnailSize)+select("日付の表示","dateFormat",[["slash","2026/12/20"],["hyphen","2026-12-20"],["japanese","2026年12月20日"]],a.dateFormat)+check("曜日を表示","weekday",a.weekday)+check("カレンダーの経過日数を表示","relativeDate",a.relativeDate)+'<div class="appearance-preview" id="appearance-preview" '+Object.entries(appearanceDataset(a)).map(([k,v])=>'data-'+k.replace(/[A-Z]/g,m=>"-"+m.toLowerCase())+'="'+E(v)+'"').join(" ")+'><div class="preview-heading">表示プレビュー</div><div class="preview-surface"><strong>診察記録</strong><small id="appearance-preview-date">'+E(displayDate("2026-12-20"))+'</small><div class="preview-memo">メモ本文の文字サイズと余白</div><div class="preview-attachment">▧ 添付資料</div><span class="preview-primary">保存</span></div></div>'+btn("表示設定を初期化","resetAppearance")+'<h3>起動時の表示</h3>'+select("起動時","startMode",[["home","ホーム"],["resume","この端末で最後に開いた一覧・画面"]],s.startMode??"home")+'<p class="muted">最後の画面を再開する場合も、編集途中の内容・個別記録・検索条件は保存しません。</p><h3>ホームの表示項目・並び順</h3>'+[...s.homeSections].sort((a,b)=>a.rank-b.rank).map(h=>'<div class="home-setting">'+check(labels[h.key],"home",h.visible,h.key)+select("表示順","rank-"+h.key,Array.from({length:7},(_,i)=>[String(i),String(i+1)]),String(h.rank))+'</div>').join("")+'<h3>ホームのショートカット</h3><p class="muted">使用する機能と表示順を選びます。</p>'+Array.from({length:allHomeShortcuts.length},(_,i)=>select(String(i+1)+"枠目","shortcut-"+i,[["","表示しない"],...allHomeShortcuts.map(k=>[k,names[k]])],(s.homeShortcuts??defaultHomeShortcuts())[i]??"")).join("")+'<h3>下部メニュー（中央3枠）</h3>'+[1,2,3].map(i=>select(i+"枠目","nav"+i,choices,s.bottomNav[i])).join("")+btn("ホーム・下部メニューを初期化","resetNavigation")+'<p id="settings-error" class="error"></p><button class="primary wide" type="submit">設定を保存</button></form>')+section("通知",goBtn("notificationSettings"))+(connected?storagePanel():"")}
function icsScreen(){const r=data.get(state.type,state.id);if(!r)return head("記録なし",btn("キャンセル","back"));const timed=!!(r.scheduled?.time??r.time);return head("カレンダー出力",btn("キャンセル","back"))+section(data.title(r),'<p>'+E(data.date(r))+' '+E(r.scheduled?.time??r.time??"終日")+'</p><form id="ics-form">'+(timed?field("予定の長さ（分）","duration",60,"number",true):'<p class="muted">終日の予定として出力します。</p>')+'<p class="muted">架空データのICSファイルを端末に出力します。カレンダーへの自動登録・同期は行いません。同じ予定を複数回読み込むと重複する場合があります。</p><p id="ics-error" class="error"></p><button type="submit" class="primary wide">ICSファイルを出力</button></form>')}
function exportIcs(form){const r=data.get(state.type,state.id),v=new FormData(form).get("duration"),z=data.exportCalendar(r,v===null?60:Number(v));if(!z.ok){$("ics-error").textContent=z.code;return}const url=URL.createObjectURL(new Blob([z.data],{type:"text/calendar;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="nyanz-manager-fixture.ics";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);dirty=false;notice.textContent="ICS出力を開始しました。端末側でファイルをご確認ください。"}



const relationLabels={appointment_visit:"予約と診察",visit_examination:"診察と検査",visit_concern:"診察と気になること",plan_appointment:"検査予定と予約",plan_examination:"検査予定と実績",benefit_examination:"特典利用と検査実績"};
function relationSection(r){const kinds=Object.entries(data.relationKinds).filter(([,types])=>types.includes(r.type));if(!kinds.length)return "";return section("関連記録",data.relations(r).map(x=>{const ref=x.from.type===r.type&&x.from.id===r.id?x.to:x.from,other=data.get(ref.type,ref.id);return '<article class="record-body"><small>'+E(relationLabels[x.kind])+'</small>'+(other?item(other):'<p class="muted">関連先が見つかりません</p>')+btn("関連を解除","unlinkRecord",x.id)+'</article>'}).join("")||empty("関連なし"),btn("＋ 関連付け","openRelations",r.type+"|"+r.id))}
function relationPicker(){const r=data.get(state.type,state.id);if(!r)return head("記録なし",btn("キャンセル","back"));const choices=Object.entries(data.relationKinds).filter(([,types])=>types.includes(r.type));return head("関連記録を追加",btn("キャンセル","back"))+searchBox()+choices.map(([kind,types])=>{const t=types.find(x=>x!==r.type),linked=data.relations(r).filter(x=>x.kind===kind),rs=data.list(t).filter(x=>data.compatible(r,x,kind)&&data.matches(x,[],state.q)&&!linked.some(l=>l.from.id===x.id||l.to.id===x.id));return section(relationLabels[kind],rs.length?rs.map(x=>'<div class="record-body">'+item(x)+btn("紐付ける","linkRecord",kind+"|"+t+"|"+x.id)+'</div>').join(""):empty("候補なし"))}).join("")+'<p class="muted">対象猫・病院・検査種類が矛盾する組合せは、この開発版では登録できません。</p>'}
function catAppearanceScreen(){const r=data.get("cat",state.id);if(!r)return head("猫が見つかりません",btn("キャンセル","back"));const cats=data.list("cat");return head("猫の表示設定",btn("キャンセル","back"))+section(r.name,'<form id="cat-appearance-form"><div class="palette">'+palette.map((color,i)=>'<label class="palette-option"><input type="radio" name="color" value="'+E(color)+'" '+(r.color===color?"checked":"")+' required><span class="swatch color-'+i+'"></span><span>'+E(["緑","茶","青","桃","紫","水色","黄","灰"][i])+'</span></label>').join("")+'</div>'+select("写真の形","shape",[["round","丸"],["rounded","角丸"],["square","四角"]],r.photoShape)+select("表示順","rank",cats.map(c=>[String(c.rank),String(c.rank+1)+"番目（"+c.name+"）"]),String(r.rank))+'<p class="muted">表示順は選択先の猫と入れ替えます。代表写真・表示位置は猫の編集画面から設定できます。</p><p id="cat-appearance-error" class="error"></p><button class="primary wide" type="submit">保存</button></form>')}

let remoteHistory=null;
async function loadHistoryPage(value="reset"){
 const actor=data.actor,type=state.type,id=state.id,reset=value==="reset",offset=reset?0:Number(value),prior=remoteHistory;
 if(!Number.isSafeInteger(offset)||offset<0)return;
 const z=await data.recordPages.history(type,id,offset,reset?null:prior?.generation??null);
 if(state.route!=="recordHistory"||state.type!==type||state.id!==id||data.state().phase!=="ready"||data.actor!==actor)return;
 if(!z.ok){remoteHistory=null;render();notice.textContent=z.code==="STALE_GENERATION"?"共有記録が更新されました。履歴を取得し直してください。":"履歴を取得できません（"+z.code+"）。";return}
 const previous=reset?[]:offset>prior.offset?[...prior.previous,prior.offset]:prior.previous.filter(x=>x<offset);
 remoteHistory={actor,type,id,previous,...z.data};render();
}
function importSourceDetails(r){if(!r?.importSource)return "";const s=r.importSource;return '<details><summary>移行元の情報</summary>'+[["元のタイトル",s.originalTitle],["元ファイル",s.path],["元メモ作成日時",s.createdAt?recordedAt(s.createdAt):"不明"],["元メモ更新日時",s.updatedAt?recordedAt(s.updatedAt):"不明"],["ZIPファイル更新日時",s.fileModifiedAt?recordedAt(s.fileModifiedAt):"不明"],["にゃんまね登録日時",recordedAt(r.createdAt)]].map(([l,v])=>'<p><small>'+E(l)+'</small><br>'+E(v)+'</p>').join("")+'</details>'}
function historyScreen(){const r=data.get(state.type,state.id),paged=connected&&data.state().historyMode==="paged",remote=paged&&remoteHistory?.actor===data.actor&&remoteHistory.type===state.type&&remoteHistory.id===state.id?remoteHistory:null,hist=paged?(remote?.items??[]):data.historyFor(state.type,state.id);const ignore=new Set(["id","type","schemaVersion","revision","createdAt","createdBy","updatedAt","updatedBy"]);const labels={name:"名称",number:"診察券番号",catId:"猫",title:"タイトル",body:"本文",memo:"メモ",commonBody:"共通メモ",cats:"猫別記録",date:"日付",scheduled:"予約日時",deletedAt:"削除日時",deletedBy:"削除者",folderId:"フォルダ",tagIds:"タグ",scope:"対象猫",status:"状態",statusReason:"状態の補足",lineSent:"LINE済み",entries:"経過",attachments:"資料参照",photos:"プロフィール写真",representativeUseId:"代表写真",photoFraming:"写真表示位置",lineAttachments:"LINE画像",hospitalId:"病院",doctor:"担当医"};
 const historyMedia=v=>{const out=new Map();function walk(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"&&x.id)out.set(x.id+"|"+x.attachmentId,x);for(const a of Object.values(x))walk(a)}walk(v);return [...out.values()].map(mediaCard).join("")};
 const display=v=>v==null?"（なし）":v?.doc?data.text(v):typeof v==="string"?v:JSON.stringify(v,null,2);
 const page=paged?{items:hist,controls:'<div class="toolbar">'+btn("履歴を取得し直す","historyPage","reset")+(remote?.previous.length?btn("前へ","historyPage",String(remote.previous.at(-1))):"")+(remote?'<span>'+E(remote.total)+'件中 '+E(remote.offset+1)+'〜'+E(remote.offset+hist.length)+'</span>':"")+(remote?.nextOffset!=null?btn("次へ","historyPage",String(remote.nextOffset)):"")+'</div>'}:recordPage(hist);return head("編集履歴",btn("戻る","back"))+section(r?data.title(r):"記録",'<p class="muted">保存された変更履歴を読み取り専用で表示します。</p>'+importSourceDetails(r))+page.controls+(hist.length?page.items.map(h=>{const before=h.before||{},after=h.after||{},changed=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!ignore.has(k)&&JSON.stringify(before[k])!==JSON.stringify(after[k]));return section("rev. "+E(after.revision??"")+"　"+E(h.at??""),'<p class="muted">'+E(!h.before?"新規登録":after.deletedAt&&!before.deletedAt?"ごみ箱へ移動":before.deletedAt&&!after.deletedAt?"復元":"編集")+'</p>'+changed.map(k=>'<details><summary>'+E(labels[k]||k)+'</summary><small>変更前</small><pre class="history-value">'+E(display(before[k]))+'</pre>'+historyMedia(before[k])+'<small>変更後</small><pre class="history-value">'+E(display(after[k]))+'</pre>'+historyMedia(after[k])+'</details>').join(""))}).join(""):empty(paged&&!remote?"履歴を取得してください":"変更履歴はありません"))+page.controls}
function tagMergeScreen(){const r=data.get("tag",state.id);if(!r)return head("タグが見つかりません",btn("キャンセル","back"));const impact=data.tagImpact(r.id),others=data.list("tag").filter(t=>t.id!==r.id);return head("タグ統合",btn("キャンセル","back"))+section(r.name,'<p>対象記録 '+impact.records+' 件。統合先のタグに付け替え、元のタグを非表示にします。</p>'+(impact.blocked?'<p class="error">ごみ箱にこのタグを使用した記録があるため統合できません。</p>':others.length?'<form id="tag-merge-form">'+select("統合先","target",others.map(t=>[t.id,t.name]))+'<p id="tag-merge-error" class="error"></p><button class="primary wide" type="submit">統合する</button></form>':empty("統合先のタグがありません")))}
// Local export of the active shared record view, not a complete restorable backup.
// Never serialize sessions, credentials, operation ledgers, other users' personal
// settings, unpublished drafts or conflict copies.
function recordExportData(kind){
 const records=data.allRecords().filter(r=>!r.deletedAt),mediaIds=new Set();
 const walk=x=>{if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string")mediaIds.add(x.attachmentId);for(const v of Object.values(x))walk(v)};
 for(const r of records)walk(r);
 const media=[...mediaIds].map(id=>{const m=activeMedia.get(id);return {id,name:m?.name??mediaName(id),mime:m?.mime??null,size:m?.size??null}});
 if(kind==="json")return {mime:"application/json;charset=utf-8",ext:"json",text:JSON.stringify({schema:"nyanz-shared-records-export-v1",exportedAt:new Date().toISOString(),scope:"active-shared-records",attachmentOriginalsIncluded:false,records,media},null,2)};
 if(kind!=="csv")throw Error("未対応の出力形式です。");
 // Guard spreadsheet formula execution, quote all values, and retain multiline text.
 const cell=v=>{let s=String(v??"");if(/^[\s\uFEFF]*[=+\-@]|^[\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const rows=[["記録種類","ID","タイトル","日付","対象猫","病院","本文","タグ","作成日時","更新日時"]];
 for(const r of records){if(!data.names[r.type]||r.type==="tagAssignment")continue;rows.push([data.names[r.type],r.id,data.title(r),data.date(r),namesFor(data.ids(r)),r.hospitalNameSnapshot??data.get("hospital",r.hospitalId)?.name??"",data.body(r),data.recordTags(r).map(id=>data.get("tag",id)?.name??id).join("・"),r.createdAt,r.updatedAt])}
 return {mime:"text/csv;charset=utf-8",ext:"csv",text:"\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n"};
}
function downloadRecords(kind){
 if(!["csv","json"].includes(kind)||!confirm("現在の共有記録を端末に出力します。個人情報を含む可能性があります。添付原本・変更履歴・下書き等は含まれず、復元用バックアップではありません。続けますか？"))return;
 const z=recordExportData(kind),url=URL.createObjectURL(new Blob([z.text],{type:z.mime})),a=document.createElement("a");a.href=url;a.download="nyanz-records-"+today()+"."+z.ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);notice.textContent="出力を開始しました。端末の保存先をご確認ください。";
}
function recordExportPanel(){return section("記録のエクスポート",'<p>現在の共有記録（削除済みを除く）を端末に保存します。CSVは閲覧用、JSONは記録構造と資料参照を保持します。添付原本・履歴・下書き・認証情報は含まれません。復元用バックアップとは別です。</p><div class="toolbar">'+btn("CSVを出力","exportRecords","csv")+btn("JSONを出力","exportRecords","json")+'</div>')}
let backupZipReady=null;
let backupSummary=null,restoreCatalogue=null,restoreSelected=new Set(),restorePreview=null;
const backupScheduleLabels={off:"停止",daily:"毎日",weekly:"毎週",monthly:"30日ごと"};
function connectedBackupScreen(){
 const s=backupSummary?.actor===data.actor?backupSummary.value:null,step=s?.lastStep;
 const fresh=s?.fresh;
 const freshPanel=fresh?section("移行前の一括退避",'<p>'+E(fresh.verified?"独立退避の照合完了":fresh.code==="NOT_CHECKED"?"詳細な進捗は所有者の実行結果で確認":"独立退避の検証は未完了")+'</p><p class="muted">対象世代 '+E(fresh.sourceGeneration)+(fresh.current?"（現在の世代と一致）":"（現在の世代とは異なります）")+'</p>'+(Number.isSafeInteger(fresh.progress)&&Number.isSafeInteger(fresh.total)&&fresh.total>0&&fresh.progress>=0&&fresh.progress<=fresh.total?'<div class="backup-progress"><div class="backup-progress-label"><strong>退避ファイル '+E(fresh.progress)+' / '+E(fresh.total)+' 件</strong><small>残り '+E(fresh.total-fresh.progress)+' 件</small></div><progress aria-label="一括退避のファイル数" value="'+fresh.progress+'" max="'+fresh.total+'"></progress></div>':"")+(fresh.at!==null?'<p class="muted">最終確認 '+E(recordedAt(fresh.at))+'</p>':"")+'<p class="muted">定期バックアップとは別の退避です。コピー済み件数だけでは復元可能と判定しません。本番停止中は所有者のGAS実行結果で状態を確認します。</p>'):"";
 const active=s?.active,phase=active?.phase||step?.phase,phaseLabel=phase==="verify"?"整合性の検証":phase==="capture"?"バックアップのコピー":"バックアップ";
 const validCount=Number.isSafeInteger(step?.total)&&step.total>=0&&Number.isSafeInteger(step?.progress)&&step.progress>=0&&step.progress<=step.total;
 const currentStep=!!active&&step?.backupGeneration===active.generation&&step?.phase===active.phase;
 const legacy=!s||!Object.hasOwn(s,"active");
 const pendingRequest=s?.requestedAt!=null,done=!!s?.lastCompleteAt||!!s?.history?.length;
 const dateLabel=x=>recordedAt(x)||"なし";
 const stateLabel=!s?"状態未取得":!s.configured?"未設定":s.restartRequested?"新しいバックアップの開始待ち":active?.paused?"中断中（要確認）":active?phaseLabel+"中・次の処理待ち":pendingRequest?"依頼済み・開始待ち":legacy&&step?.code==="BUSY"?"次の処理待ち（詳細不明）":done?"完了済み・次回待ち":"完了実績なし";
 const counts=active&&currentStep&&validCount?{progress:step.progress,total:step.total}:legacy&&validCount?{progress:step.progress,total:step.total}:null;
 const progress=counts?'<div class="backup-progress"><div class="backup-progress-label"><strong>'+E(phaseLabel)+' '+E(counts.progress)+' / '+E(counts.total)+' 件</strong><small>残り '+E(counts.total-counts.progress)+' 件</small></div>'+(counts.total>0?'<progress aria-label="原本の処理状況" value="'+counts.progress+'" max="'+counts.total+'"></progress>':"")+'</div>':active?'<p class="muted">処理済み原本：'+E(active.offset??"不明")+' 件（総数は次回の処理結果で確認）</p>':"";
 const chunk=currentStep&&step?.reason==="copy_chunk"&&Number.isFinite(step.fileProgress)&&Number.isFinite(step.fileBytes)&&step.fileBytes>0?'<div class="backup-progress"><strong>現在の添付ファイル '+E((step.fileProgress/1024**2).toFixed(1))+' / '+E((step.fileBytes/1024**2).toFixed(1))+' MB</strong><progress aria-label="現在の添付ファイルの転送状況" value="'+step.fileProgress+'" max="'+step.fileBytes+'"></progress></div>':"";
 const info=s?'<p><small>現在の状態</small><br><strong>'+E(stateLabel)+'</strong></p><p><small>最終成功日時</small><br>'+E(done?dateLabel(s.lastCompleteAt??s.history?.at(-1)?.at):"まだ完了履歴なし")+'</p>'+(pendingRequest?'<p><small>依頼日時</small><br>'+E(dateLabel(s.requestedAt))+'</p>':"")+(step?'<p><small>最終処理日時</small><br>'+E(dateLabel(step.at))+'<br><small>'+E(step.code==="BUSY"?(step.reason==="copy_chunk"?"添付ファイルの分割転送中・次回継続":"処理待ち・再試行（BUSY）"):step.code==="OK"?"正常":step.code)+'</small></p>':""):'<p class="muted">「状態を確認」で最新の処理状況を取得します。</p>';
 return head("バックアップ")+(state.id?notificationDetailPanel(notificationById(state.id),s):"")+recordExportPanel()+freshPanel+section("独立バックアップ",'<p>保存先とは別の非公開領域に、原本・履歴を含むバックアップを保全します。</p>'+btn("状態を確認","backupStatus")+info+progress+chunk+(s?.configured&&data.actor==="fixture-admin"?'<div class="toolbar">'+btn(active?"今すぐ続行":"今すぐバックアップ","backupRequest","","primary")+(active&&s.manualImmediate?btn("今の状態から新規バックアップ","backupRequest","fresh"):"")+'</div>':"")+'<p class="muted">手動バックアップは定期設定と無関係に開始します。最初の処理後、残りは自動継続します。完了は最終成功日時で確認してください。</p>')+ (s?.configured?section("定期バックアップ",'<p>現在：'+E(backupScheduleLabels[s.schedule]||"毎週")+'</p>'+(data.actor==="fixture-admin"?'<div class="chips">'+Object.entries(backupScheduleLabels).map(([k,l])=>btn(l,"backupSchedule",k,"",s.schedule===k)).join("")+'</div>':"")+'<p class="muted">定期実行は所有者のトリガー設定が必要です。停止中でも手動依頼は可能です。</p>')+section("バックアップ履歴",s.history?.length?s.history.slice().reverse().map(x=>'<div class="record-body"><strong>'+E(recordedAt(x.at))+'</strong><p>世代 '+E(x.backupGeneration)+' · 原本 '+E(x.originals??"不明")+' 件</p></div>').join(""):empty("完了履歴なし")):"")+(data.actor==="fixture-admin"?section("バックアップZIP",'<p>完了済みの独立バックアップを取得して、記録・履歴・個人設定・添付原本をSHA-256で照合し、ZIPにまとめます。認証情報は含まれません。現在の端末向け上限は256MiBです。復元は別領域の独立バックアップから行います（ZIP直接復元は未接続）。</p>'+btn("ZIPを準備","prepareBackupZip","", "primary")+(backupZipReady?.actor===data.actor?'<p>世代 '+E(backupZipReady.generation)+' · '+E(backupZipReady.originals)+' 原本 · '+E((backupZipReady.blob.size/1024**2).toFixed(1))+' MiB</p>'+btn("ZIPを端末に保存","saveBackupZip","", "primary")+btn("準備したZIPを破棄","discardBackupZip"):"")):"")+restorePanel()+storagePanel();
}
function restorePanel(){
 const intro='<p>バックアップ時点の記録から復元対象を選びます。復元は別の非公開領域のみ。現在の記録は変更しません。</p>';
 if(data.actor!=="fixture-admin")return section("復元",intro+'<p class="muted">復元計画は管理者のみ操作できます。</p>');
 const c=restoreCatalogue,p=restorePreview;
 const paging=c?'<div class="toolbar">'+(c.offset?btn("前の30件","restoreList",String(Math.max(0,c.offset-30))):"")+'<span>'+E(c.total)+'件中 '+E(restoreSelected.size)+'件選択</span>'+(c.nextOffset!==null?btn("次の30件","restoreList",String(c.nextOffset)):"")+'</div>':"";
 const rows=c?c.items.map(r=>'<div class="record-body"><label class="check"><input type="checkbox" data-restore-select value="'+E(r.id)+'"'+(restoreSelected.has(r.id)?" checked":"")+'>'+E(data.names[r.type]||r.type)+"："+E(r.title)+(r.deleted?"（削除済み）":"")+'</label><small>'+E(r.date)+'</small></div>').join(""):"";
 const preview=p?'<div class="record-body"><p>復元範囲：'+E(p.selected===null?"全件":p.selected+"件＋依存記録 "+p.dependencies+"件")+'</p><p>原本 '+E(p.originals)+'件 / '+E(Math.ceil(p.originalBytes/1024))+' KiB</p>'+btn("復元計画を保存","restorePlan","","primary")+'</div>':"";
 return section("復元",intro+btn("最新バックアップを取得","restoreList","reset")+(c?'<p class="muted">バックアップ日時 '+E(recordedAt(c.createdAt))+'</p>'+paging+rows+paging+'<div class="toolbar">'+btn("選択した記録の確認","restorePreview","selected")+btn("全件復元の確認","restorePreview","all")+'</div>':"")+preview+'<p class="muted">計画保存後も自動実行されません。所有者がHTTPを停止し、復元先を設定して実行する必要があります。既存データへのマージは未接続です。</p>');
}
async function restoreAction(action,value){
 if(data.actor!=="fixture-admin")return;
 if(action==="restoreList"){
  const reset=value==="reset",offset=reset?0:Number(value);if(!Number.isSafeInteger(offset)||offset<0)return;
  const z=await data.backups.restoreList(offset,reset?null:restoreCatalogue?.backupGeneration??null);
  if(z.ok){if(reset){restoreSelected.clear();restorePreview=null}restoreCatalogue=z.data;render()}else notice.textContent=z.code==="STALE_GENERATION"?"バックアップが更新されました。最新を取得してください。":"バックアップ一覧を取得できません（"+z.code+"）。";return;
 }
 if(!restoreCatalogue)return;
 if(action==="restorePreview"){
  const selection=value==="all"?null:[...restoreSelected];if(selection&&(!selection.length||selection.length>50)){notice.textContent="1〜50件を選択してください。";return}
  const z=await data.backups.restorePreview(selection,restoreCatalogue.backupGeneration);if(z.ok){restorePreview={...z.data,selection};render()}else notice.textContent="復元範囲を確認できません（"+z.code+"）。";return;
 }
 if(action==="restorePlan"&&restorePreview&&confirm("復元計画を保存します。現在の記録は変更せず、所有者の操作を待ちます。よろしいですか？")){
  const p=restorePreview,z=await data.backups.restorePlan(p.selection,p.backupGeneration);notice.textContent=z.ok?"復元計画を保存しました。まだ復元は実行していません。":"復元計画を保存できません（"+z.code+"）。";
 }
}
async function prepareConnectedBackupZip(){
 if(data.actor!=="fixture-admin"||!confirm("完了済みバックアップを端末に取得します。個人情報・履歴・添付原本を含むため、保存先にご注意ください。準備中はアプリを開いたままにしてください。"))return;
 backupZipReady=null;const actor=data.actor;render();notice.textContent="バックアップを照合・取得しています…";
 const z=await data.backups.prepareZip((done,total)=>{if(data.state().phase==="ready"&&data.actor===actor)notice.textContent="バックアップを取得中："+(done/1024**2).toFixed(1)+" / "+(total/1024**2).toFixed(1)+" MiB"});
 if(data.state().phase!=="ready"||data.actor!==actor)return;
 if(z.ok){backupZipReady={actor,...z.data};render();notice.textContent="全原本の照合が完了しました。「ZIPを端末に保存」を押してください。"}
 else notice.textContent=z.code==="SIZE_LIMIT"?"端末向けZIPの容量上限を超えました。独立バックアップはそのまま保全されています。":z.code==="STALE_GENERATION"?"バックアップ世代が更新されました。ZIPを改めて準備してください。":"ZIPを準備できませんでした（"+z.code+"）。独立バックアップは変更していません。";
}
function saveConnectedBackupZip(){
 const p=backupZipReady;if(!p||p.actor!==data.actor||data.actor!=="fixture-admin")return;
 const url=URL.createObjectURL(p.blob),a=document.createElement("a");a.href=url;a.download="nyanz-backup-generation-"+p.generation+".zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 notice.textContent="ZIPの保存を開始しました。端末の保存先を確認してください。";
}
async function backupAction(request,thumbnail=false,fresh=false){
 if(request&&fresh&&!confirm("進行中のバックアップを中断し、今の状態から新しく開始しますか？ 完了済みのバックアップとコピー済みの資料は削除しません。"))return;
 if(request)notice.textContent="バックアップを開始しています…";
 const actor=data.actor,z=request?await data.backups.request(fresh):await data.backups.status();
 if(z.ok&&data.state().phase==="ready"&&data.actor===actor){
  backupSummary={actor,value:z.data};render();
  const m=z.data.manualStart;
  notice.textContent=request?(!m?"開始依頼を受け付けました。今すぐ開始するにはGAS更新が必要です。":m.complete?"バックアップが完了しました。":m.code==="OK"?"バックアップの最初の処理が完了しました。残りは自動で続行します。":m.code==="BUSY"?"バックアップを受け付けました。別の処理中または分割転送中のため、自動で続行します。":"開始処理の結果："+m.code+"。状態を確認してください。"):thumbnail?"サムネイルの確認状況を取得しました。":"バックアップ状態を取得しました。";
 }else notice.textContent=(request?"バックアップ開始結果":"バックアップ状態")+"を確認できません（"+z.code+"）。状態を確認してください。";
}
function downloadBackup(bytes){const url=URL.createObjectURL(new Blob([bytes],{type:"application/zip"})),a=document.createElement("a");a.href=url;a.download="nyanz-manager-fixture-backup.zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}

let maintenanceBusy=false;
let conflictList=null,conflictDetail=null;
function conflictText(value){
 if(value==null)return "";
 if(typeof value==="string")return value;
 if(Array.isArray(value))return value.map(conflictText).filter(Boolean).join("\n");
 if(typeof value==="object"){
  if(value.doc)return data.text(value);
  if(value.value?.doc)return data.text(value.value);
  return Object.entries(value).filter(([k])=>!["attachments","commonAttachments","lineAttachments","photos","importSource","id","revision","schemaVersion","createdAt","createdBy","updatedAt","updatedBy","deletedAt","deletedBy"].includes(k)).map(([k,v])=>{const t=conflictText(v);return t?k+"："+t:""}).filter(Boolean).join("\n");
 }
 return String(value);
}
function conflictMedia(value){const rows=new Map();function walk(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"&&typeof x.id==="string")rows.set(x.id+"|"+x.attachmentId,x);for(const v of Object.values(x))walk(v)}walk(value);return rows.size?'<div class="record-body"><strong>添付資料（'+rows.size+'件）</strong>'+[...rows.values()].map(mediaCard).join("")+'</div>':""}
function canAdoptConflict(d,r){
 if(!d||!r||d.type!==r.type||d.recordId!==r.id||!editable.includes(r.type)||!d.draft||typeof d.draft!=="object"||Array.isArray(d.draft))return false;
 // Entry edits are partial commands rather than a complete record update.
 if(r.type==="concern"&&!Object.hasOwn(d.draft,"title"))return false;
 return !Object.hasOwn(d.draft,"operationId")&&!Object.hasOwn(d.draft,"importSource");
}
async function adoptConflict(mode){
 const d=conflictDetail?.actor===data.actor?conflictDetail.value:null,latest=d&&data.get(d.type,d.recordId);
 if(!latest)return;
 if(mode==="keep"){if(!confirm("現在の共有記録を維持しますか？ 保存できなかった入力は競合控えに残ります。"))return;conflictDetail=null;route("detail",{type:latest.type,id:latest.id});notice.textContent="現在の共有記録を維持しました。競合控えも残っています。";return}
 if(!canAdoptConflict(d,latest)||!confirm("表示中の最新版を、自分の入力内容で更新しますか？ 相手の記録は編集履歴に、あなたの入力は競合控えに残ります。関連や入力値が不整合の場合は保存しません。"))return;
 // The revision is exactly the displayed revision, not a later refreshed one.
 const finish=z=>{if(z.ok){conflictDetail=null;route("detail",{type:latest.type,id:latest.id});notice.textContent="自分の入力を採用しました。元の記録と競合控えは保全されています。"}else{render();notice.textContent=z.code==="CONFLICT"?"比較後に別の更新がありました。もう一度比較してください。":"採用できません（"+z.code+"）。競合控えは残っています。"}};
 const z=await data.save(latest.type,d.draft,latest);
 if(z.code==="OUTCOME_UNKNOWN"||z.ok&&z.refreshRequired){deferredSave={finish,result:z.ok?z:null};connectionNotice();return}
 finish(z);
}
function conflictsScreen(){
 const list=conflictList?.actor===data.actor?conflictList:null,detail=conflictDetail?.actor===data.actor?conflictDetail.value:null;
 if(detail){
  const latest=data.get(detail.type,detail.recordId),attempt=conflictText(detail.draft);
  return head("競合した記録",btn("一覧へ","closeConflict"))+section("保存できなかった入力",'<p class="muted">控えの日時 '+E(recordedAt(detail.at))+'。以下はあなた自身の入力です。読み取り専用で、元の記録は変更しません。</p><textarea readonly rows="8" aria-label="保存できなかった入力">'+E(attempt)+'</textarea>'+btn("入力をコピー","copyConflict")+conflictMedia(detail.draft))+section("競合時の記録",'<pre class="history-value">'+E(conflictText(detail.current))+'</pre>'+conflictMedia(detail.current))+section("現在の記録",latest?'<pre class="history-value">'+E(conflictText(latest))+'</pre>'+conflictMedia(latest)+'<div class="toolbar">'+btn("現在の記録を維持","adoptConflict","keep")+(canAdoptConflict(detail,latest)?btn("自分の入力を採用","adoptConflict","mine","primary"):"")+(editable.includes(latest.type)?btn("最新版を手動で編集","edit",latest.type+"|"+latest.id):"")+'</div>':empty("現在は記録を取得できません"))+'<p class="muted">どちらかを採用するか、手動で統合できます。競合控えは保全し、自動上書き・自動削除しません。追記の競合などは手動編集で対応してください。</p>';
 }
 const paging=list?'<div class="toolbar">'+(list.offset?btn("前の30件","loadConflicts",String(Math.max(0,list.offset-30))):"")+'<span>'+list.total+'件</span>'+(list.offset+30<list.total?btn("次の30件","loadConflicts",String(list.offset+30)):"")+'</div>':"";
 return head("競合した記録")+section("本人の競合控え",'<p class="muted">他の利用者の入力は表示しません。</p>'+btn("最新を取得","loadConflicts","0")+paging+(list?list.items.map(c=>'<article class="record-body"><strong>'+E(data.names[c.type]||c.type)+'</strong><p class="muted">'+E(recordedAt(c.at))+'</p>'+btn("比較する","showConflict",c.id)+'</article>').join("")||empty("競合控えなし"):empty("最新を取得してください"))+paging);
}
async function loadConflicts(offset){
 if(!Number.isSafeInteger(offset)||offset<0)return;
 const actor=data.actor,z=await data.conflicts.list(offset,30);
 if(z.ok&&data.state().phase==="ready"&&data.actor===actor){conflictList={actor,offset,...z.data};conflictDetail=null;render();notice.textContent="本人の競合控えを取得しました。"}else notice.textContent="競合控えを取得できません（"+z.code+"）。";
}
function trashScreen(){const records=data.trash();return head("ごみ箱")+section("削除済みの記録",records.length?'<div class="toolbar trash-toolbar">'+btn("全選択","trashSelectAll")+btn("選択解除","trashSelectNone")+btn("選択した記録を復元","trashRestoreSelected","","primary")+(connected&&data.actor==="fixture-admin"?btn("選択した記録を完全削除","trashPurgeSelected")+(records.length>50?btn("先頭50件を選択","trashSelectFirst50"):""):"")+'<small id="trash-selected-count" aria-live="polite">0件選択</small></div>'+records.map(r=>'<article class="record-body trash-row">'+check(data.title(r),"trashSelection",false,r.type+"|"+r.id)+'<p class="muted">'+E(data.names[r.type])+' · '+E(displayDate(r.deletedAt.slice(0,10)))+' · '+E(actorLabel(r.deletedBy))+'</p><div class="toolbar trash-row-actions">'+btn("復元","restoreTrash",r.type+"|"+r.id)+(connected&&data.actor==="fixture-admin"?btn("完全削除","trashPurgeOne",r.type+"|"+r.id):"")+'</div></article>').join(""):empty("ごみ箱は空です"))+section("保全について",'<p class="muted">ごみ箱の保存期間は無期限です。完全削除は管理者のみ、独立バックアップが必要です。現行記録・履歴から削除してごみ箱から復元できなくします。過去のバックアップ・旧保存世代・移行原本は消しません。猫・病院マスタと会員情報は削除対象外です。お薬と特典利用記録は復元できます。</p>')}
function trashSelection(){return [...view.querySelectorAll('input[name="trashSelection"]')]}
function updateTrashSelection(){const n=trashSelection().filter(e=>e.checked).length,x=$("trash-selected-count"),admin=connected&&data.actor==="fixture-admin";if(x)x.textContent=n+"件選択"+(admin&&n>50?"（完全削除は1回50件まで）":"");for(const b of view.querySelectorAll('[data-action="trashRestoreSelected"],[data-action="trashPurgeSelected"]'))b.disabled=n===0||b.dataset.action==="trashPurgeSelected"&&n>50;return n}
function confirmTrash(message,label="ごみ箱に移動",heading="操作の確認",cancelLabel="キャンセル"){
 if(!document.createElement||!document.body?.append)return Promise.resolve(confirm(message));
 const d=document.createElement("dialog");
 if(typeof d.showModal!=="function")return Promise.resolve(confirm(message));
 d.className="trash-confirm";d.setAttribute("aria-label",heading);
 const title=document.createElement("h2");title.textContent=heading;
 const content=document.createElement("p");content.textContent=message;
 const controls=document.createElement("div");controls.className="toolbar";
 const cancel=document.createElement("button");cancel.type="button";cancel.textContent=cancelLabel;cancel.dataset.trashCancel="1";
 const ok=document.createElement("button");ok.type="button";ok.textContent=label;ok.className="primary";ok.dataset.trashConfirm="1";
 controls.append(cancel,ok);d.append(title,content,controls);document.body.append(d);
 return new Promise(resolve=>{
  let done=false;
  const finish=choice=>{if(done)return;done=true;delete document.body.dataset.confirming;if(d.open)d.close();d.remove();resolve(choice)};
  cancel.addEventListener("click",()=>finish(false));ok.addEventListener("click",()=>finish(true));
  d.addEventListener("cancel",e=>{e.preventDefault();finish(false)});d.addEventListener("close",()=>finish(false));
  try{document.body.dataset.confirming="true";d.showModal();cancel.focus()}catch{finish(confirm(message))}
 })
}
function reportTrash(text,error=false,backup=false){
 notice.textContent=text;notice.classList?.toggle("trash-feedback-error",error);
 if(backup&&document.createElement){const link=document.createElement("button");link.type="button";link.dataset.action="trashBackup";link.textContent="バックアップ設定・状態を確認";notice.append(link)}
 notice.scrollIntoView?.({block:"start",behavior:"auto"})
}
const backupBlocked=code=>["BACKUP_NOT_CONFIGURED","BACKUP_REQUIRED","BACKUP_IN_PROGRESS","BACKUP_PAUSED","BACKUP_INVALID","BACKUP_CHECK_FAILED"].includes(code);
async function openTrashBackup(){
 route("backup");if(state.route!=="backup")return;
 const actor=data.actor,z=await data.backups.status();
 if(z.ok&&data.state().phase==="ready"){backupSummary={actor,value:z.data};render();reportTrash(z.data.configured?"バックアップの状態を確認してください。":"独立バックアップが未設定です。管理者による初期設定が必要です。",!z.data.configured)}else reportTrash("バックアップ状態を取得できません（"+z.code+"）。",true)
}

function trashFailure(code){return ({BACKUP_NOT_CONFIGURED:"独立バックアップが未設定です。完全削除は行っていません。",BACKUP_REQUIRED:"完了済みバックアップが必要です。完全削除は行っていません。",BACKUP_IN_PROGRESS:"バックアップが実行中、または実行待ちです。完了後に削除できます。",BACKUP_PAUSED:"バックアップが途中で停止しています。バックアップ画面で状態を確認してください。",BACKUP_INVALID:"バックアップの整合性を確認できません。完全削除していません。",BACKUP_CHECK_FAILED:"バックアップを確認できませんでした。完全削除していません。",SIZE_LIMIT:"削除対象と関連履歴が1回の処理上限を超えています。少ない件数で試してください。",FIRESTORE_QUOTA:"データベースの利用上限に達しています。完全削除の結果を確認してください。",FIRESTORE_ACCESS:"データベースへのアクセスを確認できません。",MAINTENANCE:"サーバーが完全削除を処理できませんでした。",VALIDATION_ERROR:"削除対象または件数が正しくありません。選択し直してください。",OUTCOME_UNKNOWN:"処理結果が未確認です。最新のごみ箱を確認してください。",DEPENDENCY_EXISTS:"関連する記録や履歴があるため削除できません。",DRAFT_DEPENDENCY_EXISTS:"関連する下書きがあるため完全削除できません。",STALE_GENERATION:"確認後に記録が変更されました。もう一度確認してください。",STALE_REVISION:"記録が変更されました。開き直してください。",CONFLICT:"他の変更が反映されています。もう一度確認してください。",DUPLICATE_CHART_NUMBER:"同じ猫・病院の番号が登録済みです。復元できません。",BENEFIT_LIMIT:"利用可能回数を超えるため復元できません。",BUSY:"保存サーバーが処理中です。少し間を置いて再操作してください。",FORBIDDEN:"この操作は許可されていません。",TRASH_VIEW_MISMATCH:"操作後の状態を確認できません。再実行せず最新状態を確認してください。"})[code]||"操作できませんでした（"+(code||"不明")+"）。"}
async function changeTrashRecord(key,restoring){
 const [type,id]=key.split("|"),r=restoring?data.trash().find(x=>x.type===type&&x.id===id):data.get(type,id);
 if(!r){render();reportTrash("記録が見つかりません。最新の一覧を確認してください。",true);return}
 if(!await confirmTrash(restoring?"記録を復元しますか？":type==="benefitUse"?"特典利用を取り消しますか？ 残回数が戻ります。":"「"+data.title(r)+"」をごみ箱に移動しますか？",restoring?"復元":type==="benefitUse"?"利用取消":"ごみ箱に移動"))return;
 const finish=z=>{
  if(!z.ok){render();reportTrash(trashFailure(z.code),true);return}
  const found=data.trash().some(x=>x.type===type&&x.id===id);
  if(found===restoring){render();reportTrash(trashFailure("TRASH_VIEW_MISMATCH"),true);return}
  if(!restoring){dirty=false;clearPending();if(restore){clearTimeout(restore.timer);restore=null}route("trash");render()}else render();
  reportTrash(restoring?"記録を復元しました。":"ごみ箱に移動しました。");
 };
 const z=await data.trashChange(r,restoring);
 if(connected&&(z.code==="OUTCOME_UNKNOWN"||z.ok&&z.refreshRequired)){deferredSave={finish,result:z.ok?z:null};connectionNotice();notice.scrollIntoView?.({block:"start"});return}
 finish(z)
}
async function purgeTrashSelection(key=null){
 if(!connected||data.actor!=="fixture-admin")return;
 const keys=key?[key]:trashSelection().filter(e=>e.checked).map(e=>e.value),targets=keys.map(k=>{const [type,id]=k.split("|"),r=data.trash().find(x=>x.type===type&&x.id===id);return r?{type,id,revision:r.revision}:null});
 if(!targets.length||targets.some(x=>!x)){reportTrash("削除対象を選択し直してください。",true);return}
 if(targets.length>50){reportTrash("完全削除は1回50件までです。選択し直してください。",true);return}
 const fail=(stage,code)=>reportTrash(stage+"： "+trashFailure(code)+"（"+(code||"不明")+"）",true,backupBlocked(code));
 const preview=await data.purgePreview(targets);if(!preview.ok){fail("削除前確認",preview.code);return}
 const p=preview.data;
 if(!await confirmTrash(p.count+"件を現行データから完全削除しますか？\n関連行："+p.relatedRows+"件 / 履歴："+p.histories+"件 / 競合控え："+p.conflicts+"件\n参照がなくなる原本："+p.unreferencedOriginals+"点\nごみ箱からは戻せません。過去のバックアップ・旧世代・移行原本は保持します。共有中の原本は消しません。","完全削除"))return;
 const finish=z=>{render();const remaining=z.ok&&data.trash().some(r=>targets.some(t=>t.type===r.type&&t.id===r.id));if(!z.ok||remaining){fail("完全削除",remaining?"TRASH_VIEW_MISMATCH":z.code);return}reportTrash(p.count+"件を完全削除しました。旧世代・バックアップは保持しています。")};
 const z=await data.purgeTrash(targets,p.generation);
 if(z.code==="OUTCOME_UNKNOWN"||z.ok&&z.refreshRequired){deferredSave={finish,result:z.ok?z:null};connectionNotice();notice.scrollIntoView?.({block:"start"});return}finish(z);
}
async function restoreTrashSelection(){
 const selected=trashSelection().filter(e=>e.checked).map(e=>e.value);
 if(!selected.length||!await confirmTrash(selected.length+"件の記録を復元しますか？","復元"))return;
 let done=0,failed=null;
 for(const key of selected){
  const [type,id]=key.split("|"),r=data.trash().find(x=>x.type===type&&x.id===id);
  if(!r){failed="記録が変更されています。";break}
  const z=await data.trashChange(r,true);
  if(z.ok)done++;
  if(!z.ok||z.refreshRequired){failed=z.refreshRequired?"最新状態を確認できません。":z.code||"復元できませんでした。";break}
 }
 if(connected&&data.state().phase!=="ready"){connectionNotice();return}
 render();reportTrash(done+" / "+selected.length+"件を復元しました。"+(failed?" 残りは処理を中止しました（"+failed+"）。":""),!!failed);
}
function backupScreen(){const s=maintenance.summary(),p=maintenance.preview();return head("バックアップ")+section("架空データの記録スナップショット",'<p>現在の記録・変更履歴・競合控え・資料・個人設定を検証用バックアップにします。ファイルはメモリ内に保持し、再読込すると消えます。</p>'+btn("作成","makeBackup","","primary")+(s?'<p>世代 '+s.manifest.generation+' / '+s.count+' ファイル相当 / '+s.bytes.toLocaleString()+' bytes</p>'+btn("整合性確認","verifyBackup")+btn("別領域に復元試験","testRestore")+btn("ZIPを出力","exportBackup")+btn("ZIP読み戻し試験","roundTripZip"):"")+(p?'<p>復元試験: '+p.restored+' 件（通常 '+p.records+' / ごみ箱 '+p.trash+'）</p>':""))+section("制限",'<p class="muted">認証情報は対象外。履歴・競合控え・端末内試験資料を含みます。ZIP出力は架空データ専用です。生成ZIPの読み戻しは隔離領域のみ。外部ZIPの選択・独立自動保存・本体復元は未実装です。</p>')}
let migrationPreviewPage=0;
const migrationPageSize=30;
function connectedMigrationScreen(){
 const s=connectedImport.summary(),pages=Math.max(1,Math.ceil(s.total/migrationPageSize));migrationPreviewPage=Math.min(migrationPreviewPage,pages-1);
 const j=connectedImport.list({offset:migrationPreviewPage*migrationPageSize,limit:migrationPageSize,unmatchedLimit:50});
 const batch=connectedImport.batchState(),batchPending=batch&&batch.index<batch.fileCount;
 const input='<p>架空のMarkdown（UTF-8）またはZIPを複数選択できます。対象の選別・猫の指定は不要です。実データは禁止です。ZIPは1ファイル最大2GiBまで部分読込する試作です。複数ファイルは順番に読み込み・登録します。</p><label>試験ファイル<input type="file" id="migration-file" accept=".md,.zip" multiple></label>'+btn("読み込む","loadConnectedImport","","primary");
 const batchInfo=batch?'<p>ファイル '+batch.completed+' / '+batch.fileCount+' 完了</p>'+batch.results.map(r=>'<p class="muted">ファイル '+(r.index+1)+'：登録 '+r.imported+' / '+r.total+'、照合 '+r.verified+'、添付未取得の記録 '+r.attachmentsPending+'、未取得参照 '+r.missingReferences+'、安全確認待ち '+r.blocked+'、未対応 '+r.unmatched+'</p>').join("")+'<p class="muted">中断したら同じファイルを再選択すると確定済みの記録は再送しません。次のファイルは登録時に順番に読み込みます。</p>':"";
 const rows=j?j.candidates.map(c=>'<article class="record-body"><strong>'+E(c.state==="blocked"?"安全確認が必要・未登録":c.state==="imported"?(c.requiresTextOnly&&!c.canAttach?"本文登録済み・添付未取得":"登録済み"):"未登録")+'</strong>'+(c.state==="blocked"?'<p class="error">安全上の検査に該当したため登録できません。内容は表示しません。</p>':'<p class="muted">'+(c.orphanOriginal?"元メモとの対応不明・独立した資料として保存：":"")+E(c.sourcePath)+(c.recordType?" · "+E(data.names[c.recordType]||c.recordType)+(c.visitPlan?" / "+E(c.visitPlan.date):c.medicalPlan?.kind==="examination"?" / 検査日 "+E(c.medicalPlan.date):""):"")+(c.importSource?.createdAt?' · 元メモ作成: '+E(recordedAt(c.importSource.createdAt)):'')+(c.importSource?.updatedAt?' · 元メモ更新: '+E(recordedAt(c.importSource.updatedAt)):'')+(c.fileModifiedAt?' · ZIPファイル更新日時（UTC）: '+E(c.fileModifiedAt):'')+'</p><details><summary>原文を見る</summary><pre class="migration-raw">'+E(c.raw)+'</pre></details>'+c.attachments.map(a=>'<p class="muted">'+E(a.path||"未解決の参照")+' · '+E(a.status==="found"?(a.attachable?(c.state==="imported"?"原本登録済み":"取り込み対象"):"形式・サイズ確認待ち"):a.status==="missing"?"欠落":"安全でない参照")+'</p>').join("")+(c.recordId&&data.get(c.recordType||"note",c.recordId)?btn("登録した記録を開く","detail",(c.recordType||"note")+"|"+c.recordId):""))+'</article>').join(""):"";
 const size=b=>b>=1024**3?(b/1024**3).toFixed(2)+" GiB":b>=1024**2?(b/1024**2).toFixed(2)+" MiB":Math.ceil(b/1024)+" KiB";
 const usage=storageSummary?.actor===data.actor?storageSummary.value:null,c=j?.capacity,remaining=usage?{bytes:Math.max(0,usage.limits.maxCommittedBytes-usage.committedBytes),count:Math.max(0,usage.limits.maxCommittedCount-usage.committedCount)}:null,capacity=c?'<p class="muted">元ファイル '+c.noteFileCount+' メモ / '+c.originalCount+' 添付・関連ファイル（'+E(size(c.originalBytes))+'）</p>'+(c.archiveMetadataCount?'<p class="muted">Appleの補助メタデータ '+c.archiveMetadataCount+' 件は元ZIPに残します（原本の欠落とは別扱い）。</p>':'')+'<p class="muted">現在の形式で登録できる原本 '+c.requiredCount+' 件（'+E(size(c.requiredBytes))+'）</p>'+(c.exceedsCurrentServer?'<p class="error">この取り込みの原本だけで現在の試験保存上限（'+E(size(c.serverOriginalBytesLimit))+'・'+c.serverOriginalCountLimit+'件）を超えます。全件の保存はできません。上限の見直しが必要です。</p>':remaining?'<p class="muted">最終容量確認時の原本残枠 '+E(size(remaining.bytes))+' / '+remaining.count+'件。再利用前の概算です。</p>'+((c.requiredBytes>remaining.bytes||c.requiredCount>remaining.count)?'<p class="error">全原本を新規保存すると残枠を超える見込みです。</p>':'')+(usage.drive&&c.requiredBytes>usage.drive.free?'<p class="error">全原本を新規保存するとDriveの空き容量を超える見込みです。</p>':''):'<p class="muted">既存原本を含めた残容量は下の容量確認から取得できます。</p>'):"";
 const paging=pages>1?'<div class="toolbar">'+(migrationPreviewPage?btn("前の30件","migrationPreviewPage",String(migrationPreviewPage-1)):"")+'<span>'+String(migrationPreviewPage+1)+' / '+pages+' ページ</span>'+(migrationPreviewPage+1<pages?btn("次の30件","migrationPreviewPage",String(migrationPreviewPage+1)):"")+'</div><p class="muted">表示だけを分割しています。取り込みは全ページが対象です。</p>':"";
 const stats='<p>全 '+s.total+' 件 / 登録済み '+s.imported+' 件 / 照合済み '+s.verified+' 件 / 未登録 '+s.remaining+' 件 / 添付移行待ち '+s.attachmentsPending+' 件 / 未取得参照 '+s.missingReferences+' 件 / 安全確認待ち '+s.blocked+' 件 / 関連付け不明・未対応のファイル '+s.unmatched+' 件</p>'+(s.verificationFailed?'<p class="error">移行結果が一致しない候補があります。重複登録せず停止しています。</p>':"")+(s.edited||s.notVisible?'<p class="muted">移行後の編集済み '+s.edited+' 件 / 現在表示されない記録 '+s.notVisible+' 件は上書きしません。</p>':"")+'<p class="muted">'+Object.entries(s.byType).map(([t,n])=>E(data.names[t]||t)+" "+n+"件").join(" / ")+'</p>';
 return head("Appleメモ移行")+section("架空ファイル専用",input)+(batch?section("複数ファイルの進捗",batchInfo+(!j&&batchPending?btn("一括取り込みを再開","commitAllConnectedImport","","primary")+btn("読み込んだファイルを解除","clearConnectedImport"):"")):"")+(j?section("一括取り込み",stats+capacity+'<p class="muted">明確な診察・検査・気になること・薬の種類・確定した通院予約・検査予定は対応する記録へ、それ以外は自由メモへ登録します。予約は明示された日時・対象猫・登録済み病院が揃う場合のみ、検査予定は明示日・対象猫・検査種類が揃う場合のみ分類します。複数月の検査資料は期間の最終日を検査日として登録し、元の期間表記とPDFは保持します。薬の在庫・投薬メモは自由メモに保持します。病院名が特定できない診察は未指定にします。対応する写真（HEIC等）・PDF・動画・音声も登録します。関連付け不明の対応形式の原本は独立した資料メモとして保存します。未対応・欠落の添付は元の位置に未取得の表示を残し、本文と取得可能な添付を登録します。途中で終了した場合は同じZIPを選び直してください。確定済みの取り込みを確認し、登録済みの記録や原本を再送せず続きから取り込みます。</p>'+ ((batch?batchPending:s.remaining)?btn(s.imported||batch?.completed?"一括取り込みを再開":"全件一括取り込み（試験）","commitAllConnectedImport","","primary"):"")+btn("読み込んだファイルを解除","clearConnectedImport")+(s.unmatched?'<details><summary>関連付け不明のファイル</summary>' +j.unmatched.map(p=>'<p class="muted">'+E(p)+'</p>').join("")+(s.unmatched>j.unmatched.length?'<p>ほか '+(s.unmatched-j.unmatched.length)+' 件</p>':"")+'</details>':"")+paging+rows+paging):"")+(j||batch?section("移行結果の確認",'<p>本文・日付・対象猫・添付参照等の保存結果を照合します。原本全バイトの再取得は別途実機試験で確認します。</p>'+btn("照合レポートを保存","migrationReport")):"")+storagePanel();
}
async function connectedMigrationAction(action,id){
 let z;
 if(action==="migrationReport"){const report=connectedImport.report();if(!report)return;if(!confirm("移行元ファイル名などを含む照合レポートを端末へ保存しますか？"))return;const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="nyanz-import-audit-"+today()+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);notice.textContent="照合レポートの保存を開始しました。";return}
 if(action==="loadConnectedImport"){const files=Array.from($("migration-file")?.files||[]);if(!files.length){notice.textContent="架空の試験ファイルを選択してください。";return}if((connectedImport.list({limit:0,unmatchedLimit:0})||connectedImport.batchState())&&!confirm("読み込んだファイルを置き換えますか？ 登録済みの記録は残ります。"))return;z=await connectedImport.loadMany(files,{onProgress:p=>{notice.textContent="読み込み中："+(p.fileCount?"ファイル "+(p.fileIndex+1)+" / "+p.fileCount+" · ":"")+"メモ "+p.readNotes+" / "+p.noteFileCount+" 件"}});if(z.ok)migrationPreviewPage=0}
 else if(action==="clearConnectedImport"){if(!confirm("読み込んだファイルを解除しますか？ 登録済みの記録は削除しません。"))return;connectedImport.clear();migrationPreviewPage=0;z={ok:true}}
 else if(action==="migrationPreviewPage"){const n=Number(id);if(Number.isSafeInteger(n)&&n>=0&&n<Math.ceil(connectedImport.summary().total/migrationPageSize)){migrationPreviewPage=n;render()}return}
 else if(action==="commitAllConnectedImport"){if(!confirm("架空データ専用です。ファイル全体に秘密情報・不要な個人情報がないことを確認しましたか？"))return;z=await connectedImport.commitBatch({confirmed:true,onReadProgress:p=>{notice.textContent="読み込み中：ファイル "+(p.fileIndex+1)+" / "+p.fileCount+" · メモ "+p.readNotes+" / "+p.noteFileCount+" 件"},onProgress:s=>{notice.textContent="一括取り込み中："+(s.fileCount?"ファイル "+(s.fileIndex+1)+" / "+s.fileCount+" · ":"")+"登録済み "+s.imported+" / "+s.total+" 件"}});migrationPreviewPage=0}
 if(data.state().phase!=="ready"){connectionNotice();return}
 if(state.route==="migration")render();
 notice.textContent=z?.ok?(action==="commitAllConnectedImport"?"全件の登録を確認しました（架空データ）。":"完了しました（架空データ）。"):z?.code==="IMPORT_INCOMPLETE"?"本文の登録結果と、添付未取得・安全確認待ちの件数を確認してください。":z?.code==="IMPORT_VERIFY_FAILED"?"保存結果が移行元と一致しないため停止しました。登録済み記録は上書きしません。":z?.code==="OPERATION_MISMATCH"?"同じ移行操作が別の利用者で処理済みか、識別子が衝突しています。重複登録せず停止しました。":z?.code||"処理できませんでした。";
}
function migrationScreen(){const j=maintenance.importList();return head("Appleメモ移行")+section("架空データ専用",'<p>サンプルのMarkdownから候補を確認し、未整理の自由メモとして登録します。実ファイルは選択できません。</p>'+btn(j?"候補を再表示":"サンプルを読み込む","startImport","","primary"))+(j?section("候補一覧",'<p class="muted">除外 '+j.excluded+' 件</p>'+j.candidates.map(c=>'<article class="record-body"><strong>'+E(c.id)+' · '+E(({unreviewed:"未確認",approved:"承認済み",skipped:"除外",imported:"登録済み"})[c.state])+'</strong><p>'+E(c.originalText)+'</p><p class="muted">日付候補: '+E(c.proposedFields.dates.join(" / ")||"不明")+' / 猫候補: '+E(c.proposedFields.cats.join(" / ")||"不明")+'</p>'+c.attachments.map(a=>'<p class="error">'+E(a.sourceRef)+' · '+E(a.state==="missing"?"欠落":"照合済み")+'</p>').join("")+(c.actualRecordId?btn("登録したメモを開く","detail","note|"+c.actualRecordId):c.state==="imported"?"":'<div class="toolbar">'+btn("未整理として承認","reviewImport",c.id)+btn("除外","skipImport",c.id)+(c.state==="approved"?btn("登録","commitImport",c.id,"primary"):"")+'</div>')+'</article>').join("")):"")}
async function maintenanceAction(a,v){
 if(maintenanceBusy)return;maintenanceBusy=true;
 try{let z; if(a==="makeBackup")z=await maintenance.backup();else if(a==="verifyBackup")z=await maintenance.verify();else if(a==="testRestore")z=await maintenance.restorePreview();else if(a==="roundTripZip")z=await maintenance.zipRoundTrip();else if(a==="exportBackup"){z=await maintenance.zip();if(z.ok)downloadBackup(z.data)}else if(a==="startImport")z=maintenance.importStart();else if(a==="reviewImport"){const c=maintenance.importList()?.candidates.find(x=>x.id===v),missing=c?.attachments.some(x=>x.state==="missing");if(missing&&!confirm("添付資料が欠落しています。原文のみ未整理で保存しますか？"))return;z=maintenance.review(v,{allowMissing:!!missing})}else if(a==="skipImport")z=maintenance.review(v,{skip:true});else if(a==="commitImport")z=maintenance.commit(v);
 if(["backup","migration"].includes(state.route)){render();notice.textContent=z?.ok?(a==="roundTripZip"?"ZIP読み戻し・隔離復元 "+z.data.restored+" 件成功":"完了しました（架空データ）"):z?.code||"処理できませんでした"}
 }catch{notice.textContent="処理に失敗しました。既存記録は変更しません。"}finally{maintenanceBusy=false}
}

function searchFilters(){return {hospitalId:"",from:"",to:"",type:"",tagIds:[],...(state.searchFilters||{})}}
function highlightSearch(value,q){const source=String(value??""),terms=String(q||"").trim().split(/\s+/).filter(Boolean).slice(0,30);if(!terms.length)return E(source);const escaped=terms.map(w=>w.replace(/[.*+?^{}()|[\]\\]/g,"\\$&"));const re=new RegExp("("+escaped.join("|")+")","gi");return source.split(re).map((v,i)=>i%2?"<mark>"+E(v)+"</mark>":E(v)).join("")}
function searchScreen(){
 const f=searchFilters(),s=settings(),rs=data.search(state.filter,state.q,f),chosen=Object.values(f).some(x=>Array.isArray(x)?x.length:!!x);
 const details='<details'+(chosen?' open':'')+'><summary>詳細絞り込み</summary><form id="global-filter-form">'+field("開始日","from",f.from,"date")+field("終了日","to",f.to,"date")+select("病院","hospital",[["","すべて"],...opts("hospital")],f.hospitalId)+select("記録種類","type",[["","すべて"],...data.visible.map(t=>[t,data.names[t]])],f.type)+'<fieldset><legend>タグ</legend><div class="tag-wrap">'+data.list("tag").map(t=>tagCheck(t.name,"tags",f.tagIds.includes(t.id),t.id)).join("")+'</div></fieldset><p id="global-filter-error" role="alert" class="error"></p><div class="toolbar"><button type="submit">適用</button>'+btn("解除","clearGlobalFilters")+'</div></form></details>';
 const history=s.searchHistory.length?'<details><summary>検索履歴</summary><div class="chips">'+s.searchHistory.map(x=>btn(x.keywords,"reuseSearch",x.keywords)).join("")+'</div></details>':"";
 const saved='<details><summary>保存した検索条件（'+s.savedSearches.length+'件）</summary>'+s.savedSearches.map(x=>'<div class="toolbar">'+btn(x.name,"loadSearch",x.id)+btn("削除","removeSearch",x.id)+'</div>').join("")+'<form id="save-search-form">'+field("検索条件の名前","name","", "text",true)+'<button type="submit">現在の条件を保存</button></form></details>';
 const page=recordPage(rs);return head("全体検索")+chips()+searchBox()+details+history+saved+page.controls+section("検索結果 "+rs.length+"件",rs.length?page.items.map(r=>'<button type="button" class="item" data-action="detail" data-value="'+E(r.type+"|"+r.id)+'">'+stripes(data.ids(r))+'<span><strong>'+highlightSearch(data.title(r),state.q)+favoriteMark(r)+'</strong><small>'+highlightSearch([data.names[r.type],displayDate(data.date(r)),data.body(r).slice(0,160)].filter(Boolean).join(" · "),state.q)+'</small></span><b>›</b></button>').join(""):empty("検索結果 0件"))+page.controls
}
function favoritesScreen(){const a=settings().favorites;return head("お気に入り")+section("登録済み",a.length?a.map((x,i)=>{const r=data.get(x.target.type,x.target.id);return r?'<div class="record-body">'+item(r)+'<div class="toolbar">'+(i?btn("↑ 上へ","moveFavorite","-1|"+r.type+"|"+r.id):"")+(i<a.length-1?btn("↓ 下へ","moveFavorite","1|"+r.type+"|"+r.id):"")+btn("解除","favorite",r.type+"|"+r.id)+'</div></div>':""}).join(""):empty("お気に入りはありません"))}
let previewObserver=null,previewScan=0,previewChain=Promise.resolve();
 function startPreviewScan(){
  if(!connected||typeof IntersectionObserver!=="function"||typeof view.querySelectorAll!=="function")return;
  previewObserver?.disconnect();const scan=++previewScan;if($("media-dialog")?.open)return; // Keep the existing queue until its in-flight request settles.
  const retries=new WeakMap();
  const valid=el=>scan===previewScan&&el.isConnected&&!uiBusy&&!mediaLoading&&!$("media-dialog")?.open&&data.state().phase==="ready"&&!!el.dataset.lazyPreview;
  const update=(el,z)=>{
   if(!valid(el))return;
   if(!z.ok){
    if(["BUSY","CANCELLED","OUTCOME_UNKNOWN"].includes(z.code)){
     const n=(retries.get(el)||0)+1;retries.set(el,n);
     if(n<=3){setTimeout(()=>{if(valid(el))previewObserver?.observe(el)},Math.min(6000,1000*2**(n-1)));return}
    }
    if(el.dataset.attachmentPreview){
     // Keep an already visible cached image. A missing derivative does
     // not mean the original is absent or damaged.
     if(!el.querySelector("img")){
      const label=el.dataset.previewAlt||"資料";
      el.textContent=label+(["BUSY","CANCELLED","OUTCOME_UNKNOWN"].includes(z.code)?" · 混雑中（再表示で再取得）":["ORIGINAL_REQUIRED","THUMBNAIL_NOT_FOUND","THUMBNAIL_UNAVAILABLE"].includes(z.code)?" · プレビュー未生成":" · プレビュー取得不可");
     }
     delete el.dataset.lazyPreview;
    }
    return;
   }
   const img=document.createElement("img");img.src=z.data.url;img.alt=el.dataset.previewAlt||"";img.className=el.dataset.previewClass||"";img.loading="lazy";
   if(el.dataset.attachmentPreview){el.replaceChildren(img);delete el.dataset.lazyPreview}else el.replaceWith(img);
  };
  previewObserver=new IntersectionObserver(entries=>{const group=[];for(const entry of entries){if(!entry.isIntersecting)continue;const el=entry.target;previewObserver?.unobserve(el);group.push(el)}if(group.length)previewChain=previewChain.then(async()=>{const visible=group.filter(valid);if(!visible.length)return;try{const result=await activeMedia.previewMany(visible.map(el=>el.dataset.lazyPreview));for(const el of visible)update(el,result.get(el.dataset.lazyPreview)||{ok:false,code:"CANCELLED"})}catch{for(const el of visible)update(el,{ok:false,code:"OUTCOME_UNKNOWN"})}}).catch(()=>{})},{rootMargin:"0px"});
  for(const el of view.querySelectorAll("[data-lazy-preview]"))previewObserver.observe(el);
 }
 function render(){if(connected&&data.state().phase!=="ready")return connectionNotice();notice.textContent="";notice.classList?.remove("trash-feedback-error");const appearance=settings().appearance;Object.assign(document.body.dataset,appearanceDataset(appearance));const unread=data.notifications.list(data.actor).data.unreadCount;if(connected){let registered=false;try{registered=localStorage.getItem("nyanz-push-active-v1")==="true"}catch{}if(!registered)localNotices.observe(data.actor,data.deviceNotifications())}header.innerHTML='<div class="shell-back">'+((state.route!=="home"&&(depth||state.route==="edit"))?shellButton("back","戻る","back",""):"")+'</div><button type="button" class="shell-title" data-action="scrollTop" aria-label="ページの先頭へ" title="ページの先頭へ">'+(connected?'<img class="shell-brand" src="./icon-192.png" alt="">':"")+'<span>にゃんまね</span></button><div class="shell-tools">'+shellButton("favorites","お気に入り")+shellButton("search","全体検索")+shellButton("notifications","通知","go","notifications",unread)+'</div>';
const r=state.route;rememberRoute();nav.hidden=r==="reader";nav.innerHTML=settings().bottomNav.map(k=>shellButton(k,names[k],"go",k,0,r===k)).join("");
let content;if(r==="home")content=home();else if(r==="detail")content=detail(data.get(state.type,state.id));else if(r==="reader")content=recordReader();else if(r==="edit")content=editor();else if(routeTypes[r])content=listScreen(routeTypes[r]);else if(r==="calendar")content=calendar();else if(r==="search")content=searchScreen();else if(r==="favorites")content=favoritesScreen();else if(r==="drafts")content=draftsScreen();else if(r==="conflicts")content=connected?conflictsScreen():head("競合した記録")+empty("接続版で利用できます");else if(r==="notifications")content=notifications();else if(r==="notificationDetail")content=notificationDetailScreen();else if(r==="pushSettings")content=pushSettingsScreen();else if(r==="settings")content=settingsScreen();else if(r==="notificationSettings")content=notificationSettings();else if(r==="ics")content=icsScreen();else if(r==="catAppearance")content=catAppearanceScreen();else if(r==="profileSettings")content=profileSettingsScreen();else if(r==="relationPicker")content=relationPicker();else if(r==="recordTags")content=recordTagsScreen();else if(r==="recordHistory")content=historyScreen();else if(r==="tagMerge")content=tagMergeScreen();else if(r==="trash")content=trashScreen();else if(r==="attachments")content=attachmentScreen();else if(r==="backup")content=connected?connectedBackupScreen():backupScreen()+recordExportPanel();else if(r==="migration")content=connected?connectedMigrationScreen():migrationScreen();else if(r==="hospitalBatch")content=head("病院の一括変更")+empty("今回の変更は終了しました。");else if(r==="doctorBatch")content=doctorBatchScreen();else if(r==="allBooking")content=connected?allBookingScreen():bookingScreen();else if(r==="booking")content=bookingScreen();else if(r==="add")content=head("追加")+section("記録を追加",'<div class="shortcuts">'+["visit","examination","concern","appointment","note","calendarEvent","membership","examinationPlan","cat","hospital"].map(t=>featureButton(typeRoutes[t],data.names[t],"new",t)).join("")+'</div>');else if(r==="menu")content=head("メニュー")+menuSection("records","記録・管理",links(["cats","visits","examinations","concerns","appointments","calendar","notes","membership","plans","medicine","hospitals","booking"]))+menuSection("masters","マスタ管理",links(["tags","templates","examtypes","purposes"]))+menuSection("personal","個人設定",'<div class="user-profile-preview">'+userAvatar(data.actor)+'<strong>'+E(actorLabel(data.actor))+'</strong></div>'+links(["settings","favorites","search","notifications"]))+menuSection("data","データ管理",links(["trash","backup","attachments","migration",...(connected?["conflicts"]:[])],connected&&data.actor==="fixture-admin"&&doctorBatchMenuVisible()?featureButton("hospitals","担当医の一括変更","go","doctorBatch"):"")+(connected&&data.drafts.items().length?btn("以前の保存済み入力","go","drafts"):""))+(connected?section("アカウント",'<div id="account-controls"></div><p class="muted">バージョン '+E(document.body.dataset.releaseLabel||"接続試験")+'</p>'):"");else content=empty("画面未実装");if(accountLogout&&accountParking)accountParking.append(accountLogout);clearAvatarPreview();view.innerHTML=content;if(r==="allBooking"&&connected){const panel=$("reservation-search-panel");if(panel)void import("./reservation-search.mjs").then(m=>{if(panel.isConnected)return import("./reservation-post.mjs").then(post=>{if(panel.isConnected)m.mountReservationSearch(panel,{search:criteria=>data.reservationSearch(criteria),openWeek:selection=>data.reservationOpenWeek(selection),actor:data.actor,cats:data.list("cat").map(c=>({id:c.id,name:c.name,death:c.death})),registerAppointments:(flow,memo)=>post.registerConfirmedAppointments(data,flow,memo),registrationStatus:flow=>post.confirmedAppointmentStatus(data,flow),registeredMemo:flow=>post.confirmedAppointmentMemo(data,flow)})})}).catch(()=>{if(panel.isConnected)panel.textContent="予約空き枠検索を読み込めませんでした。"})}if(r==="detail"&&state.type==="appointment"){const panel=$("reservation-manual-post"),selectedId=state.id;if(panel){const current=data.get("appointment",selectedId);const rows=data.list("appointment").filter(x=>x.scheduled?.date===current?.scheduled?.date&&x.hospitalId===current.hospitalId).map(x=>({id:x.id,revision:x.revision,hospitalId:x.hospitalId,hospital:x.hospitalNameSnapshot||data.get("hospital",x.hospitalId)?.name||"",reservationUrl:data.get("hospital",x.hospitalId)?.reservationUrl||"",date:x.scheduled.date,time:x.scheduled.time,cats:data.ids(x).map(id=>catName(id)),memo:data.text(x.body),doctor:x.doctor?.nameSnapshot||"",purpose:[...(x.purposes||[]).map(p=>p.nameSnapshot||data.get("appointmentPurpose",p.purposeId)?.name||""),x.purposeText||""].filter(Boolean).join("・")}));void import("./reservation-post.mjs").then(m=>{if(panel.isConnected)m.mountManualPost(panel,{rows,selectedId})}).catch(()=>{if(panel.isConnected)panel.textContent="予約後の連携を読み込めませんでした。"})}}if(r==="menu"&&accountLogout&&$("account-controls"))$("account-controls").append(accountLogout);for(const el of view.querySelectorAll?.("[data-view-color],[data-view-highlight]")||[]){if(!el.style)continue;const color=el.dataset.viewColor??el.dataset.viewHighlight;if(/^#[0-9a-fA-F]{6}$/.test(color))el.style[el.dataset.viewColor?"color":"backgroundColor"]=color}if(r==="trash"&&view.querySelectorAll)updateTrashSelection();if(r==="edit"){fitMemos(view);initRichHistories()}if(connected){setUiLocked(uiBusy);if(!uiBusy)startPreviewScan()}}
document.addEventListener("click",uiEvent(async e=>{const b=e.target.closest("button[data-action]");if(!b)return;const a=b.dataset.action,v=b.dataset.value;if(a==="scrollTop"){scrollScreen();return}if(connected&&a==="connectionRefresh"){await recoverConnection();return}if(connected&&data.state().phase!=="ready"){connectionNotice();return}if(pending||restore){await new Promise(resolve=>setTimeout(resolve,400));if(pending||restore||!b.isConnected){notice.textContent="画面を切り替えました。もう一度操作してください。";return}}if(connected&&a==="doctorBatchApply"){await applyDoctorBatch();return}if(connected&&a==="trashBackup"){await openTrashBackup();return}if(connected&&["loadConnectedImport","clearConnectedImport","commitAllConnectedImport","migrationPreviewPage","migrationReport"].includes(a)){await connectedMigrationAction(a,v);return}if(connected&&a==="storageAudit"){const actor=data.actor,z=await data.storageAudit();if(z.ok&&data.state().phase==="ready"&&data.actor===actor){storageAuditSummary={actor,value:z.data};render();notice.textContent=z.data?"容量内訳を取得しました。":"所有者の容量集計はまだありません。"}else notice.textContent="容量内訳を取得できません（"+z.code+"）。";return}if(connected&&a==="checkStorage"){const z=await data.storageUsage();if(z.ok&&data.state().phase==="ready"){storageSummary={actor:data.actor,value:z.data};if(["settings","migration","backup"].includes(state.route))render();notice.textContent="容量を確認しました。"}else notice.textContent="容量を確認できません（"+z.code+"）。";return}if(connected&&["restoreList","restorePreview","restorePlan"].includes(a)){await restoreAction(a,v);return}if(connected&&a==="backupSchedule"){if(!Object.hasOwn(backupScheduleLabels,v)||!confirm("定期バックアップを「"+backupScheduleLabels[v]+"」に変更しますか？"))return;const actor=data.actor,z=await data.backups.schedule(v);if(z.ok&&data.actor===actor){backupSummary={actor,value:z.data};render();notice.textContent="定期バックアップ設定を保存しました。"}else notice.textContent="設定できません（"+z.code+"）。";return}if(connected&&a==="prepareBackupZip"){await prepareConnectedBackupZip();return}if(connected&&a==="saveBackupZip"){saveConnectedBackupZip();return}if(connected&&a==="discardBackupZip"){backupZipReady=null;render();return}if(connected&&["backupStatus","backupRequest","thumbnailStatus"].includes(a)){await backupAction(a==="backupRequest",a==="thumbnailStatus",v==="fresh");return}if(connected&&a==="loadConflicts"){await loadConflicts(Number(v));return}if(connected&&a==="showConflict"){const actor=data.actor,z=await data.conflicts.get(v);if(z.ok&&data.state().phase==="ready"&&data.actor===actor){conflictDetail={actor,value:z.data};render()}else notice.textContent="競合控えを取得できません（"+z.code+"）。";return}if(connected&&a==="closeConflict"){conflictDetail=null;render();return}if(connected&&a==="adoptConflict"){await adoptConflict(v);return}if(connected&&a==="copyConflict"){const d=conflictDetail?.actor===data.actor?conflictDetail.value:null;if(d)try{await navigator.clipboard.writeText(conflictText(d.draft));notice.textContent="入力内容をコピーしました。"}catch{notice.textContent="上の読み取り専用欄から選択してコピーしてください。"}return}if(connected&&(a==="openPushSettings"||(a==="go"&&v==="notificationSettings"))){route("notificationSettings");if(isNotificationSettings()&&!dirty&&pushClient){pushSummary=null;await pushAction("pushStatus")}return}if(connected&&["pushStatus","pushEnable","pushRemove","pushTest"].includes(a)){await pushAction(a);return}if(connected&&a==="localNoticeTest"){const z=await localNotices.test();notice.textContent=z.ok?"端末通知の表示要求に成功しました。実際の表示をご確認ください。":"端末通知を表示できません（"+z.code+"）。ホーム画面から起動し通知を許可してください。";return}if(connected&&a==="refreshShared"){const z=await data.refresh();if(z.ok){render();notice.textContent="最新の共有記録・通知を取得しました。"}else connectionNotice();return}if(a==="exportRecords"){downloadRecords(v);return}if(a==="scanDocument"){await scanDocuments(b);return}if(a==="go")route(v);else if(a==="back"){if(dirty&&connected){if(!await askDiscard())return;dirty=false}back()}else if(a==="detail"||a==="readFull"){const [type,id]=v.split("|");route(a==="readFull"?"reader":"detail",{type,id},b)}else if(a==="new")route("edit",{type:v,filter:state.filter,day:state.day});else if(a==="fromPlan"){const [type,id]=v.split("|"),p=data.get("examinationPlan",id);if(p&&["appointment","examination"].includes(type))route("edit",{type,planId:id,planRevision:p.revision})}else if(a==="visitFromAppointment"){const r=data.get("appointment",v);if(r&&!data.relations(r).some(x=>x.kind==="appointment_visit"))route("edit",{type:"visit",appointmentId:r.id,appointmentRevision:r.revision})}else if(a==="quickTag"){const z=await quickTag(b.closest("form"));notice.textContent=z.ok?"タグを選択しました。":"タグを追加できません（"+z.code+"）。";}else if(a==="quickPurpose"){const z=await quickPurpose(b.closest("form"));notice.textContent=z.ok?"予約目的を選択しました。":"予約目的を登録できません（"+(z.code||"確認が必要") +"）。"}else if(a==="quickHospital"){const z=await quickHospital(b.closest("#edit-form"));notice.textContent=z.ok?(z.created?"病院を追加して選択しました。":"登録済みの病院を選択しました。"):"病院名を確認してください。"}else if(a==="chartFor"){const [t,id]=v.split("|");route("edit",{type:"chartNumber",...(t==="cat"?{filter:[id]}:{hospitalId:id})})}else if(a==="editRecordTags"){const [type,id]=v.split("|");route("recordTags",{type,id})}else if(a==="searchTag")route("search",{searchFilters:{tagIds:[v]}});else if(a==="editEntry"){const [id,entryId]=v.split("|");route("edit",{type:"concern",id,entryId,mode:"entryEdit"})}else if(a==="medicalEdit"){const [mode,id]=v.split("|");route("edit",{mode,type:mode==="entry"?"concern":"membership",id})}else if(a==="planFor"||a==="memberFor")route("edit",{type:a==="planFor"?"examinationPlan":"membership",filter:[v]});else if(a==="mediaSize")setAttachmentSize(b,v);else if(a==="mediaInline")await inlineMedia(b,v);else if(a==="mediaOpen")await openMedia(v);else if(a==="mediaLegacy")await openMedia(v,{legacyOnly:true});else if(a==="mediaDownload")await downloadMedia(v);else if(a==="mediaClose")$("media-dialog")?.close();else if(a==="importConcernText"){const [cid,pid]=v.split("|"),r=data.get("visit",state.id),z=state.route==="edit"&&state.type==="visit"?data.concernExcerpt(r,cid,pid):null;const target=b.closest("#edit-form")?.querySelector('[data-rich="common"]');if(z?.ok&&appendPlain(target,z.data)){notice.textContent="共通メモに追加しました。保存前に内容を確認できます。"}}else if(a.startsWith("rich")||a==="plainTemplate")richAction(b,a,v);else if(["makeBackup","verifyBackup","testRestore","exportBackup","roundTripZip","startImport","reviewImport","skipImport","commitImport"].includes(a)){if(!connected)void maintenanceAction(a,v)}else if(a==="profilePhoto"){const c=state.route==="detail"&&state.type==="cat"?data.get("cat",state.id):null;if(c?.photos?.some(x=>x.id===v))changeState({profilePhotoId:v})}else if(a==="profileSettings")route("profileSettings",{type:"cat",id:v});else if(a==="openCatAppearance")route("catAppearance",{type:"cat",id:v});else if(a==="openRelations"){const [type,id]=v.split("|");route("relationPicker",{type,id})}else if(a==="linkRecord"){const [kind,type,id]=v.split("|"),r=data.get(state.type,state.id),other=data.get(type,id);if(!r||!other||!confirm(data.title(other)+" を関連付けますか？"))return;const z=await data.link(r,other,kind);render();notice.textContent=z.ok?"関連を登録しました":({CAT_MISMATCH:"対象猫が一致しません",HOSPITAL_MISMATCH:"病院が一致しません",EXAMINATION_TYPE_MISMATCH:"検査種類が一致しません",DATE_MISMATCH:"利用日と検査日が一致しません",UNLINK_FIRST:"既存の関連を先に解除してください"})[z.code]||z.code}else if(a==="unlinkRecord"){const r=data.get(state.type,state.id),link=r&&data.relations(r).find(x=>x.id===v);if(!link||!confirm("関連だけを解除しますか？ 記録は削除しません。"))return;const z=await data.unlink(link);render();notice.textContent=z.ok?"関連を解除しました":z.code}else if(a==="historyPage"&&connected){await loadHistoryPage(v)}else if(a==="openHistory"){const [type,id]=v.split("|");remoteHistory=null;route("recordHistory",{type,id});if(connected&&data.state().historyMode==="paged"&&state.route==="recordHistory")await loadHistoryPage()}else if(a==="openTagMerge")route("tagMerge",{type:"tag",id:v});else if(a==="removeFolder"){const r=data.get("folder",v);if(!r)return;const impact=data.folderImpact(v);if(impact.blocked){notice.textContent="ごみ箱内にこのフォルダのメモがあるため整理できません。";return}if(!confirm("直下のメモ "+impact.notes+" 件を未分類へ、子フォルダ "+impact.children+" 件を親階層へ移動します。メモ本文は削除しません。続けますか？"))return;const z=await data.removeFolder(r);if(z.ok)route("folders");notice.textContent=z.ok?"フォルダを整理しました":z.code}else if(state.route==="trash"&&["trashPurgeOne","trashPurgeSelected"].includes(a)){await purgeTrashSelection(a==="trashPurgeOne"?v:null)}else if(state.route==="trash"&&["trashSelectAll","trashSelectNone","trashSelectFirst50","trashRestoreSelected"].includes(a)){if(a==="trashRestoreSelected")await restoreTrashSelection();else{for(const [i,e] of trashSelection().entries())e.checked=a==="trashSelectAll"||a==="trashSelectFirst50"&&i<50;updateTrashSelection()}}else if(a==="trashRecord"||a==="restoreTrash"){await changeTrashRecord(v,a==="restoreTrash")}else if(a==="addBenefit"){document.getElementById("benefit-rows").insertAdjacentHTML("beforeend",benefitRow());dirty=true}else if(a==="edit"){const [type,id]=v.split("|");route("edit",{type,id})}else if(a==="catroute"){const [r,id]=v.split("|");route(r,{filter:[id]})}else if(a==="filter")changeState({filter:!v?[]:state.filter.includes(v)?state.filter.filter(x=>x!==v):[...state.filter,v]});else if(a==="duplicateNote"){const r=data.get("note",v);if(r&&confirm("このメモを複製しますか？")){const z=await data.duplicateNote(r);if(z.ok)route("detail",{type:"note",id:z.item.id});notice.textContent=z.ok?"メモを複製しました":z.code}}else if(a==="moveFavorite"){const [direction,type,id]=v.split("|"),r=data.get(type,id);if(r){const z=await data.moveFavorite(r,Number(direction));render();notice.textContent=z.ok?"順序を変更しました":z.code}}else if(a==="medicineFormat"){setMedicineFormat(v)}else if(a==="medicineSort"&&["name","created","recent"].includes(v))changeState({medicineSort:v});else if(a==="listSort"){const [type,mode]=v.split("|");if(["medicine","cat","hospital","folder","tag","template","examinationType","appointmentPurpose","concern"].includes(type)&&["name","recent","created"].includes(mode))changeState({listSort:{...state.listSort,[type]:mode}})}else if(a==="attachmentKind"){if(["all","image","pdf","video","other","unknown"].includes(v))changeState({attachmentKind:v})}else if(a==="attachmentSort"){if(["size","newest"].includes(v))changeState({attachmentSort:v})}else if(a==="recordPage"){const page=Number(v);if(Number.isSafeInteger(page)&&page>=0){changeState({recordPage:page});(document.querySelector?.("main")?.scrollTo?document.querySelector("main").scrollTo(0,0):window.scrollTo(0,0))}}else if(a==="clearGlobalFilters")changeState({searchFilters:{}});else if(a==="reuseSearch"){await data.rememberSearch(v);changeState({q:v})}else if(a==="loadSearch"){const x=settings().savedSearches.find(x=>x.id===v);if(x)changeState({q:x.keywords,filter:x.catIds,searchFilters:x.filters})}else if(a==="removeSearch"){if(confirm("保存した検索条件を削除しますか？")){await data.removeSearch(v);render()}}else if(a==="noteSort"&&["name","recent","created"].includes(v))changeState({noteSort:v});else if(a==="moveRecord"){const [direction,type,id]=v.split("|"),z=await data.moveRecord(data.get(type,id),Number(direction));render();notice.textContent=z.ok?"順序を変更しました":z.code}else if(a==="removeTemplate"){const r=data.get("template",v);if(r&&confirm("この定型文を削除しますか？ 挿入済みの記録は残ります。")){const z=await data.removeTemplate(r);if(z.ok)route("templates");notice.textContent=z.ok?"定型文を削除しました":z.code}}else if(a==="removeTag"){const r=data.get("tag",v),impact=data.tagImpact(v);if(r&&confirm("タグを削除します。"+impact.records+"件の記録の本文は残ります。続けますか？")){const z=await data.removeTag(r);if(z.ok)route("tags");notice.textContent=z.ok?"タグを削除しました":z.code==="DEPENDENCY_EXISTS"?"ごみ箱に使用中のタグを含む記録があります。":z.code}}else if(a==="clearTags")changeState({tags:[]});else if(a==="tagMode")changeState({tagMode:v});else if(a==="folder")changeState({folder:v});else if(a==="tag")changeState({tags:state.tags.includes(v)?state.tags.filter(x=>x!==v):[...state.tags,v]});else if(a==="concernMode")changeState({concernMode:v});else if(a==="appointmentMode")changeState({appointmentMode:v});else if(a==="format"){const z=await recordFormat(routeTypes[state.route],v);if(z.ok)render();else notice.textContent="表示形式を保存できませんでした。"}else if(a==="solensiaFilter"){changeState({recordFilters:{...state.recordFilters,solensiaOnly:!state.recordFilters?.solensiaOnly}})}else if(a==="examFilter"){changeState({recordFilters:{...state.recordFilters,examOnly:!state.recordFilters?.examOnly}})}else if(a==="clearMedicalFilters")changeState({recordFilters:{}});else if(a==="favorite"||a==="pin"){const [t,id]=v.split("|");const result=await data.mark(data.get(t,id),a);render();notice.textContent=result.ok?"設定を更新しました":result.code}else if(a==="month"){const [y,m]=state.month.split("-").map(Number);changeState({month:new Date(Date.UTC(y,m-1+Number(v),1)).toISOString().slice(0,7),day:""})}else if(a==="day")changeState({day:state.day===v?"":v});else if(a==="calendarMode")changeState({calendarMode:v,day:""});else if(a==="calendarSpan"&&[1,3,6,12].includes(Number(v)))changeState({calendarSpan:Number(v)});else if(a==="calendarRange")changeState({calendarRange:v});else if(a==="calendarKind"){const k=state.calendarKinds||[];changeState({calendarKinds:!v?[]:k.includes(v)?k.filter(x=>x!==v):[...k,v]})}else if(a==="unread")changeState({unread:v==="1"});else if(a==="openIcs"){const [type,id]=v.split("|");route("ics",{type,id})}else if(a==="previewNotifications"){const z=await data.notificationPreview();render();notice.textContent=z.ok?"予定通知を "+z.data.count+" 件追加（両利用者合計）":z.code}else if(a==="resetNavigation"){if(confirm("ホームの項目・ショートカット・下部メニューだけを初期値に戻しますか？")){const z=await data.updateSettings({homeSections:defaultHomeSections(),homeShortcuts:defaultHomeShortcuts(),bottomNav:["home","concerns","add","calendar","menu"]});if(z.ok){dirty=false;render();notice.textContent="ホーム・下部メニューを初期化しました"}else notice.textContent=z.code}}else if(a==="resetAppearance"){if(confirm("表示設定のみ初期値に戻しますか？ 記録やお気に入りは変更しません。")){const z=await data.updateSettings({appearance:defaultAppearance()});if(z.ok){dirty=false;render();notice.textContent="表示設定を初期化しました"}else notice.textContent=z.code}}else if(a==="resetNotifications"){if(confirm("予定等の通知設定だけを初期値に戻しますか？未保存の変更は破棄されます。")){const z=await data.notifications.reset(data.actor);if(z.ok){dirty=false;render()}else notice.textContent="初期化できません（"+z.code+"）。"}}else if(a==="readAll"){await data.notifications.markAll(data.actor);render()}else if(a==="notification"){await openNotification(v)}}));
document.addEventListener("toggle",e=>{if(e.target.matches?.("[data-menu-category]")&&e.target.isConnected){const key=e.target.dataset.menuCategory;if(e.target.open)collapsedMenu.delete(key);else collapsedMenu.add(key)}if(e.target.matches?.(".visit-cat")&&e.target.open)fitMemos(e.target)},true);
document.addEventListener("paste",handleRichPaste);
document.addEventListener("focusin",e=>{const h=historyState(e.target.closest?.("[data-rich]"));if(h)h.group=null});
document.addEventListener("input",e=>{recordHistoryEdit(e.target.closest?.("[data-rich]"),e.target);if(e.target.matches?.(".plain-memo"))fitMemo(e.target);if(e.target.closest("#edit-form,#settings-form,#user-profile-form,#notification-form,#push-form,#ics-form,#record-tags-form,#tag-merge-form,#cat-appearance-form,#profile-settings-form"))dirty=true;});
document.addEventListener("change",e=>{if(e.target.matches?.("[data-local-media]")){void addLocalFiles(e.target);return}if(e.target.matches?.("[data-replace-media]")){void replaceLocalFile(e.target);return}if(e.target.matches?.("[data-avatar-source]")){avatarSelection(e.target);return}recordHistoryEdit(e.target.closest?.("[data-rich]"),e.target);if(state.route==="settings"){const f=e.target.closest?.("#settings-form");if(f)previewAppearance(f)}if(state.route==="trash"&&e.target.name==="trashSelection"){updateTrashSelection();return}if(connected&&e.target.hasAttribute?.("data-restore-select")){const id=e.target.value;if(e.target.checked)restoreSelected.add(id);else restoreSelected.delete(id);restorePreview=null;render();return}const form=e.target.closest("#edit-form");if(form&&e.target.name==="cats"&&e.target.checked){const panel=e.target.closest?.(".visit-cat");if(panel){panel.open=true;fitMemos(panel)}}if(form&&e.target.hasAttribute?.("data-regular")&&e.target.checked){for(const el of form.querySelectorAll("[data-regular]"))if(el!==e.target&&el.name===e.target.name)el.checked=false}if(form&&e.target.name==="hospital")syncDoctorControls(form,true);else if(form&&e.target.name==="doctorKind")syncDoctorControls(form);if(e.target.closest("#edit-form,#settings-form,#user-profile-form,#notification-form,#push-form,#ics-form,#record-tags-form,#tag-merge-form,#cat-appearance-form,#profile-settings-form"))dirty=true;});
document.addEventListener("submit",uiEvent(async e=>{e.preventDefault();if(connected&&data.state().phase!=="ready"){connectionNotice();return}const f=e.target;if(f.id==="medical-filter-form"){const x=new FormData(f),p={from:String(x.get("from")||""),to:String(x.get("to")||""),hospitalId:String(x.get("hospital")||""),examTypeId:String(x.get("examtype")||""),...(state.route==="visits"&&state.recordFilters?.solensiaOnly?{solensiaOnly:true}:{}),...(state.route==="visits"&&state.recordFilters?.examOnly?{examOnly:true}:{})};if(p.from&&p.to&&p.from>p.to){$("medical-filter-error").textContent="終了日は開始日以降にしてください。";return}changeState({recordFilters:p});return}if(f.id==="record-tags-form"){const x=new FormData(f),r=data.get(state.type,state.id),z=await data.setRecordTags(r,x.getAll("tags"),Number(x.get("revision")));if(z.ok){dirty=false;back();notice.textContent="タグを保存しました"}else $("record-tags-error").textContent=z.code==="STALE_REVISION"?"別の編集が反映されています。開き直してください。":"タグを保存できませんでした。";return}if(f.id==="global-filter-form"){const x=new FormData(f),p={hospitalId:String(x.get("hospital")||""),from:String(x.get("from")||""),to:String(x.get("to")||""),type:String(x.get("type")||""),tagIds:x.getAll("tags")};if(p.from&&p.to&&p.from>p.to){$("global-filter-error").textContent="終了日は開始日以降にしてください。";return}changeState({searchFilters:p});return}if(f.id==="save-search-form"){const z=await data.saveSearch(String(new FormData(f).get("name")||""),state.q,state.filter,searchFilters());render();notice.textContent=z.ok?"検索条件を保存しました":"検索条件を保存できませんでした。";return}if(f.id==="search-form"){const q=String(new FormData(f).get("query")??"").slice(0,1000);if(state.route==="search")await data.rememberSearch(q);changeState({q});return}if(f.id==="edit-form"){try{await saveForm(f)}catch(err){$("form-error").textContent=err.message}return}if(f.id==="profile-settings-form"){const x=new FormData(f),z=await data.updateSettings({profileSections:settings().profileSections.map(s=>({...s,visible:x.getAll("profileSection").includes(s.key),rank:Number(x.get("profile-"+s.key))}))});if(z.ok){dirty=false;back();notice.textContent="プロフィール表示設定を保存しました"}else $("profile-settings-error").textContent="表示順が重複しています。";return}if(f.id==="cat-appearance-form"){const x=new FormData(f),r=data.get("cat",state.id),z=await data.catAppearance(r,{color:x.get("color"),photoShape:x.get("shape"),rank:Number(x.get("rank"))});if(z.ok){dirty=false;render();notice.textContent="表示設定を保存しました"}else $("cat-appearance-error").textContent=z.code;return}if(f.id==="tag-merge-form"){const from=data.get("tag",state.id),to=data.get("tag",String(new FormData(f).get("target")));if(!from||!to||!confirm("タグを統合しますか？"))return;const z=await data.mergeTags(from,to);if(z.ok){dirty=false;route("detail",{type:"tag",id:to.id});notice.textContent="タグを統合しました"}else $("tag-merge-error").textContent=z.code;return}if(f.id==="ics-form"){try{exportIcs(f)}catch{$("ics-error").textContent="ICS出力に失敗しました"}return}if(f.id==="notification-form"){await saveUnifiedNotifications(f);return}if(f.id==="user-profile-form"){await saveUserProfile(f);return}if(f.id==="settings-form"){const x=new FormData(f),p=settingsFormPatch(x,settings()),error=$("settings-error");if(p.error){error.textContent=p.error;return}if(!Object.keys(p.patch).length){dirty=false;error.textContent="";notice.textContent="設定に変更はありません。";return}const r=await data.updateSettings(p.patch);if(r.ok&&!r.refreshRequired){dirty=false;render();notice.textContent="個人設定を更新しました"}else if(connected&&data.state().phase!=="ready"){connectionNotice();if(error)error.textContent=settingsSaveError(r.refreshRequired?"REFRESH_REQUIRED":r.code)}else if(error)error.textContent=settingsSaveError(r.code)}}));
$("media-dialog")?.addEventListener("close",e=>{e.target.innerHTML="";if(connected&&!uiBusy&&data.state().phase==="ready")startPreviewScan()});
const initialRoute=resumeRoute();if(initialRoute!=="home"){state=freshState(initialRoute);remember()}
render();
