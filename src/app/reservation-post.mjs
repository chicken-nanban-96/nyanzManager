import {calendarFileForData,completionTitle,withRemarks,hospitalBookingKey,publicReservationLink} from "./reservation-flow.mjs";
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const button=(text,fn,cls)=>{const b=element("button",text,cls);b.type="button";b.addEventListener("click",fn);return b};
export function manualCompletionData(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error("NO_APPOINTMENTS");
 const rs=rows.slice().sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time)),first=rs[0];
 if(rs.some(r=>r.date!==first.date||r.hospitalId!==first.hospitalId||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||!Array.isArray(r.cats)||!r.cats.length))throw Error("DIFFERENT_VISIT");
 const appointments=rs.flatMap(r=>r.cats.map(pet=>({pet,date:r.date,time:r.time})));
 const hospital=first.hospital||"病院未設定",reservationUrl=publicReservationLink(hospital,first.reservationUrl),title=completionTitle(hospital,appointments);
 const remarks=[...new Set(rs.map(r=>[r.doctor,r.purpose].filter(Boolean).join("／")).filter(Boolean))].join("\n");
 return withRemarks({version:1,id:"manual-"+rs.map(r=>r.id+"-"+(r.revision??0)).sort().join("-"),hospital,hospitalKey:hospitalBookingKey(hospital),reservationUrl,title,start:first.date+"T"+first.time+":00+09:00",durationMinutes:0,appointments},remarks);
}
export function appendPostActions(panel,{d,actor,postDone,onDone}){
 const notesKey="nyanz-reservation-remarks-v1-"+actor+"-"+d.id;let remarks=d.remarks||"";try{remarks=sessionStorage.getItem(notesKey)??remarks}catch{}d=withRemarks(d,remarks);
 const notesLabel=element("label","備考"),notes=document.createElement("textarea");notes.rows=3;notes.value=remarks;notesLabel.append(notes);const preview=element("pre",d.message);preview.style.whiteSpace="pre-wrap";preview.style.overflowWrap="anywhere";panel.append(notesLabel,preview,element("p","iPhoneカレンダー： "+d.start.slice(0,10)+" "+d.start.slice(11,16)+"（早い方の時刻・開始と終了は同じ）","muted"),element("p",d.title,"muted"));
 const msg=button("LINE用の連絡文をコピー",async()=>{try{await navigator.clipboard.writeText(d.message);msg.textContent="コピーしました"}catch{msg.textContent="コピーできませんでした"}});
 const line=element("a","LINEで共有（宛先を選択）","external-link");line.href="https://line.me/R/share?text="+encodeURIComponent(d.message);line.target="_blank";line.rel="noopener noreferrer";line.referrerPolicy="no-referrer";notes.addEventListener("input",()=>{d=withRemarks(d,notes.value);preview.textContent=d.message;line.href="https://line.me/R/share?text="+encodeURIComponent(d.message);try{sessionStorage.setItem(notesKey,notes.value)}catch{}});
 const calendar=button("カレンダー用ファイルを出力",async()=>{const file=new File([calendarFileForData(d)],"nyanz-reservation.ics",{type:"text/calendar"});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e?.name==="AbortError")return}}const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)});
 const mark=(key,label)=>{const l=element("label",null,"reservation-post-check check"),input=document.createElement("input");input.type="checkbox";input.checked=postDone[key]===true;input.addEventListener("change",()=>onDone(key,input.checked));l.append(input,element("span",label));return l};
 panel.append(msg,line,mark("line","LINE送信済み"),calendar,mark("calendar","iPhoneカレンダー登録済み"));
 const key="nyanz-reservation-shortcut-v1-"+actor;let storedName="にゃんまね予約後処理";try{storedName=localStorage.getItem(key)||storedName}catch{}
 const details=element("details");details.open=true;details.append(element("summary","予約後処理のショートカット連携"));const label=element("label","ショートカット名"),name=document.createElement("input");name.type="text";name.value=storedName;name.placeholder="入力対応済みショートカット名";name.maxLength=100;label.append(name);
 const shortcut=button("LINE・カレンダー連携を実行",()=>{const n=name.value.trim();if(!n)return;try{localStorage.setItem(key,n)}catch{}const a=document.createElement("a");a.href="shortcuts://run-shortcut?name="+encodeURIComponent(n)+"&input=text&text="+encodeURIComponent(JSON.stringify(d));document.body.append(a);a.click();a.remove()});shortcut.disabled=!storedName.trim();name.addEventListener("input",()=>{shortcut.disabled=!name.value.trim()});
 details.append(element("p","既存ショートカットを複製して入力対応したものを指定します。LINEの固定宛先とログイン情報はiPhone側だけで管理します。病院名・猫別日時・備考・予約リンク・予定名を渡します。LINEを送るかはショートカットで選択し、実行結果を確認してから済みのチェックを付けてください。","muted"),label,shortcut);panel.append(details)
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
