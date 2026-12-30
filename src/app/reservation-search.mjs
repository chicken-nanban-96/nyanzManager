// Loaded only on the existing hospital booking page. No credentials are accepted
// or stored by this module; only weekday/month preferences live in localStorage.
const weekdayNames=["日","月","火","水","木","金","土"];
const labelHospital={gyotoku:"行徳",shinkamagaya:"新鎌ヶ谷"};
const petNames={myaa:"みゃー",koshi:"こし"};
const bookingUrls={gyotoku:"https://www.wizoo.co.jp/yoyaku/index.cgi",shinkamagaya:"https://www.wizoo.co.jp/yoyaku_shinkamagaya/index.cgi"};
const button=(text,click,cls)=>{const b=document.createElement("button");b.type="button";b.textContent=text;if(cls)b.className=cls;b.addEventListener("click",click);return b};
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const isoMonth=(y,m)=>y+"-"+String(m).padStart(2,"0");
export function mountReservationSearch(root,{search,openWeek,actor}){
 root.classList.add("reservation-search");
 const key="nyanz-reservation-preference-v1-"+actor;
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||"{}")||{}}catch{}
 const now=new Date(),next=new Date(now.getFullYear(),now.getMonth()+1,1);
 let year=next.getFullYear(),month=next.getMonth()+1,hospital=Object.hasOwn(labelHospital,saved.hospital)?saved.hospital:"gyotoku",days=new Set(Array.isArray(saved.days)?saved.days.filter(x=>Number.isInteger(x)&&x>=0&&x<=6):[0,6]),exceptions=new Map(),mode="ng",busy=false,result=null,chosen=null,opening=false,prepared=null,prepareError="",prepareTimer=null,pet=null;
 function persist(){try{localStorage.setItem(key,JSON.stringify({hospital,days:[...days]}))}catch{}}
 function count(){return new Date(year,month,0).getDate()}
 function eligible(d){const e=exceptions.get(d);return e!=="ng"&&(e==="ok"||days.has(new Date(year,month-1,d).getDay()))}
 function controls(label,options,value,onClick){const wrap=element("div",null,"reservation-options");wrap.setAttribute("aria-label",label);for(const [v,t] of options){const b=button(t,()=>{if(!busy)onClick(v)});b.setAttribute("aria-pressed",String(value(v)));b.disabled=busy||opening;wrap.append(b)}return wrap}
 function clearPrepared(){prepared=null;prepareError="";clearTimeout(prepareTimer);prepareTimer=null}
 function change(fn){if(busy||opening)return;fn();result=null;chosen=null;clearPrepared();draw()}
 function moveMonth(n){change(()=>{const d=new Date(year,month-1+n,1);year=d.getFullYear();month=d.getMonth()+1;exceptions.clear()})}
 const messages={SLOT_NO_LONGER_AVAILABLE:"選択した時刻は埋まりました。空き枠を検索し直してください。",WEEK_CHECK_FAILED:"希望週の予約表を確認できませんでした。",LOGIN_FAILED:"病院へのログインに失敗しました。",RESERVATION_BUSY:"予約検索が実行中です。"};
 async function prepare(){
  if(opening||!chosen||!pet||typeof openWeek!=="function")return;
  const selection={hospital,date:chosen.date,time:chosen.times[0],pet};
  clearPrepared();opening=true;draw();
  try{
   const z=await openWeek(selection);if(!root.isConnected)return;
   if(!z.ok){prepareError=messages[z.code]||"希望週を準備できませんでした。公式サイトからも予約できます。";return}
   const d=z.data,u=new URL(d.url),base=new URL(bookingUrls[selection.hospital]),keys=["C","P","VD","A","D","S"];
   const names=[...u.searchParams.keys()],action=u.searchParams.get("P"),unique=names.length===new Set(names).size;
   if(d.hospital!==selection.hospital||d.date!==selection.date||d.time!==selection.time||d.pet!==selection.pet||!["week","slot","pet"].includes(d.level)||u.origin!==base.origin||u.pathname!==base.pathname||u.username||u.password||u.hash||!unique||names.some(k=>!(/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(k))||/^PW$/i.test(k))||!u.searchParams.get("S")||!/^\d{6}$/.test(u.searchParams.get("C")))throw Error("INVALID_HANDOFF");
   if(d.level==="week"&&(names.length!==6||!keys.every(k=>u.searchParams.getAll(k).length===1)||action!=="40"))throw Error("INVALID_HANDOFF");
   if(["slot","pet"].includes(d.level)&&(!/^\d{1,3}$/.test(action||"")||["11","40"].includes(action)||u.href.length>1800))throw Error("INVALID_HANDOFF");
   prepared={url:u.href,level:d.level,expires:Date.now()+30000};
   prepareTimer=setTimeout(()=>{prepared=null;prepareTimer=null;if(root.isConnected){prepareError="準備した予約表の有効時間が過ぎました。再準備してください。";draw()}},30000);
  }catch{if(root.isConnected)prepareError="希望週を準備できませんでした。公式サイトからも予約できます。"}
  finally{opening=false;if(root.isConnected)draw()}
 }
 function draw(){
  if(!root.isConnected)return;
  const title=element("h2","予約空き枠検索"),doctor=element("p","荻野先生・レギュラーチェック","muted");
  const hospitalChoices=controls("病院",Object.entries(labelHospital),v=>v===hospital,v=>change(()=>{hospital=v;persist()}));
  const nav=element("div",null,"reservation-month"),back=button("‹",()=>moveMonth(-1)),forward=button("›",()=>moveMonth(1));back.disabled=forward.disabled=busy||opening;back.setAttribute("aria-label","前月");forward.setAttribute("aria-label","翌月");nav.append(back,element("strong",year+"年"+month+"月"),forward);
  const weekdayChoices=controls("希望曜日",weekdayNames.map((n,i)=>[i,n]),v=>days.has(v),v=>change(()=>{days.has(v)?days.delete(v):days.add(v);persist()}));
  const exceptionChoices=controls("個別指定",[["ng","NG日"],["ok","追加OK日"],["clear","解除"]],v=>mode===v,v=>{mode=v;draw()});
  const cal=element("div",null,"reservation-calendar");for(const w of weekdayNames)cal.append(element("small",w));for(let i=0;i<new Date(year,month-1,1).getDay();i++)cal.append(element("span"));
  for(let d=1;d<=count();d++){
   const e=exceptions.get(d),b=button(String(d),()=>change(()=>{if(mode==="clear"||exceptions.get(d)===mode)exceptions.delete(d);else exceptions.set(d,mode)}));b.disabled=busy||opening;b.dataset.dayState=e||(eligible(d)?"normal":"off");b.setAttribute("aria-label",d+"日 "+(e==="ng"?"NG日":e==="ok"?"追加OK日":eligible(d)?"希望曜日":"対象外"));if(e)b.append(element("small",e==="ng"?"NG":"OK"));cal.append(b)
  }
  const n=Array.from({length:count()},(_,i)=>i+1).filter(eligible).length;
  const run=button(busy?"空き枠を検索中…":"空き枠を検索",async()=>{
   if(busy||opening||!n)return;busy=true;result=null;chosen=null;clearPrepared();draw();
   const input={hospital,year,month,days:[...days],ng:[...exceptions].filter(x=>x[1]==="ng").map(x=>x[0]),ok:[...exceptions].filter(x=>x[1]==="ok").map(x=>x[0])};
   try{result=await search(input)}catch{result={ok:false,code:"OUTCOME_UNKNOWN"}}finally{busy=false;draw()}
  },"primary wide");run.disabled=busy||opening||!n;
  root.replaceChildren(title,doctor,hospitalChoices,nav,element("strong","希望曜日"),weekdayChoices,element("strong","個別の日付指定"),exceptionChoices,cal,element("p","検索対象日："+n+"日（緑：希望曜日、青：追加OK、赤：NG）","muted"),run);
  if(busy){root.append(element("p","病院の予約表を確認しています。","muted"));return}
  if(!result)return;
  const out=element("div");out.setAttribute("role","status");
  if(!result.ok){const msg={RESERVATION_DISABLED:"予約検索はまだ利用できません。",CREDENTIALS_NOT_CONFIGURED:"病院のログイン設定が必要です。",LOGIN_FAILED:"病院へのログインを確認できませんでした。",RESERVATION_BUSY:"予約検索が実行中です。",RATE_LIMIT:"短時間の連続検索はできません。",OUTCOME_UNKNOWN:"通信結果を確認できませんでした。",UNAUTHENTICATED:"にゃんまねに再ログインしてください。"}[result.code]||"空き枠を取得できませんでした。";out.append(element("p",msg,"error"));root.append(out);return}
  const r=result.data;if(!r||r.hospital!==hospital||r.year!==year||r.month!==month||!Array.isArray(r.slots)||!Array.isArray(r.failedWeeks)){out.append(element("p","取得結果を確認できませんでした。","error"));root.append(out);return}
  const groups=new Map();for(const s of r.slots){if(!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||!s.date.startsWith(isoMonth(year,month))||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time))continue;if(!groups.has(s.date))groups.set(s.date,[]);groups.get(s.date).push(s.time)}
  const slots=[...groups.values()].flat().length;
  out.append(element("h2",labelHospital[hospital]+"・"+month+"月 "+slots+"件"));
  if(r.complete!==true)out.append(element("p","一部の週を取得できませんでした。未確認の週："+r.failedWeeks.join("、")+"。全件の検索結果ではありません。","error"));
  if(!slots)out.append(element("p",r.complete===true?"条件に合う空き枠はありません。":"確認済みの範囲に空き枠はありません。","muted"));
  for(const [date,times] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const options=[...new Set(times)].sort().map(t=>[t]);if(!options.length)continue;const block=element("div",null,"reservation-result-day"),d=Number(date.slice(-2)),list=element("div",null,"reservation-slots");block.append(element("strong",month+"/"+d+"("+weekdayNames[new Date(year,month-1,d).getDay()]+")"));for(const ts of options){const b=button(ts.join("・"),()=>{if(opening)return;chosen={date,times:ts};clearPrepared();if(pet&&typeof openWeek==="function")void prepare();else draw();root.querySelector(".reservation-chosen")?.scrollIntoView({block:"nearest"})});b.setAttribute("aria-pressed",String(chosen?.date===date&&chosen.times.join()===ts.join()));b.disabled=opening;list.append(b)}block.append(list);out.append(block)}
  if(chosen){const selected=element("div",null,"reservation-chosen");const summary=labelHospital[hospital]+" "+chosen.date+" "+chosen.times.join("・")+" 荻野先生／レギュラーチェック";selected.append(element("strong","選択した空き枠"),element("p",summary));
  const pets=element("fieldset",null,"reservation-pets");pets.append(element("legend","診察する猫（1匹）"));for(const [id,name] of Object.entries(petNames)){const l=element("label",null,"reservation-pet-radio"),input=document.createElement("input");input.type="radio";input.name="reservation-pet";input.value=id;input.checked=pet===id;input.disabled=opening;input.addEventListener("change",()=>{if(opening||!input.checked)return;pet=id;clearPrepared();void prepare()});l.append(input,element("span",name));pets.append(l)}selected.append(pets);const copy=button("日時をコピー",async()=>{try{await navigator.clipboard.writeText(summary);copy.textContent="コピーしました"}catch{copy.textContent="コピーできませんでした"}});const a=element("a","公式予約サイトを開く","external-link");a.href=bookingUrls[hospital];a.target="_blank";a.rel="noopener noreferrer";a.referrerPolicy="no-referrer";const status=element("p",opening?"予約表を確認しています…":prepared?(prepared.level==="pet"?"来院理由画面への準備完了":prepared.level==="slot"?"日時の準備完了（猫は公式サイトで選択）":"準備完了（週間予約表）"):!pet?"猫を1匹選んでください。":prepareError,"muted");status.setAttribute("role","status");
  const direct=button(opening?"希望週を準備中…":prepared?(prepared.level==="pet"?"来院理由の選択画面を開く":prepared.level==="slot"?"選んだ日時で予約画面を開く":"希望週を開く"):!pet?"猫を選んでください":"予約画面を再準備",()=>{
   if(opening||!pet||typeof openWeek!=="function")return;
   if(!prepared||Date.now()>=prepared.expires){void prepare();return}
   // Direct, user-initiated navigation to the actual clinic URL, without a
   // preliminary about:blank tab. Never persist or copy the bearer URL.
   const {url,level}=prepared;clearPrepared();
   const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noreferrer noopener";link.referrerPolicy="no-referrer";document.body.append(link);link.click();link.remove();
   pet=null;prepareError=level==="pet"?"公式サイトで猫・日時を確認して来院理由を選択してください。":level==="slot"?"公式サイトで日時を確認し、猫を選んでください。":"公式サイトで時刻と猫を選んでください。";draw();
  },"primary wide");direct.disabled=opening||!pet||typeof openWeek!=="function";
  selected.append(direct,status,copy,a,element("p","猫の選択まで進める場合は来院理由画面を開きます。対応できない形式では公式の猫選択または週間予約表を開きます。予約確定は公式サイトで行ってください。","muted"));out.append(selected)}
  out.append(element("p","表示時点の空き枠です。予約は病院の公式サイトで確定してください。","muted"));root.append(out);
 }
 draw();
}
