function notificationChecks(make,ics,kinds){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const A="fixture-admin",B="fixture-member",now="2026-12-21T00:00:00Z",enc=s=>Uint8Array.from(unescape(encodeURIComponent(s)),c=>c.charCodeAt(0));
 const setup=()=>{let n=0;return make({uuid:()=>"id-"+ ++n,now:()=>now})};
 const ev=(kind="appointment",eventId="event",occursAt=now,sourceActor=null)=>({eventId,kind,occursAt,target:{type:"appointment",id:"a"},sourceActor});
 const cfg=(s,actor,kind,value,operationId="cfg")=>s.configure(actor,{operationId,revision:s.getSettings(actor).data.revision,kind,value});
 test("通知10種類",()=>Object.keys(setup().getSettings(A).data.kinds).length===10&&kinds.length===10);
 test("初期ON/OFF・Push未確定",()=>{const s=setup().getSettings(A).data.kinds;return s.appointment.appEnabled&&!s.concern.appEnabled&&!s.appointment.pushEnabled});
 test("本人設定のみ変更",()=>{const s=setup();cfg(s,A,"concern",{appEnabled:true,pushEnabled:false,leadMinutes:0});return s.getSettings(A).data.kinds.concern.appEnabled&&!s.getSettings(B).data.kinds.concern.appEnabled});
 test("予定の時刻前は通知しない",()=>{const s=setup();return s.run([ev("appointment","later","2026-12-22T00:00:00Z")]).data.created===0});
 test("本人別の事前通知",()=>{const s=setup();cfg(s,A,"appointment",{appEnabled:true,pushEnabled:false,leadMinutes:60});return s.run([ev("appointment","later","2026-12-21T01:00:00Z")]).data.created===1&&s.unread(A)===1&&s.unread(B)===0});
 test("再実行で重複生成しない",()=>{const s=setup();s.run([ev()]);return s.run([ev()]).data.created===0&&s.unread(A)===1});
 test("自分の更新通知を除く",()=>{const s=setup();return s.run([ev("other_update","edit",now,A)]).data.created===1&&s.unread(A)===0&&s.unread(B)===1});
 test("既読は個人別",()=>{const s=setup();s.run([ev()]);s.markRead(A,s.list(A).data[0].id);return s.unread(A)===0&&s.unread(B)===1});
 test("他人の通知を既読にできない",()=>{const s=setup();s.run([ev()]);return s.markRead(B,s.list(A).data[0].id).code==="NOT_FOUND"});
 test("一括既読は本人のみ",()=>{const s=setup();s.run([ev(),ev("backup_failure","job")]);s.markAll(A);return s.unread(A)===0&&s.unread(B)===2});
 test("アプリOFFとPush設定を独立",()=>{const s=setup();cfg(s,A,"appointment",{appEnabled:false,pushEnabled:true,leadMinutes:0});s.run([ev()]);return s.list(A).data.length===0&&s.snapshot().rows.find(x=>x.userId===A).delivery.pushState==="not_implemented"});
 test("設定競合拒否",()=>{const s=setup();cfg(s,A,"concern",{appEnabled:true,pushEnabled:false,leadMinutes:0});return s.configure(A,{operationId:"other",revision:1,kind:"concern",value:{appEnabled:false,pushEnabled:false,leadMinutes:0}}).code==="STALE_REVISION"});
 test("未登録利用者拒否",()=>!setup().list("other").ok);
 test("ICS東京時刻をUTC変換",()=>ics({id:"a",date:"2026-12-21",time:"14:05",title:"架空予約",description:""},{stamp:now,encode:enc}).includes("DTSTART:20261221T050500Z"));
 test("ICS終日",()=>ics({id:"a",date:"2026-12-21",time:null,title:"架空予定",description:""},{stamp:now,encode:enc}).includes("DTSTART;VALUE=DATE:20261221"));
 test("ICS改行・区切りの注入防止",()=>{const s=ics({id:"a",date:"2026-12-21",time:null,title:"A;B,C\nBEGIN:VEVENT",description:"x\\y"},{stamp:now,encode:enc});return s.includes("SUMMARY:A\\;B\\,C\\nBEGIN:VEVENT")&&s.split("\r\n").filter(x=>x==="BEGIN:VEVENT").length===1});
 test("ICS日本語75バイト折り返し",()=>ics({id:"a",date:"2026-12-21",time:null,title:"猫".repeat(80),description:""},{stamp:now,encode:enc}).split("\r\n").every(x=>enc(x).length<=75));
 return out;
}
export {notificationChecks};
