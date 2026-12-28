// Transport-neutral client. No storage of tokens, no automatic mutation retry.
const no=code=>({ok:false,code});
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
function createCommandClient({send,getToken,requestId,byteSize}){
 if([send,getToken,requestId,byteSize].some(f=>typeof f!=="function"))throw Error("INVALID_CONFIG");
 async function call(action,payload={},options={}){
  if(typeof action!=="string"||!plain(payload))return no("VALIDATION_ERROR");
  const rid=requestId();if(!id(rid))return no("VALIDATION_ERROR");
  const anonymous=["session.challenge","session.login"].includes(action);
  let token;
  if(!anonymous){token=getToken();if(typeof token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(token))return no("UNAUTHENTICATED")}
  let body;try{body=JSON.stringify({apiVersion:1,requestId:rid,action,...(anonymous?{}:{auth:token}),payload,...(options.includeView===true?{includeView:true,...(options.historyMode==="paged"?{historyMode:"paged"}:{}),...(Number.isSafeInteger(options.deltaBase)&&options.deltaBase>=0?{deltaBase:options.deltaBase,...(options.compactDelta===true?{compactDelta:true,...(options.notificationPatch===true?{notificationPatch:true}:{})}:{})}:{})}:{})})}catch{return no("VALIDATION_ERROR")}
  if(byteSize(body)>(action==="media.upload"?34*1024*1024:action==="media.large.chunk"?3*1024*1024:524288))return no("PAYLOAD_TOO_LARGE");
  // Even a timeout or malformed response may occur after a committed write.
  try{
   const raw=await send(body,["media.info","media.read","media.readNative","media.readLarge","media.openDrive","media.thumbnail.get","media.preview.batch","session.driveToken"].includes(action)?{signal:options.signal}:{});
   if(typeof raw!=="string"||byteSize(raw)>(["media.readNative","media.readLarge"].includes(action)?34:16)*1024*1024)return no("OUTCOME_UNKNOWN");
   const r=JSON.parse(raw);
   if(!plain(r)||r.apiVersion!==1||r.requestId!==rid||typeof r.ok!=="boolean"||typeof r.code!=="string"||r.ok&&r.code!=="OK")return no("OUTCOME_UNKNOWN");
   return {ok:r.ok,code:r.code,...(Object.hasOwn(r,"data")?{data:r.data}:{}),...(options.includeView===true&&Object.hasOwn(r,"view")?{view:r.view}:{}),...(Number.isSafeInteger(options.deltaBase)&&Object.hasOwn(r,"viewDelta")?{viewDelta:r.viewDelta}:{}),...(options.includeView===true&&typeof r.viewCode==="string"?{viewCode:r.viewCode}:{})};
  }catch{return no("OUTCOME_UNKNOWN")}
 }
 return {call};
}
export {createCommandClient};
