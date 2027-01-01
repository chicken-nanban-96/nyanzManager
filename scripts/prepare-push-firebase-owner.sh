#!/usr/bin/env bash
# Adds only messaging resources to the existing project. No billing-plan changes.
set -euo pipefail
umask 077
cfg="$HOME/.nyanz-push-config.json"
project=${NYANZ_PROJECT_ID:-}
if [ -z "$project" ]; then
 mapfile -t matches < <(gcloud projects list --filter='projectId:nyanz-fs-' --format='value(projectId)' | grep '^nyanz-fs-' || true)
 if [ "${#matches[@]}" -ne 1 ]; then printf 'Select existing にゃんまね project:\n%s\n' "${matches[*]}"; read -r -p 'Project ID: ' project </dev/tty; else project=${matches[0]}; fi
fi
[[ "$project" =~ ^nyanz-fs-[a-z0-9-]+$ ]] || { echo "Unexpected project; stop"; exit 1; }
gcloud projects describe "$project" --format='value(projectId)' | grep -Fxq "$project"
echo "Existing project: $project"
gcloud services enable firebase.googleapis.com fcm.googleapis.com fcmregistrations.googleapis.com firebaseinstallations.googleapis.com monitoring.googleapis.com --project "$project" --quiet
# Use the owner's existing OAuth session; no service-account key is created.
python3 - "$project" "$cfg" <<'PY'
import sys,subprocess,json,urllib.request,urllib.error,time,os,re
project,path=sys.argv[1:]
token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
base='https://firebase.googleapis.com/v1beta1/'
def req(part,body=None,missing=False):
    r=urllib.request.Request(base+part, data=None if body is None else json.dumps(body).encode(), headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'}, method='GET' if body is None else 'POST')
    try:
        with urllib.request.urlopen(r,timeout=30) as f: return json.load(f)
    except urllib.error.HTTPError as e:
        if missing and e.code==404: return None
        raise SystemExit('Firebase API HTTP '+str(e.code)+'. Open Firebase console to confirm terms/permissions; no billing change was made.')
def wait(o):
    for _ in range(60):
        if o.get('done'):
            if 'error' in o: raise SystemExit('Firebase provisioning was rejected: '+str(o['error'].get('code')))
            return o.get('response',{})
        time.sleep(2);o=req(o['name'])
    raise SystemExit('Firebase setup has not finished. Run again to resume.')
name='projects/'+project
if req(name,missing=True) is None: wait(req(name+':addFirebase',{}))
apps=req(name+'/webApps').get('apps',[])
matches=[x for x in apps if x.get('displayName')=='NyanzManager Push']
if len(matches)>1: raise SystemExit('Multiple matching web apps; stop.')
app=matches[0] if matches else wait(req(name+'/webApps',{'displayName':'NyanzManager Push'}))
c=req(app['name']+'/config')
out={'firebase':{k:c[k] for k in ('apiKey','projectId','messagingSenderId','appId')},'quotaEnabled':True}
assert out['firebase']['projectId']==project
if os.path.exists(path):
    old=json.load(open(path))
    if old.get('firebase',{}).get('projectId')==project and old.get('firebase',{}).get('appId')==out['firebase']['appId']:
        for k in ('vapidKey','billingTable','billingLocation','billingProjects'):
            if k in old: out[k]=old[k]
with open(path,'w') as f: json.dump(out,f)
os.chmod(path,0o600)
print('FIREBASE_WEB_APP_READY')
PY
echo "Open: https://console.firebase.google.com/project/$project/settings/cloudmessaging"
echo "Web Push certificates: Generate key pair if none exists. Copy ONLY the public key."
if ! python3 - "$cfg" <<'PY'
import json,re,sys
c=json.load(open(sys.argv[1]));raise SystemExit(0 if re.fullmatch(r'[A-Za-z0-9_-]{87}',c.get('vapidKey','')) else 1)
PY
then
 read -r -p "Public VAPID key: " vapid </dev/tty
 python3 - "$cfg" "$vapid" <<'PY'
import json,re,sys
path,key=sys.argv[1:]
assert re.fullmatch(r'[A-Za-z0-9_-]{87}',key),'Expected the PUBLIC Web Push key'
c=json.load(open(path));c['vapidKey']=key
with open(path,'w') as f:json.dump(c,f)
PY
fi
echo "PUSH_FIREBASE_CONFIG_READY"
