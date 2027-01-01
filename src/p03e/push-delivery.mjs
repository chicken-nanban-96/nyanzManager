// Private, opt-in push delivery. No change to the medical record or backup schema.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const actors=["fixture-admin","fixture-member"],isTime=x=>typeof x==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{12,100}$/.test(x),tokenOK=x=>typeof x==="string"&&x.length>=40&&x.length<=1024&&/^[A-Za-z0-9_:.\-]+$/.test(x);
const defaults=()=>({toilet:false,toiletTime:"21:00",billing:false,billingTime:"09:00",quota:false});
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const jst=t=>new Date(t+9*3600000).toISOString(),validDate=x=>Number.isFinite(Date.parse(x));
const scope="https://chicken-nanban-96.github.io/nyanzManager-test/connected/live/";
const summaries={appointment:"通院予約のお知らせ",examination_plan:"検査予定のお知らせ",membership_expiry:"会員期限のお知らせ",unused_benefit:"未利用特典のお知らせ",concern:"気になることのお知らせ",other_update:"共有記録が更新されました",anniversary:"記念日のお知らせ",backup_success:"バックアップが完了しました",backup_failure:"バックアップに失敗しました",storage_warning:"保存容量のお知らせ"};
function publicConfig(c){
 if(!plain(c)||!plain(c.firebase)||!/^[a-z][a-z0-9-]{4,29}$/.test(c.firebase.projectId||"")||!/^AIza[A-Za-z0-9_-]{20,80}$/.test(c.firebase.apiKey||"")||!/^\d{5,25}$/.test(c.firebase.messagingSenderId||"")||!/^1:\d+:web:[a-f0-9]+$/.test(c.firebase.appId||"")||!/^[A-Za-z0-9_-]{87}$/.test(c.vapidKey||""))return null;
 const {projectId,apiKey,messagingSenderId,appId}=c.firebase;return {firebase:{projectId,apiKey,messagingSenderId,appId},vapidKey:c.vapidKey}
}
function dailyDue(at,time,last){return jst(at).slice(11,16)>=time&&last!==jst(at).slice(0,10)}
function quotaLevel(value,limit){if(!Number.isFinite(value)||value<0||!Number.isFinite(limit)||limit<=0)return 0;return [80,90,100].filter(x=>value>=limit*x/100).at(-1)||0}
function billingQuery(table,projects,at){
 const ids=Array.isArray(projects)?projects:[projects];
 if(!/^[a-z][a-z0-9-]{4,29}\.[A-Za-z_][A-Za-z0-9_]{0,100}\.gcp_billing_export_v1_[A-Za-z0-9_]+$/.test(table)||ids.length<1||ids.length>2||new Set(ids).size!==ids.length||!ids.every(p=>typeof p==="string"&&/^[a-z][a-z0-9-]{4,29}$/.test(p)))throw Error("BILLING_CONFIG");
 return {query:"SELECT currency, COUNT(*) AS entries, SUM(cost + IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c), 0)) AS net, MAX(export_time) AS updated FROM `"+table+"` WHERE project.id IN UNNEST(@projects) AND usage_start_time >= @start AND usage_start_time < @end GROUP BY currency",useLegacySql:false,parameterMode:"NAMED",queryParameters:[{name:"projects",parameterType:{type:"ARRAY",arrayType:{type:"STRING"}},parameterValue:{arrayValues:ids.map(value=>({value}))}},{name:"start",parameterType:{type:"TIMESTAMP"},parameterValue:{value:new Date(Date.parse(jst(at).slice(0,7)+"-01T00:00:00+09:00")).toISOString()}},{name:"end",parameterType:{type:"TIMESTAMP"},parameterValue:{value:new Date(at).toISOString()}}],maximumBytesBilled:"50000000",timeoutMs:5000};
}
function parseBilling(r){
 const fields=r?.rows?.[0]?.f;
 if(r?.jobComplete!==true||r.rows?.length!==1||!Array.isArray(fields)||fields.length!==4)return null;
 const [currency,entries,net,updated]=fields.map(x=>x.v);
 if(!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(Number(net))||net==null||!Number.isSafeInteger(Number(entries))||Number(entries)<1||!Number.isFinite(Number(updated)))return null;
 return {currency,amount:Number(net),exportedAt:new Date(Number(updated)*1000).toISOString()}
}
function createPushDelivery({config,read,write,headSequence,readBatch,readPrefs,activeMember,send,readBilling=()=>null,readQuota=()=>null,withStateLock=fn=>fn(),now=()=>Date.now()}){
 const cfg=()=>publicConfig(config());
 const state=actor=>read(actor)||{prefs:defaults(),device:null,cursor:0,days:{},quotaDay:null,levels:{}};
 const safeStatus=(actor,deviceId)=>{const s=state(actor),c=cfg(),raw=config()||{};return {configured:!!c,config:c,registered:!!s.device&&s.device.id===deviceId,prefs:s.prefs,billingConfigured:typeof raw.billingTable==="string"&&Array.isArray(raw.billingProjects)&&raw.billingProjects.length===2,quotaConfigured:raw.quotaEnabled===true,quotaStatus:actor==="fixture-admin"?s.quotaStatus||null:null,last:s.last||null}};
 function control(actor,action,p={}){
  if(!actors.includes(actor)||!activeMember(actor))return no("FORBIDDEN");
  const s=state(actor);
  if(action==="status"&&exact(p,["deviceId"])&&id(p.deviceId))return ok(safeStatus(actor,p.deviceId));
  if(action==="register"&&exact(p,["deviceId","token"])&&id(p.deviceId)&&tokenOK(p.token)){
   if(!cfg())return no("PUSH_NOT_CONFIGURED");
   if(actors.some(a=>a!==actor&&state(a).device?.token===p.token))return no("DEVICE_IN_USE");
   if(s.device?.id!==p.deviceId||s.device?.token!==p.token){s.cursor=headSequence();s.device={id:p.deviceId,token:p.token};s.last=null;write(actor,s)}
   return ok(safeStatus(actor,p.deviceId))
  }
  if(action==="remove"&&exact(p,["deviceId"])&&id(p.deviceId)){
   if(s.device?.id===p.deviceId){s.device=null;write(actor,s)}return ok(safeStatus(actor,p.deviceId))
  }
  if(action==="prefs"&&exact(p,["deviceId","prefs"])&&id(p.deviceId)&&exact(p.prefs,Object.keys(defaults()))&&["toilet","billing","quota"].every(k=>typeof p.prefs[k]==="boolean")&&isTime(p.prefs.toiletTime)&&isTime(p.prefs.billingTime)){
   if(actor!=="fixture-admin"&&(p.prefs.billing||p.prefs.quota))return no("FORBIDDEN");
   s.prefs={...p.prefs};write(actor,s);return ok(safeStatus(actor,p.deviceId))
  }
  if(action==="test"&&exact(p,["deviceId"])&&id(p.deviceId)){
   if(!cfg()||s.device?.id!==p.deviceId)return no("PUSH_NOT_REGISTERED");
   const z=send(s.device.token,{body:"アプリを閉じていても届く端末通知のテストです。",tag:"nyanz-test-"+Math.floor(now()/1000)});
   if(z.invalid){s.device=null;write(actor,s)}return z.ok?ok(safeStatus(actor,p.deviceId)):no(z.code||"PUSH_SEND_FAILED")
  }
  return no("VALIDATION_ERROR")
 }
 function tick(){
  if(!cfg())return ok({sent:0,disabled:true});
  const at=now(),day=jst(at).slice(0,10);if(!actors.some(a=>activeMember(a)&&state(a).device))return ok({sent:0,failed:0});const limit=headSequence();let sent=0,failed=0;
  for(const actor of actors){
   if(!activeMember(actor))continue;
   let s=state(actor);if(!s.device)continue;
   const device={...s.device};
   const stillBound=()=>{const current=state(actor);return activeMember(actor)&&current.device?.id===device.id&&current.device.token===device.token};
   const persist=()=>withStateLock(()=>{if(!stillBound())return false;const current=state(actor);write(actor,{...current,cursor:s.cursor,days:s.days,quotaDay:s.quotaDay,levels:s.levels,quotaCheckedAt:s.quotaCheckedAt??null,quotaStatus:s.quotaStatus??null,last:s.last||null});return true});
   const deliver=(body,tag)=>{
    if(!stillBound())return false;
    const z=send(device.token,{body,tag});s.last={at,code:z.ok?"ACCEPTED":z.code||"PUSH_SEND_FAILED"};
    if(z.invalid)withStateLock(()=>{const current=state(actor);if(current.device?.token===device.token){current.device=null;current.last=s.last;write(actor,current)}});
    if(z.ok)sent++;else failed++;return z.ok
   };
   // Only IDs after enrollment. Bound the reads to 24 IDs per account/tick.
   const end=Math.min(limit,s.cursor+24),prefs=end>s.cursor?readPrefs(actor):null;
   const rows=end>s.cursor?readBatch(actor,s.cursor+1,end):[];
   const byId=new Map(rows.map(n=>[Number(n.id.slice(13)),n]));
   for(let seq=s.cursor+1;seq<=end;seq++){
    const n=byId.get(seq);
    if(n&&n.userId===actor&&summaries[n.kind]&&prefs?.[n.kind]?.push===true&&n.delivery?.pushState==="not_connected"&&!n.readAt&&validDate(n.createdAt)&&at-Date.parse(n.createdAt)<=86400000&&at>=Date.parse(n.createdAt)){
     if(!deliver(summaries[n.kind],"nyanz-"+n.id)){persist();break}
    }
    s.cursor=seq;if(!persist())break;
   }
   if(!stillBound())continue;
   // Daily reminders, one per JST day, no past-day catch-up.
   if(s.prefs.toilet&&dailyDue(at,s.prefs.toiletTime,s.days.toilet)){
    if(deliver("みゃーのトイレ掃除の時間です。","nyanz-toilet-"+day))s.days.toilet=day;persist()
   }
   if(actor==="fixture-admin"&&s.prefs.billing&&dailyDue(at,s.prefs.billingTime,s.days.billing)){
    const configured=typeof config()?.billingTable==="string"&&Array.isArray(config()?.billingProjects)&&config().billingProjects.length===2;
    let bill=null;try{if(configured)bill=readBilling(at)}catch{}
    if(!bill){if(deliver(configured?"クラウド利用額はまだ取得できません。請求データの反映または設定を確認してください。":"クラウド利用額：請求データ連携は未設定です。","nyanz-billing-"+day))s.days.billing=day;persist()}
    else{const fmt=bill.currency==="JPY"?Math.round(bill.amount).toLocaleString("ja-JP")+"円":bill.amount.toFixed(2)+" "+bill.currency;
     if(deliver("今月のクラウド利用額（反映済み・税等除く場合あり）："+fmt,"nyanz-billing-"+day))s.days.billing=day;persist()
    }
   }
   if(actor==="fixture-admin"&&s.prefs.quota&&config()?.quotaEnabled===true&&(!Number.isFinite(s.quotaCheckedAt)||at-s.quotaCheckedAt>=3600000)){
    let q=null;try{q=readQuota(at)}catch{}
    const limits={reads:50000,writes:20000,deletes:20000,storage:1073741824};
    const metrics=Array.isArray(q?.metrics)?q.metrics.filter(v=>Object.hasOwn(limits,v.key)&&v.limit===limits[v.key]&&Number.isFinite(v.value)&&v.value>=0).map(v=>({key:v.key,value:v.value,limit:v.limit})):[];
    s.quotaStatus={at,code:metrics.length===4?"OK":metrics.length?"PARTIAL":"UNAVAILABLE",metrics};
    s.quotaCheckedAt=at;if(q&&typeof q.day==="string"&&Array.isArray(q.metrics)){
     if(s.quotaDay!==q.day){s.quotaDay=q.day;s.levels={}}
     for(const v of metrics){
      if(!["reads","writes","deletes","storage"].includes(v.key))continue;
      const level=quotaLevel(v.value,v.limit);
      if(level>(s.levels[v.key]||0)&&deliver("Firestore "+({reads:"読み取り",writes:"書き込み",deletes:"削除",storage:"保存容量"})[v.key]+"：無料枠の目安 "+level+"％到達（集計遅延あり）","nyanz-quota-"+q.day+"-"+v.key+"-"+level)){s.levels[v.key]=level;persist()}
     }
    }
    persist();
   }
  }
  return ok({sent,failed})
 }
 return {control,tick}
}
function fcmMessage(token,{body,tag}){
 if(!tokenOK(token)||typeof body!=="string"||body.length>300||typeof tag!=="string"||tag.length>100)throw Error("PUSH_PAYLOAD");
 // Data-only payload; the existing same-origin service worker displays it exactly once.
 return {message:{token,data:{nyanz:"1",body,tag},webpush:{headers:{TTL:"3600",Urgency:"normal"}}}};
}
export {createPushDelivery,publicConfig,dailyDue,quotaLevel,billingQuery,parseBilling,fcmMessage};
