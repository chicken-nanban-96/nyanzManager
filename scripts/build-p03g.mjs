import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {buildGasBundle} from "../src/p03e/gas-bundle.mjs";
const root=fileURLToPath(new URL("../",import.meta.url)),path=join(root,"gas/p03g/Code.gs");
const generated=buildGasBundle(p=>readFileSync(join(root,p),"utf8"),{httpCandidate:true});new Function(generated);
if(process.argv.includes("--check")){if(readFileSync(path,"utf8")!==generated){console.error("P03g bundle is stale");process.exitCode=1}else console.log("P03g bundle matches source")}
else{writeFileSync(path,generated,"utf8");console.log("Generated "+path)}
