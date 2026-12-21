function notificationChecks(make,ics){
 const out=[];function test(name,fn){try{out.push({name,ok:!!fn()})}catch(e){out.push({name,ok:false,error:e.message})}}
 const A="fixture-admin",B="fixture-member",T=Date.parse("2026-12-21T00:00:00Z"),fresh=()=>make({now:()=>T}),event=(kind="appointment",extra={})=>({kind,occurrenceId:"e1",at:T,recipients:[A,B],...extra});
 const n=(x,u=A)=>x.list(u).data.unreadCount;
 test("10種類・初期ON7種",()=>{const s=fresh().getSettings(A).data;return Object.keys(s).length===10&&Object.values(s).filter(x=>x.app).length===7&&Object.values(s).every(x=>!x.push)});
 test("10種類全て生成可能",()=>{const x=fresh(),ks=Object.keys(x.getSettings(A).data);for(const k of ks)x.set(A,k,{app:true});return x.generate(ks.map(kind=>event(kind,{actor:B,recipients:[A]}))).data.count===10});
 test("設定の個人分離",()=>{const x=fresh();x.set(A,"appointment",{app:false});return !x.getSettings(A).data.appointment.app&&x.getSettings(B).data.appointment.app});
 test("チャネル分離",()=>{const x=fresh();x.set(A,"appointment",{app:false,push:true});return x.generate([event()]).data.count===2&&n(x)===0&&n(x,B)===1});
 test("実Push成功を偽装しない",()=>{const x=fresh();x.set(A,"appointment",{push:true});x.generate([event()]);return x.list(A).data.items[0].delivery.pushState==="not_connected"});
 test("既定OFF",()=>fresh().generate([event("anniversary")]).data.count===0);
 test("設定初期化",()=>{const x=fresh();x.set(A,"appointment",{app:false,push:true});x.reset(A);return x.getSettings(A).data.appointment.app&&!x.getSettings(A).data.appointment.push});
 test("未知利用者拒否",()=>{const x=fresh();return [x.getSettings("other"),x.list("other"),x.markAll("other"),x.set("other","appointment",{app:true})].every(r=>r.code==="FORBIDDEN")});
 test("不正設定拒否",()=>fresh().set(A,"appointment",{leadMinutes:-1}).code==="INVALID_SETTING");
 test("将来時刻は未生成",()=>fresh().generate([event("appointment",{at:T+60000})]).data.count===0);
 test("個人別リードタイム",()=>{const x=fresh();x.set(A,"appointment",{leadMinutes:1});x.generate([event("appointment",{at:T+60000})]);return n(x)===1&&n(x,B)===0});
 test("再実行・宛先重複の排除",()=>{const x=fresh();x.generate([event("appointment",{recipients:[A,A,B]})]);return x.generate([event()]).data.count===0&&n(x)===1&&n(x,B)===1});
 test("自分の更新通知なし",()=>{const x=fresh();x.generate([event("other_update",{actor:A})]);return n(x)===0&&n(x,B)===1});
 test("通知本文に任意入力を混入しない",()=>{const x=fresh();x.generate([event("appointment",{summary:"private",target:{id:"v1",type:"visit",secret:"private"}})]);return !JSON.stringify(x.list(A)).includes("private")});
 test("別人の通知IDは既読不可",()=>{const x=fresh();x.generate([event()]);return x.mark(B,x.list(A).data.items[0].id).code==="NOT_FOUND"});
 test("既読・未読絞り込みと個人分離",()=>{const x=fresh();x.generate([event()]);x.mark(A,x.list(A).data.items[0].id);return n(x)===0&&n(x,B)===1&&x.list(A,true).data.items.length===0&&x.list(A).data.items.length===1});
 test("全既読の個人分離",()=>{const x=fresh();x.generate([event(),event("backup_failure")]);x.markAll(A);return n(x)===0&&n(x,B)===2});
 test("一覧コピーによる状態改変防止",()=>{const x=fresh();x.generate([event()]);x.list(A).data.items[0].readAt="fake";return n(x)===1});
 test("不正候補で一括生成しない",()=>{const x=fresh();return !x.generate([event(),event("unknown")]).ok&&n(x)===0});
 const cal={id:"visit1",title:"架空予約",start:"2026-12-25T10:00:00+09:00",end:"2026-12-25T11:00:00+09:00"};
 test("ICS日本時刻のUTC変換",()=>ics(cal).data.includes("DTSTART:20261225T010000Z"));
 test("終日予定・終了日は排他的",()=>ics({...cal,allDay:true,start:"2026-12-25",end:"2026-12-26"}).data.includes("DTEND;VALUE=DATE:20261226"));
 test("存在しない日付拒否",()=>!ics({...cal,start:"2026-02-30T10:00:00+09:00"}).ok);
 test("逆転日時拒否",()=>!ics({...cal,end:cal.start}).ok);
 test("改行・記号のICSエスケープ",()=>ics({...cal,title:"架空,予約;\nBEGIN:VEVENT"}).data.includes("SUMMARY:架空\\,予約\\;\\nBEGIN:VEVENT"));
 test("同一IDの安定UID",()=>ics(cal).data.match(/UID:.+/)[0]===ics({...cal,title:"変更"}).data.match(/UID:.+/)[0]);
 test("日本語のUTF-8行折り返し",()=>ics({...cal,title:"猫".repeat(100)}).data.includes("\r\n 猫"));
 return out;
}
export {notificationChecks};
