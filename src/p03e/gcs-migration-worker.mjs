// Pure, bounded one-shot continuation policy. A six-minute reservation
// accounts for an invocation even if Apps Script terminates it before cleanup.
const WINDOW=24*60*60*1000,HARD=6*60*1000,DAY_BUDGET=30*60*1000,SOFT=90*1000,INTERVAL=5*60*1000,MAX_STEPS=24;
const fail=c=>{throw Error(c)},assert=(x,c="GCS_WORKER_STATE")=>{if(!x)fail(c)},int=x=>Number.isSafeInteger(x)&&x>=0;
function fresh(){return {schema:1,phase:"paused",runs:[],last:null,retries:0}}
function trim(state,now){
 const s=state??fresh();assert(s.schema===1&&["paused","running","ready"].includes(s.phase)&&Array.isArray(s.runs)&&int(now)&&s.runs.every(r=>int(r.at)&&int(r.ms)&&r.ms<=HARD&&r.at<=now));
 return {...s,runs:s.runs.filter(r=>r.at+WINDOW>now).map(r=>({...r}))}
}
function reserveRun(state,now){
 const s=trim(state,now);assert(s.phase==="running");
 const total=s.runs.reduce((n,r)=>n+r.ms,0);
 if(total+HARD>DAY_BUDGET){
  let used=total;for(const r of [...s.runs].sort((a,b)=>a.at-b.at)){used-=r.ms;if(used+HARD<=DAY_BUDGET)return {state:s,allowed:false,delay:Math.max(INTERVAL,r.at+WINDOW-now+1000)}}
  fail("GCS_WORKER_STATE")
 }
 const run={at:now,ms:HARD};s.runs.push(run);return {state:s,allowed:true,run}
}
function settleRun(state,run,now,result){
 const s=trim(state,now),r=s.runs.find(v=>v.at===run.at&&v.ms===HARD);assert(r&&int(now)&&now>=run.at);
 r.ms=Math.min(HARD,Math.max(1000,now-run.at+10000));
 const transient=["BUSY","GCS_OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","OUTCOME_UNKNOWN","FIRESTORE_QUOTA","FIRESTORE_ACCESS"];
 const code=result.ok?"OK":result.code;
 const complete=result.ok&&result.data?.complete===true;
 const retries=result.ok?0:s.retries+1;
 return {...s,phase:complete?"ready":result.ok||transient.includes(code)&&retries<3?"running":"paused",retries,last:{at:now,code,complete,cursor:result.data?.cursor??null,count:result.data?.count??null,offset:result.data?.offset??null,fileBytes:result.data?.fileBytes??null}}
}
function runBatch({step,now,refresh,deadline=SOFT,maxSteps=MAX_STEPS}){
 const started=now();let r=null,steps=0;
 do{
  r=step();steps++;
  if(!r.ok)return {...r,steps};
  if(r.data?.complete){
   // Only once at the end, check for new/removed originals. Ordinary memo
   // edits do not force a second migration or a second digest.
   const check=refresh();if(!check.ok)return {...check,steps};
   if(check.data.complete)return {...r,steps};
   r={ok:true,code:"OK",data:{...check.data,complete:false}};
  }
 }while(steps<maxSteps&&now()-started<deadline);
 return {...r,steps}
}
export {fresh,trim,reserveRun,settleRun,runBatch,HARD,DAY_BUDGET,SOFT,INTERVAL,MAX_STEPS};
