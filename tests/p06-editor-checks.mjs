import {createEditor,validateRich,fromText,plainText,cloneDocument,safeLink} from '../src/p06/editor.mjs';
import {editorChecks} from '../src/p06/editor-checks.mjs';
const r=editorChecks(createEditor,validateRich,fromText,plainText,cloneDocument,safeLink);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
