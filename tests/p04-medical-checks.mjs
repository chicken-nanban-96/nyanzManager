import {createMedical,fixtureCats,fixtureHospitals,seedMedical} from "../src/p04/medical.mjs";
import {medicalChecks} from "../src/p04/medical-checks.mjs";
const r=medicalChecks(createMedical,fixtureCats,fixtureHospitals,seedMedical);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
