function checks(make,seed){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 function setup(){let n=0;const api=make({uuid:()=>String(++n).padStart(8,"0")+"-0000-4000-8000-000000000000",now:()=>new Date(1800000000000+n*1000).toISOString()});const f=seed(api);const cat={name:"追加猫",birth:null,arrival:null,death:null,memo:""};const hosp={name:"追加病院",isPrimary:true,primaryDoctorName:"新先生",memo:""};const visit={date:"2026-12-02",hospitalId:f.h.id,doctorKind:"primary",doctorName:"",cats:[{catId:f.a.id,weightGrams:4200,body:"相談\n\n記録"}],commonBody:"共通"};return {api,...f,cat,hosp,visit,save:(type,payload,id=null,revision=0,operationId="op-"+ ++n)=>api.save({type,payload,id,revision,operationId})}}
 test("fixture",()=>{const s=setup();return s.api.list("cat").length===3&&s.api.list("visit").length===2});
 test("cat add",()=>{const s=setup();return s.save("cat",s.cat).ok&&s.api.list("cat").length===4});
 test("cat name required",()=>{const s=setup();return !s.save("cat",{...s.cat,name:" "}).ok});
 test("partial dates",()=>{const s=setup();return s.save("cat",{...s.cat,birth:{value:"2019-02",precision:"month",estimated:true}}).ok});
 test("invalid date rejected",()=>{const s=setup();return !s.save("cat",{...s.cat,birth:{value:"2025-02-29",precision:"day",estimated:false}}).ok});
 test("unknown precision",()=>{const s=setup();return s.save("cat",{...s.cat,birth:{value:null,precision:"unknown",estimated:false}}).ok});
 test("deceased kept",()=>{const s=setup();return s.api.list("cat").some(x=>x.id===s.b.id&&x.death.value)});
 test("primary hospital atomic switch",()=>{const s=setup();return s.save("hospital",s.hosp).ok&&s.api.list("hospital").filter(h=>h.isPrimary).length===1&&s.api.list("hospital").find(h=>h.id===s.h.id).revision===2});
 test("name-only hospital",()=>{const s=setup();return s.save("hospital",{...s.hosp,primaryDoctorName:""}).ok});
 test("visit save and read",()=>{const s=setup(),r=s.save("visit",s.visit);return r.ok&&s.api.visits().some(v=>v.id===r.item.id)});
 test("empty cats rejected",()=>{const s=setup();return !s.save("visit",{...s.visit,cats:[]}).ok});
 test("duplicate cats rejected",()=>{const s=setup();return !s.save("visit",{...s.visit,cats:[...s.visit.cats,...s.visit.cats]}).ok});
 test("unknown hospital rejected",()=>{const s=setup();return !s.save("visit",{...s.visit,hospitalId:"bad"}).ok});
 test("unknown cat rejected",()=>{const s=setup();return !s.save("visit",{...s.visit,cats:[{...s.visit.cats[0],catId:"bad"}]}).ok});
 test("zero weight rejected",()=>{const s=setup();return !s.save("visit",{...s.visit,cats:[{...s.visit.cats[0],weightGrams:0}]}).ok});
 test("optional weight",()=>{const s=setup();return s.save("visit",{...s.visit,cats:[{...s.visit.cats[0],weightGrams:null}]}).ok});
 test("kg conversion",()=>{const s=setup();return s.api.weight("６.０１５")===6015&&s.api.weight("")===null});
 test("latest weight",()=>{const s=setup();s.save("visit",s.visit);return s.api.latest(s.a.id).weightGrams===4200});
 test("multi cat OR",()=>{const s=setup();return s.api.visits([s.a.id,s.b.id]).length===2});
 test("search normalization",()=>{const s=setup();s.save("visit",s.visit);return s.api.visits([],"相談 共通").length===1});
 test("line breaks intact",()=>{const s=setup(),r=s.save("visit",s.visit);return s.api.text(r.item.cats[0].body)==="相談\n\n記録"});
 test("snapshot after rename",()=>{const s=setup(),r=s.save("visit",s.visit);s.save("hospital",{...s.hosp,isPrimary:true},s.h.id,1);return s.api.visits().find(v=>v.id===r.item.id).hospitalNameSnapshot==="サンプル動物病院"});
 test("revision and history",()=>{const s=setup(),r=s.save("cat",s.cat,s.a.id,1);return r.ok&&r.item.revision===2&&s.api.snapshot().history.length===1});
 test("conflict preserves both",()=>{const s=setup();s.save("cat",s.cat,s.a.id,1);const r=s.save("cat",{...s.cat,name:"別の編集"},s.a.id,1);return r.code==="CONFLICT"&&r.conflict.draft.name==="別の編集"&&s.api.list("cat").find(x=>x.id===s.a.id).name==="追加猫"});
 test("idempotent operation",()=>{const s=setup(),a=s.save("cat",s.cat,null,0,"repeat"),b=s.save("cat",s.cat,null,0,"repeat");return a.item.id===b.item.id&&s.api.list("cat").length===4});
 test("operation mismatch",()=>{const s=setup();s.save("cat",s.cat,null,0,"repeat");return s.save("cat",{...s.cat,name:"changed"},null,0,"repeat").code==="OPERATION_MISMATCH"});
 test("failed commit leaves generation unchanged",()=>{const s=setup(),before=JSON.stringify(s.api.snapshot());s.api.failNext();return s.save("cat",s.cat).code==="SIMULATED_WRITE_FAILURE"&&JSON.stringify(s.api.snapshot())===before});
 test("failed operation retry",()=>{const s=setup();s.api.failNext();s.save("cat",s.cat,null,0,"retry");return s.save("cat",s.cat,null,0,"retry").ok&&s.api.list("cat").length===4});
 test("audit fields unforgeable",()=>{const s=setup();return !s.save("cat",{...s.cat,createdBy:"forged"}).ok});
 test("read copy isolated",()=>{const s=setup(),a=s.api.list("cat");a[0].name="changed";return s.api.list("cat")[0].name==="ソラ"});
 return out;
}
export {checks};
