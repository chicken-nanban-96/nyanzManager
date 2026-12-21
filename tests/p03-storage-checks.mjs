import {createStorage,webCryptoDigest} from "../src/p03/storage.mjs";
import {storageChecks} from "../src/p03/storage-checks.mjs";
import {webcrypto} from "node:crypto";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
const abc=await webCryptoDigest(new TextEncoder().encode("abc"));
if(abc!=="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")throw Error("SHA-256 known vector failed");
const r=await storageChecks(createStorage,webCryptoDigest);console.table(r);console.log(r.filter(x=>x.ok).length+"/"+r.length+" passed (synthetic memory, real SHA-256)");if(r.some(x=>!x.ok))process.exitCode=1;
