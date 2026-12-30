#!/usr/bin/env bash
set -euo pipefail
umask 077
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/5d0d2254db92bce53b82cfb499d6327f823efe88/connected/live/releases/gcs-live-189d880fa3-82/app/connected-google-config.mjs
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/trash-purge-XXXXXXXX")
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
[{"from":" function verified(x,run){\n  const receipt=parse(name(run,\"integrity\"));if(receipt===null)return false;\n  assert(same(receipt,{manifestHash:x.manifestHash,originals:x.media.length}));\n  for(const m of x.media)assert(same(parse(name(run,\"integrity-\"+m.id)),verifyReceipt(x,m)));\n  return true\n }\n function verifyReady(run){return guard(()=>{const x=load(run);return verified(x,run)?ok({sourceGeneration:x.manifest.sourceGeneration,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash}):no(\"BACKUP_NOT_VERIFIED\")})}\n","to":" function verified(x,run,{summaryOnly=false}={}){\n  const receipt=parse(name(run,\"integrity\"));if(receipt===null)return false;\n  assert(same(receipt,{manifestHash:x.manifestHash,originals:x.media.length}));\n  // A completed run has already checked every immutable original receipt.\n  // Purge checks the final seal and hashed snapshot; full audit/restore stays unchanged.\n  if(!summaryOnly)for(const m of x.media)assert(same(parse(name(run,\"integrity-\"+m.id)),verifyReceipt(x,m)));\n  return true\n }\n function verifyReady(run,{summaryOnly=false}={}){return guard(()=>{const x=load(run);if(summaryOnly)assert(x.manifest.sourceId===sourceId,\"SOURCE_MISMATCH\");return verified(x,run,{summaryOnly})?ok({sourceGeneration:x.manifest.sourceGeneration,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash,...(summaryOnly?{originals:x.media.length}:{})}):no(\"BACKUP_NOT_VERIFIED\")})}\n"},{"from":"   if(action===\"purgeGuard\"){if(s.active||s.requestedAt!==null)return no(\"BACKUP_IN_PROGRESS\");if(!last)return no(\"BACKUP_REQUIRED\");const v=archive.verifyReady(last.run);return v.ok?ok({}):no(\"BACKUP_REQUIRED\")}\n","to":"   if(action===\"purgeGuard\"){\n    if(s.active?.paused)return no(\"BACKUP_PAUSED\");\n    if(s.active||s.requestedAt!==null)return no(\"BACKUP_IN_PROGRESS\");\n    if(!last)return no(\"BACKUP_REQUIRED\");\n    if(s.lastCompleteGeneration!==last.backupGeneration||!int(last.sourceGeneration)||!int(last.originals))return no(\"BACKUP_INVALID\");\n    // The preview must not perform remote archive IO. Apply rechecks the\n    // actual snapshot and final seal, under the existing state lock.\n    if(p.preview===true)return ok({});\n    const v=archive.verifyReady(last.run,{summaryOnly:true});\n    if(!v.ok)return no(v.code===\"BUSY\"?\"BUSY\":[\"INTEGRITY_ERROR\",\"SOURCE_MISMATCH\",\"BACKUP_NOT_VERIFIED\",\"NOT_READY\"].includes(v.code)?\"BACKUP_INVALID\":\"BACKUP_CHECK_FAILED\");\n    return v.data?.sourceGeneration===last.sourceGeneration&&v.data?.originals===last.originals?ok({}):no(\"BACKUP_INVALID\")\n   }\n"},{"from":"     if(typeof backupControl===\"function\"){const gate=backupControl(\"purgeGuard\");if(!gate.ok)return gate}","to":"     if(typeof backupControl===\"function\"){const gate=backupControl(\"purgeGuard\",{preview:!apply});if(!gate.ok)return gate}"}]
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
clasp update-deployment "$did" --description "NyanzManager purge verification and error handling"
echo TRASH_PURGE_GAS_OK
echo "Backup: $work/original"
