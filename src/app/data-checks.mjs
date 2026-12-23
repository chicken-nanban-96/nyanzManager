function appDataChecks(make){
 const rows=[];function test(name,fn){try{rows.push({name,ok:!!fn()})}catch(e){rows.push({name,ok:false,error:e.message})}}
 const fresh=()=>make();const scope={mode:"selected",catIds:["cat-a"]};
 test("共通猫IDで診察・検査・メモを参照",()=>{const a=fresh();return a.search(["cat-a"]).some(x=>x.type==="visit")&&a.search(["cat-a"]).some(x=>x.type==="examination")&&a.search(["cat-a"]).some(x=>x.type==="note")});
 test("亡くなった猫の診察を保持",()=>{const a=fresh();return a.get("cat","cat-b").death!==null&&a.search(["cat-b"]).some(x=>x.type==="visit")});
 test("診察時体重は既存モデルから取得",()=>fresh().latest("cat-a").weightGrams===4300);
 test("共通カレンダーに診察・予約、重複なし",()=>{const a=fresh(),r=a.calendar("2026-12");return r.some(x=>x.type==="visit")&&r.some(x=>x.type==="appointment")&&r.length===new Set(r.map(x=>x.type+":"+x.id)).size});
 test("複数猫フィルターはOR",()=>fresh().calendar("2026-12",["cat-a","cat-c"]).filter(x=>x.type==="appointment").length===1);
 test("検索横断",()=>fresh().search([],"架空").some(x=>x.type==="note")&&fresh().search([],"架空").some(x=>x.type==="examination"));
 test("複合検索の短期索引は猫名・タグ・複数語に対応し更新後は作り直す",()=>{const a=fresh(),t=a.save("tag",{name:"架空検索タグ",color:null}),cat=a.get("cat","cat-a");if(!t.ok)return false;const z=a.save("concern",{scope,title:"ＡＢＣ 架空語",body:"本文",status:"unconfirmed",statusReason:"",lineSent:false});if(!z.ok||!a.setRecordTags(z.item,[t.item.id],0).ok)return false;const q=cat.name+" abc 架空検索タグ",hits=a.search(["cat-a"],q,{type:"concern",tagIds:[t.item.id]});if(hits.length!==1||hits[0].id!==z.item.id||a.filterRecords(a.list("concern"),["cat-a"],q).length!==1||a.search(["cat-c"],q).length)return false;const tag=a.get("tag",t.item.id);if(!a.save("tag",{name:"架空変更タグ",color:null},tag).ok)return false;return !a.search(["cat-a"],q,{type:"concern"}).length&&a.search(["cat-a"],cat.name+" abc 架空変更タグ",{type:"concern"}).some(r=>r.id===z.item.id)});
 test("新規猫を別機能でも選べる",()=>{const a=fresh(),c=a.save("cat",{name:"架空の新しい猫",birth:null,arrival:null,death:null,memo:""}).item;return a.save("concern",{scope:{mode:"selected",catIds:[c.id]},title:"架空",body:"",status:"observing",statusReason:"",lineSent:false}).ok&&a.save("note",{title:"架空",scope:{mode:"selected",catIds:[c.id]},hospitalId:null,folderId:null,tagIds:[],body:""}).ok});
 test("病院名の変更が新規検査に反映",()=>{const a=fresh(),h=a.get("hospital","hospital-a");if(!a.save("hospital",{name:"架空新病院",isPrimary:true,primaryDoctorName:"架空先生",memo:""},h).ok)return false;return a.save("examination",{catId:"cat-a",date:"2026-12-21",hospitalId:h.id,examinationTypeId:a.list("examinationType")[0].id,title:"",body:""}).item.hospitalNameSnapshot==="架空新病院"});
 test("メモ新規保存と詳細取得",()=>{const a=fresh(),r=a.save("note",{title:"架空新規",scope,hospitalId:null,folderId:null,tagIds:[],body:"本文"});return r.ok&&a.body(a.get("note",r.item.id))==="本文"});
 test("診察と自由メモ両方のお気に入り",()=>{const a=fresh();return a.mark(a.list("visit")[0],"favorite").ok&&a.mark(a.list("note")[0],"favorite").ok&&a.settings().favorites.length===2});
 test("ピンはメモ限定",()=>{const a=fresh();return !a.mark(a.list("visit")[0],"pin").ok&&a.mark(a.list("note")[0],"pin").ok});
 test("通知既読を反映",()=>{const a=fresh(),n=a.notifications.list(a.actor).data;return n.unreadCount===1&&a.notifications.mark(a.actor,n.items[0].id).ok&&a.notifications.list(a.actor).data.unreadCount===0});
 test("下部ナビ変更・重複拒否",()=>{const a=fresh();return a.updateSettings({bottomNav:["home","notes","add","calendar","menu"]}).ok&&!a.updateSettings({bottomNav:["home","notes","notes","calendar","menu"]}).ok});
 return rows;
}
export {appDataChecks};
