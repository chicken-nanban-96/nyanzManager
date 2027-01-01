#!/usr/bin/env bash
set -euo pipefail
umask 077
# Pass the immutable candidate commit, not a moving branch.
ref=${1:?Candidate source commit required}
[[ "$ref" =~ ^[0-9a-f]{40}$ ]] || exit 1
src=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager/$ref
ui=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/d8fb66e5b9db6b7e0249aec9a15129fae887bd46/connected/live/releases/gcs-live-98b656c95e-91/app/connected-google-config.mjs
cfg="$HOME/.nyanz-push-config.json"
test -s "$cfg" || { echo "Run prepare-push-firebase-owner.sh first"; exit 1; }
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
mkdir -p "$HOME/nyanz-gas-backups"
work=$(mktemp -d "$HOME/nyanz-gas-backups/push-XXXXXXXX")
cd "$work"
mkdir current
cd current
clasp clone-script "$id"
cp -a . ../original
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
curl -fsSL "$src/src/p03e/push-delivery.mjs" -o ../push-core.mjs
curl -fsSL "$src/gas/live/PushCandidate.gs" -o ../push-adapter.gs
curl -fsSL "$src/scripts/push-gas-patches.json" -o ../patch.json
python3 - "$cfg" <<'PY'
from pathlib import Path
import json,re,sys
cfg=json.load(open(sys.argv[1]))
assert set(cfg)<=set(('firebase','vapidKey','quotaEnabled','billingTable','billingLocation','billingProjects'))
assert re.fullmatch(r'[A-Za-z0-9_-]{87}',cfg['vapidKey'])
assert re.fullmatch(r'nyanz-fs-[a-z0-9-]+',cfg['firebase']['projectId'])
assert set(cfg['firebase'])==set(('apiKey','projectId','messagingSenderId','appId'))
if 'billingTable' in cfg: assert re.fullmatch(r'[a-z][a-z0-9-]{4,29}\.[A-Za-z_][A-Za-z0-9_]{0,100}\.gcp_billing_export_v1_[A-Za-z0-9_]+',cfg['billingTable'])
if 'billingTable' in cfg:
    assert set(cfg.get('billingProjects',[]))=={cfg['firebase']['projectId'],'nyanz-gcs-20261229'} and len(cfg['billingProjects'])==2
    assert 'billingLocation' in cfg
if 'billingLocation' in cfg: assert re.fullmatch(r'[A-Za-z0-9-]+',cfg['billingLocation'])
files=[p for p in Path('.').iterdir() if p.suffix in ('.js','.gs')]
assert not any(p.stem=='ReservationSetup' for p in files),'Unexpected credential helper; stop'
matches=[p for p in files if 'function nfServer_(' in p.read_text() and 'function nfBackupTick_(' in p.read_text()]
assert len(matches)==1
p=matches[0];s=p.read_text()
assert 'const step=nfBackupTick_(d,{manual:true})' in s,'Update ver.90 backend first'
def apply_push_patches(s, patches):
    for i,x in enumerate(patches,1):
        old,new=x['from'],x['to']
        if s.count(new)==1 and s.replace(new,'',1).count(old)==0:
            continue
        if s.count(new)==0 and s.count(old)==1:
            s=s.replace(old,new,1)
            continue
        raise AssertionError(f'Existing code differs at push patch {i}; stop before push')
    return s
s=apply_push_patches(s,json.loads(Path('../patch.json').read_text()))
p.write_text(s)
core=Path('../push-core.mjs').read_text()
exp=re.search(r'^export \{([^}]+)\};',core,re.M);assert exp
core=core[:exp.start()]+core[exp.end():]
bundle='// NYANZ_PUSH_OWNER_CANDIDATE_V1\nconst NYANZ_PUSH_OWNER_CONFIG_='+json.dumps(cfg,separators=(',',':'))+';\nconst nyanzPushCandidate_=(()=>{\n'+core+'\nreturn {'+exp.group(1)+'};\n})();\n'+Path('../push-adapter.gs').read_text()
existing=[q for q in files if q.stem=='PushCandidate']
assert len(existing)<=1
if existing:
    assert 'NYANZ_PUSH_OWNER_CANDIDATE_V1' in existing[0].read_text()
    target=existing[0]
else:target=Path('PushCandidate.js')
target.write_text(bundle)
for q in files:
    if q!=p and q!=target:assert q.read_bytes()==(Path('../original')/q.name).read_bytes()
assert Path('appsscript.json').read_bytes()==Path('../original/appsscript.json').read_bytes()
print('PUSH_PATCH_OK')
PY
for f in ./*.js ./*.gs; do if [ -f "$f" ]; then node --check < "$f"; fi; done
clasp push --force
mkdir ../verify
(cd ../verify && clasp clone-script "$id")
python3 - <<'PY'
from pathlib import Path
root=Path('../verify')
for p in Path('.').iterdir():
    if p.suffix in ('.js','.gs','.json') and p.name!='.clasp.json': assert (root/p.name).read_bytes()==p.read_bytes(),'Remote source differs'
PY
clasp update-deployment "$did" --description "NyanzManager opt-in Web Push"
echo "PUSH_GAS_OK"
echo "Backup: $work/original"
