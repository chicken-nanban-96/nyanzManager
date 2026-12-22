import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createSyntheticServer} from "../src/p03e/server-runtime.mjs";
import {createCommandClient} from "../src/app/command-client.mjs";
import {createConnectedData} from "../src/app/connected-data.mjs";
import {serverChecks} from "../src/p03e/server-checks.mjs";
const createDrivePort=new Function(readFileSync(new URL("../gas/p03e/DrivePort.gs",import.meta.url),"utf8")+"\nreturn createDrivePort;")();
const hash=v=>createHash("sha256").update(v).digest("hex");
const rows=await serverChecks({createSyntheticServer,createCommandClient,createConnectedData,createDrivePort,hash,hashBytes:hash,byteSize:v=>Buffer.byteLength(v,"utf8")});console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
