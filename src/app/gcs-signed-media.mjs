// Browser uses a provider URL directly, not a downloaded Blob. No Drive login
// or access token is necessary; this is a bearer URL and must stay in memory.
function signedOriginal(data,meta,now=Math.floor(Date.now()/1000)){
 if(!data||data.id!==meta?.id||data.mime!==meta.mime||data.size!==meta.size||typeof data.url!=="string"||data.url.length>4096||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=now+10||data.expiresAt>now+610)return null;
 try{const u=new URL(data.url),q=u.searchParams;
  if(u.origin!=="https://storage.googleapis.com"||u.username||u.password||u.hash||!/^\/[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\/gcs-[a-f0-9]{64}$/.test(u.pathname)||q.get("X-Goog-Algorithm")!=="GOOG4-RSA-SHA256"||q.get("X-Goog-SignedHeaders")!=="host"||!/^([0-9a-f]{2}){128,512}$/.test(q.get("X-Goog-Signature")||"")||!/^\d+$/.test(q.get("generation")||"")||!q.get("X-Goog-Credential")||!q.get("X-Goog-Date")||!q.get("X-Goog-Expires")||[...q.keys()].length!==7||new Set(q.keys()).size!==7)return null;
  return {url:data.url,expiresAt:data.expiresAt};
 }catch{return null}
}
export {signedOriginal};
