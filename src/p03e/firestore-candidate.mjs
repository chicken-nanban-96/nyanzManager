// Synthetic-only candidate binding. Never changes the existing live entrypoint.
import {createSyntheticServer} from "./server-runtime.mjs";
import {createFirestoreTransport,createFirestoreJournalPort} from "./firestore-port.mjs";
function createFirestoreCandidate({project,namespace,request,enabled,...options}){
 if(options.mode!=="SYNTHETIC_ONLY"||options.journalPort||typeof enabled!=="function"||enabled()!==true)throw Error("DISABLED");
 const store=createFirestoreTransport({project,namespace,request});
 const journalPort=createFirestoreJournalPort({store,drivePort:options.port,hash:options.hash,byteSize:options.byteSize,enabled});
 const server=createSyntheticServer({...options,journalPort,recordOriented:true,deferMedia:true,compact:true,reuseParts:true});
 return {server,journalPort};
}
export {createFirestoreCandidate};
