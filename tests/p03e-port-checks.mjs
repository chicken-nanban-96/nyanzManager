import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createGateway} from "../src/p03d/gateway.mjs";
import {createP03} from "../src/p03/domain-v012.mjs";
import {portChecks} from "../src/p03e/port-checks.mjs";
const port=new Function(readFileSync(new URL("../gas/p03e/DrivePort.gs",import.meta.url),"utf8")+"\nreturn createDrivePort;")();
const r=portChecks(port,createGateway,createP03,s=>createHash("sha256").update(s,"utf8").digest("hex"),s=>Buffer.byteLength(s,"utf8"));console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
