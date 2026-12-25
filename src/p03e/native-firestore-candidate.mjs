import {createSyntheticServer} from "./server-runtime.mjs";
import {createNativeFirestoreTransport} from "./native-firestore-transport.mjs";
import {createNativeFirestoreJournal} from "./native-firestore-journal.mjs";
import {createNativeStagePort} from "./native-stage-port.mjs";
function createNativeFirestoreCandidate({project,namespace,request,allowLab=false,...options}){
 const store=createNativeFirestoreTransport({project,namespace,request,allowLab,byteSize:options.byteSize});
 const server=createSyntheticServer({...options,authEnv:{sessionTouchInterval:60,...options.authEnv},stagePortFactory:port=>createNativeStagePort({port,store}),deferMedia:true,recordOriented:false,cacheAuth:true,deltaViews:true,journalFactory:cfg=>createNativeFirestoreJournal({...cfg,store,leanHead:options.leanHead===true})});
 return {server,store};
}
export {createNativeFirestoreCandidate};
