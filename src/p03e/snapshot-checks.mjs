function snapshotChecks({fresh,restore,makeJournal,hash,hashBytes,byteSize,detectMedia}){
 let seq=0;const rows=[],test=(name,fn)=>{try{rows.push({name,ok:!!fn()})}catch(e){rows.push({name,ok:false,error:e.message})}};
 function backend(){let head=null,held=false,fault="",blobs=new Map();return {withLock(fn){if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}},putBlob(t){if(fault==="blob"){fault="";throw Error("WRITE_FAILED")}const k="blob-"+ ++seq;blobs.set(k,t);return k},getBlob:k=>blobs.get(k),readHead:()=>head?JSON.parse(JSON.stringify(head)):null,writeHead(h){if(fault==="head"){fault="";throw Error("WRITE_FAILED")}head=JSON.parse(JSON.stringify(h));if(fault==="after"){fault="";throw Error("WRITE_FAILED")}},fault:x=>fault=x,corrupt(){blobs.set(head.manifest.key,"damaged")},corruptMedia(){const m=JSON.parse(blobs.get(head.manifest.key));blobs.set(m.media[0].chunks[0].key,"damaged")},count:()=>blobs.size,manifest:()=>JSON.parse(blobs.get(head.manifest.key))}}
 const setup=(resolveMedia=()=>null,reuseParts=false)=>{const d=fresh(),port=backend(),j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,resolveMedia,chunkBytes:16,reuseParts});if(!j.initialize(d.snapshot()).ok)throw Error("init");return {d,port,j}};
 test("whole-app snapshot reload: records, history, settings and operation replay",()=>{const {d,j}=setup(),p={catId:"cat-a",hospitalId:"hospital-a",number:"0012"},a=d.save("chartNumber",p,null,"snapshot-card");if(!a.ok||!d.updateSettings({recordFormats:{visit:"list",examination:"full"}}).ok)return false;const c=d.list("concern")[0],z=d.appendConcern(c,"fixture history","2026-12-21","snapshot-entry");if(!z.ok||!j.commit(d.snapshot(),0).ok)return false;const read=j.readCurrent();if(!read.ok)return false;const x=restore(read.data.snapshot);return x.get("chartNumber",a.item.id).number==="0012"&&x.settings().recordFormats.visit==="list"&&x.get("concern",c.id).entries.length===1&&x.save("chartNumber",p,null,"snapshot-card").item.id===a.item.id&&x.list("chartNumber").length===1&&x.historyFor("concern",c.id).length===2});
 test("v3 initialization to v4 delta: unchanged parts stay byte-identical, two new blobs",()=>{const {d,j,port}=setup(()=>null,true),old=port.manifest(),count=port.count();if(old.schemaVersion!==3||!d.updateSettings({recordFormats:{visit:"list",examination:"full"}}).ok)return false;const z=j.commit(d.snapshot(),0),m=port.manifest();if(!z.ok||m.schemaVersion!==4||port.count()-count!==2||m.parts.notes.key===old.parts.notes.key)return false;for(const k of ["domain","medical","notifications"])if(m.parts[k].key!==old.parts[k].key)return false;const next=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true});const v=next.readCurrent();return v.ok&&v.data.generation===1&&restore(v.data.snapshot).settings().recordFormats.visit==="list"});
 test("v4 failed changed-shard write keeps v3 data",()=>{const {d,j,port}=setup(()=>null,true);d.updateSettings({recordFormats:{visit:"list",examination:"full"}});port.fault("blob");return j.commit(d.snapshot(),0).code==="WRITE_FAILED"&&port.manifest().schemaVersion===3&&j.readCurrent().data.generation===0});
 test("v4 unchanged part corruption fails closed on new read",()=>{const {d,j,port}=setup(()=>null,true);d.updateSettings({recordFormats:{visit:"list",examination:"full"}});if(!j.commit(d.snapshot(),0).ok)return false;const key=port.manifest().parts.domain.key;const original=port.getBlob;port.getBlob=k=>k===key?"damaged":original(k);return j.readCurrent().code==="INTEGRITY_ERROR"});
 test("v4 to compact v5 keeps records, drafts, original bytes; one new metadata blob",()=>{const {d,j,port}=setup(()=>null,true);d.updateSettings({recordFormats:{visit:"list",examination:"full"}});if(!j.commit(d.snapshot(),0).ok)return false;const legacy=j.readCurrent(),n=port.count(),next=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true,compact:true});if(!legacy.ok||port.manifest().schemaVersion!==4)return false;const x=restore(legacy.data.snapshot);x.updateSettings({recordFormats:{visit:"card",examination:"full"}});const z=next.commit(x.snapshot(),1),v=next.readCurrent();return z.ok&&v.ok&&v.data.generation===2&&port.manifest().schemaVersion===5&&port.count()-n===1&&JSON.stringify(v.data.snapshot)===JSON.stringify(x.snapshot())});
 test("compact v5 write failure and manifest corruption preserve fail-closed behavior",()=>{const {d,port}=setup(),j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true,compact:true});d.updateSettings({recordFormats:{visit:"list",examination:"full"}});port.fault("blob");if(j.commit(d.snapshot(),0).code!=="WRITE_FAILED"||j.readCurrent().data.generation!==0||!j.commit(d.snapshot(),0).ok)return false;port.corrupt();return j.readCurrent().code==="INTEGRITY_ERROR"});
 test("compact size ceiling falls back to shards and reads old format",()=>{const {d,port}=setup(),s=d.snapshot();const maxBytes=Math.max(...["domain","medical","notes","notifications"].map(k=>byteSize(JSON.stringify({kind:k,generation:1,state:s[k]}))))+200;const j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true,compact:true,maxBytes});d.updateSettings({recordFormats:{visit:"list",examination:"full"}});return j.commit(d.snapshot(),0).ok&&port.manifest().schemaVersion===4&&j.readCurrent().ok});
 test("metadata shard above 2MiB splits into verified fragments; compact old generations remain readable",()=>{
  const {d,port}=setup(),large=restore(d.snapshot());
  for(let i=0;i<36;i++){const r=large.save("note",{title:"架空の大容量メモ "+i,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"猫の架空記録".repeat(5000)},null,"large-note-"+i);if(!r.ok)throw Error(r.code)}
  const state=large.snapshot();if(byteSize(JSON.stringify(state.notes))<=2*1024*1024)return false;
  const j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true,compact:true,deferMedia:true});
  const z=j.commit(state,0);if(!z.ok)throw Error(z.code);const h=port.manifest(),r=j.readCurrent({metadataOnly:true});if(!r.ok||h.schemaVersion!==6||h.parts.notes.segments.length<2||JSON.stringify(r.data.snapshot)!==JSON.stringify(state))return false;
  // Simulate a prior deployment that wrote 128 Ki-code-unit fragments.
  const raw=JSON.stringify(state.notes),mk=v=>{const t=JSON.stringify(v);return {key:port.putBlob(t),sha256:hash(t),bytes:byteSize(t)}},segments=[];
  for(let at=0;at<raw.length;at+=128*1024)segments.push(mk({offset:at,text:raw.slice(at,at+128*1024)}));
  const legacy={...h,parts:{...h.parts,notes:{units:raw.length,sha256:hash(raw),segments}}};
  port.writeHead({generation:1,manifest:mk(legacy)});
  const legacyRead=j.readCurrent({metadataOnly:true});if(!legacyRead.ok||JSON.stringify(legacyRead.data.snapshot)!==JSON.stringify(state))return false;
  const x=restore(legacyRead.data.snapshot);x.updateSettings({recordFormats:{visit:"card",examination:"full"}});if(!j.commit(x.snapshot(),1).ok)return false;const next=port.manifest();
  if(JSON.stringify(next.parts.domain)!==JSON.stringify(h.parts.domain)||JSON.stringify(next.mediaIndex)!==JSON.stringify(h.mediaIndex)||next.parts.notes.segments.length>=segments.length||JSON.stringify(j.readCurrent({metadataOnly:true}).data.snapshot)!==JSON.stringify(x.snapshot()))return false;
  if(next.parts.notes.segments.some(ref=>ref.bytes>2*1024*1024))return false;
  const old=port.getBlob,bad=next.parts.notes.segments[0].key;port.getBlob=k=>k===bad?"damaged":old(k);return j.readCurrent({metadataOnly:true}).code==="INTEGRITY_ERROR";
 });
 test("snapshot stale generation does not overwrite",()=>{const {d,j}=setup();d.updateSettings({recordFormats:{visit:"card",examination:"full"}});return j.commit(d.snapshot(),0).ok&&j.commit(d.snapshot(),0).code==="STALE_GENERATION"&&j.readCurrent().data.generation===1});
 test("failed shard write keeps previous generation",()=>{const {d,j,port}=setup();d.updateSettings({recordFormats:{visit:"card",examination:"full"}});port.fault("blob");return j.commit(d.snapshot(),0).code==="WRITE_FAILED"&&j.readCurrent().data.generation===0});
 test("ambiguous head result preserves old generation",()=>{const {d,j,port}=setup();d.updateSettings({recordFormats:{visit:"card",examination:"full"}});port.fault("head");return j.commit(d.snapshot(),0).code==="OUTCOME_UNKNOWN"&&j.readCurrent().data.generation===0});
 test("post-commit response loss resolved by readback",()=>{const {d,j,port}=setup();d.updateSettings({recordFormats:{visit:"card",examination:"full"}});port.fault("after");return j.commit(d.snapshot(),0).ok&&j.readCurrent().data.generation===1});
 test("corrupted manifest fails closed without reinitializing",()=>{const {d,j,port}=setup();port.corrupt();return j.readCurrent().code==="INTEGRITY_ERROR"&&j.initialize(d.snapshot()).code==="ALREADY_INITIALIZED"});
 test("invalid reference rejected before head moves",()=>{const {d,j}=setup(),s=d.snapshot();s.domain.shards.visit[0].hospitalId="missing";return j.commit(s,0).code==="INVALID_REFERENCE"&&j.readCurrent().data.generation===0});
 test("local media fails closed until media port exists",()=>{const {d,j}=setup(),s=d.snapshot();s.domain.shards.cat[0].photos=[{attachmentId:"local-unsupported"}];return j.commit(s,0).code==="MEDIA_NOT_CONNECTED"&&j.readCurrent().data.generation===0});
 test("unknown version rejected",()=>{const {d,j}=setup(),s=d.snapshot();s.schemaVersion=3;return j.commit(s,0).code==="SCHEMA_MISMATCH"});
 test("notification settings, read state and dedup survive journal reload",()=>{const {d,j}=setup(),a=d.actor,b=d.otherActor,first=d.notifications.list(a).data.items[0];if(!first||!d.notifications.mark(a,first.id).ok||!d.notifications.set(a,"anniversary",{app:true,leadMinutes:1440}).ok||!j.commit(d.snapshot(),0).ok)return false;const x=restore(j.readCurrent().data.snapshot);return x.notifications.list(a).data.unreadCount===0&&x.notifications.list(a).data.items[0].readAt!==null&&x.notifications.getSettings(a).data.anniversary.app&&!x.notifications.getSettings(b).data.anniversary.app&&x.notifications.generate([{kind:"other_update",occurrenceId:"fixture-update",at:Date.parse("2026-12-21T12:00:00Z"),recipients:[a,b],actor:b,target:{type:"note",id:x.list("note")[0].id}}]).data.count===0});
 test("notification owner mismatch rejected",()=>{const {d,j}=setup(),s=d.snapshot();s.notifications.inbox[d.actor][0].userId=d.otherActor;return j.commit(s,0).code==="INTEGRITY_ERROR"});
 const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,0,0,0,0]);
 const fixtureMedia=(id,bytes=png)=>({id,name:"fixture.png",mime:"image/png",ext:"png",bytes});
 // Synthetic snapshots only: the source model's local media codec is exercised separately.
 function attach(s,id){const c=s.domain.shards.cat[0];c.photos=[{id:"fixture-use",attachmentId:id,placement:"standalone",displayMode:"preview",previewSize:"medium",rank:0}];c.representativeUseId="fixture-use";return c}
 test("selective journal skips unrelated history and preserves private media ACL, legacy migration and integrity",()=>{
  const {d,port}=setup(id=>fixtureMedia(id)),s=d.snapshot();attach(s,"local-shared");
  s.drafts={generation:1,owners:{"fixture-admin":{sample:{id:"sample",revision:1,value:{attachmentId:"local-private"},updatedAt:"2026-12-22T00:00:00Z"}},"fixture-member":{}}};
  const j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,selectiveReads:true,deferMedia:true,reuseParts:true,resolveMedia:id=>fixtureMedia(id)});
  if(!j.commit(s,0).ok)return false;const m=port.manifest();if(m.schemaVersion!==7||JSON.stringify(j.readCurrent({metadataOnly:true}).data.snapshot)!==JSON.stringify(s))return false;
  const touched=[],get=port.getBlob;port.getBlob=k=>{touched.push(k);return get(k)};
  if(j.readGeneration().data!==1||touched.length!==1)return false;touched.length=0;
  const hidden=new Set(Object.entries(m.parts).filter(([k])=>/History$|Conflicts$|Ops$/.test(k)&&k!=="concernHistory").flatMap(([k,v])=>v.segments.map(r=>r.key)));
  const v=j.readViewCurrent();if(!v.ok||touched.some(k=>hidden.has(k))||JSON.stringify(v.data.snapshot.domain.shards)!==JSON.stringify(s.domain.shards)||v.data.snapshot.domain.history.length)return false;
  touched.length=0;const admin=j.readMediaCurrent("fixture-admin"),member=j.readMediaCurrent("fixture-member");if(!admin.ok||!member.ok||admin.data.media.length!==2||member.data.media.length!==1||member.data.media[0].id!=="local-shared"||touched.some(k=>hidden.has(k)))return false;
  touched.length=0;if(!j.readOriginal("local-shared",1).ok||touched.some(k=>hidden.has(k)))return false;
  const bad=m.parts.domainHistory.segments[0].key;port.getBlob=k=>k===bad?"damaged":get(k);return j.readViewCurrent().ok&&j.readMediaCurrent("fixture-member").ok&&j.readCurrent({metadataOnly:true}).code==="INTEGRITY_ERROR";
 });
 test("same-request selective save reuses verified metadata and checks new HEAD; cold reads detect corruption",()=>{
  const {d,port}=setup();let token=null;
  const j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,selectiveReads:true,deferMedia:true,reuseParts:true,requestScope:()=>token});
  if(!j.repartition().ok||port.manifest().schemaVersion!==7)return false;
  token={};const before=j.readCurrent({metadataOnly:true});if(!before.ok)return false;
  const poisoned=j.readCurrent({metadataOnly:true});poisoned.data.snapshot.domain.shards.cat[0].name="invalid alias";
  const x=restore(before.data.snapshot),visit=x.settings().recordFormats.visit==="card"?"list":"card";if(!x.updateSettings({recordFormats:{visit,examination:"full"}}).ok)return false;
  const old=port.manifest(),oldKeys=new Set([...Object.values(old.parts).flatMap(v=>v.segments.map(r=>r.key)),...old.mediaIndex.segments.map(r=>r.key),port.readHead().manifest.key]);
  const get=port.getBlob,touched=[];port.getBlob=k=>{touched.push(k);return get(k)};
  const z=j.commit(x.snapshot(),1);if(!z.ok||touched.some(k=>oldKeys.has(k)))return false;
  touched.length=0;const v=j.readViewCurrent(),full=j.readCurrent({metadataOnly:true});
  if(!v.ok||!full.ok||v.data.generation!==2||v.data.snapshot.domain.history.length||touched.length||JSON.stringify(full.data.snapshot)!==JSON.stringify(x.snapshot()))return false;
  const bad=port.manifest().parts.domainHistory.segments[0].key;
  j.clearRequestCache();token={};port.getBlob=k=>k===bad?"damaged":get(k);return j.readCurrent({metadataOnly:true}).code==="INTEGRITY_ERROR";
 });
 test("original media bytes survive chunked save and readback",()=>{const {d,j}=setup(id=>fixtureMedia(id)),s=d.snapshot();attach(s,"local-fixture");const z=j.commit(s,0);if(!z.ok)return false;const r=j.readCurrent();return r.ok&&r.data.media.length===1&&r.data.media[0].id==="local-fixture"&&r.data.media[0].bytes.length===png.length&&r.data.media[0].bytes.every((x,i)=>x===png[i])});
 test("compact original bytes and private draft survive reload",()=>{const {d,port}=setup(),j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,reuseParts:true,compact:true,resolveMedia:id=>fixtureMedia(id)}),s=d.snapshot();attach(s,"local-compact");s.drafts={generation:1,owners:{"fixture-admin":{sample:{id:"sample",revision:1,value:{title:"private"},updatedAt:"2026-12-22T00:00:00Z"}},"fixture-member":{}}};const z=j.commit(s,0),v=j.readCurrent();return z.ok&&v.ok&&port.manifest().schemaVersion===5&&v.data.snapshot.drafts.owners["fixture-admin"].sample.value.title==="private"&&String(v.data.media[0].bytes)===String(png)});
 test("historic originals survive replacing a photo; existing chunks reused",()=>{let available=true;const {d,j}=setup(id=>available||id==="local-new"?fixtureMedia(id):null),s=d.snapshot(),c=attach(s,"local-old");if(!j.commit(s,0).ok)return false;available=false;const before=JSON.parse(JSON.stringify(c));c.photos[0].attachmentId="local-new";c.revision++;s.domain.generation++;s.domain.history.push({recordId:c.id,type:"cat",before,after:JSON.parse(JSON.stringify(c)),actor:d.actor,at:"2026-12-21T12:00:00Z"});if(!j.commit(s,1).ok)return false;const x=j.readCurrent();return x.ok&&x.data.media.map(m=>m.id).sort().join(",")==="local-new,local-old"});
 test("metadata-only reads and unrelated commits defer original check; original reads and backup full reads still detect corruption",()=>{const {d,port}=setup(),j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,compact:true,deferMedia:true,resolveMedia:id=>fixtureMedia(id)}),s=d.snapshot();attach(s,"local-deferred");if(!j.commit(s,0).ok)return false;const a=j.readCurrent({metadataOnly:true});if(!a.ok||a.data.media[0].size!==png.length||Object.hasOwn(a.data.media[0],"bytes")||String(j.readOriginal("local-deferred",1).data.bytes)!==String(png))return false;port.corruptMedia();if(!j.readCurrent({metadataOnly:true}).ok||j.readOriginal("local-deferred",1).code!=="INTEGRITY_ERROR"||j.readCurrent().code!=="INTEGRITY_ERROR")return false;const next=restore(s);next.updateSettings({recordFormats:{visit:"list",examination:"full"}});return j.commit(next.snapshot(),1).ok&&j.readOriginal("local-deferred",2).code==="INTEGRITY_ERROR"});
 test("large profile stores more than 100 small originals while legacy profile remains bounded",()=>{
  const {d,port}=setup(),state=d.snapshot(),photos=Array.from({length:101},(_,i)=>({id:"use-"+i,attachmentId:"local-large-"+i,placement:"standalone",displayMode:"preview",previewSize:"medium",rank:i}));
  state.domain.shards.cat[0].photos=photos;state.domain.shards.cat[0].representativeUseId=photos[0].id;
  const large=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,compact:true,deferMedia:true,maxCommittedCount:150,resolveMedia:id=>fixtureMedia(id),chunkBytes:16});
  if(!large.commit(state,0).ok)return false;
  const meta=large.readCurrent({metadataOnly:true});return meta.ok&&meta.data.media.length===101&&large.readOriginalRange("local-large-100",1,0,8).ok;
 });
 test("large profile over 24MiB is metadata-readable and bounded single-original readable",()=>{
  const d=fresh(),port=backend(),state=d.snapshot(),size=9*1024*1024,bytes=new Uint8Array(size);bytes.set([255,216,255]);bytes.set([255,217],size-2);
  const ids=["local-large-a","local-large-b","local-large-c"];state.domain.shards.cat[0].photos=ids.map((id,i)=>({id:"large-use-"+i,attachmentId:id,placement:"standalone",displayMode:"preview",previewSize:"medium",rank:i}));state.domain.shards.cat[0].representativeUseId="large-use-0";
  const j=makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,compact:true,deferMedia:true,maxCommittedBytes:32*1024*1024,maxCommittedCount:200,resolveMedia:id=>({id,name:id+".jpg",mime:"image/jpeg",ext:"jpg",bytes})});
  const z=j.initialize(state);if(!z.ok)throw Error(z.code);const m=j.readCurrent({metadataOnly:true});if(!m.ok||m.data.media.reduce((n,x)=>n+x.size,0)!==3*size||j.readCurrent().code!=="SIZE_LIMIT")return false;
  const r=j.readOriginalRange(ids[2],0,size-2,2);return r.ok&&String(r.data.bytes)==="255,217";
 });
 test("corrupt original chunk is detected",()=>{const {d,j,port}=setup(id=>fixtureMedia(id)),s=d.snapshot();attach(s,"local-fixture");if(!j.commit(s,0).ok)return false;port.corruptMedia();return j.readCurrent().code==="INTEGRITY_ERROR"});
 test("media mismatch cannot advance the committed generation",()=>{const {d,j}=setup(id=>fixtureMedia(id,Uint8Array.of(1,2,3))),s=d.snapshot();attach(s,"local-fixture");return j.commit(s,0).code==="INTEGRITY_ERROR"&&j.readCurrent().data.generation===0});
 test("write failure while preparing original retains previous data",()=>{const {d,j,port}=setup(id=>fixtureMedia(id)),s=d.snapshot();attach(s,"local-fixture");port.fault("blob");return j.commit(s,0).code==="WRITE_FAILED"&&j.readCurrent().data.generation===0&&j.readCurrent().data.media.length===0});
 test("resume legacy seed checkpoint with bounded partial original and failed write",()=>{
  const d=fresh(),s=d.snapshot(),port=backend();let stage=null;
  port.readStageHead=()=>stage?JSON.parse(JSON.stringify(stage)):null;port.writeStageHead=h=>{stage=JSON.parse(JSON.stringify(h))};
  const cat=attach(s,"local-first");cat.photos.push({...cat.photos[0],id:"fixture-use-2",attachmentId:"local-second",rank:1});
  const originals=["local-first","local-second"].map(id=>fixtureMedia(id)),expected=originals.map(({bytes,...m})=>({...m,size:bytes.length,sha256:hashBytes(bytes)}));
  const make=()=>makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,compact:true,deferMedia:true});
  const opts={emptyDestination:()=>true};if(!make().initializeStep(s,expected,null,opts).ok)return false;
  if(make().initializeStep(s,expected,originals[0],opts).data.progress!==1)return false;
  const bounded={emptyDestination:()=>false,maxChunks:1},a=make().initializeStep(s,expected,originals[1],bounded);
  if(!a.ok||a.data.progress!==1||a.data.chunks!==1)return false;
  const prev=JSON.stringify(stage);port.fault("blob");if(make().initializeStep(s,expected,originals[1],bounded).code!=="WRITE_FAILED"||JSON.stringify(stage)!==prev)return false;
  if(make().initializeStep(s,expected,null,opts).data.chunks!==1)return false;
  if(make().initializeStep(s,expected,originals[1],{...bounded,shouldYield:()=>true}).data.chunks!==1)return false;
  if(make().initializeStep(s,expected,originals[1],bounded).data.chunks!==2)return false;
  if(make().initializeStep(s,expected,originals[1],bounded).data.progress!==2)return false;
  if(!make().initializeStep(s,expected,null,opts).data.complete)return false;
  const result=make().readCurrent();return result.ok&&result.data.media.length===2&&result.data.media.every(m=>String(m.bytes)===String(png));
 });
 test("native seed replaces legacy partial checkpoint without deleting or recopying completed raw files",()=>{
  const d=fresh(),s=d.snapshot(),port=backend();let stage=null,savedStage=null;const raw=new Map();
  port.readStageHead=()=>stage?JSON.parse(JSON.stringify(stage)):null;port.writeStageHead=h=>{stage=JSON.parse(JSON.stringify(h))};
  const cat=attach(s,"local-first");cat.photos.push({...cat.photos[0],id:"fixture-use-2",attachmentId:"local-second",rank:1});
  const originals=["local-first","local-second"].map(id=>fixtureMedia(id)),expected=originals.map(({bytes,...m})=>({...m,size:bytes.length,sha256:hashBytes(bytes)}));
  const make=()=>makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,compact:true,deferMedia:true});
  const opts={emptyDestination:()=>true};if(!make().initializeStep(s,expected,null,opts).ok||make().initializeStep(s,expected,originals[0],opts).data.progress!==1)return false;
  if(make().initializeStep(s,expected,originals[1],{...opts,maxChunks:1}).data.chunks!==1)return false;const oldStage=JSON.stringify(stage),oldCount=port.count();
  port.putOriginal=(m,b)=>{const key="raw-"+ ++seq;raw.set(key,new Uint8Array(b));return {key,sha256:m.sha256,bytes:m.size}};port.getOriginal=r=>raw.get(r.key);
  const nativeOpts={emptyDestination:()=>false,restartLegacy:true,onLegacyCheckpoint:h=>{savedStage=JSON.stringify(h)}};
  const a=make().initializeStep(s,expected,null,nativeOpts);if(!a.ok||!a.data.restartedNative||savedStage!==oldStage||port.count()<=oldCount||raw.size!==0)return false;
  for(let i=0;i<originals.length;i++){const r=make().initializeStep(s,expected,originals[i],nativeOpts);if(!r.ok||r.data.progress!==i+1||raw.size!==i+1)return false}
  if(!make().initializeStep(s,expected,null,nativeOpts).data.complete)return false;
  const r=make().readCurrent(),inventory=make().referenceInventory();return r.ok&&r.data.media.every(m=>String(m.bytes)===String(png))&&inventory.ok&&inventory.data.refs.filter(x=>x.key.startsWith("raw-")).length===2&&raw.size===2;
 });
 test("native rebuild can preserve a published legacy generation zero and reject edited snapshots",()=>{
  const d=fresh(),s=d.snapshot(),port=backend(),raw=new Map();let stage=null,priorHead=null;
  port.readStageHead=()=>stage?JSON.parse(JSON.stringify(stage)):null;port.writeStageHead=h=>{stage=JSON.parse(JSON.stringify(h))};
  attach(s,"local-legacy");const original=fixtureMedia("local-legacy"),{bytes,...m}=original,expected=[{...m,size:bytes.length,sha256:hashBytes(bytes)}];
  const make=()=>makeJournal({backend:port,mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,chunkBytes:16,compact:true,deferMedia:true,resolveMedia:()=>original});
  if(!make().initialize(s).ok)return false;const old=JSON.stringify(port.readHead());
  port.putOriginal=(m,b)=>{const key="raw-"+ ++seq;raw.set(key,new Uint8Array(b));return {key,sha256:m.sha256,bytes:m.size}};port.getOriginal=r=>raw.get(r.key);
  const opts={emptyDestination:()=>false,restartLegacy:true,onLegacyHead:h=>{priorHead=JSON.stringify(h)}};
  if(!make().initializeStep(s,expected,null,opts).ok||priorHead!==old)return false;
  if(make().initializeStep(s,expected,original,opts).data.progress!==1||JSON.stringify(port.readHead())!==old)return false;
  const done=make().initializeStep(s,expected,null,opts);if(!done.ok||done.data.generation!==1||raw.size!==1)return false;
  const r=make().readCurrent();return r.ok&&r.data.generation===1&&String(r.data.media[0].bytes)===String(bytes);
 });
 return rows;
}
export {snapshotChecks};
