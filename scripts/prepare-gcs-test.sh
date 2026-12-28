#!/usr/bin/env bash
set -euo pipefail
# No automatic billing changes, no production creation, no data upload.
# Dry run unless --apply is specified. Run in Cloud Shell after checking billing.
project="${1:-}"; principal="${2:-}"; mode="${3:-}"
[[ "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || { echo "Usage: $0 PROJECT OWNER_EMAIL [--apply]" >&2; exit 2; }
[[ "$principal" =~ ^[A-Za-z0-9._+%-]+@gmail\.com$ ]] || { echo "Expected owner Gmail" >&2; exit 2; }
[[ -z "$mode" || "$mode" == "--apply" ]] || exit 2
run() { printf '%q ' "$@"; printf '\n'; if [[ "$mode" == "--apply" ]]; then "$@"; fi; }
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" =~ ^[0-9]+$ ]] || exit 2
gcloud billing projects describe "$project" --format='value(billingEnabled)' 
if [[ "$mode" == "--apply" ]]; then
 [[ "$(gcloud billing projects describe "$project" --format='value(billingEnabled)')" == "True" ]] || { echo "Billing not enabled; stop" >&2; exit 3; }
fi
billing=$(gcloud billing projects describe "$project" --format='value(billingAccountName)')
billing="${billing#billingAccounts/}"
[[ "$billing" =~ ^[A-Za-z0-9-]+$ ]] || { echo "No linked billing account; stop" >&2; exit 3; }
budget_name="Nyanz Cloud Storage 500 JPY $project"
budget_id=$(gcloud billing budgets list --billing-account="$billing" --filter="displayName='$budget_name'" --format='value(name)')
if [[ -z "$budget_id" ]]; then
 run gcloud billing budgets create --billing-account="$billing" --display-name="$budget_name" --budget-amount=500JPY --filter-projects="projects/$number" --threshold-rule=percent=0.2 --threshold-rule=percent=0.4 --threshold-rule=percent=0.6 --threshold-rule=percent=1.0
else
 echo "Existing budget found; verify its amount, project filter and notification recipients before use."
fi
run gcloud services enable storage.googleapis.com iamcredentials.googleapis.com --project="$project"
sa="nyanz-gcs-test@$project.iam.gserviceaccount.com"
if ! gcloud iam service-accounts describe "$sa" --project="$project" >/dev/null 2>&1; then run gcloud iam service-accounts create nyanz-gcs-test --display-name="Nyanz test read signer" --project="$project"; fi
run gcloud iam service-accounts add-iam-policy-binding "$sa" --member="user:$principal" --role=roles/iam.serviceAccountTokenCreator --project="$project"
cors=$(mktemp); lifecycle=$(mktemp); trap 'rm -f "$cors" "$lifecycle"' EXIT
printf '%s\n' '{"rule":[{"action":{"type":"Delete"},"condition":{"age":1,"matchesPrefix":["nyanz-bench-"]}}]}' >"$lifecycle"
printf '%s\n' '[{"origin":["https://chicken-nanban-96.github.io"],"method":["GET","HEAD","PUT","POST"],"responseHeader":["Content-Type","Content-Range","Range","Location","ETag","x-goog-generation","x-goog-if-generation-match","Cache-Control"],"maxAgeSeconds":3600}]' >"$cors"
for location in us-west1 asia-northeast1; do
 bucket="gs://nyanz-test-$number-$location"
 if gcloud storage buckets describe "$bucket" --project="$project" >/dev/null 2>&1; then
   echo "Existing bucket: $bucket; inspect manually, no modifications made" >&2; continue
 fi
 run gcloud storage buckets create "$bucket" --project="$project" --location="$location" --default-storage-class=STANDARD --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0 --lifecycle-file="$lifecycle"
 run gcloud storage buckets update "$bucket" --cors-file="$cors"
 run gcloud storage buckets add-iam-policy-binding "$bucket" --member="serviceAccount:$sa" --role=roles/storage.objectViewer
 run gcloud storage buckets add-iam-policy-binding "$bucket" --member="serviceAccount:$sa" --role=roles/storage.objectCreator
 run gcloud storage buckets add-iam-policy-binding "$bucket" --member="user:$principal" --role=roles/storage.objectCreator
 run gcloud storage buckets add-iam-policy-binding "$bucket" --member="user:$principal" --role=roles/storage.objectViewer
done
echo "No uploads performed. Confirm budget recipients and amount, bucket IAM/CORS and test ledger before tests."
