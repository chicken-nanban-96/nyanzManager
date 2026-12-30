// Booking workflow records only the user's explicit confirmations.
// It never claims a hospital reservation from a navigation or a search result.
export const modes={both:"2匹（みゃー → こし）",myaa:"みゃーのみ",koshi:"こしのみ"};
export const petNames={myaa:"みゃー",koshi:"こし"};
const labels={gyotoku:"行徳",shinkamagaya:"新鎌ヶ谷"};
const publicBookingUrls={gyotoku:"https://www.wizoo.co.jp/yoyaku/",shinkamagaya:"https://www.wizoo.co.jp/yoyaku_shinkamagaya/"};
export function hospitalBookingKey(name){const n=String(name||"").normalize("NFKC").replace(/\s/g,"");return n.includes("ALL動物病院")?(n.includes("新鎌ヶ谷")?"shinkamagaya":n.includes("行徳")?"gyotoku":null):null}
export function publicReservationLink(hospital,url){const key=hospitalBookingKey(hospital);if(key)return publicBookingUrls[key];try{const u=new URL(url);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:""}catch{return ""}}
export function completionTitle(hospital,appointments){return "猫病院（"+hospital+"："+[...new Set(appointments.map(r=>r.pet))].join(" / ")+"）"}
export function bookingMessage({hospital,appointments,reservationUrl,remarks=""}){
 const rs=appointments.slice().sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time)),first=rs[0],names=[...new Set(rs.map(r=>r.pet))];
 const lines=[hospital+" の予約が完了しました。","","病院："+hospital,"ねこ："+names.join(" / ")];
 if(rs.every(r=>r.date===first.date&&r.time===first.time))lines.push("日時："+first.date.replaceAll("-","/")+" "+first.time);
 else for(const r of rs)lines.push("日時："+r.date.replaceAll("-","/")+" "+r.time+"（"+r.pet+"）");
 lines.push("","備考：",String(remarks||""));
 if(reservationUrl)lines.push("","予約："+reservationUrl);
 return lines.join("\n");
}
export function withRemarks(d,remarks){return {...d,remarks:String(remarks||""),message:bookingMessage({...d,remarks})}}

const dateOk=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const timeOk=s=>typeof s==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
export function nextHalfHour(t){if(!timeOk(t))return null;const [h,m]=t.split(":").map(Number),n=h*60+m+30;return n<1440?String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0"):null}
export function makeFlow(mode="both",id=""){if(!Object.hasOwn(modes,mode))throw Error("MODE");return {mode,id,confirmed:[],pending:null,phase:"select",forceNext:false}}
export function nextPet(f){return f.mode==="both"?(f.confirmed.length?"koshi":"myaa"):f.mode}
export function validSelection(x){return !!x&&Object.hasOwn(labels,x.hospital)&&Object.hasOwn(petNames,x.pet)&&dateOk(x.date)&&timeOk(x.time)}
export function requestFor(f,selection){
 if(f.phase==="second"){
  const a=f.confirmed[0],time=f.forceNext?nextHalfHour(a.time):a.time;if(!time)return null;
  return {hospital:a.hospital,date:a.date,time,pet:"koshi",...(f.forceNext?{}:{adjacent:true})}
 }
 return f.phase==="select"&&selection?{...selection,pet:nextPet(f)}:null
}
export function matchesResponse(req,x){return validSelection(x)&&x.hospital===req.hospital&&x.date===req.date&&x.pet===req.pet&&(x.time===req.time||req.adjacent===true&&x.time===nextHalfHour(req.time))}
export function launched(f,x){if(!["select","second"].includes(f.phase)||!matchesResponse(requestFor(f,x)||{},x))throw Error("FLOW");return {...f,pending:{hospital:x.hospital,date:x.date,time:x.time,pet:x.pet},phase:"pending"}}
export function confirmed(f){
 if(f.phase!=="pending"||!validSelection(f.pending))throw Error("FLOW");
 const list=[...f.confirmed,f.pending];return {...f,confirmed:list,pending:null,phase:f.mode==="both"&&list.length===1?"second":"done",forceNext:false}
}
export function unsuccessful(f){
 if(f.phase!=="pending")throw Error("FLOW");
 if(!f.confirmed.length)return {...f,pending:null,phase:"select",forceNext:false};
 const first=f.confirmed[0],same=f.pending.time===first.time;
 return {...f,pending:null,phase:same&&nextHalfHour(first.time)?"second":"cancel",forceNext:true}
}
export function cancellationNeeded(f){if(f.confirmed.length!==1||f.mode!=="both")throw Error("FLOW");return {...f,pending:null,phase:"cancel"}}
export function finishSingle(f){if(f.phase!=="cancel"||f.confirmed.length!==1)throw Error("FLOW");return {...f,mode:"myaa",phase:"done",forceNext:false}}
export function restoreFlow(raw){
 try{const f=JSON.parse(raw);if(!f||!Object.hasOwn(modes,f.mode)||typeof f.id!=="string"||!Array.isArray(f.confirmed)||f.confirmed.length>2||!f.confirmed.every(validSelection)||f.pending!==null&&!validSelection(f.pending)||!["select","pending","second","cancel","done"].includes(f.phase)||typeof f.forceNext!=="boolean")return null;
  const expected=f.mode==="both"?["myaa","koshi"]:[f.mode],list=[...f.confirmed,...(f.pending?[f.pending]:[])];
  if(list.some((x,i)=>x.pet!==expected[i]||i>0&&(x.date!==list[0].date||x.hospital!==list[0].hospital||![list[0].time,nextHalfHour(list[0].time)].includes(x.time))))return null;
  if((f.phase==="pending")!==!!f.pending||f.phase==="select"&&list.length!==0||["second","cancel"].includes(f.phase)&&(f.mode!=="both"||f.confirmed.length!==1)||f.phase==="done"&&f.confirmed.length!==expected.length)return null;
  return f;
 }catch{return null}
}
export function completionData(f){
 if(f.phase!=="done"||!f.confirmed.length)throw Error("FLOW");
 const rows=f.confirmed.slice().sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time)),first=rows[0],hospital="ALL動物病院 "+labels[first.hospital];
 const appointments=rows.map(r=>({pet:petNames[r.pet],date:r.date,time:r.time})),reservationUrl=publicReservationLink(hospital),title=completionTitle(hospital,appointments);
 return withRemarks({version:1,id:f.id,hospital,hospitalKey:first.hospital,reservationUrl,title,start:first.date+"T"+first.time+":00+09:00",durationMinutes:0,appointments},"荻野先生／レギュラーチェック")
}
export function calendarFile(f,now=new Date()){return calendarFileForData(completionData(f),now)}
export function calendarFileForData(d,now=new Date()){
 const start=new Date(d.start),end=new Date(start.getTime()+d.durationMinutes*60000);
 const stamp=t=>t.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
 const esc=s=>s.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/[,;]/g,x=>"\\"+x);
 const uid=String(d.id).replace(/[^A-Za-z0-9_-]/g,"").slice(0,80)||"reservation";
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//NyanzManager//Reservation//JA","CALSCALE:GREGORIAN","BEGIN:VEVENT","UID:"+uid+"@nyanzmanager","DTSTAMP:"+stamp(now),"DTSTART:"+stamp(start),...(d.durationMinutes>0?["DTEND:"+stamp(end)]:[]),"SUMMARY:"+esc(d.title),"LOCATION:"+esc(d.hospital),"DESCRIPTION:"+esc(d.message),"END:VEVENT","END:VCALENDAR"];
 // RFC 5545 folding by UTF-8 byte length.
 const fold=s=>{let out="",n=0;for(const c of s){const k=new TextEncoder().encode(c).length;if(n+k>75){out+="\r\n ";n=1}out+=c;n+=k}return out};
 return lines.map(fold).join("\r\n")+"\r\n";
}
