#!/usr/bin/env bash
set -euo pipefail
umask 077
# One explicit, bounded synthetic comparison. No production bucket or data.
project="${1:-}"; mode="${2:-}"
[[ "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || exit 2
[[ -z "$mode" || "$mode" == "--apply" ]] || exit 2
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" =~ ^[0-9]+$ ]] || exit 2
[[ "$(gcloud billing projects describe "$project" --format='value(billingEnabled)')" == "True" ]] || exit 3
echo "Synthetic comparison: two 32 MiB downloads, two 1 MiB ranges, two 32 MiB uploads. 130 MiB browser traffic per run, plus 64 MiB initial fixture upload."
[[ "$mode" == "--apply" ]] || { echo "Dry run: no uploads, no signed URLs."; exit 0; }
# Local account/project ledger, not a global billing cap. Reserve before any
# upload, even if preparation fails. Max four preparations per UTC month.
dir="$HOME/.nyanz-gcs-benchmark/$number"; mkdir -p "$dir"
month=$(date -u +%Y-%m); ledger="$dir/$month"; exec 9>"$dir/.lock"; flock -x 9
count=0; if [[ -f "$ledger" ]]; then read -r count <"$ledger"; fi
[[ "$count" =~ ^[0-9]+$ && "$count" -lt 4 ]] || { echo "Benchmark preparation limit reached" >&2; exit 3; }
printf "%s\n" "$((count+1))" >"$ledger"; flock -u 9
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
dd if=/dev/urandom of="$tmp/fixture.bin" bs=1M count=32 status=none
run_id=$(python3 -c 'import secrets;print(secrets.token_hex(12))')
sa="nyanz-gcs-test@$project.iam.gserviceaccount.com"
for region in us-west1 asia-northeast1; do
 bucket="nyanz-test-$number-$region"
 gcloud storage buckets describe "gs://$bucket" --project="$project" --raw --format=json >"$tmp/$region-bucket.json"
 python3 - "$tmp/$region-bucket.json" "$region" <<'PY'
import json,sys
b=json.load(open(sys.argv[1])); expected=sys.argv[2].upper()
assert str(b.get("location","")).upper()==expected, "Unexpected test location"
# Refuse any bucket without a scoped benchmark-only delete rule.
iam=b.get("iamConfiguration",{})
assert iam.get("publicAccessPrevention")=="enforced" and iam.get("uniformBucketLevelAccess",{}).get("enabled") is True,"Test bucket must be private"
assert b.get("storageClass")=="STANDARD","Unexpected storage class"
assert int(b.get("softDeletePolicy",{}).get("retentionDurationSeconds",0))==0,"Soft delete must be disabled on test bucket"
rules=b.get("lifecycle",{}).get("rule",[])
assert any(r.get("action",{}).get("type")=="Delete" and r.get("condition",{}).get("age")==1 and r.get("condition",{}).get("matchesPrefix",r.get("condition",{}).get("matches_prefix",[]))==["nyanz-bench-"] for r in rules), "Missing benchmark-only lifecycle rule"
PY
 gcloud storage cp "$tmp/fixture.bin" "gs://$bucket/nyanz-bench-$run_id-read.bin" --content-type=application/octet-stream --cache-control="private,no-store" --if-generation-match=0 --quiet
 gcloud storage sign-url "gs://$bucket/nyanz-bench-$run_id-read.bin" --duration=10m --region="$region" --path-style-url --impersonate-service-account="$sa" --format=json >"$tmp/$region-read.json"
 gcloud storage sign-url "gs://$bucket/nyanz-bench-$run_id-write.bin" --duration=10m --region="$region" --path-style-url --http-verb=PUT --headers=content-type=application/octet-stream,x-goog-if-generation-match=0 --impersonate-service-account="$sa" --format=json >"$tmp/$region-write.json"
done
python3 - "$tmp" <<'PY'
import json,sys,pathlib,urllib.parse
root=pathlib.Path(sys.argv[1]); out={}
for r in ("us-west1","asia-northeast1"):
    out[r]={}
    for k in ("read","write"):
        data=json.loads((root/f"{r}-{k}.json").read_text())
        if isinstance(data,list): data=data[0]
        url=data.get("signed_url") or data.get("signedUrl")
        assert isinstance(url,str) and urllib.parse.urlsplit(url).hostname=="storage.googleapis.com","Unexpected signed URL format"
        out[r][k]=url
print("Copy only into the benchmark page. Do not send signed URLs in chat.")
print(json.dumps(out,separators=(",",":")))
PY
echo "Fixtures use a one-day lifecycle; there is no production upload. Browser replay is not a hard billing cap."
