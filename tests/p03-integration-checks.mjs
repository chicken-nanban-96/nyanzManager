import {webcrypto} from "node:crypto";
import {createP03} from "../src/p03/domain-v012.mjs";
import {createStorage,webCryptoDigest} from "../src/p03/storage-v012.mjs";
import {createIntegrated} from "../src/p03/integrated.mjs";
import {integrationChecks} from "../src/p03/integration-checks.mjs";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
const r=await integrationChecks(createIntegrated,createP03,createStorage,webCryptoDigest);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
