// Candidate typed visit commands. Not connected to the public HTTP API.
// Uses existing domain validation and related record lookups. No whole-snapshot load.
import {createP03} from "../p03/domain-v012.mjs";
import {createRichCodec,editableDoc} from "../app/rich.mjs";
const no=code=>({ok:false,code}),clone=x=>JSON.parse(JSON.stringify(x));
const norm=s=>String(s??"").normalize("NFKC").replace(/\s+/gu,"").toLowerCase();
const marker="【ソレンシア実施】";
const isMarker=b=>b?.type==="paragraph"&&b.content?.length===1&&b.content[0].type==="text"&&b.content[0].text===marker&&!b.content[0].marks?.length;
function isDoctorTarget(r,h){return r?.type==="visit"&&!r.deletedAt&&h?.type==="hospital"&&!h.deletedAt&&r.hospitalId===h.id&&norm(h.name)===norm("ALL動物病院 行徳")&&/^荻野(?:直孝)?(?:先生)?$/.test(norm(h.primaryDoctorName))&&r.doctor?.kind==="other"&&!String(r.doctor.nameSnapshot??"").trim()}
function createVisitCommands({store,actor,uuid,now,mediaLookup}){
 if(!["fixture-admin","fixture-member"].includes(actor)||typeof mediaLookup!=="function"||typeof uuid!=="function"||typeof now!=="function")throw Error("INVALID_CONFIG");
 const richCodec=createRichCodec(mediaLookup);
 function update({id,revision,operationId,change}){
  if(change?.kind==="doctor"&&actor!=="fixture-admin")return no("FORBIDDEN");
  const edit=change?.kind==="edit";
  if(change?.kind!=="doctor"&&!(change?.kind==="solensia"&&typeof change.catId==="string"&&typeof change.on==="boolean")&&!(edit&&change.fields&&typeof change.fields==="object"&&!Array.isArray(change.fields)&&!Object.hasOwn(change.fields,"primaryDoctorSnapshot")))return no("VALIDATION_ERROR");
  return store.updateWith({type:"visit",key:id,expectedRevision:revision,operationId,signature:JSON.stringify({actor,change})},(old,get,findRows)=>{
   const oldHospital=old.hospitalId?get("hospital",old.hospitalId):null;
   if(change.kind==="doctor"&&!isDoctorTarget(old,oldHospital))return no("NOT_ELIGIBLE");
   if(change.kind==="solensia"&&!old.cats.some(c=>c.catId===change.catId))return no("VALIDATION_ERROR");
   let fields;
   try{
    if(edit)fields=clone(change.fields);
    else{
     const packet=(v,a=[])=>editableDoc(v,a,mediaLookup);
     fields={date:old.date.value,hospitalId:old.hospitalId,doctorKind:old.doctor?.kind??"none",doctorName:old.doctor?.nameSnapshot??"",cats:old.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:packet(c.body,c.attachments)})),commonBody:packet(old.commonBody,old.commonAttachments)};
     if(change.kind==="doctor"){fields.doctorKind="primary";fields.doctorName=""}
     else{const c=fields.cats.find(c=>c.catId===change.catId),doc=c.body.value.doc,rows=doc.content.filter(b=>!isMarker(b));c.body.value.doc={...doc,content:change.on?[...rows,{type:"paragraph",content:[{type:"text",text:marker}]}]:rows.length?rows:[{type:"paragraph",content:[]}]}}
    }
   }catch{return no("VALIDATION_ERROR")}
   if(!Array.isArray(fields.cats)||!fields.cats.length)return no("VALIDATION_ERROR");
   const h=fields.hospitalId?get("hospital",fields.hospitalId):null,cats=fields.cats.map(c=>get("cat",c?.catId));
   if(cats.some(c=>!c||c.deletedAt)||fields.hospitalId&&(!h||h.deletedAt))return no("VALIDATION_ERROR");
   const nextIds=fields.cats.map(c=>c.catId),sameCats=JSON.stringify([...nextIds].sort())===JSON.stringify(old.cats.map(c=>c.catId).sort());
   if(edit&&(!sameCats||fields.hospitalId!==old.hospitalId)){
    // Only a change to relation endpoints needs the relation index. No unrelated
    // visit bodies, notes, histories or operation ledgers are read.
    const isEndpoint=x=>x?.type==="visit"&&x.id===old.id;
    const links=findRows("relation",r=>!r.deleted&&(isEndpoint(r.from)||isEndpoint(r.to)));
    for(const link of links){
     const r=link.fields,ref=isEndpoint(r.from)?r.to:r.from;
     if(!ref?.type||!ref?.id)return no("INTEGRITY_ERROR");
     const other=get(ref.type,ref.id);if(!other||other.deletedAt)continue;
     const ids=other.type==="cat"?[other.id]:other.cats?other.cats.map(c=>c.catId):other.catId?[other.catId]:other.scope?.mode==="all"?nextIds:other.scope?.catIds??[];
     if(!ids.some(id=>nextIds.includes(id)))return no("LINKED_CAT_MISMATCH");
     if(fields.hospitalId&&other.hospitalId&&fields.hospitalId!==other.hospitalId)return no("LINKED_HOSPITAL_MISMATCH");
    }
   }
   const initialState={generation:0,shards:{cat:cats,hospital:h?[h]:[],visit:[old],chartNumber:[]},history:[],conflicts:[],operations:{}};
   const model=createP03({actor,uuid,now,richCodec,initialState});
   const z=model.save({operationId,type:"visit",id:old.id,revision:old.revision,payload:fields});
   if(!z.ok)return z;
   // Narrow commands must not change relation endpoints; the general edit
   // validated any changed endpoints above using current indexed relations.
   if(!edit&&(z.item.hospitalId!==old.hospitalId||JSON.stringify(z.item.cats.map(c=>c.catId))!==JSON.stringify(old.cats.map(c=>c.catId))))return no("VALIDATION_ERROR");
   return {ok:true,item:z.item};
  })
 }
 return {update};
}
export {createVisitCommands,isDoctorTarget};
