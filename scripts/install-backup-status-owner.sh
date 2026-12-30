#!/usr/bin/env bash
set -euo pipefail
umask 077
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/56734315c1596ba0ca698a369ae7a596deaf24d6/connected/live/releases/gcs-live-46b246577d-88/app/connected-google-config.mjs
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/backup-status-XXXXXXXX")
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
[{"from":"lastCheckedAt:s.lastCheckedAt,history:s.history.map(({run,...v})=>v)","to":"lastCheckedAt:s.lastCheckedAt,active:s.active?{phase:s.active.phase,offset:s.active.offset,paused:s.active.paused,generation:s.active.generation}:null,history:s.history.map(({run,...v})=>v)"},{"from":"    s.lastStep={at,code:r.ok?\"OK\":r.code,complete:!!complete,progress:x.progress??null,total:x.total??null,sourceGeneration:x.sourceGeneration??null,backupGeneration:plan.generation};\n    if(!r.ok){if(r.code!==\"BUSY\")s.active.paused=true;save(s);return r}","to":"    const prev=s.lastStep,matching=prev?.backupGeneration===plan.generation&&prev?.phase===plan.phase;\n    s.lastStep={at,code:r.ok?\"OK\":r.code,phase:plan.phase,complete:!!complete,progress:x.progress??(matching?prev.progress:null),total:x.total??(matching?prev.total:null),sourceGeneration:x.sourceGeneration??(matching?prev.sourceGeneration:null),backupGeneration:plan.generation,reason:x.reason??null,fileProgress:x.fileProgress??null,fileBytes:x.fileBytes??null};\n    if(!r.ok){\n     if(r.code===\"BUSY\"&&plan.phase===\"capture\"&&int(x.progress)&&int(x.total)&&x.progress>=plan.offset&&x.progress<=x.total)s.active.offset=x.progress;\n     if(r.code!==\"BUSY\")s.active.paused=true;\n     save(s);return r\n    }"},{"from":"const raw=archive.copyOriginal(bin(meta),e.ref,meta);assert(rawOK(raw,meta),\"WRITE_FAILED\");","to":"let raw;try{raw=archive.copyOriginal(bin(meta),e.ref,meta)}catch(err){if(err?.message!==\"BUSY\")throw err;const chunk=int(err.fileProgress)&&int(err.fileBytes)&&err.fileBytes===meta.size&&err.fileProgress<=err.fileBytes;return {ok:false,code:\"BUSY\",data:{progress,total:m.media.length,sourceGeneration:m.sourceGeneration,...(chunk?{reason:\"copy_chunk\",fileProgress:err.fileProgress,fileBytes:err.fileBytes}:{})}}}assert(rawOK(raw,meta),\"WRITE_FAILED\");"},{"from":" if(!z.complete)throw Error(\"BUSY\");\n return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)","to":" if(!z.complete){const err=Error(\"BUSY\");err.fileProgress=z.offset;err.fileBytes=m.size;throw err}\n return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)"}]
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
clasp update-deployment "$did" --description "NyanzManager detailed backup progress"
echo BACKUP_STATUS_GAS_OK
echo "Backup: $work/original"
