import {petNames,makeFlow,requestFor,matchesResponse,launched,confirmed,unsuccessful,cancellationNeeded,finishSingle,restoreFlow,completionData} from "./reservation-flow.mjs";
import {appendPostActions} from "./reservation-post.mjs";
const registrationTasks=new Map();
// Loaded only on the existing hospital booking page. No credentials are accepted
// or stored by this module; only weekday/month preferences live in localStorage.
const weekdayNames=["日","月","火","水","木","金","土"];
const labelHospital={gyotoku:"行徳",shinkamagaya:"新鎌ヶ谷"};
const bookingUrls={gyotoku:"https://www.wizoo.co.jp/yoyaku/index.cgi",shinkamagaya:"https://www.wizoo.co.jp/yoyaku_shinkamagaya/index.cgi"};
const button=(text,click,cls)=>{const b=document.createElement("button");b.type="button";b.textContent=text;if(cls)b.className=cls;b.addEventListener("click",click);return b};
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const isoMonth=(y,m)=>y+"-"+String(m).padStart(2,"0");
export function mountReservationSearch(root,{search,openWeek,actor,cats=[],registerAppointments,registrationStatus}){
 root.classList.add("reservation-search");
 const key="nyanz-reservation-preference-v1-"+actor;
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||"{}")||{}}catch{}
 const now=new Date(),next=new Date(now.getFullYear(),now.getMonth()+1,1);
 let year=next.getFullYear(),month=next.getMonth()+1,hospital=Object.hasOwn(labelHospital,saved.hospital)?saved.hospital:"gyotoku",days=new Set(Array.isArray(saved.days)?saved.days.filter(x=>Number.isInteger(x)&&x>=0&&x<=6):[0,6]),exceptions=new Map(),mode="ng",busy=false,result=null,chosen=null,opening=false,prepared=null,prepareError="",prepareTimer=null,lastDiagnostic=null;
 const master=cats.map(c=>{const n=String(c.name||"").normalize("NFKC").trim();return {id:c.id,name:c.name,dead:!!c.death?.value,pet:["みゃー","ミャー"].includes(n)?"myaa":n==="こし"?"koshi":null}});const available=master.filter(c=>c.pet&&master.filter(x=>x.pet===c.pet).length===1);
 const flowKey="nyanz-reservation-flow-v1-"+actor;let flow=makeFlow("both",crypto.randomUUID()),postDone={line:false,calendar:false},batchSelected=new Set(),batchStarted=false;try{const savedFlow=JSON.parse(sessionStorage.getItem(flowKey)||"null");const restored=restoreFlow(JSON.stringify(savedFlow?.flow));if(restored){flow=restored;postDone={line:savedFlow.postDone?.line===true,calendar:savedFlow.postDone?.calendar===true};batchSelected=new Set(Array.isArray(savedFlow.batchSelected)?savedFlow.batchSelected.filter(x=>["local","calendar","line"].includes(x)):[]);batchStarted=savedFlow.batchStarted===true;const last=flow.pending||flow.confirmed[0];if(last){hospital=last.hospital;year=Number(last.date.slice(0,4));month=Number(last.date.slice(5,7));chosen={date:last.date,times:[last.time]}}}}catch{}
 const selectionForMode=m=>available.filter(c=>m==="both"||c.pet===m).map(c=>c.id);
 let checkedCats=new Set(selectionForMode(flow.mode));try{const selected=JSON.parse(sessionStorage.getItem(flowKey)||"null")?.checkedCats;if(flow.phase==="select"&&Array.isArray(selected))checkedCats=new Set(master.filter(c=>selected.includes(c.id)).map(c=>c.id))}catch{}
 function modeForCats(){const selected=available.filter(c=>checkedCats.has(c.id));if(selected.length!==checkedCats.size)return null;return selected.length===2?"both":selected.length===1?selected[0].pet:null}
 if(flow.phase==="select"&&modeForCats())flow=makeFlow(modeForCats(),flow.id);
 function saveFlow(){try{sessionStorage.setItem(flowKey,JSON.stringify({flow,postDone,checkedCats:[...checkedCats],batchSelected:[...batchSelected],batchStarted}))}catch{}}
 const locked=()=>busy||opening||flow.phase!=="select";
 function resetFlow(){registrationError="";flow=makeFlow(flow.mode,crypto.randomUUID());checkedCats=new Set(selectionForMode(flow.mode));postDone={line:false,calendar:false};batchSelected.clear();batchStarted=false;chosen=null;result=null;clearPrepared();saveFlow();draw()}
 function persist(){try{localStorage.setItem(key,JSON.stringify({hospital,days:[...days]}))}catch{}}
 function count(){return new Date(year,month,0).getDate()}
 function eligible(d){const e=exceptions.get(d);return e!=="ng"&&(e==="ok"||days.has(new Date(year,month-1,d).getDay()))}
 function controls(label,options,value,onClick){const wrap=element("div",null,"reservation-options");wrap.setAttribute("aria-label",label);for(const [v,t] of options){const b=button(t,()=>{if(!locked())onClick(v)});b.setAttribute("aria-pressed",String(value(v)));b.disabled=locked();wrap.append(b)}return wrap}
 function clearPrepared(){prepared=null;prepareError="";lastDiagnostic=null;clearTimeout(prepareTimer);prepareTimer=null}
 function change(fn){if(locked())return;fn();result=null;chosen=null;clearPrepared();draw()}
 function moveMonth(n){change(()=>{const d=new Date(year,month-1+n,1);year=d.getFullYear();month=d.getMonth()+1;exceptions.clear()})}
 const messages={SLOT_NO_LONGER_AVAILABLE:"選択した時刻は埋まりました。空き枠を検索し直してください。",WEEK_CHECK_FAILED:"希望週の予約表を確認できませんでした。",LOGIN_FAILED:"病院へのログインに失敗しました。",RESERVATION_BUSY:"予約検索が実行中です。"};
 async function prepare(){
  if(opening||typeof openWeek!=="function"||flow.phase==="select"&&!modeForCats())return;
  const selection=requestFor(flow,chosen?{hospital,date:chosen.date,time:chosen.times[0]}:null);if(!selection){if(flow.phase==="second"){flow=cancellationNeeded(flow);saveFlow();draw()}return}
  clearPrepared();opening=true;draw();
  try{
   const z=await openWeek(selection);if(!root.isConnected)return;
   if(!z.ok){if(flow.phase==="second"&&(z.code==="NO_ADJACENT_SLOT"||flow.forceNext&&z.code==="SLOT_NO_LONGER_AVAILABLE")){flow=cancellationNeeded(flow);saveFlow();return}prepareError=messages[z.code]||"予約画面を準備できませんでした。通信失敗時は予約を取り消さず、再確認してください。";return}
   const d=z.data,u=new URL(d.url),base=new URL(bookingUrls[selection.hospital]),keys=["C","P","VD","A","D","S"];
   const names=[...u.searchParams.keys()],action=u.searchParams.get("P"),unique=names.length===new Set(names).size;
   if(!matchesResponse(selection,d)||!["week","slot","pet"].includes(d.level)||u.origin!==base.origin||u.pathname!==base.pathname||u.username||u.password||u.hash||!unique||names.some(k=>!(/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(k))||/^PW$/i.test(k))||!u.searchParams.get("S")||!/^\d{6}$/.test(u.searchParams.get("C")))throw Error("INVALID_HANDOFF");
   if(d.level==="week"&&(names.length!==6||!keys.every(k=>u.searchParams.getAll(k).length===1)||action!=="40"))throw Error("INVALID_HANDOFF");
   if(["slot","pet"].includes(d.level)&&(!/^\d{1,3}$/.test(action||"")||["11","40"].includes(action)||u.href.length>1800))throw Error("INVALID_HANDOFF");
   lastDiagnostic=d.diagnostic||null;
   prepared={url:u.href,level:d.level,selection:{hospital:d.hospital,date:d.date,time:d.time,pet:d.pet},expires:Date.now()+30000};
   prepareTimer=setTimeout(()=>{prepared=null;prepareTimer=null;if(root.isConnected){prepareError="準備した予約表の有効時間が過ぎました。再準備してください。";draw()}},30000);
  }catch{if(root.isConnected)prepareError="希望週を準備できませんでした。公式サイトからも予約できます。"}
  finally{opening=false;if(root.isConnected)draw()}
 }
 function draw(){
  if(!root.isConnected)return;
  const title=element("h2","予約空き枠検索"),doctor=element("p","荻野先生・レギュラーチェック","muted");
  if(flow.phase!=="select"){root.replaceChildren(title,doctor);drawWorkflow(root);return}
  const hospitalChoices=controls("病院",Object.entries(labelHospital),v=>v===hospital,v=>change(()=>{hospital=v;persist()}));
  const nav=element("div",null,"reservation-month"),back=button("‹",()=>moveMonth(-1)),forward=button("›",()=>moveMonth(1));back.disabled=forward.disabled=locked();back.setAttribute("aria-label","前月");forward.setAttribute("aria-label","翌月");nav.append(back,element("strong",year+"年"+month+"月"),forward);
  const weekdayChoices=controls("希望曜日",weekdayNames.map((n,i)=>[i,n]),v=>days.has(v),v=>change(()=>{days.has(v)?days.delete(v):days.add(v);persist()}));
  const exceptionChoices=controls("個別指定",[["ng","NG日"],["ok","追加OK日"],["clear","解除"]],v=>mode===v,v=>{mode=v;draw()});
  const cal=element("div",null,"reservation-calendar");for(const w of weekdayNames)cal.append(element("small",w));for(let i=0;i<new Date(year,month-1,1).getDay();i++)cal.append(element("span"));
  for(let d=1;d<=count();d++){
   const e=exceptions.get(d),b=button(String(d),()=>change(()=>{if(mode==="clear"||exceptions.get(d)===mode)exceptions.delete(d);else exceptions.set(d,mode)}));b.disabled=locked();b.dataset.dayState=e||(eligible(d)?"normal":"off");b.setAttribute("aria-label",d+"日 "+(e==="ng"?"NG日":e==="ok"?"追加OK日":eligible(d)?"希望曜日":"対象外"));if(e)b.append(element("small",e==="ng"?"NG":"OK"));cal.append(b)
  }
  const n=Array.from({length:count()},(_,i)=>i+1).filter(eligible).length;
  const run=button(busy?"空き枠を検索中…":"空き枠を検索",async()=>{
   if(locked()||!n||!checkedCats.size)return;busy=true;result=null;chosen=null;clearPrepared();draw();
   const input={hospital,year,month,days:[...days],ng:[...exceptions].filter(x=>x[1]==="ng").map(x=>x[0]),ok:[...exceptions].filter(x=>x[1]==="ok").map(x=>x[0])};
   try{result=await search(input)}catch{result={ok:false,code:"OUTCOME_UNKNOWN"}}finally{busy=false;draw()}
  },"primary wide");run.disabled=locked()||!n||!checkedCats.size;
  const target=element("fieldset");target.append(element("legend","予約する猫"));const checks=element("div",null,"chips");checks.setAttribute("role","group");checks.setAttribute("aria-label","予約する猫");
  for(const c of master){const b=button(c.name,()=>{if(locked())return;checkedCats.has(c.id)?checkedCats.delete(c.id):checkedCats.add(c.id);const nextMode=modeForCats();clearPrepared();if(nextMode)flow=makeFlow(nextMode,crypto.randomUUID());saveFlow();if(nextMode&&chosen){void prepare();return}draw()});b.dataset.reservationCat=c.id;b.setAttribute("aria-pressed",String(checkedCats.has(c.id)));b.disabled=locked();const marker=element("i",null,"selection-indicator");marker.setAttribute("aria-hidden","true");b.prepend(marker);checks.append(b)}
  target.append(checks);if(!checkedCats.size)target.append(element("p","予約する猫を1匹以上選んでください。","muted"));else if(!modeForCats())target.append(element("p","選択した猫の予約は公式サイトで手動確定し、にゃんまねの通院予定に追加してください。空き枠検索は利用できます。","muted"));
  root.replaceChildren(title,doctor,target,hospitalChoices,nav,element("strong","希望曜日"),weekdayChoices,element("strong","個別の日付指定"),exceptionChoices,cal,element("p","検索対象日："+n+"日（緑：希望曜日、青：追加OK、赤：NG）","muted"),run);
  if(busy){root.append(element("p","病院の予約表を確認しています。","muted"));return}
  if(!result){if(chosen)drawWorkflow(root);return}
  const out=element("div");out.setAttribute("role","status");
  if(!result.ok){const msg={RESERVATION_DISABLED:"予約検索はまだ利用できません。",CREDENTIALS_NOT_CONFIGURED:"病院のログイン設定が必要です。",LOGIN_FAILED:"病院へのログインを確認できませんでした。",RESERVATION_BUSY:"予約検索が実行中です。",RATE_LIMIT:"短時間の連続検索はできません。",OUTCOME_UNKNOWN:"通信結果を確認できませんでした。",UNAUTHENTICATED:"にゃんまねに再ログインしてください。"}[result.code]||"空き枠を取得できませんでした。";out.append(element("p",msg,"error"));root.append(out);return}
  const r=result.data;if(!r||r.hospital!==hospital||r.year!==year||r.month!==month||!Array.isArray(r.slots)||!Array.isArray(r.failedWeeks)){out.append(element("p","取得結果を確認できませんでした。","error"));root.append(out);return}
  const groups=new Map();for(const s of r.slots){if(!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||!s.date.startsWith(isoMonth(year,month))||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time))continue;if(!groups.has(s.date))groups.set(s.date,[]);groups.get(s.date).push(s.time)}
  const slots=[...groups.values()].flat().length;
  out.append(element("h2",labelHospital[hospital]+"・"+month+"月 "+slots+"件"));
  if(r.complete!==true)out.append(element("p","一部の週を取得できませんでした。未確認の週："+r.failedWeeks.join("、")+"。全件の検索結果ではありません。","error"));
  if(!slots)out.append(element("p",r.complete===true?"条件に合う空き枠はありません。":"確認済みの範囲に空き枠はありません。","muted"));
  for(const [date,times] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const options=[...new Set(times)].sort().map(t=>[t]);if(!options.length)continue;const block=element("div",null,"reservation-result-day"),d=Number(date.slice(-2)),list=element("div",null,"reservation-slots");block.append(element("strong",month+"/"+d+"("+weekdayNames[new Date(year,month-1,d).getDay()]+")"));for(const ts of options){const b=button(ts.join("・"),()=>{if(locked()||!checkedCats.size)return;chosen={date,times:ts};clearPrepared();if(modeForCats()&&typeof openWeek==="function")void prepare();else draw();root.querySelector(".reservation-chosen")?.scrollIntoView({block:"nearest"})});b.setAttribute("aria-pressed",String(chosen?.date===date&&chosen.times.join()===ts.join()));b.disabled=opening||!checkedCats.size;list.append(b)}block.append(list);out.append(block)}
  if(chosen)drawWorkflow(out);
  out.append(element("p","表示時点の空き枠です。予約は病院の公式サイトで確定してください。","muted"));root.append(out);
 }
 function launchOfficial(url){const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noreferrer noopener";link.referrerPolicy="no-referrer";document.body.append(link);link.click();link.remove()}
 const describe=x=>labelHospital[x.hospital]+" "+x.date+" "+x.time+"　"+petNames[x.pet];
 let registrationError="",observedTask=null,batchCalendarBusy=false;
 function drawWorkflow(parent){
  const panel=element("div",null,"reservation-chosen reservation-workflow");panel.setAttribute("aria-live","polite");parent.append(panel);
  if(flow.phase==="select"&&checkedCats.size&&!modeForCats()){if(chosen){panel.append(element("strong",chosen.date+" "+chosen.times[0]),element("p","選択中の猫："+master.filter(c=>checkedCats.has(c.id)).map(c=>c.name).join("・")));const link=element("a","公式予約サイトを開く（手動）","external-link");link.href=bookingUrls[hospital];link.target="_blank";link.rel="noopener noreferrer";link.referrerPolicy="no-referrer";panel.append(link,element("p","予約確定後は通院予定から追加してください。","muted"))}return}
  if(flow.mode==="both"){const steps=element("p",flow.confirmed.length?"みゃー：予約確認済み　→　こし："+(flow.confirmed.length===2?"予約確認済み":"予約手続き"):"みゃー → こし の順に予約","muted");panel.append(steps)}
  for(const x of flow.confirmed)panel.append(element("p","予約確認済み： "+describe(x),"reservation-confirmed"));
  const official=element("a","病院の公式予約サイトを開く","external-link");official.href=bookingUrls[hospital];official.target="_blank";official.rel="noopener noreferrer";official.referrerPolicy="no-referrer";
  if(flow.phase==="pending"){
   const x=flow.pending;panel.append(element("strong",describe(x)),element("p","病院サイトで予約が確定したことを確認してから押してください。画面を開いただけでは予約済みになりません。","muted"));
   panel.append(button("この日時で予約できた",()=>{flow=confirmed(flow);clearPrepared();saveFlow();if(flow.phase==="second")void prepare();else draw()},"primary wide"),button("予約できなかった・中断した",()=>{flow=unsuccessful(flow);clearPrepared();saveFlow();if(flow.phase==="second")void prepare();else draw()}),official);
   return
  }
  if(flow.phase==="cancel"){
   panel.append(element("strong","こしの予約を続けられない場合"),element("p","みゃーの予約を病院サイトで取り消してから、最初から探し直してください。取消は自動では行いません。みゃーだけで完了することもできます。","error"),official);
   panel.append(button("みゃーの取消を確認した・探し直す",resetFlow,"primary wide"),button("みゃーのみの予約として完了",()=>{flow=finishSingle(flow);saveFlow();draw()}));
   return
  }
  if(flow.phase==="done"){
   const d=completionData(flow);panel.append(element("h2","必要な予約が完了"));
   const taskKey=actor+"|"+flow.id,status=typeof registrationStatus==="function"?registrationStatus(flow):{ok:false,code:"REGISTRATION_UNAVAILABLE"},task=registrationTasks.get(taskKey),saved=status.ok&&status.total>0&&status.saved===status.total;
   // All three post-booking actions are optional. Only the explicit local
   // registration button writes an appointment; ending never writes or cancels.
   if(task&&observedTask!==task){observedTask=task;void task.then(z=>{if(observedTask!==task)return;observedTask=null;registrationError=z.ok?"":z.code||"OUTCOME_UNKNOWN";if(root.isConnected)draw()})}
   function register(){
    if(saved||batchCalendarBusy||registrationTasks.has(taskKey))return;
    if(typeof registerAppointments!=="function"){registrationError="REGISTRATION_UNAVAILABLE";draw();return}
    registrationError="";const snapshot=flow;
    const promise=Promise.resolve().then(()=>registerAppointments(snapshot)).catch(()=>({ok:false,code:"OUTCOME_UNKNOWN"}));
    registrationTasks.set(taskKey,promise);void promise.then(()=>{if(registrationTasks.get(taskKey)===promise)registrationTasks.delete(taskKey)});draw()
   }
   const errors={EXISTING_APPOINTMENTS:"同じ日・病院・猫の通院予定が既にあります。重複登録を避けるため新規保存は行いません。既存の通院予定をご確認ください。",HOSPITAL_MASTER_REQUIRED:"病院マスタを確認してください。",CAT_MASTER_REQUIRED:"猫マスタを確認してください。",REFRESH_REQUIRED:"保存結果を確認するため画面を更新してください。",OUTCOME_UNKNOWN:"保存結果が未確認です。最新の通院予定を確認してから再試行してください。",REGISTRATION_UNAVAILABLE:"通院予定の保存機能が利用できません。"};
   if(status.ok)panel.append(element("p","登録済み "+status.saved+" / "+status.total+" 件","muted"));if(registrationError||!status.ok)panel.append(element("p",errors[registrationError||status.code]||"通院予定を保存できませんでした。再試行できます。","error"));
   const save=button(task?"にゃんまねに登録中…":saved?"にゃんまねに登録済み":"にゃんまねに通院予定を登録",register,"wide");save.disabled=saved||!!task||batchCalendarBusy||typeof registerAppointments!=="function";
   // Selection is per reservation, never an implicit opt-in. Only external
   // launches require another user gesture; completing one is not inferred.
   const batch=element("fieldset");batch.append(element("legend","まとめて実行する処理"));
   const options=[["local","にゃんまねに通院予定を登録",saved],["calendar","iPhoneカレンダーに登録",postDone.calendar],["line","LINE送信",postDone.line]];
   const remaining=()=>options.filter(([k,l,done])=>!done&&batchSelected.has(k)).map(([k])=>k);
   const batchButton=button("選択した処理を実行",()=>{
    if(task||batchCalendarBusy||batchButton.disabled)return;
    const k=remaining()[0];if(!k)return;
    batchStarted=true;saveFlow();
    if(k==="local"){register();return}
    if(k==="calendar"){
     batchCalendarBusy=true;batchButton.disabled=true;save.disabled=true;next.disabled=true;const id=flow.id;
     for(const input of batch.querySelectorAll("input"))input.disabled=true;
     void actions.openCalendar(()=>{if(!root.isConnected||flow.id!==id)throw Error("BOOKING_CLOSED");batchSelected.delete(k);saveFlow()}).then(ok=>{batchCalendarBusy=false;if(!root.isConnected||flow.id!==id)return;if(ok){draw();return}save.disabled=saved||!!task||typeof registerAppointments!=="function";next.disabled=!!task;for(const input of batch.querySelectorAll("input"))input.disabled=!!task||!!options.find(x=>x[0]===input.dataset.batchAction)?.[2];refreshBatch()});
     return
    }
    batchSelected.delete(k);saveFlow();actions.openLine();if(root.isConnected)draw();
   },"primary wide");
   function refreshBatch(){const rest=remaining();batchButton.disabled=!!task||batchCalendarBusy||!rest.length;batchButton.textContent=task?"にゃんまねに登録中…":batchStarted&&rest.length?"次の処理："+options.find(x=>x[0]===rest[0])[1]:"選択した処理を実行"}
   for(const [k,label,done] of options){
    const row=element("label",null,"check"),input=document.createElement("input");input.type="checkbox";input.dataset.batchAction=k;input.checked=!done&&batchSelected.has(k);input.disabled=!!task||batchCalendarBusy||!!done;
    input.addEventListener("change",()=>{if(input.checked)batchSelected.add(k);else batchSelected.delete(k);if(!remaining().length)batchStarted=false;saveFlow();refreshBatch()});
    row.append(input,element("span",label+(done?"（済み）":"")));batch.append(row)
   }
   refreshBatch();batch.append(batchButton,element("p","外部画面は順番に開きます。登録・送信後に戻り、残りがあれば「次の処理」を押してください。","muted"));panel.append(batch,save);
   const actions=appendPostActions(panel,{d,actor,postDone,onDone:(key,value)=>{postDone[key]=value;if(value)batchSelected.delete(key);saveFlow();draw()}});
   const next=button("予約処理を終了",resetFlow,"primary wide");next.disabled=!!task||batchCalendarBusy;panel.append(element("p","にゃんまね・iPhoneカレンダー・LINEへの登録はすべて任意です。終了しても病院側の予約は取り消されません。","muted"),next);return
  }
  const candidate=prepared?.selection||requestFor(flow,chosen?{hospital,date:chosen.date,time:chosen.times[0]}:null);
  if(!candidate||flow.phase==="select"&&!modeForCats())return;
  panel.append(element("strong",flow.phase==="second"?"こしの予約":"選択した空き枠"),element("p",describe(candidate)));
  if(flow.phase==="second"&&!opening)panel.append(button("みゃーの予約を取り消して探し直す",()=>{if(confirm("病院サイトでみゃーの予約を取り消す手順へ移ります。よろしいですか？")){flow=cancellationNeeded(flow);clearPrepared();saveFlow();draw()}}));
  if(flow.phase==="second")panel.append(element("p",flow.forceNext?"次の30分枠を確認します。":"みゃーの予約確定後の空きを確認し、同じ時刻を優先します。","muted"));
  const status=element("p",opening?"予約表を確認しています…":prepared?(prepared.level==="pet"?"来院理由画面への準備完了":prepared.level==="slot"?"日時の準備完了（猫は公式サイトで選択）":"準備完了（週間予約表）"):prepareError,"muted");status.setAttribute("role","status");
  const direct=button(opening?"予約画面を準備中…":prepared?(prepared.level==="pet"?"来院理由の選択画面を開く":prepared.level==="slot"?"選んだ日時で予約画面を開く":"希望週を開く"):"予約画面を準備する",()=>{
   if(opening)return;if(!prepared||Date.now()>=prepared.expires){void prepare();return}
   const {url,selection}=prepared;flow=launched(flow,selection);clearPrepared();saveFlow();launchOfficial(url);draw()
  },"primary wide");direct.disabled=opening||typeof openWeek!=="function";panel.append(direct,status,official,element("p","予約確定・取消は病院サイトで行ってください。","muted"));
  if(lastDiagnostic&&lastDiagnostic.petPage!=="verified"){
   const diag=lastDiagnostic,shape=diag.shape;
   const lines=["○："+(diag.circle==="verified"?"認識成功":"未認識"),"猫選択："+({verified:"認識成功",unrecognized:"未認識",request_failed:"画面取得失敗",not_reached:"未到達",not_checked:"未確認"}[diag.petPage]||"未確認")];
   if(diag.circleDetail){const x=diag.circleDetail;lines.push("予約表／時刻行／○／リンク："+[x.headers,x.rows,x.circles,x.anchors].join(" / "), "リンク判定："+x.route+"／項目："+x.fields,"日付・時刻一致："+[x.dateMatches,x.timeMatches].map(v=>v?"○":"×").join(" "));}
   if(shape){lines.push("ペット画面："+(shape.petPage?"あり":"なし")+"／来院理由："+(shape.reasonPage?"あり":"なし"),"予約項目・担当医・日時："+[shape.menuLabel,shape.doctorLabel,shape.dateLabel].map(v=>v?"○":"×").join(" "), "レギュラーチェック・荻野先生："+[shape.menuMatches,shape.doctorMatches].map(v=>v?"○":"×").join(" "),"希望日時の照合："+(shape.slotMatches?"○":"×"));
    for(const x of (Array.isArray(shape.controls)?shape.controls:[]).slice(0,6))lines.push((x.pet==="myaa"?"みゃー":"こし")+"："+x.tag+" href="+!!x.href+" onclick="+!!x.onclick+" P="+(x.action||"-")+" "+(x.keys||[]).join(",")+" "+x.handler+" "+(x.type||""));
   }
   const info=element("pre",lines.join("\n"));info.style.whiteSpace="pre-wrap";info.style.overflowWrap="anywhere";panel.append(element("strong","予約画面の診断結果"),info);
  }
 }
 draw();
}
