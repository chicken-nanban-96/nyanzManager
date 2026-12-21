import {createP03,fixture} from "../src/p03/core.js";
import {createP03 as createP03v012,fixture as fixtureV012} from "../src/p03/domain-v012.mjs";
import {checks} from "../src/p03/checks.js";
import {createNavigation,swipeStart,swipeBack} from "../src/p03/navigation.js";
import {navigationChecks} from "../src/p03/navigation-checks.js";
const results=[["P03 original",checks(createP03,fixture)],["P03 v0.1.2",checks(createP03v012,fixtureV012)],["P03 navigation",navigationChecks(createNavigation,swipeStart,swipeBack)]];
for(const [name,r] of results){console.log(name+" "+r.filter(x=>x.ok).length+"/"+r.length);if(r.some(x=>!x.ok)){console.table(r.filter(x=>!x.ok));process.exitCode=1}}
