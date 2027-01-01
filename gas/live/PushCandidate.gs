// Owner-installed private adapter. No client secrets; uses the existing cloud-platform scope.
function nfPushConfig_(d){try{const raw=d.properties.get("NYANZ_PUSH_CONFIG_V1");const c=raw?JSON.parse(raw):typeof NYANZ_PUSH_OWNER_CONFIG_==="undefined"?null:NYANZ_PUSH_OWNER_CONFIG_;return nyanzPushCandidate_.publicConfig(c)&&c.firebase.projectId===nfState_(d)?.project?c:null}catch{return null}}
function nfPushController_(d){
 const config=()=>nfPushConfig_(d),s=nfState_(d),store=nfStore_(d,s),p=d.properties,key=a=>"NYANZ_PUSH_DEVICE_V1_"+a;
 const read=a=>{const v=p.get(key(a));return v?JSON.parse(v):null};
 const write=(a,v)=>{const raw=JSON.stringify(v);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");p.set(key(a),raw)};
 const activeMember=a=>{const auth=JSON.parse(p.get("P03L_AUTH")||"null");return auth?.members?.some(m=>m.userId===a&&m.state==="active")===true};
 const request=(url,body=null)=>{const r=d.fetch(url,{method:body===null?"get":"post",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true,...(body===null?{}:{contentType:"application/json",payload:JSON.stringify(body)})});const code=r.getResponseCode();let json=null;try{json=JSON.parse(r.getContentText())}catch{}return {code,json}};
 const send=(token,msg)=>{const cfg=nyanzPushCandidate_.publicConfig(config());if(!cfg)return {ok:false,code:"PUSH_NOT_CONFIGURED"};try{const z=request("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(cfg.firebase.projectId)+"/messages:send",nyanzPushCandidate_.fcmMessage(token,msg));if(z.code===200&&z.json?.name)return {ok:true};const invalid=z.json?.error?.details?.some(v=>v.errorCode==="UNREGISTERED")===true;return {ok:false,invalid,code:invalid?"UNREGISTERED":"FCM_HTTP_"+z.code}}catch{return {ok:false,code:"PUSH_OUTCOME_UNKNOWN"}}};
 const readBilling=at=>{const c=config();if(!c?.billingTable||!Array.isArray(c.billingProjects)||c.billingProjects.length!==2||!c.billingProjects.includes(s.project)||!c.billingProjects.includes("nyanz-gcs-20261229"))return null;const q=nyanzPushCandidate_.billingQuery(c.billingTable,c.billingProjects,at);if(c.billingLocation)q.location=c.billingLocation;const z=request("https://bigquery.googleapis.com/bigquery/v2/projects/"+encodeURIComponent("nyanz-gcs-20261229")+"/queries",q);return z.code===200?nyanzPushCandidate_.parseBilling(z.json):null};
 const readQuota=at=>{
  if(config()?.quotaEnabled!==true)return null;
  const day=Utilities.formatDate(new Date(at),"America/Los_Angeles","yyyy-MM-dd"),base=Date.parse(day+"T00:00:00Z"),start=[7,8].map(h=>base+h*3600000).find(t=>Utilities.formatDate(new Date(t),"America/Los_Angeles","yyyy-MM-dd HH:mm")===day+" 00:00");
  if(!Number.isFinite(start)||at<=start)return null;
  const defs=[["reads","document/read_ops_count",50000],["writes","document/write_ops_count",20000],["deletes","document/delete_ops_count",20000],["storage","storage/data_and_index_storage_bytes",1073741824]],metrics=[];
  for(const [k,metric,limit] of defs){
   const gauge=k==="storage",params={"filter":'metric.type = "firestore.googleapis.com/'+metric+'" AND resource.type = "firestore.googleapis.com/Database" AND resource.labels.database_id = "(default)"',"interval.startTime":new Date(gauge?at-3600000:start).toISOString(),"interval.endTime":new Date(at).toISOString(),"aggregation.alignmentPeriod":"3600s","aggregation.perSeriesAligner":gauge?"ALIGN_MAX":"ALIGN_SUM","aggregation.crossSeriesReducer":gauge?"REDUCE_MAX":"REDUCE_SUM","pageSize":"100"};
   const url="https://monitoring.googleapis.com/v3/projects/"+encodeURIComponent(s.project)+"/timeSeries?"+Object.entries(params).map(([a,b])=>encodeURIComponent(a)+"="+encodeURIComponent(b)).join("&");
   const z=request(url);if(z.code!==200||z.json?.nextPageToken)continue;const pts=(z.json?.timeSeries||[]).flatMap(x=>x.points||[]);if(!pts.length)continue;const vals=pts.map(x=>Number(x.value?.int64Value));if(vals.every(x=>Number.isFinite(x)&&x>=0))metrics.push({key:k,value:gauge?Math.max(...vals):vals.reduce((n,v)=>n+v,0),limit});
  }return {day,metrics};
 };
 return nyanzPushCandidate_.createPushDelivery({config,read,write,activeMember,headSequence:()=>{const n=store.get("head")?.value?.shape?.notification?.sequence;nfAssert_(Number.isSafeInteger(n)&&n>=0,"INTEGRITY_ERROR");return n},readPrefs:a=>store.get("ns-"+a)?.value?.value||{},readBatch:(a,from,to)=>store.getMany(Array.from({length:to-from+1},(_,i)=>"n-"+a+"-notification-"+(from+i))).filter(Boolean).map(x=>x.value.value),send,readBilling,readQuota,withStateLock:fn=>nfLock_(d.lock,fn),now:d.nowMs});
}
function nfPushTick_(d){try{if(!nfPushConfig_(d)||!nfRoute_(d)||!p03gHttpEnabled_(d.properties))return {ok:true,code:"DISABLED"};return nfLock_(LockService.getUserLock(),()=>nfPushController_(d).tick())}catch(e){return nfError_(e)}}
