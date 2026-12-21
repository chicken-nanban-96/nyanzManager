import {createNotes} from '../src/p05/notes.mjs';
import {notesChecks} from '../src/p05/notes-checks.mjs';
const r=notesChecks(createNotes);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
