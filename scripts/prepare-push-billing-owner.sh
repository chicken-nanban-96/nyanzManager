#!/usr/bin/env bash
# Owner session only; does not change the billing account or export destination.
set -euo pipefail
umask 077
cfg="$HOME/.nyanz-push-config.json"
test -s "$cfg" || { echo "Firebase setup required"; exit 1; }
project=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["firebase"]["projectId"])' "$cfg")
[[ "$project" == nyanz-fs-20261226 ]] || { echo "Unexpected Firestore project; stop"; exit 1; }
storage=nyanz-gcs-20261229
account_for(){ gcloud billing projects describe "$1" --format='value(billingAccountName)'; }
account=$(account_for "$storage")
fs_account=$(account_for "$project")
enabled=$(gcloud billing projects describe "$storage" --format='value(billingEnabled)')
[[ "$account" =~ ^billingAccounts/[A-Za-z0-9_-]+$ && "${enabled,,}" == true ]] || { echo "Storage billing unavailable; stop without changes"; exit 1; }
[[ -z "$fs_account" || "$fs_account" == "$account" ]] || { echo "Firestore has a different billing account; stop without changes"; exit 1; }
echo "Firestore billing setting remains unchanged."
mode=${1:-prepare}
dataset=${2:-$storage:nyanz_billing}
[[ "$dataset" =~ ^[a-z][a-z0-9-]{4,29}:[A-Za-z_][A-Za-z0-9_]{0,100}$ ]] || exit 1
dp=${dataset%%:*}
ds=${dataset#*:}
[[ "$(account_for "$dp")" == "$account" ]] || { echo "Dataset project billing account differs; stop"; exit 1; }
if [[ "$mode" == prepare ]]; then
  # Only use this mode after checking that standard export is not already enabled.
  gcloud services enable bigquery.googleapis.com --project "$storage" --quiet
  if ! bq --project_id="$storage" show "$dataset" >/dev/null 2>&1; then
    bq --project_id="$storage" --location=US mk --dataset "$dataset"
  fi
  echo "BILLING_DATASET_READY: $dataset"
  echo "Open: https://console.cloud.google.com/billing/export"
  echo "Enable STANDARD usage cost export only, using $dataset. Do not replace an existing export."
elif [[ "$mode" == configure ]]; then
  # Call only after the owner has enabled/confirmed standard export in the console.
  gcloud services enable bigquery.googleapis.com --project "$storage" --quiet
  meta=$(bq --project_id="$storage" --format=prettyjson show "$dataset")
  loc=$(printf '%s' "$meta" | python3 -c 'import json,sys;print(json.load(sys.stdin)["location"])')
  acct=${account#billingAccounts/}
  table="gcp_billing_export_v1_${acct//-/_}"
  if bq --project_id="$storage" show "$dataset.$table" >/dev/null 2>&1; then echo "BILLING_TABLE_EXISTS"; else echo "BILLING_TABLE_NOT_YET_VISIBLE (initial export may be delayed)"; fi
  python3 - "$cfg" "$dp.$ds.$table" "$loc" "$project" "$storage" <<'PY'
import json,os,re,sys,tempfile
path,table,location,project,storage=sys.argv[1:]
assert re.fullmatch(r'[a-z][a-z0-9-]{4,29}\.[A-Za-z_][A-Za-z0-9_]{0,100}\.gcp_billing_export_v1_[A-Za-z0-9_]+',table)
assert re.fullmatch(r'[A-Za-z0-9-]+',location)
with open(path) as f: c=json.load(f)
assert c['firebase']['projectId']==project
c.update(billingTable=table,billingLocation=location,billingProjects=[project,storage])
fd,tmp=tempfile.mkstemp(dir=os.path.dirname(path))
with os.fdopen(fd,'w') as f: json.dump(c,f)
os.replace(tmp,path)
PY
  echo "PUSH_BILLING_CONFIG_READY"
else
  echo "Usage: $0 prepare|configure [project:dataset]"; exit 1
fi
