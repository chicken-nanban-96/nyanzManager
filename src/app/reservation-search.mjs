import {modes,petNames,makeFlow,nextPet,requestFor,matchesResponse,launched,confirmed,unsuccessful,cancellationNeeded,finishSingle,restoreFlow,completionData,calendarFile} from "./reservation-flow.mjs";
// Loaded only on the existing hospital booking page. No credentials are accepted
// or stored by this module; only weekday/month preferences live in localStorage.
const weekdayNames=["日","月","火","水","木","金","土"];
const labelHospital={gyotoku:"行徳",shinkamagaya:"新鎌ヶ谷"};
const bookingUrls={gyotoku:"https://www.wizoo.co.jp/yoyaku/index.cgi",shinkamagaya:"https://www.wizoo.co.jp/yoyaku_shinkamagaya/index.cgi"};
const button=(text,click,cls)=>{const b=document.createElement("button");b.type="button";b.textContent=text;if(cls)b.className=cls;b.addEventListener("click",click);return b};
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const isoMonth=(y,m)=>y+"-"+String(m).padStart(2,"0");
export function mountReservationSearch(root,{search,openWeek,actor,cats=[]}){
 root.classList.add("reservation-search");
 const key="nyanz-reservation-preference-v1-"+actor;
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||"{}")||{}}catch{}
 const now=new Date(),next=new Date(now.getFullYear(),now.getMonth()+1,1);
 let year=next.getFullYear(),month=next.getMonth()+1,hospital=Object.hasOwn(labelHospital,saved.hospital)?saved.hospital:"gyotoku",days=new Set(Array.isArray(saved.days)?saved.days.filter(x=>Number.isInteger(x)&&x>=0&&x<=6):[0,6]),exceptions=new Map(),mode="ng",busy=false,result=null,chosen=null,opening=false,prepared=null,prepareError="",prepareTimer=null;
 const master=cats.map(c=>{const n=String(c.name||"").normalize("NFKC").trim();return {id:c.id,name:c.name,dead:!!c.death?.value,pet:["みゃー","ミャー"].includes(n)?"myaa":n==="こし"?"koshi":null}});const available=master.filter(c=>!c.dead&&c.pet&&master.filter(x=>!x.dead&&x.pet===c.pet).length===1);
 const flowKey="nyanz-reservation-flow-v1-"+actor;let flow=makeFlow("both",crypto.randomUUID()),postDone={line:false,calendar:false};try{const savedFlow=JSON.parse(sessionStorage.getItem(flowKey)||"null");const restored=restoreFlow(JSON.stringify(savedFlow?.flow));if(restored){flow=restored;postDone={line:savedFlow.postDone?.line===true,calendar:savedFlow.postDone?.calendar===true};const last=flow.pending||flow.confirmed[0];if(last){hospital=last.hospital;year=Number(last.date.slice(0,4));month=Number(last.date.slice(5,7));chosen={date:last.date,times:[last.time]}}}}catch{}
 const selectionForMode=m=>available.filter(c=>m==="both"||c.pet===m).map(c=>c.id);
 let checkedCats=new Set(selectionForMode(flow.mode));
 function modeForCats(){const selected=available.filter(c=>checkedCats.has(c.id));return selected.length===2?"both":selected.length===1?selected[0].pet:null}
 if(flow.phase==="select"&&modeForCats())flow=makeFlow(modeForCats(),flow.id);
 function saveFlow(){try{sessionStorage.setItem(flowKey,JSON.stringify({flow,postDone}))}catch{}}
 const locked=()=>busy||opening||flow.phase!=="select";
 function resetFlow(){flow=makeFlow(flow.mode,crypto.randomUUID());checkedCats=new Set(selectionForMode(flow.mode));postDone={line:false,calendar:false};chosen=null;result=null;clearPrepared();saveFlow();draw()}
 function persist(){try{localStorage.setItem(key,JSON.stringify({hospital,days:[...days]}))}catch{}}
 function count(){return new Date(year,month,0).getDate()}
 function eligible(d){const e=exceptions.get(d);return e!=="ng"&&(e==="ok"||days.has(new Date(year,month-1,d).getDay()))}
 function controls(label,options,value,onClick){const wrap=element("div",null,"reservation-options");wrap.setAttribute("aria-label",label);for(const [v,t] of options){const b=button(t,()=>{if(!locked())onClick(v)});b.setAttribute("aria-pressed",String(value(v)));b.disabled=locked();wrap.append(b)}return wrap}
 function clearPrepared(){prepared=null;prepareError="";clearTimeout(prepareTimer);prepareTimer=null}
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
   if(locked()||!n||!modeForCats())return;busy=true;result=null;chosen=null;clearPrepared();draw();
   const input={hospital,year,month,days:[...days],ng:[...exceptions].filter(x=>x[1]==="ng").map(x=>x[0]),ok:[...exceptions].filter(x=>x[1]==="ok").map(x=>x[0])};
   try{result=await search(input)}catch{result={ok:false,code:"OUTCOME_UNKNOWN"}}finally{busy=false;draw()}
  },"primary wide");run.disabled=locked()||!n||!modeForCats();
  const target=element("fieldset");target.append(element("legend","予約する猫"));const checks=element("div",null,"cat-checks");
  for(const c of master){const l=element("label",null,"check"),input=document.createElement("input");input.type="checkbox";input.name="reservation-cat";input.value=c.id;input.checked=checkedCats.has(c.id);input.disabled=locked()||!available.some(x=>x.id===c.id);input.addEventListener("change",()=>{if(locked())return;input.checked?checkedCats.add(c.id):checkedCats.delete(c.id);const mode=modeForCats();clearPrepared();if(mode){flow=makeFlow(mode,crypto.randomUUID());saveFlow();if(chosen){void prepare();return}}draw()});l.append(input,document.createTextNode(c.name));checks.append(l)}
  target.append(checks);if(master.some(c=>!available.some(x=>x.id===c.id)))target.append(element("small","亡くなった猫・病院側の対応が未確認の猫は選択できません。","muted"));if(!modeForCats())target.append(element("p","予約する猫を1匹以上選んでください。","muted"));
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
  for(const [date,times] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const options=[...new Set(times)].sort().map(t=>[t]);if(!options.length)continue;const block=element("div",null,"reservation-result-day"),d=Number(date.slice(-2)),list=element("div",null,"reservation-slots");block.append(element("strong",month+"/"+d+"("+weekdayNames[new Date(year,month-1,d).getDay()]+")"));for(const ts of options){const b=button(ts.join("・"),()=>{if(locked()||!modeForCats())return;chosen={date,times:ts};clearPrepared();if(typeof openWeek==="function")void prepare();else draw();root.querySelector(".reservation-chosen")?.scrollIntoView({block:"nearest"})});b.setAttribute("aria-pressed",String(chosen?.date===date&&chosen.times.join()===ts.join()));b.disabled=opening||!modeForCats();list.append(b)}block.append(list);out.append(block)}
  if(chosen)drawWorkflow(out);
  out.append(element("p","表示時点の空き枠です。予約は病院の公式サイトで確定してください。","muted"));root.append(out);
 }
 function launchOfficial(url){const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noreferrer noopener";link.referrerPolicy="no-referrer";document.body.append(link);link.click();link.remove()}
 const describe=x=>labelHospital[x.hospital]+" "+x.date+" "+x.time+"　"+petNames[x.pet];
 function drawWorkflow(parent){
  const panel=element("div",null,"reservation-chosen reservation-workflow");panel.setAttribute("aria-live","polite");parent.append(panel);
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
   const d=completionData(flow);panel.append(element("h2","必要な予約が完了"),element("p",d.message),element("p","iPhoneカレンダー： "+d.start.slice(0,10)+" "+d.start.slice(11,16)+"（早い方の時刻・60分）","muted"));
   const msg=button("LINE用の連絡文をコピー",async()=>{try{await navigator.clipboard.writeText(d.message);msg.textContent="コピーしました"}catch{msg.textContent="コピーできませんでした"}});
   const line=element("a","LINEで共有（宛先を選択）","external-link");line.href="https://line.me/R/share?text="+encodeURIComponent(d.message);line.target="_blank";line.rel="noopener noreferrer";line.referrerPolicy="no-referrer";
   const calendar=button("カレンダー用ファイルを出力",async()=>{const file=new File([calendarFile(flow)],"nyanz-reservation.ics",{type:"text/calendar"});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e?.name==="AbortError")return}}const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)});
   const mark=(key,label)=>{const l=element("label",null,"reservation-post-check"),input=document.createElement("input");input.type="checkbox";input.checked=postDone[key];input.addEventListener("change",()=>{postDone[key]=input.checked;saveFlow();draw()});l.append(input,element("span",label));return l};
   panel.append(msg,line,mark("line","LINE送信済み"),calendar,mark("calendar","iPhoneカレンダー登録済み"));
   let storedName="";try{storedName=localStorage.getItem("nyanz-reservation-shortcut-v1-"+actor)||""}catch{}
   const shortcutDetails=element("details");shortcutDetails.append(element("summary","予約後処理のショートカット連携"));const label=element("label","ショートカット名"),name=document.createElement("input");name.type="text";name.value=storedName;name.placeholder="既存の連携用ショートカット名";name.maxLength=100;label.append(name);
   const shortcut=button("LINE・カレンダー連携を実行",()=>{const n=name.value.trim();if(!n)return;try{localStorage.setItem("nyanz-reservation-shortcut-v1-"+actor,n)}catch{}const a=document.createElement("a");a.href="shortcuts://run-shortcut?name="+encodeURIComponent(n)+"&input=text&text="+encodeURIComponent(JSON.stringify(d));document.body.append(a);a.click();a.remove()});shortcut.disabled=!storedName.trim();name.addEventListener("input",()=>{shortcut.disabled=!name.value.trim()});
   shortcutDetails.append(element("p","専用ショートカットを設定した場合のみ利用できます。固定LINE宛先とカレンダー追加はショートカット側で処理し、実行結果は手動で確認してください。","muted"),label,shortcut);panel.append(shortcutDetails);
   const next=button("予約処理を終了",resetFlow,"primary wide");next.disabled=!postDone.line||!postDone.calendar;panel.append(next);return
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
 }
 draw();
}
