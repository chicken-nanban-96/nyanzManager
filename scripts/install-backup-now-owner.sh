#!/usr/bin/env bash
set -euo pipefail
umask 077
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/56734315c1596ba0ca698a369ae7a596deaf24d6/connected/live/releases/gcs-live-46b246577d-88/app/connected-google-config.mjs
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/backup-now-XXXXXXXX")
cd "$work"
mkdir current
cd current
clasp clone-script "$id"
cp -a . ../original
echo BACKUP_OK
curl -fsSL "$ui" -o ../live-config.mjs
did=$(python3 - <<'PY'
import pathlib,re
s=pathlib.Path('../live-config.mjs').read_text()
m=re.findall(r'https://script\.google\.com/macros/s/([A-Za-z0-9_-]+)/exec',s)
assert len(set(m))==1
print(m[0])
PY
)
clasp list-deployments | grep -Fq "$did"
cat > ../patch.json <<'NYANZ_PATCH'
[{"from":"lastCheckedAt:s.lastCheckedAt,history:s.history.map(({run,...v})=>v)","to":"lastCheckedAt:s.lastCheckedAt,active:s.active?{phase:s.active.phase,offset:s.active.offset,paused:s.active.paused,generation:s.active.generation}:null,history:s.history.map(({run,...v})=>v)"},{"from":"    s.lastStep={at,code:r.ok?\"OK\":r.code,complete:!!complete,progress:x.progress??null,total:x.total??null,sourceGeneration:x.sourceGeneration??null,backupGeneration:plan.generation};\n    if(!r.ok){if(r.code!==\"BUSY\")s.active.paused=true;save(s);return r}","to":"    const prev=s.lastStep,matching=prev?.backupGeneration===plan.generation&&prev?.phase===plan.phase;\n    s.lastStep={at,code:r.ok?\"OK\":r.code,phase:plan.phase,complete:!!complete,progress:x.progress??(matching?prev.progress:null),total:x.total??(matching?prev.total:null),sourceGeneration:x.sourceGeneration??(matching?prev.sourceGeneration:null),backupGeneration:plan.generation,reason:x.reason??null,fileProgress:x.fileProgress??null,fileBytes:x.fileBytes??null};\n    if(!r.ok){\n     if(r.code===\"BUSY\"&&plan.phase===\"capture\"&&int(x.progress)&&int(x.total)&&x.progress>=plan.offset&&x.progress<=x.total)s.active.offset=x.progress;\n     if(r.code!==\"BUSY\")s.active.paused=true;\n     save(s);return r\n    }"},{"from":"const raw=archive.copyOriginal(bin(meta),e.ref,meta);assert(rawOK(raw,meta),\"WRITE_FAILED\");","to":"let raw;try{raw=archive.copyOriginal(bin(meta),e.ref,meta)}catch(err){if(err?.message!==\"BUSY\")throw err;const chunk=int(err.fileProgress)&&int(err.fileBytes)&&err.fileBytes===meta.size&&err.fileProgress<=err.fileBytes;return {ok:false,code:\"BUSY\",data:{progress,total:m.media.length,sourceGeneration:m.sourceGeneration,...(chunk?{reason:\"copy_chunk\",fileProgress:err.fileProgress,fileBytes:err.fileBytes}:{})}}}assert(rawOK(raw,meta),\"WRITE_FAILED\");"},{"from":" if(!z.complete)throw Error(\"BUSY\");\n return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)","to":" if(!z.complete){const err=Error(\"BUSY\");err.fileProgress=z.offset;err.fileBytes=m.size;throw err}\n return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)"},{"from":"const save=s=>writeState(copy(s)),status=s=>({configured:true,schedule:s.schedule,","to":"const save=s=>writeState(copy(s)),status=s=>({configured:true,manualImmediate:true,restartRequested:s.restartRequested===true,schedule:s.schedule,"},{"from":"if(action===\"request\"){if(s.requestedAt===null)s.requestedAt=now();if(s.active)s.active.paused=false;save(s);return ok(status(s))}","to":"if(action===\"request\"){\n    if(p.fresh===true&&s.active){s.restartRequested=true;s.requestedAt=now()}\n    else if(s.requestedAt===null)s.requestedAt=now();\n    if(s.active)s.active.paused=false;save(s);return ok(status(s))\n   }"},{"from":"function tick(){\n  try{return withWorkerLock(()=>{","to":"function tick({manual=false}={}){\n  try{return withWorkerLock(()=>{"},{"from":"    if(!s.active&&!due)return null;\n    if(!s.active){const run=uuid();if(typeof run!==\"string\"||!/^[A-Za-z0-9_-]{1,100}$/.test(run))throw Error(\"INVALID_CONFIG\");s.active={run,generation:s.next++,phase:\"capture\",offset:0,paused:false};save(s)}\n    if(s.active.paused)return null;return copy(s.active)","to":"    if(!s.active&&!due&&!s.restartRequested)return null;\n    let fresh=false;\n    if(!s.active||s.restartRequested===true){const run=uuid();if(typeof run!==\"string\"||!/^[A-Za-z0-9_-]{1,100}$/.test(run))throw Error(\"INVALID_CONFIG\");s.active={run,generation:s.next++,phase:\"capture\",offset:0,paused:false};delete s.restartRequested;fresh=true;save(s)}\n    if(s.active.paused)return null;return {...copy(s.active),fresh}"},{"from":"sourcePort,maxFiles:2,offset:plan.offset","to":"sourcePort,maxFiles:manual?(plan.fresh?0:1):2,offset:plan.offset"},{"from":"if(s.requestedAt!==null&&s.requestedAt<=at)s.requestedAt=null;","to":"if(s.requestedAt!==null&&s.requestedAt<=at&&!s.restartRequested)s.requestedAt=null;"},{"from":"s.active=null;s.requestedAt=null;s.lastCheckedAt=now();save(s);","to":"s.active=null;s.requestedAt=null;delete s.restartRequested;s.lastCheckedAt=now();save(s);"},{"from":"int(maxFiles)&&maxFiles>=1&&maxFiles<=20","to":"int(maxFiles)&&maxFiles<=20"},{"from":"     if(!exact(p,[]))return no(\"VALIDATION_ERROR\");\n     if(typeof backupControl!==\"function\")return no(\"NOT_IMPLEMENTED\");\n     if(r.action===\"backup.request\"&&u.role!==\"admin\")return no(\"FORBIDDEN\");\n     return backupControl(r.action===\"backup.request\"?\"request\":\"status\");","to":"     const request=r.action===\"backup.request\";\n     if(!exact(p,[])&&!(request&&exact(p,[\"fresh\"])&&typeof p.fresh===\"boolean\"))return no(\"VALIDATION_ERROR\");\n     if(typeof backupControl!==\"function\")return no(\"NOT_IMPLEMENTED\");\n     if(request&&u.role!==\"admin\")return no(\"FORBIDDEN\");\n     return backupControl(request?\"request\":\"status\",p);"},{"from":"  return p03gServer_(d,{http:true}).handle(body);\n }catch{return response(\"MAINTENANCE\")}\n}\nfunction p03gLiveDeps_","to":"  const raw=p03gServer_(d,{http:true}).handle(body);\n  // The authenticated gateway has returned and released the request lock.\n  // Only an authorized, successful backup request may start the worker now.\n  if(body.length<=8192&&body.includes(\"backup.request\")){\n   const req=JSON.parse(body),reply=JSON.parse(raw);\n   if(req.action===\"backup.request\"&&reply.ok===true&&nfRoute_(d)){\n    const step=nfBackupTick_(d,{manual:true});\n    let latest=reply.data;\n    try{const z=nfLock_(d.lock,()=>nfBackup_(d,nfState_(d)).control(\"status\"));if(z.ok)latest=z.data}catch{}\n    return JSON.stringify({...reply,data:{...latest,manualStart:{code:step.code,at:d.nowMs(),complete:step.data?.complete===true}}})\n   }\n  }\n  return raw;\n }catch{return response(\"MAINTENANCE\")}\n}\nfunction p03gLiveDeps_"},{"from":"function nfBackupTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),\"DISABLED\");nfDailyMaintenance_(d);const due=nfBackupDue_(nfBackupState_(d.properties),d.nowMs());const r=due?nfBackup_(d,nfState_(d),{worker:true}).tick():{ok:true,code:\"NOT_DUE\"};nfLock_(d.lock,()=>nfBackupContinuation_(d));return r}catch(e){return nfError_(e)}}","to":"function nfBackupTick_(d,{manual=false}={}){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),\"DISABLED\");nfDailyMaintenance_(d);const due=nfBackupDue_(nfBackupState_(d.properties),d.nowMs());const r=due?nfBackup_(d,nfState_(d),{worker:true}).tick({manual}):{ok:true,code:\"NOT_DUE\"};nfLock_(d.lock,()=>nfBackupContinuation_(d));return r}catch(e){return nfError_(e)}}"},{"from":"return !!(s.active?!s.active.paused:s.requestedAt!==null||days&&(s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000))","to":"return !!(s.restartRequested===true||(s.active?!s.active.paused:s.requestedAt!==null||days&&(s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000)))"},{"from":"liveReconcileMaintenanceTrigger_(\"tickNyanzBackupContinuation\",!!(s.active?!s.active.paused:s.requestedAt!==null),5)","to":"liveReconcileMaintenanceTrigger_(\"tickNyanzBackupContinuation\",!!(s.restartRequested===true||(s.active?!s.active.paused:s.requestedAt!==null)),5)"}]
NYANZ_PATCH
python3 - <<'PY'
from pathlib import Path
import json
files=[p for p in Path('.').iterdir() if p.suffix in ('.js','.gs')]
assert not any(p.stem=='ReservationSetup' for p in files), 'Unexpected credential setup file; stop without uploading'
matches=[p for p in files if 'const nyanzLiveArchive_=(()=>{' in p.read_text() and 'const nyanzLiveBackup_=(()=>{' in p.read_text()]
assert len(matches)==1, 'Expected one existing native backend file; stop'
p=matches[0]; s=p.read_text()
for x in json.loads(Path('../patch.json').read_text()):
 old,new=x['from'],x['to']
 if s.count(old)==1 and s.count(new)==0:
  s=s.replace(old,new)
 elif s.count(old)==0 and s.count(new)==1:
  pass
 else:
  raise AssertionError('Existing backend differs; stop without uploading')
p.write_text(s)
for q in Path('.').iterdir():
 if q.is_file() and q!=p: assert q.read_bytes()==(Path('../original')/q.name).read_bytes()
print('PATCH_OK')
PY
for file in ./*.js ./*.gs; do
 if [ -f "$file" ]; then node --check < "$file"; fi
done
echo SYNTAX_OK
clasp push --force
echo PUSH_OK
mkdir ../verify
(cd ../verify && clasp clone-script "$id")
python3 - <<'PY'
from pathlib import Path
root=Path('../verify')
for p in Path('.').iterdir():
 if p.suffix in ('.js','.gs','.json') and p.name!='.clasp.json':
  assert (root/p.name).read_bytes()==p.read_bytes(), 'Remote file differs; stop before deploy'
print('REMOTE_VERIFIED')
PY
clasp update-deployment "$did" --description "NyanzManager immediate manual backup"
echo BACKUP_NOW_GAS_OK
echo "Backup: $work/original"
