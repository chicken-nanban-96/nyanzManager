// One explicit, already authenticated connected-app session per page.
let connected=null;
function configureConnectedApp(data){
 if(connected||!data||data.mode!=="CONNECTED_SYNTHETIC_ONLY"||data.state().phase!=="ready")throw Error("INVALID_CONNECTED_CONTEXT");
 connected=data;
}
function getConnectedAppData(){return connected}
export {configureConnectedApp,getConnectedAppData};
