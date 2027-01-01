import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext,Script} from "node:vm";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
let gas=read("gas/gcs-live-candidate/Code.gs");
for(const {from,to} of JSON.parse(read("scripts/push-gas-patches.json"))){assert.equal(gas.split(from).length,2);gas=gas.replace(from,to)}
const core=read("src/p03e/push-delivery.mjs"),match=core.match(/^export \{([^}]+)\};/m);assert.ok(match);
const wrapped="const nyanzPushCandidate_=(()=>{"+core.replace(match[0],"")+"\nreturn {"+match[1]+"};})();";
new Script(gas+"\n"+wrapped+"\n"+read("gas/live/PushCandidate.gs"));
const events={},shown=[],self={registration:{scope:"https://chicken-nanban-96.github.io/nyanzManager-test/connected/live/",showNotification:async(title,options)=>shown.push({title,...options})},addEventListener:(name,fn)=>events[name]=fn};
runInNewContext(read("src/connected/push-sw.js"),{self,URL});
let pending;events.push({data:{json:()=>({data:{nyanz:"1",body:"みゃーのトイレ掃除の時間です。",tag:"nyanz-toilet-test"}})},waitUntil:p=>pending=p});await pending;
assert.equal(shown.length,1);assert.equal(shown[0].body,"みゃーのトイレ掃除の時間です。");
events.push({data:{json:()=>{throw Error("invalid")}},waitUntil:p=>pending=p});await pending;
assert.equal(shown[1].body,"新しいお知らせがあります。");
assert.ok(!events.fetch);
console.log("PASS: exact GAS patch anchors and syntax; background service worker displays one notification and caches no data");
