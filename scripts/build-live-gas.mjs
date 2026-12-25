import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url)),read=p=>readFileSync(join(root,p),"utf8");
function buildLiveGas(base,owner,verify,portable=read("src/p03e/portable-archive.mjs")){
 const must=(s,a,b)=>{if(s.split(a).length!==2)throw Error("LIVE_ADAPTER_SOURCE_CHANGED: "+a.slice(0,70));return s.replace(a,b)};
 let s=base.replaceAll("P03G_","P03L_").replaceAll("NyanzManager-P03g-SYNTHETIC","NyanzManager-P03l-LIVE").replaceAll("NyanzManager-P03g-Backup-SYNTHETIC","NyanzManager-P03l-Backup-LIVE").replaceAll("NyanzManager-P03g-Restore-SYNTHETIC","NyanzManager-P03l-Restore-LIVE").replaceAll("p03g-","p03l-").replaceAll("-SYNTHETIC$/","-LIVE$/").replaceAll('"SYNTHETIC_ONLY"','"LIVE_PRIVATE"');
 s=must(s,'["1","LIVE_PRIVATE"].includes(p.get("P03L_HTTP_ENABLE"))','p.get("P03L_HTTP_ENABLE")==="LIVE_PRIVATE"');
 s=must(s,'cacheAuth:true,cacheHead:true,deltaViews:true,...p03gCapacityProfile_(p)','cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented:p.get("P03L_RECORD_FORMAT")==="8",...p03gCapacityProfile_(p)');
 s=must(s,'return {ok:true,code:"OK",data:{configured,...p03gReadBackupStatus_(p)}};','return {ok:true,code:"OK",data:{configured,...p03gReadBackupStatus_(p),fresh:liveFreshBackupStatus_(d),thumbnailWarmup:liveThumbnailStatus_(d)}};');
 s=must(s,'function p03gBackupStepInternal_(d){\n const p=d.properties,archiveId=p.get("P03L_BACKUP_ROOT_ID");','function p03gBackupStepInternal_(d){\n const p=d.properties,archiveId=p.get("P03L_BACKUP_ROOT_ID");if(p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES")return {ok:false,code:"BACKUP_PAUSED"};');
 s=must(s,'https://chicken-nanban-96.github.io/nyanzManager-test/connected/','https://chicken-nanban-96.github.io/nyanzManager-test/connected/live/');
 s=must(s,'p03gDirectExchange_({fetch:d.fetch,decode:d.decode},config,code,verifier)','liveVerifiedExchange_(d,config,code,verifier)');
 const a=s.indexOf("function p03gInitialize_(d){"),b=s.indexOf("function p03gRequest_(d,e){",a);if(a<0||b<0)throw Error("LIVE_ADAPTER_SOURCE_CHANGED: initializer");
 s=s.slice(0,a)+'function p03gInitialize_(d){return {ok:false,code:"FIXTURE_INITIALIZATION_DISABLED"}}\n'+s.slice(b);
 s=must(s,'function initializeP03g(){','function initializeFixtureDisabled_(){');
 s=must(s,'d.nowMs=()=>Date.now();','d.nowMs=()=>Date.now();d.nativeOriginals=true;d.binaryTransfer={decode:s=>new Uint8Array(Utilities.base64Decode(s)),encode:b=>Utilities.base64Encode(Array.from(new Int8Array(b.buffer,b.byteOffset,b.byteLength)))};');
 s=must(s,"if(!reserved)return no(\"UNAUTHENTICATED\");","if(!reserved)return no(\"AUTH_CHALLENGE\");");
 s=must(s,"let c;try{c=env.exchange(p.code,p.verifier)}catch{return no(\"UNAUTHENTICATED\")}","let c;try{c=env.exchange(p.code,p.verifier)}catch(e){const reason=e?.message;return no([\"AUTH_TOKEN_CLIENT\",\"AUTH_TOKEN_GRANT\",\"AUTH_TOKEN_HTTP\",\"AUTH_TOKEN_RESPONSE\",\"AUTH_JWKS_HTTP\",\"AUTH_JWKS_KEY\",\"AUTH_SIGNATURE\",\"AUTH_TOKEN_FORMAT\",\"AUTH_TOKEN_DECODE\"].includes(reason)?reason:\"AUTH_TOKEN_UNKNOWN\")}");
 s=must(s,"if(reserved.expires<=t||!validate(c,reserved,t))return no(\"UNAUTHENTICATED\");","if(reserved.expires<=t)return no(\"AUTH_CHALLENGE_EXPIRED\");if(!validate(c,reserved,t))return no(\"AUTH_CLAIMS\");");
 s=s.replace("Generated P03g HTTP candidate. Synthetic only; do not deploy before review.","Generated isolated live candidate. Owner review and private-root initialization required.");
 const portableSource=must(portable,"export {createPortableArchive};","return createPortableArchive;");
 return s+"\n"+verify+"\nconst createPortableArchive_=(()=>{\n"+portableSource+"\n})();\n"+owner+"\n";
}
const body=buildLiveGas(read("gas/p03g/Code.gs"),read("gas/live/OwnerSeed.gs"),read("gas/live/VerifyToken.gs"));new Function(body);
if(process.argv.includes("--out")){const out=process.argv[process.argv.indexOf("--out")+1];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);const manifest=JSON.parse(read("gas/p03g/appsscript.json"));manifest.oauthScopes.push("https://www.googleapis.com/auth/script.scriptapp");writeFileSync(join(out,"appsscript.json"),JSON.stringify(manifest,null,2)+"\n")}
export {buildLiveGas};
