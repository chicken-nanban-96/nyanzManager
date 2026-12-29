#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
mode=setup
if [ "$#" -gt 0 ]; then mode=$1; fi
case "$mode" in setup|cleanup) ;; *) exit 2;; esac
id=$(clasp list-scripts --json | python3 -c 'import json,sys;a=[x["id"] for x in json.load(sys.stdin) if x["name"]=="NyanzManager-LIVE"];assert len(a)==1;print(a[0])')
work=$(mktemp -d)
trap 'unset chart pin NYANZ_CHART NYANZ_PIN; rm -rf "$work"' EXIT
cd "$work"
clasp clone-script "$id"
grep -q 'function reservationRequest_(' ./*.js 2>/dev/null || { echo 'RESERVATION_ADAPTER_NOT_FOUND'; exit 1; }
if [ "$mode" = cleanup ]; then
  if [ -f ReservationSetup.js ]; then rm ReservationSetup.js
  elif [ -f ReservationSetup.gs ]; then rm ReservationSetup.gs
  else echo 'RESERVATION_SETUP_ALREADY_REMOVED'; exit 0; fi
  clasp push --force
  echo RESERVATION_SETUP_REMOVED
  exit 0
fi
if [ -e ReservationSetup.js ] || [ -e ReservationSetup.gs ]; then echo 'RESERVATION_SETUP_ALREADY_PRESENT'; exit 1; fi
printf 'カルテ番号（6桁、画面には表示されません）: ' >/dev/tty
IFS= read -rs chart </dev/tty
printf '\n電話番号の下4桁（画面には表示されません）: ' >/dev/tty
IFS= read -rs pin </dev/tty
printf '\n' >/dev/tty
if [[ ! "$chart" =~ ^[0-9]{6}$ || ! "$pin" =~ ^[0-9]{4}$ ]]; then echo 'INVALID_INPUT'; exit 1; fi
NYANZ_CHART="$chart" NYANZ_PIN="$pin" python3 - <<'PY'
import os,json,pathlib
c=os.environ['NYANZ_CHART']; p=os.environ['NYANZ_PIN']
values={'NYANZ_RESERVATION_CHART_GYOTOKU':c,'NYANZ_RESERVATION_PIN_GYOTOKU':p,'NYANZ_RESERVATION_CHART_SHINKAMAGAYA':c,'NYANZ_RESERVATION_PIN_SHINKAMAGAYA':p,'NYANZ_RESERVATION_ENABLE':'YES'}
source='function setupNyanzReservation() {\n  var props = PropertiesService.getScriptProperties();\n  props.setProperties('+json.dumps(values)+', false);\n  console.log("RESERVATION_SETTINGS_OK");\n}\n'
pathlib.Path('ReservationSetup.js').write_text(source)
PY
unset chart pin
node --check < ReservationSetup.js
clasp push --force
echo RESERVATION_SETUP_READY
echo 'Run setupNyanzReservation in the Apps Script editor; do not deploy.'
