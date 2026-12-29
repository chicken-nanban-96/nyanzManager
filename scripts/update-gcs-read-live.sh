#!/usr/bin/env bash
# Owner-only update of the existing NyanzManager-LIVE deployment.
# No production data, storage settings or credentials are changed.
set -euo pipefail
umask 077
repo=https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager
before=9db59213106dcdc24f6d8e9ce259003a9e4bf33d
after=e4f7caf4bf2bd578c6d1f53566e56c9d31551e4a
for c in clasp python3 curl node; do command -v "$c" >/dev/null; done
id=$(clasp list-scripts --json | python3 -c 'import json,sys; a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"]; assert len(a)==1,"LIVE_PROJECT_NOT_UNIQUE"; print(a[0])')
did=$(curl -fsSL 'https://raw.githubusercontent.com/chicken-nanban-96/nyanzManager-test/b27a3985c744b038e076e942541475f4bed64db7/connected/live/releases/gcs-live-e4f7caf4bf-61/app/connected-google-config.mjs' | python3 -c 'import sys,re; m=re.search(r"https://script.google.com/macros/s/([A-Za-z0-9_-]+)/exec",sys.stdin.read()); assert m,"DEPLOYMENT_NOT_FOUND"; print(m.group(1))')
mkdir -p "$HOME/nyanz-gas-backups"
w=$(mktemp -d "$HOME/nyanz-gas-backups/media61-XXXXXX")
mkdir "$w/project" "$w/patch"
cd "$w/project"
clasp clone-script "$id"
clasp list-deployments | grep -F "$did" >/dev/null
cp -a "$w/project" "$w/original"
for name in GcsCandidate GcsStorageCandidate; do
 curl -fsSL "$repo/$before/gas/live/$name.gs" -o "$w/patch/$name.old"
 curl -fsSL "$repo/$after/gas/live/$name.gs" -o "$w/patch/$name.new"
done
curl -fsSL "$repo/$after/gas/live/GcsOwnerAcceptance.gs" -o "$w/patch/acceptance"
python3 - "$w/patch" <<'PY'
import pathlib,sys
patch=pathlib.Path(sys.argv[1])
files=[p for p in pathlib.Path(".").iterdir() if p.is_file() and p.suffix in (".js",".gs")]
texts={p:p.read_text() for p in files}
for name in ("GcsCandidate","GcsStorageCandidate"):
    old=(patch/(name+".old")).read_text()
    new=(patch/(name+".new")).read_text()
    assert old!=new
    changed=[p for p,s in texts.items() if s.count(new)==1]
    pending=[p for p,s in texts.items() if s.count(old)==1]
    if len(changed)==1 and not pending:
        continue
    assert len(pending)==1 and not changed, "PATCH_ANCHOR_MISMATCH: "+name
    p=pending[0]
    texts[p]=texts[p].replace(old,new,1)
accept=[p for p in files if p.stem=="GcsOwnerAcceptance"]
assert len(accept)<=1,"ACCEPTANCE_FILE_DUPLICATE"
texts[accept[0] if accept else pathlib.Path("GcsOwnerAcceptance.js")]=(patch/"acceptance").read_text()
for p,s in texts.items(): p.write_text(s)
print("PATCH_OK")
PY
for f in *.js *.gs; do
 [ -f "$f" ] || continue
 node --check < "$f"
done
clasp push --force
clasp update-deployment "$did" --description "NyanzManager ver.61 direct media read"
echo MEDIA61_DEPLOY_OK
echo "Previous source backed up in: $w/original"
