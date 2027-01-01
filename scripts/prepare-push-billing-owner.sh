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
  # Read-only Firestore monitoring probe using the existing owner session.
  # No Firestore document reads, billing changes, or token output.
  python3 - "$project" <<'PY'
import datetime as dt, json, subprocess, sys, urllib.parse, urllib.request, urllib.error
from zoneinfo import ZoneInfo
project=sys.argv[1]
try:
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    now=dt.datetime.now(dt.timezone.utc)
    local=now.astimezone(ZoneInfo('America/Los_Angeles'))
    start=local.replace(hour=0,minute=0,second=0,microsecond=0).astimezone(dt.timezone.utc)
    for key,metric,limit in [('reads','document/read_ops_count',50000),('writes','document/write_ops_count',20000),('deletes','document/delete_ops_count',20000),('storage','storage/data_and_index_storage_bytes',1073741824)]:
        gauge=key=='storage'
        p={'filter':'metric.type = "firestore.googleapis.com/'+metric+'" AND resource.type = "firestore.googleapis.com/Database" AND resource.labels.database_id = "(default)"','interval.startTime':(now-dt.timedelta(hours=1) if gauge else start).isoformat(),'interval.endTime':now.isoformat(),'aggregation.alignmentPeriod':'3600s','aggregation.perSeriesAligner':'ALIGN_MAX' if gauge else 'ALIGN_SUM','aggregation.crossSeriesReducer':'REDUCE_MAX' if gauge else 'REDUCE_SUM','pageSize':'100'}
        url='https://monitoring.googleapis.com/v3/projects/'+project+'/timeSeries?'+urllib.parse.urlencode(p)
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={'Authorization':'Bearer '+token}),timeout=15) as response: data=json.load(response)
            vals=[int(v['value']['int64Value']) for s in data.get('timeSeries',[]) for v in s.get('points',[])]
            if vals and not data.get('nextPageToken') and min(vals)>=0:
                value=max(vals) if gauge else sum(vals)
                print(f'QUOTA {key}: {value}/{limit} ({value/limit:.2%})')
            else: print(f'QUOTA {key}: NO_COMPLETE_DATA')
        except urllib.error.HTTPError as e: print(f'QUOTA {key}: HTTP_{e.code}')
        except Exception as e: print(f'QUOTA {key}: {type(e).__name__}')
except Exception as e:
    print('QUOTA_PROBE_UNAVAILABLE: '+type(e).__name__)
PY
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
