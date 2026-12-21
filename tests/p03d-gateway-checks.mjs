import {createGateway} from "../src/p03d/gateway.mjs";
import {gatewayChecks} from "../src/p03d/gateway-checks.mjs";
import {createP03} from "../src/p03/domain-v012.mjs";
import {createHash} from "node:crypto";
const r=gatewayChecks(createGateway,createP03,s=>createHash("sha256").update(s,"utf8").digest("hex"),s=>Buffer.byteLength(s,"utf8"));console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
