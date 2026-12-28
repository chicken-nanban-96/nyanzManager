#!/usr/bin/env bash
set -euo pipefail
project="${1:-}"; mode="${2:-}"
[[ -z "$mode" || "$mode" == "--apply" ]] || exit 2
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
account=$(gcloud config get-value account 2>/dev/null)
[[ "$account" =~ ^[A-Za-z0-9._+%-]+@gmail\.com$ ]] || { echo "Use the owner Google account" >&2; exit 2; }
# Provision the budget and private test resources first. Stop on any failure.
bash "$here/prepare-gcs-test.sh" "$project" "$account" "$mode"
bash "$here/prepare-gcs-benchmark.sh" "$project" "$mode"
