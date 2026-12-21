import {D} from "./domain.js";
import {mock} from "./mock-api.js";
import {checks} from "./checks.js";
function app(D,makeMock,checks){
 const $=id=>document.getElementById(id),root=$("app"),nav=$("nav"),notice=$("status"),api=makeMock(D);
 const E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const S={route:"home",id:"",filter:[],q:"",format:"full",data:null,back:[],draft:null,dirty:false,busy:false,error:"",year:2026,month:12,day:null,faves:new Set(),tests:[],log:[]};
 const cat=id=>S.data.cats.find(c=>c.id===id),names=ids=>ids.map(id=>cat(id)?.name??"不明").join("・"),kg=w=>w===null?"未入力":String(w/1000)+" kg",date=d=>d.replaceAll("-","/");
 const btn=(label,act,id="",cl="")=>`<button type="button" class="btn ${cl}" data-act="${E(act)}" data-id="${E(id)}">${E(label)}</button>`;
 const pending=label=>btn(label,"pending",label,"ghost");
 const head=(t,s="")=>`<div class="heading">${S.back.length?btn("‹ 戻る","back","","ghost"):""}<h1>${E(t)}</h1>${s?`<p>${E(s)}</p>`:""}</div>`;
 const section=(t,b,a="")=>`<section class="card"><div class="sectionhead"><h2>${E(t)}</h2>${a}</div>${b}</section>`;
 const empty=t=>`<p class="empty">${E(t)}</p>`;
 const stripes=ids=>`<span class="stripes" aria-hidden="true">${ids.map(id=>`<i style="--cat:${E(cat(id)?.color??"#777")}"></i>`).join("")}</span>`;
 const avatar=(c,big=false)=>`<span class="avatar ${big?"big":""}" style="--cat:${E(c.color)}">${E(c.icon)}</span>`;
 const row=(t,s,act,id,ids=[])=>`<button class="item" data-act="${E(act)}" data-id="${E(id)}">${stripes(ids)}<span><strong>${E(t)}</strong><small>${E(s)}</small></span><b>›</b></button>`;
 const chips=()=>`<div class="chips"><button data-act="all" aria-pressed="${!S.filter.length}" class="${!S.filter.length?"selected":""}">すべて</button>${S.data.cats.map(c=>`<button data-act="filter" data-id="${E(c.id)}" aria-pressed="${S.filter.includes(c.id)}" class="${S.filter.includes(c.id)?"selected":""}">${E(c.icon+" "+c.name)}</button>`).join("")}</div>`;
 const visitCard=v=>`<article class="card">${row(date(v.date)+"　"+v.hospitalNameSnapshot,names(D.ids(v)),"visit",v.id,D.ids(v))}${S.format==="full"?v.cats.map(c=>`<div class="body"><strong>${E(cat(c.catId).name+"　"+kg(c.weightGrams))}</strong><p>${E(c.body)}</p></div>`).join("")+(v.commonBody?`<p class="body muted">${E(v.commonBody)}</p>`:""):S.format==="card"?`<p>${E(v.cats[0]?.body)}</p>`:""}</article>`;
 const routes={
 home:()=>head("ホーム","今日も、みんなの記録をひとつに。")+`<div class="cats">${S.data.cats.map(c=>`<button class="catcard" data-act="profile" data-id="${E(c.id)}" aria-label="${E(c.name)}のプロフィール">${avatar(c)}<strong>${E(c.name)}</strong><small>プロフィール ›</small></button>`).join("")}</div>`+section("次の通院予定",S.data.appointments.map(a=>row(date(a.date)+" "+a.time+"　"+a.title,names(a.catIds),"pending","通院予約詳細",a.catIds)).join(""))+section("気になること",S.data.concerns.map(q=>row(q.title,names(q.catIds)+" · "+q.status,"concern",q.id,q.catIds)).join(""),btn("一覧 ›","go","concerns","ghost"))+`<button class="booking" data-act="go" data-id="hospital">病院の予約先を開く <span>›</span></button>`+section("ショートカット",`<div class="shortcuts">${btn("診察記録","go","visits")}${["検査記録","自由メモ","健康診断・会員","お薬"].map(pending).join("")}${btn("通院予定","go","calendar")}</div>`),
 profile:()=>{const c=cat(S.id),v=D.sorted(S.data.visits,[c.id]),w=D.latest(S.data.visits,c.id),a=S.data.appointments.filter(x=>x.catIds.includes(c.id));return head("プロフィール")+`<section class="card profile">${avatar(c,true)}<h2>${E(c.name)}</h2><p>${E(c.description)}</p>${c.life==="deceased"?'<p class="muted">大切な過去の記録を保管しています</p>':""}<div class="stats">${w?`<div><small>最新の診察時体重</small><strong>${E(kg(w.weightGrams))}</strong><small>${E(date(w.date))}</small></div>`:""}${v.length?`<div><small>前回の通院</small><strong>${E(date(v[0].date))}</strong></div>`:""}</div></section>`+(c.life!=="deceased"&&a.length?section("次の通院予定",a.map(x=>row(x.title,x.date+" "+x.time,"pending","通院予約詳細",x.catIds)).join("")):"")+section("記録を見る",`<div class="shortcuts">${btn("診察記録","catvisits",c.id)}${btn("気になること","catconcerns",c.id)}${pending("検査記録")}${pending("関連資料")}</div>`)+section("最近の診察",v.map(visitCard).join("")||empty("記録なし"))},
 visits:()=>head("診察記録")+chips()+searchbox()+`<div class="chips">${[["full","全文"],["list","一覧"],["card","カード"]].map(([k,l])=>`<button data-act="format" data-id="${k}" aria-pressed="${S.format===k}" class="${S.format===k?"selected":""}">${l}</button>`).join("")}${btn("＋ 新規","new")}</div>`+results(),
 search:()=>head("検索","この版では診察記録だけ検索できます。")+chips()+searchbox()+results(),
 visit:()=>{const v=S.data.visits.find(x=>x.id===S.id);return head("診察記録の詳細")+section(date(v.date),`<p>${E(v.hospitalNameSnapshot+" "+v.doctor)}</p>${v.cats.map(c=>`<div class="body"><h3>${E(cat(c.catId).name+"　"+kg(c.weightGrams))}</h3><p>${E(c.body)}</p></div>`).join("")}<div class="body"><h3>共通メモ</h3><p>${E(v.commonBody)}</p></div><p class="muted">模擬revision ${v.revision} · 添付・履歴は後続工程</p>`,btn(S.faves.has(v.id)?"★":"☆","favorite",v.id,"ghost")+btn("編集","edit",v.id))},
 edit:()=>{const d=S.draft;return head(d.id?"診察記録を編集":"診察記録を追加","架空データ専用。実際の診察記録は入力しないでください。")+`<form id="form" class="card"><label>診察日<input type="date" name="date" value="${E(d.date)}" required></label><label>病院名<input name="hospital" value="${E(d.hospitalNameSnapshot)}" required></label><label>担当医（任意）<input name="doctor" value="${E(d.doctor)}"></label><h3>対象猫</h3>${S.data.cats.map(c=>{const x=d.cats.find(x=>x.catId===c.id);return `<div class="editcat"><label class="check"><input type="checkbox" name="c-${E(c.id)}" ${x?"checked":""}>${E(c.name)}</label><label>体重（kg・任意）<input name="w-${E(c.id)}" inputmode="decimal" value="${x?.weightGrams==null?"":E(x.weightGrams/1000)}"></label><label>猫別メモ<textarea name="b-${E(c.id)}" rows="3">${E(x?.body)}</textarea></label></div>`}).join("")}<label>共通メモ<textarea name="common" rows="4">${E(d.commonBody)}</textarea></label><p id="form-error" class="error" role="alert"></p><button class="btn primary" type="submit">デモに保存</button><p class="muted">ページ内メモリのみ。再起動すると初期サンプルに戻ります。</p></form>`},
 concerns:()=>head("気になること")+chips()+section("未終了",S.data.concerns.filter(q=>D.matches(q.catIds,S.filter)).map(q=>row(q.title,names(q.catIds)+" · "+q.status,"concern",q.id,q.catIds)).join("")||empty("該当する記録なし")),
 concern:()=>{const q=S.data.concerns.find(x=>x.id===S.id);return head("気になること")+section(q.title,`<p class="muted">${E(names(q.catIds)+" · "+q.status)}</p><p>${E(q.body)}</p>${pending("経過を追記")}`)},
 calendar:()=>{const key=d=>`${S.year}-${String(S.month).padStart(2,"0")}-${String(d).padStart(2,"0")}`,ev=[...S.data.appointments.map(a=>({...a,label:a.time+" "+a.title})),...S.data.visits.map(v=>({id:v.id,date:v.date,catIds:D.ids(v),label:"診察",visit:true}))].filter(e=>D.matches(e.catIds,S.filter));return head("カレンダー")+chips()+section(S.year+"年"+S.month+"月",`<div class="cal">${["日","月","火","水","木","金","土"].map(x=>`<div class="weekday">${x}</div>`).join("")}${D.grid(S.year,S.month).map(d=>d===null?"<span></span>":`<button class="day ${S.day===d?"selected":""}" data-act="day" data-id="${d}" aria-pressed="${S.day===d}"><strong>${d}</strong>${ev.filter(e=>e.date===key(d)).map(e=>`<small>${stripes(e.catIds)}${E(e.label)}</small>`).join("")}</button>`).join("")}</div>`,btn("‹","month","-1","ghost")+btn("›","month","1","ghost"))+section(S.day?`${S.month}月${S.day}日の予定`:"今月の予定",ev.filter(e=>S.day?e.date===key(S.day):e.date.startsWith(key(1).slice(0,7))).map(e=>row(e.label,e.date+" · "+names(e.catIds),e.visit?"visit":"pending",e.visit?e.id:"通院予約詳細",e.catIds)).join("")||empty("予定なし"))},
 add:()=>head("追加")+section("記録を追加",`<div class="shortcuts">${btn("診察記録","new")}${["検査記録","気になること","通院予約","自由メモ","自由予定","健康診断"].map(pending).join("")}</div>`),
 menu:()=>head("メニュー")+section("記録・管理",`<div class="shortcuts">${btn("診察記録","go","visits")}${btn("気になること","go","concerns")}${btn("カレンダー","go","calendar")}${["検査記録","自由メモ","健康診断・会員","お薬","病院"].map(pending).join("")}</div>`)+section("設定・保全",`<div class="shortcuts">${["画面設定","ホーム設定","下部メニュー設定","アカウント","ごみ箱","バックアップ","既存メモ移行","容量"].map(pending).join("")}</div>`)+section("開発用",`<p>MOCK専用。Googleへの認証・通信・保存はしません。</p><div class="shortcuts">${btn("デモの再取得","reload")}${btn("通信エラーを試す","fail")}${btn("基本試験","checks")}${btn("試験結果をコピー","copy")}</div>${S.tests.length?`<p>${S.tests.filter(t=>t.ok).length}/${S.tests.length} 合格</p>${S.tests.map(t=>`<p class="muted">${t.ok?"○":"×"} ${E(t.name)}</p>`).join("")}`:""}`),
 favorites:()=>head("お気に入り")+S.data.visits.filter(v=>S.faves.has(v.id)).map(visitCard).join("")+(S.faves.size?"":empty("診察詳細の☆から追加できます")),
 notifications:()=>head("通知")+empty("通知は後続工程で実装します。"),
 hospital:()=>head("病院の予約先")+section("サンプル動物病院",`<p>架空の病院のため外部サイトには接続しません。</p>${pending("通院予約を登録")}`),
 pending:()=>head(S.id||"準備中")+empty("この機能は後続工程で実装します。今回の試験範囲外です。")
 };
 const searchbox=()=>`<div class="tools"><input id="query" value="${E(S.q)}" placeholder="キーワード" aria-label="検索キーワード">${btn("検索","search")}</div>`;
 const results=()=>{const r=D.search(S.data,S.q,S.filter);return `<p class="muted">${r.length}件</p>${r.map(visitCard).join("")||empty("該当する記録なし")}`};
 const tabs=[["home","⌂","ホーム"],["concerns","♡","気になること"],["add","＋","追加"],["calendar","▦","カレンダー"],["menu","☰","メニュー"]];
 function render(){nav.innerHTML=tabs.map(([k,i,l])=>`<button data-act="go" data-id="${k}" class="${D.navKey(S.route)===k?"active":""}" ${D.navKey(S.route)===k?'aria-current="page"':""}><span aria-hidden="true">${i}</span><small>${l}</small></button>`).join("");nav.hidden=S.route==="edit";root.innerHTML=S.data?(routes[S.route]||routes.home)():head("読み込み")+empty(S.error||"取得中…")+(S.error?btn("再試行","reload"):"");notice.textContent=S.error||"試験版 · 架空データのみ";notice.classList.toggle("error",!!S.error)}
 const snapshot=()=>({route:S.route,id:S.id,filter:[...S.filter],q:S.q});
 const leave=()=>!S.busy&&(!S.dirty||confirm("未保存のデモ入力を破棄して移動しますか？"));
 function go(route,id="",filter=[],draft=null){if(!leave())return;S.back.push(snapshot());Object.assign(S,{route,id,filter,q:"",draft,dirty:false,error:""});if(route==="calendar"){const d=new Date();S.year=d.getFullYear();S.month=d.getMonth()+1;S.day=null}render();scrollTo(0,0);S.log.push("画面 "+route)}
 function newDraft(){return {id:null,revision:0,date:"2026-12-21",hospitalId:"demo-hospital",hospitalNameSnapshot:"サンプル動物病院",doctor:"",cats:S.filter.map(catId=>({catId,weightGrams:null,body:"",attachments:[]})),commonBody:""}}
 async function load(){if(S.busy)return;S.busy=true;notice.textContent="模擬通信中…";try{S.data=await api.read();S.error="";S.log.push("模擬取得 OK")}catch(e){S.error=e.message+"。再取得できます。";S.log.push("模擬取得 NG")}finally{S.busy=false;render()}}
 async function action(a,id){if(S.busy)return;switch(a){
 case "go":if(id!==S.route)go(id);break;
 case "profile":case "visit":case "concern":case "pending":go(a,id);break;
 case "catvisits":go("visits","",[id]);break;
 case "catconcerns":go("concerns","",[id]);break;
 case "back":if(S.back.length&&leave()){Object.assign(S,S.back.pop(),{dirty:false,error:""});render();scrollTo(0,0)}break;
 case "all":S.filter=[];render();break;
 case "filter":S.filter=D.toggle(S.filter,id);render();S.log.push("フィルター "+S.filter.join(","));break;
 case "format":S.format=id;render();break;
 case "search":S.q=$("query").value;render();break;
 case "new":go("edit","",[],newDraft());break;
 case "edit":go("edit",id,[],D.clone(S.data.visits.find(v=>v.id===id)));break;
 case "favorite":S.faves.has(id)?S.faves.delete(id):S.faves.add(id);render();break;
 case "month":{const d=new Date(Date.UTC(S.year,S.month-1+Number(id),1));S.year=d.getUTCFullYear();S.month=d.getUTCMonth()+1;S.day=null;render()}break;
 case "day":S.day=Number(id);render();break;
 case "reload":await load();break;
 case "fail":api.fail();await load();break;
 case "checks":S.tests=await checks(D,makeMock);render();break;
 case "copy":{const t=["P01 0.1.0 MOCK ONLY","PWA "+(matchMedia("(display-mode: standalone)").matches||navigator.standalone?"ホーム画面版":"ブラウザ版"),...S.tests.map(x=>(x.ok?"○ ":"× ")+x.name),...S.log].join("\n");try{await navigator.clipboard.writeText(t);notice.textContent="コピーしました"}catch{const f=document.createElement("textarea");f.value=t;root.append(f);f.select();notice.textContent="結果欄からコピーしてください"}}break;
 }}
 document.addEventListener("click",e=>{const b=e.target.closest("button[data-act]");if(b)action(b.dataset.act,b.dataset.id??"").catch(err=>{notice.textContent=err.message;S.log.push("UIエラー")})});
 root.addEventListener("input",e=>{if(e.target.closest("#form"))S.dirty=true});
 root.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.id==="query"){e.preventDefault();action("search","")}});
 root.addEventListener("submit",async e=>{if(e.target.id!=="form")return;e.preventDefault();if(S.busy)return;const f=new FormData(e.target),error=$("form-error"),b=e.target.querySelector('[type="submit"]');try{const d={...S.draft,date:String(f.get("date")),hospitalNameSnapshot:String(f.get("hospital")).trim(),doctor:String(f.get("doctor")),commonBody:String(f.get("common")),cats:S.data.cats.filter(c=>f.has("c-"+c.id)).map(c=>({catId:c.id,weightGrams:D.weight(f.get("w-"+c.id)),body:String(f.get("b-"+c.id)),attachments:[]}))};D.validate(d);S.busy=true;b.disabled=true;const r=await api.save(d);if(!r.ok)throw Error("模擬競合：入力は保持されています");S.data=await api.read();Object.assign(S,{busy:false,dirty:false,route:"visit",id:r.item.id,draft:null});S.log.push("模擬保存・再取得 OK");render();scrollTo(0,0)}catch(err){S.busy=false;b.disabled=false;error.textContent=err.message}});
 if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js",{scope:"./"}).then(()=>S.log.push("SW登録 OK")).catch(()=>S.log.push("SW登録 要確認"));
 load();
}
app(D,mock,checks);
