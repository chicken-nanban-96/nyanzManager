#!/usr/bin/env bash
set -euo pipefail
# Explicit region choice, no live data changes, no billing link or public access.
project="${1:-}"; location="${2:-}"; mode="${3:-}"
[[ "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || exit 2
[[ "$location" == us-west1 || "$location" == asia-northeast1 ]] || { echo "Select us-west1 or asia-northeast1 after the benchmark" >&2; exit 2; }
[[ -z "$mode" || "$mode" == "--apply" ]] || exit 2
principal=$(gcloud config get-value account 2>/dev/null)
[[ "$principal" =~ ^[A-Za-z0-9._+%-]+@gmail\.com$ ]] || { echo "Use the owner Gmail account" >&2; exit 2; }
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" =~ ^[0-9]+$ ]] || exit 2
[[ "$(gcloud billing projects describe "$project" --format='value(billingEnabled)')" == "True" ]] || { echo "Billing disabled; stop" >&2; exit 3; }
billing=$(gcloud billing projects describe "$project" --format='value(billingAccountName)')
billing="${billing#billingAccounts/}"
budget=$(gcloud billing budgets list --billing-account="$billing" --filter="displayName='Nyanz Cloud Storage 500 JPY $project'" --format='value(name)')
[[ -n "$budget" ]] || { echo "Create/verify the project budget before production setup" >&2; exit 3; }
run() { printf "%q " "$@"; printf "\n"; if [[ "$mode" == "--apply" ]]; then "$@"; fi; }
bucket="gs://nyanz-live-$number-$location"; sa="nyanz-gcs-live@$project.iam.gserviceaccount.com"
if gcloud storage buckets describe "$bucket" --project="$project" >/dev/null 2>&1; then echo "Existing bucket: inspect before reuse; no changes made" >&2; exit 3; fi
run gcloud services enable storage.googleapis.com iamcredentials.googleapis.com --project="$project"
if ! gcloud iam service-accounts describe "$sa" --project="$project" >/dev/null 2>&1; then run gcloud iam service-accounts create nyanz-gcs-live --display-name="Nyanz private original signer" --project="$project"; fi
run gcloud iam service-accounts add-iam-policy-binding "$sa" --member="user:$principal" --role=roles/iam.serviceAccountTokenCreator --project="$project"
cors=$(mktemp); trap 'rm -f "$cors"' EXIT
printf '%s\n' '[{"origin":["https://chicken-nanban-96.github.io"],"method":["GET","HEAD","PUT","POST"],"responseHeader":["Content-Type","Content-Range","Range","Location","ETag","x-goog-generation"],"maxAgeSeconds":3600}]' >"$cors"
run gcloud storage buckets create "$bucket" --project="$project" --location="$location" --default-storage-class=STANDARD --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=7d
run gcloud storage buckets update "$bucket" --cors-file="$cors"
run gcloud storage buckets add-iam-policy-binding "$bucket" --member="serviceAccount:$sa" --role=roles/storage.objectViewer
run gcloud storage buckets add-iam-policy-binding "$bucket" --member="user:$principal" --role=roles/storage.objectCreator
run gcloud storage buckets add-iam-policy-binding "$bucket" --member="user:$principal" --role=roles/storage.objectViewer
printf "\nCandidate script property values (non-secret):\nP03L_GCS_CANDIDATE_BUCKET=%s\nP03L_GCS_CANDIDATE_SIGNER=%s\n" "${bucket#gs://}" "$sa"
if [[ "$mode" == "--apply" ]]; then
 gcloud storage buckets describe "$bucket" --project="$project" --raw --format=json | python3 -c 'import json,sys;b=json.load(sys.stdin);i=b.get("iamConfiguration",{});assert i.get("publicAccessPrevention")=="enforced" and i.get("uniformBucketLevelAccess",{}).get("enabled") is True and b.get("storageClass")=="STANDARD" and str(b.get("location","")).lower()==sys.argv[1] and not b.get("lifecycle",{}).get("rule",[]),"Production bucket safety check failed"' "$location"
fi
echo "No migration approval or storage-mode flags set. No originals copied."
