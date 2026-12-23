function medicalChecks(make,cats,hospitals,seed){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const A="fixture-admin",B="fixture-member";
 function setup(){let n=0;const api=make({cats,hospitals,uuid:()=>"id-"+ ++n,now:()=>"2026-12-21T00:00:00Z"});const {e,p}=seed(api);
  const save=(type,payload,id=null,revision=0,operationId="op-"+ ++n,actor=A)=>api.save(actor,{type,payload,id,revision,operationId});
  const concern={scope:{mode:"all",catIds:[]},title:"架空",body:"",status:"unconfirmed",statusReason:"",lineSent:false};
  const app={scope:{mode:"selected",catIds:["cat-a"]},hospitalId:"hospital-a",date:"2026-12-29",time:"09:01",doctor:{kind:"none",name:""},purposeIds:[p.id],purposeText:"",body:""};
  return {api,e,p,save,concern,app}}
 test("初期合成データ",()=>setup().api.list("examination").length===1);
 test("薬名マスタ追加",()=>setup().save("medicine",{name:"架空薬",memo:""}).ok);
 test("お薬の任意順・削除・復元・競合",()=>{const s=setup(),a=s.api.list("medicine")[0],b=s.save("medicine",{name:"別薬",memo:""}).data,op={type:"medicine",id:b.id,revision:b.revision,direction:-1,operationId:"move-drug"};if(!s.api.moveRecord(A,op).ok||!s.api.moveRecord(A,op).ok)return false;const r=s.api.list("medicine").find(x=>x.id===b.id);if(r.rank>=s.api.list("medicine").find(x=>x.id===a.id).rank||s.api.moveRecord(B,{...op,operationId:"stale-drug"}).code!=="STALE_REVISION")return false;const z=s.api.trashChange(A,{type:"medicine",id:r.id,revision:r.revision,operationId:"trash-drug"});return z.ok&&!s.api.list("medicine").some(x=>x.id===r.id)&&s.api.trashChange(B,{type:"medicine",id:r.id,revision:z.data.revision,operationId:"restore-drug"},true).ok});
 test("利用記録の訂正・取消・回数超過復元拒否",()=>{const s=setup(),m=s.api.list("membership")[0],b=m.benefits[0];let used=s.api.remaining(m.id).find(x=>x.id===b.id).remaining;if(used<1)return false;const z=s.api.useBenefits(A,{operationId:"use-correction",membershipId:m.id,benefitIds:[b.id],usedDate:"2026-12-25",memo:"初回"});if(!z.ok)return false;const r=z.data[0],e=s.save("benefitUse",{usedDate:"2026-12-26",memo:"訂正"},r.id,r.revision,"correct-use");if(!e.ok||e.data.usedDate!=="2026-12-26"||s.api.remaining(m.id).find(x=>x.id===b.id).remaining!==used-1)return false;const q=s.api.trashChange(A,{type:"benefitUse",id:r.id,revision:e.data.revision,operationId:"cancel-use"});if(!q.ok||s.api.remaining(m.id).find(x=>x.id===b.id).remaining!==used)return false;for(let i=0;i<used;i++)if(!s.api.useBenefits(A,{operationId:"fill-"+i,membershipId:m.id,benefitIds:[b.id],usedDate:"2026-12-27"}).ok)return false;return s.api.trashChange(B,{type:"benefitUse",id:r.id,revision:q.data.revision,operationId:"overflow-restore"},true).code==="BENEFIT_LIMIT"});

 test("検査は1匹",()=>{const s=setup();return !s.save("examination",{catId:["cat-a","cat-b"],date:"2026-12-21",hospitalId:"hospital-a",examinationTypeId:s.e.id,title:"",body:""}).ok});
 test("検査本文未入力可",()=>{const s=setup();return s.save("examination",{catId:"cat-a",date:"2026-12-21",hospitalId:"hospital-a",examinationTypeId:s.e.id,title:"",body:""}).ok});
 test("検査種類改名でも過去名称保持",()=>{const s=setup();s.save("examinationType",{name:"改名",memo:""},s.e.id,1);return s.api.list("examination")[0].typeNameSnapshot==="血液検査"});
 test("気になること全員",()=>{const s=setup();return s.save("concern",s.concern).ok});
 test("LINEと状態は独立",()=>{const s=setup(),r=s.save("concern",{...s.concern,lineSent:true});return r.data.status==="unconfirmed"&&r.data.lineSent});
 test("解決から再開",()=>{const s=setup(),a=s.save("concern",{...s.concern,status:"resolved"});return s.save("concern",{...s.concern,status:"observing"},a.data.id,1).data.status==="observing"});
 test("経過の追記・本文保持",()=>{const s=setup(),x=s.api.list("concern")[0],r=s.api.appendConcern(B,{operationId:"entry",id:x.id,revision:1,body:"追記\n二行",occurredAt:null});return r.ok&&s.api.text(r.data.entries[0].body)==="追記\n二行"&&s.api.text(r.data.body)===s.api.text(x.body)});
 test("経過の競合控え",()=>{const s=setup(),x=s.api.list("concern")[0];s.api.appendConcern(A,{operationId:"a",id:x.id,revision:1,body:"先",occurredAt:null});const r=s.api.appendConcern(B,{operationId:"b",id:x.id,revision:1,body:"後",occurredAt:null});return r.code==="CONFLICT"&&s.api.snapshot().conflicts[0].draft.body==="後"});
 test("予約1分単位",()=>{const s=setup(),r=s.save("appointment",s.app);return r.ok&&r.data.scheduled.time==="09:01"});
 test("24:00拒否",()=>{const s=setup();return !s.save("appointment",{...s.app,time:"24:00"}).ok});
 test("予約の対象なし拒否",()=>{const s=setup();return !s.save("appointment",{...s.app,scope:{mode:"none",catIds:[]}}).ok});
 test("予約番号等の余分な項目を拒否",()=>{const s=setup();return !s.save("appointment",{...s.app,reservationNo:"0001"}).ok});
 test("予約目的の複数と自由入力",()=>{const s=setup(),p=s.save("appointmentPurpose",{name:"追加目的",memo:""});return s.save("appointment",{...s.app,purposeIds:[s.p.id,p.data.id],purposeText:"自由"}).data.purposes.length===2});
 test("担当医未登録時のprimary拒否",()=>{const s=setup();return !s.save("appointment",{...s.app,hospitalId:"hospital-b",doctor:{kind:"primary",name:""}}).ok});
 test("検査計画と会員は独立",()=>{const s=setup();return s.api.list("examinationPlan").length===1&&s.api.list("membership").length===1&&s.api.list("benefitUse").length===0});
 test("月・未定の検査計画",()=>{const s=setup();return s.save("examinationPlan",{catId:"cat-b",hospitalId:null,examinationTypeId:s.e.id,plannedDate:{value:null,precision:"unknown",estimated:false},title:"",body:""}).ok});
 test("自由予定対象なし可",()=>setup().save("calendarEvent",{scope:{mode:"none",catIds:[]},title:"自由",eventDate:"2026-12-30",time:null,body:""}).ok);
 test("会員特典の個別消化",()=>{const s=setup(),m=s.api.list("membership")[0];const r=s.api.useBenefits(A,{operationId:"use",membershipId:m.id,benefitIds:[m.benefits[0].id],usedDate:"2026-12-21"});const rem=s.api.remaining(m.id);return r.ok&&rem[0].remaining===1&&rem[1].remaining===1});
 test("会員特典の複数消化は原子的",()=>{const s=setup(),m=s.api.list("membership")[0],b=m.benefits.map(x=>x.id);s.api.useBenefits(A,{operationId:"use1",membershipId:m.id,benefitIds:[b[1]],usedDate:"2026-12-21"});const r=s.api.useBenefits(B,{operationId:"use2",membershipId:m.id,benefitIds:b,usedDate:"2026-12-21"});return r.code==="BENEFIT_LIMIT"&&s.api.remaining(m.id)[0].remaining===2});
 test("消化再送で重複なし",()=>{const s=setup(),m=s.api.list("membership")[0],q={operationId:"use",membershipId:m.id,benefitIds:[m.benefits[0].id],usedDate:"2026-12-21"};s.api.useBenefits(A,q);s.api.useBenefits(A,q);return s.api.list("benefitUse").length===1});
 test("会員更新で旧特典を維持し新ID",()=>{const s=setup(),m=s.api.list("membership")[0];const p={catId:m.catId,hospitalId:m.hospitalId,courseName:m.courseName,joinedDate:null,renewalDate:null,expiryDate:null,feeYen:null,membershipNo:"",previousMembershipId:m.id,benefits:m.benefits.map(x=>({id:null,name:x.nameSnapshot,examinationTypeId:x.examinationTypeId,allowedCount:x.allowedCount})),body:""};const r=s.save("membership",p);return r.ok&&r.data.id!==m.id&&r.data.benefits[0].id!==m.benefits[0].id&&s.api.list("membership").length===2});
 test("カレンダーは日付が確定した記録のみ",()=>{const s=setup();return s.api.calendar("2026-12").length===4&&s.api.calendar("2027-01").length===0});
 test("カレンダー猫フィルター",()=>{const s=setup();return s.api.calendar("2026-12",["cat-c"]).length===1});
 test("検索で経過も対象",()=>{const s=setup(),x=s.api.list("concern")[0];s.api.appendConcern(A,{operationId:"e",id:x.id,revision:1,body:"特別な観察",occurredAt:null});return s.api.search("concern","特別").length===1});
 test("他人の偽actor拒否",()=>{const s=setup();return s.save("concern",s.concern,null,0,"bad","unknown").code==="UNAUTHENTICATED"});
 test("保存失敗で現行状態維持",()=>{const s=setup(),before=JSON.stringify(s.api.snapshot());s.api.failNext();return s.save("appointment",s.app).code==="WRITE_FAILED"&&JSON.stringify(s.api.snapshot())===before});
 return out;
}
export {medicalChecks};
