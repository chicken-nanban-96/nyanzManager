import {createSyntheticServer} from "./server-runtime.mjs";
import {createNativeFirestoreTransport} from "./native-firestore-transport.mjs";
import {createNativeFirestoreJournal} from "./native-firestore-journal.mjs";
function createNativeFirestoreCandidate({project,namespace,request,allowLab=false,...options}){
 const store=createNativeFirestoreTransport({project,namespace,request,allowLab,byteSize:options.byteSize});
 const server=createSyntheticServer({...options,authEnv:{sessionTouchInterval:60,...options.authEnv},deferMedia:true,recordOriented:false,cacheAuth:true,deltaViews:true,journalFactory:cfg=>createNativeFirestoreJournal({...cfg,store})});
 return {server,store};
}
export {createNativeFirestoreCandidate};
