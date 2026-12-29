#!/usr/bin/env bash
set -euo pipefail
umask 077
src=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager/cd716d49d7fd949cb9631e9fec727789bca088c5
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/bd5d3a75e628e3a4a290bf1fb7487bc3bd01c471/connected/live/releases/gcs-live-bfe60e9987-67/app/connected-google-config.mjs
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/reservation-XXXXXXXX")
cd "$work"
mkdir current
cd current
clasp clone-script "$id"
cp -a . ../original
echo BACKUP_OK
curl -fsSL "$src/src/reservation/all-availability.mjs" -o ../core.mjs
curl -fsSL "$src/gas/live/ReservationCandidate.gs" -o ../adapter.gs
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
python3 - <<'PY'
from pathlib import Path
import re,json
files=[p for p in Path('.').iterdir() if p.suffix in ('.js','.gs')]
a='return p03gServer_(d,{http:true}).handle(body);'
matches=[p for p in files if a in p.read_text()]
assert len(matches)==1,'Existing API hook not found; no changes made'
p=matches[0]
s=p.read_text()
assert s.count(a)==1 and 'function p03gRequest_(d,e)' in s
assert 'function reservationRequest_(' not in s and 'nyanzReservation_' not in s,'Already patched; stop'
assert 'https://www.googleapis.com/auth/script.external_request' in json.loads(Path('appsscript.json').read_text())['oauthScopes']
core=Path('../core.mjs').read_text()
core=re.sub(r'^export ', '',core,flags=re.M).replace('async function searchAvailability','function searchAvailability').replace('await transport.','transport.')
assert not re.search(r'\b(?:async|await)\b',re.sub(r'//[^\n]*','',core))
adapter=Path('../adapter.gs').read_text()
assert 'function reservationRequest_' in adapter
assert 'NYANZ_RESERVATION_ENABLE' in adapter
hook='if(body.length<=8192&&body.includes("reservation.search")){const reserved=reservationRequest_(d,e,body);if(reserved!==null)return reserved;}\n  '
p.write_text(s.replace(a,hook+a)+'\nconst nyanzReservation_=(()=>{\n'+core+'\nreturn {hospitals,planSearch,searchAvailability};\n})();\n'+adapter)
assert Path('appsscript.json').read_bytes()==Path('../original/appsscript.json').read_bytes()
for q in files:
 if q!=p: assert q.read_bytes()==(Path('../original')/q.name).read_bytes()
print('PATCH_OK')
PY
for file in ./*.js ./*.gs; do
  if [ -f "$file" ]; then node --check < "$file"; fi
done
echo SYNTAX_OK
clasp push --force
echo PUSH_OK
clasp update-deployment "$did" --description "NyanzManager reservation search disabled"
echo RESERVATION_GAS_OK
echo "Backup: $work/original"
