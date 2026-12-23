// Disabled, content-addressed P03g Pages candidate. Builds locally; never publishes.
// node --experimental-vm-modules scripts/build-p03g-pages.mjs --check
// node --experimental-vm-modules scripts/build-p03g-pages.mjs --out NEW_DIRECTORY
import {readFileSync,lstatSync,realpathSync,mkdirSync,writeFileSync,existsSync} from "node:fs";
import {resolve,dirname,join,posix,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {SourceTextModule} from "node:vm";
import assert from "node:assert/strict";
const source=realpathSync(fileURLToPath(new URL("../src/",import.meta.url)));
const hash=s=>createHash("sha256").update(s).digest("hex");
const safe=p=>typeof p==="string"&&/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)*\.(?:mjs|css|html|js|webmanifest|png)$/.test(p)&&p.split("/").every(x=>x!=="."&&x!=="..");
function read(p){
 if(!safe(p))throw Error("UNSAFE_SOURCE_PATH: "+p);
 const f=join(source,p);
 if(realpathSync(f)!==f||!lstatSync(f).isFile())throw Error("INVALID_SOURCE_FILE: "+p);
 return p.endsWith(".png")?readFileSync(f):readFileSync(f,"utf8");
}
function dependency(from,s){
 if(typeof s!=="string"||!/^\.{1,2}\/[a-zA-Z0-9_./-]+\.mjs(?:\?v=[0-9.]+)?$/.test(s))throw Error("UNSUPPORTED_BROWSER_IMPORT: "+from+" -> "+s);
 const p=posix.normalize(posix.join(posix.dirname(from),s.split("?")[0]));
 if(!safe(p)||!p.endsWith(".mjs"))throw Error("IMPORT_OUTSIDE_SOURCE: "+p);
 return p;
}
function dependencies(p,body){
 const m=new SourceTextModule(body,{identifier:p});
 const staticImports=m.moduleRequests?m.moduleRequests.map(x=>x.specifier):m.dependencySpecifiers;
 if(!Array.isArray(staticImports))throw Error("MODULE_PARSER_UNAVAILABLE");
 const dynamic=[];
 for(const match of body.matchAll(/\bimport\s*\(/g)){
  const literal=/^\s*(["'])([^"'\\\r\n]+)\1\s*\)/.exec(body.slice(match.index+match[0].length));
  if(!literal)throw Error("NON_LITERAL_DYNAMIC_IMPORT: "+p);
  dynamic.push(literal[2]);
 }
 return [...new Set([...staticImports,...dynamic].map(s=>dependency(p,s)))].sort();
}
function build(reader=read){
 const modules=new Map();
 function visit(p){
  if(modules.has(p))return;
  const b=reader(p);modules.set(p,b);
  for(const d of dependencies(p,b))visit(d);
 }
 visit("app/connected-google.mjs");
 const config=modules.get("app/connected-google-config.mjs");
 const configBody=config?.split("\n").filter(l=>!l.trim().startsWith("//")).join("\n").trim();
 if(configBody!=='export const config=Object.freeze({enabled:false,apiUrl:"",clientId:""});')throw Error("PUBLIC_CANDIDATE_MUST_BE_DISABLED");
 if(!modules.has("app/app.mjs")||!modules.has("app/app-context.mjs"))throw Error("CONNECTED_GRAPH_INCOMPLETE");
 const css=reader("app/app.css");
 if(/@import\b|url\s*\(/i.test(css))throw Error("CSS_EXTERNAL_ASSET_REVIEW_REQUIRED");
 modules.set("app/app.css",css);
 const html=reader("connected/index.html");
 const cssLink="../app/app.css",jsLink="../app/connected-google.mjs";
 for(const needle of [cssLink,jsLink])if(html.split(needle).length!==2)throw Error("LANDING_REFERENCE_CHANGED");
 if(!html.includes("id=\"google-login\" disabled")||!html.includes("実データ入力禁止"))throw Error("LANDING_GUARD_MISSING");
 const stable=new Map(["connected/sw.js","connected/manifest.webmanifest","connected/icon-192.png","connected/icon-512.png"].map(p=>[p,reader(p)]));
 const inputs=[...modules.entries(),...stable.entries(),["connected/index.html",html]].sort(([a],[b])=>a<b?-1:a>b?1:0);
 const release=hash(JSON.stringify(inputs.map(([p,b])=>[p,hash(b)])));
 const prefix="connected/releases/"+release+"/";
 const files=new Map([...modules].map(([p,b])=>[prefix+p,b]));for(const [p,b] of stable)files.set(p,b);
 files.set("connected/index.html",html.replace(cssLink,"./releases/"+release+"/app/app.css").replace(jsLink,"./releases/"+release+"/app/connected-google.mjs"));
 const manifest={schema:1,mode:"DISABLED_SYNTHETIC_ONLY",release,files:[...files].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([path,body])=>({path,sha256:hash(body),bytes:Buffer.byteLength(body)}))};
 files.set("connected/release.json",JSON.stringify(manifest,null,2)+"\n");
 return {release,files,manifest};
}
function verify(b){
 const base="connected/releases/"+b.release+"/";
 assert.match(b.release,/^[a-f0-9]{64}$/);
 assert.ok(b.files.has(base+"app/app.mjs"));
 assert.ok(b.files.has(base+"app/connected-google-config.mjs"));
 for(const [p,body] of b.files){
  assert.ok(["connected/index.html","connected/release.json","connected/sw.js","connected/manifest.webmanifest","connected/icon-192.png","connected/icon-512.png"].includes(p)||p.startsWith(base));
  if(p.endsWith(".mjs"))for(const d of dependencies(p.slice(base.length),body))assert.ok(b.files.has(base+d),"missing: "+d);
 }
 for(const f of b.manifest.files){const body=b.files.get(f.path);assert.equal(hash(body),f.sha256);assert.equal(Buffer.byteLength(body),f.bytes)}
 const html=b.files.get("connected/index.html");
 assert.ok(html.includes("./releases/"+b.release+"/app/app.css"));
 assert.ok(html.includes("./releases/"+b.release+"/app/connected-google.mjs"));
 assert.ok(!html.includes("../app/"));
 const manifest=JSON.parse(b.files.get("connected/manifest.webmanifest"));assert.equal(manifest.start_url,"./");assert.equal(manifest.scope,"./");assert.ok(b.files.has("connected/sw.js"));for(const i of manifest.icons)assert.ok(b.files.has("connected/"+i.src));
}
function checks(b){
 verify(b);
 const same=build();assert.deepEqual([...same.files],[...b.files]);
 const changed=build(p=>p==="app/app.css"?read(p)+"\n/* synthetic version test */":read(p));assert.notEqual(changed.release,b.release);
 assert.throws(()=>build(p=>p==="app/connected-google-config.mjs"?'export const config={enabled:true};':read(p)),/MUST_BE_DISABLED/);
 assert.throws(()=>dependency("app/x.mjs","../../outside.mjs"),/IMPORT_OUTSIDE_SOURCE/);
 assert.throws(()=>dependency("app/x.mjs","https://example.invalid/x.mjs"),/UNSUPPORTED_BROWSER_IMPORT/);
 assert.throws(()=>dependencies("app/x.mjs","const x='./x.mjs'; import(x);"),/NON_LITERAL_DYNAMIC_IMPORT/);
 assert.throws(()=>build(p=>read(p)+(p==="app/app.css"?"\n@import 'external.css';":"")),/CSS_EXTERNAL_ASSET_REVIEW_REQUIRED/);
}
const args=process.argv.slice(2);
if(!(args.length===1&&args[0]==="--check")&&!(args.length===2&&args[0]==="--out"))throw Error("USAGE: --check | --out NEW_DIRECTORY");
const result=build();checks(result);
if(args[0]==="--out"){
 const out=resolve(args[1]);
 if(existsSync(out)||out===source||out.startsWith(source+sep))throw Error("OUTPUT_MUST_BE_NEW_DIRECTORY_OUTSIDE_SRC");
 mkdirSync(out);
 for(const [p,body] of result.files){const dest=join(out,p);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,body,{flag:"wx"})}
}
console.log("P03g Pages package: 8 checks passed; "+result.files.size+" files; disabled release "+result.release);
