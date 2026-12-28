#!/usr/bin/env bash
set -euo pipefail
umask 077
# Only re-sign an existing matched pair. No fixture upload or production operation.
project=nyanz-gcs-20261229
[[ "$(gcloud config get-value account 2>/dev/null)" == "nyanzmanager@gmail.com" ]] || { echo "ACCOUNT_MISMATCH"; exit 2; }
number=$(gcloud projects describe "$project" --format="value(projectNumber)")
[[ "$number" == 671424795102 ]] || { echo "PROJECT_MISMATCH"; exit 2; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
for r in us-west1 asia-northeast1; do
  gcloud storage ls "gs://nyanz-test-$number-$r/" --project="$project" >"$tmp/$r.list"
done
run=$(python3 - "$tmp" "$number" <<'PY'
import pathlib,re,sys
p=pathlib.Path(sys.argv[1]); number=sys.argv[2]; choices=[]
for r in ("us-west1","asia-northeast1"):
    prefix="gs://nyanz-test-"+number+"-"+r+"/nyanz-bench-"
    names=(p/(r+".list")).read_text().splitlines()
    reads=set(); writes=set()
    for name in names:
        m=re.fullmatch(re.escape(prefix)+r"([0-9a-f]{24})-(read|write)\.bin",name.strip())
        if m: (reads if m[2]=="read" else writes).add(m[1])
    choices.append(reads-writes)
common=sorted(choices[0]&choices[1])
if not common: raise SystemExit("NO_UNUSED_FIXTURE_PAIR")
print(common[-1])
PY
)
for r in us-west1 asia-northeast1; do
  gcloud storage objects describe "gs://nyanz-test-$number-$r/nyanz-bench-$run-read.bin" --raw --format=json --project="$project" >"$tmp/$r.meta"
done
python3 - "$tmp" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]); a,b=[json.loads((p/(r+".meta")).read_text()) for r in ("us-west1","asia-northeast1")]
assert int(a["size"])==int(b["size"])==32*1024*1024,"FIXTURE_SIZE"
assert a.get("crc32c") and a["crc32c"]==b.get("crc32c"),"FIXTURE_MISMATCH"
PY
# Reserve at most four re-issues per month; no new object creation.
dir="$HOME/.nyanz-gcs-benchmark/$number"; mkdir -p "$dir"; exec 9>"$dir/.lock"; flock -x 9
ledger="$dir/reissue-$(date -u +%Y-%m)"; count=0; if [[ -f "$ledger" ]]; then read -r count <"$ledger"; fi
[[ "$count" =~ ^[0-9]+$ && "$count" -lt 4 ]] || { echo "REISSUE_LIMIT"; exit 3; }
printf "%s\n" "$((count+1))" >"$ledger"; flock -u 9
sa="nyanz-gcs-test@$project.iam.gserviceaccount.com"
for r in us-west1 asia-northeast1; do
  obj="gs://nyanz-test-$number-$r/nyanz-bench-$run"
  gcloud storage sign-url "$obj-read.bin" --project="$project" --duration=10m --region="$r" --path-style-url --impersonate-service-account="$sa" --format=json >"$tmp/$r-read.json"
  gcloud storage sign-url "$obj-write.bin" --project="$project" --duration=10m --region="$r" --path-style-url --http-verb=PUT --headers=content-type=application/octet-stream,x-goog-if-generation-match=0 --impersonate-service-account="$sa" --format=json >"$tmp/$r-write.json"
done
out="$HOME/nyanz-benchmark.json"
python3 - "$tmp" "$out" <<'PY'
import json,pathlib,sys,urllib.parse
p=pathlib.Path(sys.argv[1]); out={}
for r in ("us-west1","asia-northeast1"):
    out[r]={}
    for k in ("read","write"):
        data=json.loads((p/f"{r}-{k}.json").read_text())
        if isinstance(data,list): data=data[0]
        url=data.get("signed_url") or data.get("signedUrl")
        assert isinstance(url,str) and urllib.parse.urlsplit(url).hostname=="storage.googleapis.com","SIGNED_URL_FORMAT"
        out[r][k]=url
pathlib.Path(sys.argv[2]).write_text(json.dumps(out,separators=(",",":")))
PY
chmod 600 "$out"
echo "TICKET_READY: nyanz-benchmark.json (10 minutes; no fixture upload)"
cloudshell download "$out"
