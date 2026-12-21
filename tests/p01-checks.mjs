import {D} from '../src/p01/domain.js';
import {mock} from '../src/p01/mock-api.js';
import {checks} from '../src/p01/checks.js';
const r=await checks(D,mock);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
