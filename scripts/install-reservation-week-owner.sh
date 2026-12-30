#!/usr/bin/env bash
set -euo pipefail
umask 077
old=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager/cd716d49d7fd949cb9631e9fec727789bca088c5
new=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager/3cf2eafdd7c9ad3892d28304518b748e984d8960
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/87ae853434d124007dece4f8ce4de5169bc6399f/connected/live/releases/gcs-live-b820e61631-70/app/connected-google-config.mjs
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/reservation-week-XXXXXXXX")
cd "$work"
mkdir current
cd current
clasp clone-script "$id"
# The previous setup helper contains credentials and must never be deployed.
# Remove only that exact helper; preserve every other file.
python3 - <<'PY'
from pathlib import Path
for name in ('ReservationSetup.js','ReservationSetup.gs'):
 p=Path(name)
 if p.is_file():
  assert 'function setupNyanzReservation(' in p.read_text(), 'Unexpected setup file; stop'
  p.unlink()
print('TEMP_SETUP_CLEARED')
PY
cp -a . ../original
echo BACKUP_OK
for kind in old new; do
 if [ "$kind" = old ]; then src=$old; else src=$new; fi
 curl -fsSL "$src/src/reservation/all-availability.mjs" -o "../$kind-core.mjs"
 curl -fsSL "$src/gas/live/ReservationCandidate.gs" -o "../$kind-adapter.gs"
done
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
import re
files=[p for p in Path('.').iterdir() if p.suffix in ('.js','.gs')]
assert not any(p.stem=='ReservationSetup' for p in files), 'Remove temporary credential setup file first'
anchor='const nyanzReservation_=(()=>{'
matches=[p for p in files if anchor in p.read_text()]
assert len(matches)==1,'Expected existing reservation adapter'
p=matches[0]; s=p.read_text()
def bundle(kind):
 c=Path('../'+kind+'-core.mjs').read_text()
 c=re.sub(r'^export ', '',c,flags=re.M)
 if kind=='old':
  c=c.replace('async function searchAvailability','function searchAvailability').replace('await transport.','transport.')
  exports='hospitals,planSearch,searchAvailability'
 else:
  c=c.replace('async function ','function ').replace('await transport.','transport.').replace('await loginSession(','loginSession(')
  exports='hospitals,planSearch,searchAvailability,planHandoff,prepareWeekHandoff'
 assert not re.search(r'\b(?:async|await)\b',re.sub(r'//[^\n]*','',c))
 return '\n'+anchor+'\n'+c+'\nreturn {'+exports+'};\n})();\n'+Path('../'+kind+'-adapter.gs').read_text()
old= bundle('old').strip()
new= bundle('new').strip()
assert s.count(old)==1,'Existing reservation source differs; stop without uploading'
hook='body.length<=8192&&body.includes("reservation.search")'
assert s.count(hook)==1,'Request hook differs; stop without uploading'
s=s.replace(old,new).replace(hook,'body.length<=8192&&(body.includes("reservation.search")||body.includes("reservation.openWeek"))')
p.write_text(s)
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
# Verify the actual remote project after push, not just the local directory.
mkdir ../verify
(cd ../verify && clasp clone-script "$id")
python3 - <<'PY'
from pathlib import Path
root=Path('../verify')
assert not any(p.stem=='ReservationSetup' for p in root.iterdir()), 'Setup helper still exists remotely; stop before deploy'
for p in Path('.').iterdir():
 if p.suffix in ('.js','.gs','.json') and p.name!='.clasp.json':
  assert (root/p.name).read_bytes()==p.read_bytes(), 'Remote file differs; stop before deploy'
print('REMOTE_VERIFIED')
PY
clasp update-deployment "$did" --description "NyanzManager authenticated weekly reservation handoff"
# Clear only copies of the credential setup helper from our reservation-week
# working/backup folders, including the earlier failed upgrade.
python3 - <<'PY'
from pathlib import Path
root=Path.home()/'nyanz-gas-backups'
for folder in root.glob('reservation-week-*'):
 for sub in ('current','original','verify'):
  for name in ('ReservationSetup.js','ReservationSetup.gs'):
   p=folder/sub/name
   if p.is_file() and not p.is_symlink() and 'function setupNyanzReservation(' in p.read_text():
    p.unlink()
print('TEMP_SETUP_BACKUPS_CLEARED')
PY
echo RESERVATION_WEEK_GAS_OK
echo "Backup: $work/original"
