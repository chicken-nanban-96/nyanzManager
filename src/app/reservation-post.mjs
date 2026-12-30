import {calendarFileForData,bookingMessage,hospitalBookingKey,publicReservationLink} from "./reservation-flow.mjs";
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const button=(text,fn,cls)=>{const b=element("button",text,cls);b.type="button";b.addEventListener("click",fn);return b};
export function manualCompletionData(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error("NO_APPOINTMENTS");
 const rs=rows.slice().sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time)),first=rs[0];
 if(rs.some(r=>r.date!==first.date||r.hospitalId!==first.hospitalId||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||!Array.isArray(r.cats)||!r.cats.length))throw Error("DIFFERENT_VISIT");
 const appointments=rs.flatMap(r=>r.cats.map(pet=>({pet,date:r.date,time:r.time})));
 const names=[...new Set(appointments.map(a=>a.pet))],hospital=first.hospital||"病院未設定";
 const reservationUrl=publicReservationLink(hospital,first.reservationUrl),message=bookingMessage({hospital,appointments,reservationUrl});
 return {version:1,id:"manual-"+rs.map(r=>r.id+"-"+(r.revision??0)).sort().join("-"),hospital,hospitalKey:hospitalBookingKey(hospital),reservationUrl,title:names.join("・")+" 通院",start:first.date+"T"+first.time+":00+09:00",durationMinutes:60,message,appointments};
}
export function appendPostActions(panel,{d,actor,postDone,onDone}){
 panel.append(element("p",d.message),element("p","iPhoneカレンダー： "+d.start.slice(0,10)+" "+d.start.slice(11,16)+"（早い方の時刻・"+d.durationMinutes+"分）","muted"));
 const msg=button("LINE用の連絡文をコピー",async()=>{try{await navigator.clipboard.writeText(d.message);msg.textContent="コピーしました"}catch{msg.textContent="コピーできませんでした"}});
 const line=element("a","LINEで共有（宛先を選択）","external-link");line.href="https://line.me/R/share?text="+encodeURIComponent(d.message);line.target="_blank";line.rel="noopener noreferrer";line.referrerPolicy="no-referrer";
 const calendar=button("カレンダー用ファイルを出力",async()=>{const file=new File([calendarFileForData(d)],"nyanz-reservation.ics",{type:"text/calendar"});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e?.name==="AbortError")return}}const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)});
 const mark=(key,label)=>{const l=element("label",null,"reservation-post-check check"),input=document.createElement("input");input.type="checkbox";input.checked=postDone[key]===true;input.addEventListener("change",()=>onDone(key,input.checked));l.append(input,element("span",label));return l};
 panel.append(msg,line,mark("line","LINE送信済み"),calendar,mark("calendar","iPhoneカレンダー登録済み"));
 const key="nyanz-reservation-shortcut-v1-"+actor;let storedName="";try{storedName=localStorage.getItem(key)||""}catch{}
 const details=element("details");details.append(element("summary","予約後処理のショートカット連携"));const label=element("label","ショートカット名"),name=document.createElement("input");name.type="text";name.value=storedName;name.placeholder="既存の連携用ショートカット名";name.maxLength=100;label.append(name);
 const shortcut=button("LINE・カレンダー連携を実行",()=>{const n=name.value.trim();if(!n)return;try{localStorage.setItem(key,n)}catch{}const a=document.createElement("a");a.href="shortcuts://run-shortcut?name="+encodeURIComponent(n)+"&input=text&text="+encodeURIComponent(JSON.stringify(d));document.body.append(a);a.click();a.remove()});shortcut.disabled=!storedName.trim();name.addEventListener("input",()=>{shortcut.disabled=!name.value.trim()});
 details.append(element("p","既存のiPhoneショートカットで宛先・病院別の定型文や認証情報を管理してください。病院名・猫別日時・予約リンクを渡します。実行結果を確認してから済みのチェックを付けてください。","muted"),label,shortcut);panel.append(details)
}
export function mountManualPost(root,{rows,selectedId,actor}){
 root.classList.add("reservation-workflow","reservation-search");
 const current=rows.find(r=>r.id===selectedId);if(!current){root.textContent="予約情報を確認できませんでした。";return}
 const choices=rows.filter(r=>r.date===current.date&&r.hospitalId===current.hospitalId&&r.cats.length).sort((a,b)=>a.time.localeCompare(b.time));
 let selected=new Set([selectedId]);
 function draw(){
  if(!root.isConnected)return;root.replaceChildren();
  const title=element("p","手動で登録した通院予定も、同じ予約後処理を利用できます。");root.append(title);
  if(choices.length>1){const field=element("fieldset");field.append(element("legend","まとめて連絡・登録する予約"));for(const r of choices){const l=element("label",null,"check"),input=document.createElement("input");input.type="checkbox";input.checked=selected.has(r.id);input.disabled=r.id===selectedId;input.addEventListener("change",()=>{input.checked?selected.add(r.id):selected.delete(r.id);draw()});l.append(input,element("span",r.time+"　"+r.cats.join("・")));field.append(l)}root.append(field)}
  let d;try{d=manualCompletionData(choices.filter(r=>selected.has(r.id)))}catch{root.append(element("p","選択した予約情報を確認できません。","error"));return}
  const k="nyanz-manual-post-v1-"+actor+"-"+d.id;let postDone={line:false,calendar:false};try{const p=JSON.parse(sessionStorage.getItem(k)||"null");if(p)postDone={line:p.line===true,calendar:p.calendar===true}}catch{}
  appendPostActions(root,{d,actor,postDone,onDone:(key,value)=>{postDone[key]=value;try{sessionStorage.setItem(k,JSON.stringify(postDone))}catch{}}});
 }
 draw();
}
