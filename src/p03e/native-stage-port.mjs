// Native temporary upload manifest. One Firestore document; legacy chunk bytes remain in Drive.
// Created per staging.open() inside the already authenticated request lock.
function createNativeStagePort({port,store}){
 const key="stage-head",kind="stageHead",prefix="fs-stage-manifest-";
 let loaded=false,doc=null,head=null,raw=null,proposal=null;
 const fail=code=>{throw Error(code)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function load(){if(loaded)return;doc=store.get(key);if(doc){const v=doc.value;if(doc.id!==key||v.kind!==kind||!v.head||!Number.isSafeInteger(v.head.generation)||v.head.generation<1||v.head.manifest?.key!==prefix+v.head.generation||typeof v.raw!=="string")fail("INTEGRITY_ERROR");head=v.head;raw=v.raw}else{head=port.readStageHead();raw=null}loaded=true}
 function readStageHead(){load();return head?JSON.parse(JSON.stringify(head)):null}
 function getBlob(id){load();if(proposal?.key===id)return proposal.raw;if(raw!==null&&head?.manifest?.key===id)return raw;if(id.startsWith(prefix))fail("INTEGRITY_ERROR");return port.getBlob(id)}
 function putBlob(text){load();let v;try{v=JSON.parse(text)}catch{fail("INTEGRITY_ERROR")}if(v&&Number.isSafeInteger(v.generation)&&Array.isArray(v.entries)&&Object.keys(v).length===2){if(v.generation!==(head?.generation??0)+1||proposal)fail("STALE_GENERATION");proposal={key:prefix+v.generation,raw:text};return proposal.key}return port.putBlob(text)}
 function writeStageHead(next){load();if(!proposal||next?.manifest?.key!==proposal.key||next.generation!==(head?.generation??0)+1)fail("STALE_GENERATION");const value={kind,head:next,raw:proposal.raw};try{store.commit([{id:key,version:doc?.version??null,value}])}catch(e){const actual=store.get(key);if(!actual||!same(actual.value,value)){loaded=false;throw e}doc=actual}head=JSON.parse(JSON.stringify(next));raw=proposal.raw;proposal=null;loaded=true}
 return {...port,readStageHead,writeStageHead,getBlob,putBlob};
}
export {createNativeStagePort};
