#!/usr/bin/env python3
"""Owner-operated direct migration. No app deployment, original deletion or live reference writes."""
import argparse, datetime, hashlib, json, os, re, subprocess, tempfile, time, uuid, random
from urllib.parse import urlsplit, parse_qs
import requests

FS = "nyanz-fs-20261226"
GCS = "nyanz-gcs-20261229"
BUCKET = "nyanz-live-671424795102-asia-northeast1"
SIGNER = "nyanz-gcs-live@" + GCS + ".iam.gserviceaccount.com"
OWNER = "nyanzmanager@gmail.com"
BASE = "https://firestore.googleapis.com/v1/projects/" + FS + "/databases/(default)/documents"
NAME = "projects/" + FS + "/databases/(default)/documents/"
OBJECT = "https://storage.googleapis.com/storage/v1/b/" + BUCKET + "/o/"
UPLOAD = "https://storage.googleapis.com/upload/storage/v1/b/" + BUCKET + "/o"
DRIVE = "https://www.googleapis.com/drive/v3"
GIB = 1024**3

class Stop(Exception): pass
def need(condition, code):
    if not condition: raise Stop(code)
def compact(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))
def cmd(*args):
    p = subprocess.run(args, capture_output=True, text=True)
    need(p.returncode == 0, "GCLOUD_COMMAND_FAILED")
    return p.stdout.strip()
def sha(x): return hashlib.sha256(x.encode("utf-8")).hexdigest()
def validkey(x): return isinstance(x,str) and re.fullmatch(r"gcs-[a-f0-9]{64}",x) is not None
def validid(x): return isinstance(x,str) and re.fullmatch(r"[A-Za-z0-9_-]{1,200}",x) is not None

def error_reason(response):
    try:
        e=response.json().get("error",{})
        reason=next((x.get("reason") for x in e.get("errors",[]) if isinstance(x,dict) and x.get("reason")),None)
        # Fixed allowlist prevents arbitrary server text or IDs entering logs.
        allowed={"rateLimitExceeded","userRateLimitExceeded","downloadQuotaExceeded","dailyLimitExceeded","insufficientFilePermissions","insufficientPermissions","forbidden","fileNotDownloadable","cannotDownloadAbusiveFile","downloadRestrictedForRevision","appNotAuthorizedToFile","domainPolicy","accessNotConfigured","backendError","notFound","authError","storageQuotaExceeded"}
        if reason in allowed:return reason
        status=e.get("status")
        if status in ("PERMISSION_DENIED","RESOURCE_EXHAUSTED","UNAUTHENTICATED","NOT_FOUND","UNAVAILABLE","INTERNAL"):return status
    except (ValueError,TypeError,AttributeError):pass
    return "UNKNOWN_REASON"

class API:
    def __init__(self):
        self.session = requests.Session()
        self.token = None
        self.issued = 0
    def request(self, method, url, *, expected=(200,), auth=True, **kw):
        u=urlsplit(url)
        need(u.scheme=="https" and u.hostname in ("firestore.googleapis.com","storage.googleapis.com","www.googleapis.com") and not u.username and not u.password and not u.fragment and u.port in (None,443), "UNSAFE_URL")
        h=dict(kw.pop("headers",{}))
        if auth:
            if self.token is None or time.monotonic()-self.issued>2100:
                self.token=cmd("gcloud","auth","print-access-token","--account="+OWNER)
                self.issued=time.monotonic()
            h["Authorization"]="Bearer "+self.token
            # Explicit consumer project for Drive API; never send to resumable session URLs.
            if u.hostname=="www.googleapis.com": h["X-Goog-User-Project"]=GCS
        # Retry only explicitly transient Drive GET responses, before any
        # successful response body is consumed. No replay of writes or partial downloads.
        service="DRIVE" if u.hostname=="www.googleapis.com" else "FIRESTORE" if u.hostname=="firestore.googleapis.com" else "GCS"
        stage=("DOWNLOAD" if kw.get("params",{}).get("alt")=="media" else "METADATA") if service=="DRIVE" else "REQUEST"
        for attempt in range(5):
            try:
                r=self.session.request(method,url,headers=h,timeout=(20,180),allow_redirects=False,**kw)
            except requests.RequestException:
                raise Stop(service+"_"+stage+"_NETWORK_ERROR") from None
            if r.status_code in expected:return r
            status=r.status_code
            # Do not log the response body, file identifiers, or authorization.
            reason=error_reason(r)
            r.close()
            transient=service=="DRIVE" and method=="GET" and (status in (429,500,502,503,504) or status==403 and reason in ("rateLimitExceeded","userRateLimitExceeded"))
            if transient and attempt<4:
                delay=2**attempt+random.random()
                print("RETRY: DRIVE_"+stage+"_HTTP_"+str(status)+"_"+reason+" attempt="+str(attempt+1),flush=True)
                time.sleep(delay)
                continue
            raise Stop(service+"_HTTP_"+str(status)+"_"+stage+"_"+reason)

    def get(self,url,**kw):
        with self.request("GET",url,**kw) as r:
            return r.json() if r.status_code!=404 else None

class Store:
    def __init__(self,api,ns): self.api,self.ns=api,ns
    def get(self,id,transaction=None):
        x=self.api.get(BASE+"/"+self.ns+"/"+id,expected=(200,404),params={"transaction":transaction} if transaction else None)
        if x is None:return None
        v=json.loads(x["fields"]["value"]["stringValue"])
        need(x["name"]==NAME+self.ns+"/"+id and v["kind"]==x["fields"]["kind"]["stringValue"],"DOCUMENT_MISMATCH")
        return (x["updateTime"],v)
    def inventory_rows(self):
        query={"structuredQuery":{"from":[{"collectionId":self.ns}],"where":{"fieldFilter":{"field":{"fieldPath":"kind"},"op":"IN","value":{"arrayValue":{"values":[{"stringValue":"head"},{"stringValue":"media"}]}}}}}}
        with self.api.request("POST",BASE+":runQuery",json=query) as r: rows=r.json()
        result={}
        for row in rows:
            doc=row.get("document")
            if doc is None:continue
            prefix=NAME+self.ns+"/";name=doc["name"]
            need(name.startswith(prefix),"DOCUMENT_MISMATCH")
            id=name[len(prefix):];v=json.loads(doc["fields"]["value"]["stringValue"])
            need(id not in result and v["kind"]==doc["fields"]["kind"]["stringValue"] and v["kind"] in ("head","media"),"DOCUMENT_MISMATCH")
            result[id]=(doc["updateTime"],v)
        return result
    def commit(self,rows,checks=()):
        writes=[]
        for id,old,value in rows:
            writes.append({"update":{"name":NAME+self.ns+"/"+id,"fields":{"kind":{"stringValue":value["kind"]},"value":{"stringValue":compact(value)}}},"currentDocument":{"updateTime":old[0]} if old else {"exists":False}})
        with self.api.request("POST",BASE+":beginTransaction",json={"options":{"readWrite":{}}}) as r: tx=r.json()["transaction"]
        try:
            for id,old in checks:
                need(self.get(id,tx)==old,"CONCURRENT_CHANGE")
            with self.api.request("POST",BASE+":commit",json={"writes":writes,"transaction":tx}) as r:
                need(len(r.json()["writeResults"])==len(writes),"COMMIT_UNKNOWN")
        except Exception:
            try:
                with self.api.request("POST",BASE+":rollback",json={"transaction":tx}):pass
            except Stop:pass
            raise


def locate(api):
    candidates=[]; token=None
    while True:
        body={"pageSize":100}
        if token:body["pageToken"]=token
        with api.request("POST",BASE+":listCollectionIds",json=body) as r: page=r.json()
        for ns in page.get("collectionIds",[]):
            if not re.fullmatch(r"native_[a-z0-9]{12,32}",ns):continue
            st=Store(api,ns); row=st.get("gcs-migration-plan")
            if row and row[1].get("config")=={"bucket":BUCKET,"signer":SIGNER}:candidates.append(st)
        token=page.get("nextPageToken")
        if not token:break
    need(len(candidates)==1,"MIGRATION_PLAN_NOT_UNIQUE")
    return candidates[0]

def refresh_current_plan(st):
    """Refresh migration metadata only; leave all clinical records and originals intact."""
    need(not st.get("gcs-cutover-receipt"),"ALREADY_CUT_OVER")
    old=st.get("gcs-migration-plan");need(old is not None,"NO_PLAN")
    v=old[1];cfg={"bucket":BUCKET,"signer":SIGNER}
    need(v["kind"]=="gcsMigrationPlan" and v["config"]==cfg and v.get("active") is None,"PAUSE_OR_COMPLETE_PREVIOUS_WORKER")
    rows=st.inventory_rows();h=rows.get("head")
    need(h and h[1]["kind"]=="head" and h[1]["format"]=="native-v3","INVALID_HEAD")
    hv=h[1];es=[];seen=set()
    for id,(_,row) in rows.items():
        if id=="head":continue
        m=row["value"];raw=m["raw"];size=m["size"];digest=m["sha256"];mid=m["id"]
        need(row["kind"]=="media" and id=="m-"+mid and validid(mid) and mid.startswith("local-") and mid not in seen and isinstance(row["access"],list) and len(set(row["access"]))==len(row["access"]) and all(x in ("fixture-admin","fixture-member") for x in row["access"]),"INVALID_ENTRY")
        need(type(size) is int and size>0 and re.fullmatch(r"[a-f0-9]{64}",digest) and validid(raw["key"]) and not raw["key"].startswith("gcs-") and raw["bytes"]==size and raw["sha256"]==digest and re.fullmatch(r"[a-z0-9.+-]+/[a-z0-9.+-]+",m["mime"]),"INVALID_ENTRY")
        seen.add(mid)
        es.append({"id":mid,"rowId":id,"source":raw,"size":size,"sha256":digest,"mime":m["mime"],"name":m["name"],"ext":m["ext"],"key":"gcs-"+sha(compact([mid,raw["key"],digest]))})
    # Use the same V8 localeCompare ordering as GAS.
    proc=subprocess.run(["node","-e","let s='';process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>process.stdout.write(JSON.stringify(JSON.parse(s).sort((a,b)=>a.localeCompare(b)))));"],input=compact([e["id"] for e in es]),capture_output=True,text=True)
    need(proc.returncode==0,"INVENTORY_SORT_FAILED")
    byid={e["id"]:e for e in es};es=[byid[id] for id in json.loads(proc.stdout)]
    total=sum(e["size"] for e in es)
    need(len(es)==hv["mediaCount"] and total==hv["mediaBytes"] and len(es)<=448 and total<=20*GIB,"INVENTORY_CHANGED")
    plan={"generation":hv["generation"],"entries":es,"bytes":total,"count":len(es)}
    before={e["key"] for e in v["plan"]["entries"]}
    print("CURRENT_INVENTORY: total="+str(len(es))+" unchanged_keys="+str(sum(e["key"] in before for e in es))+" new_keys="+str(sum(e["key"] not in before for e in es)),flush=True)
    if v["plan"]["entries"]==es:
        need(st.get("head")==h,"INVENTORY_CHANGED")
        return old
    budget=st.get("gcs-storage-budget")
    prior=budget[1]["reservedBytes"] if budget else v["plan"]["bytes"]
    reserved=prior+sum(e["size"] for e in es if e["key"] not in before)
    need(type(prior) is int and prior>=0 and reserved<=20*GIB,"STORAGE_BUDGET")
    nextv={"kind":"gcsMigrationPlan","config":cfg,"plan":plan,"cursor":0,"active":None}
    writes=[("gcs-migration-plan",old,nextv)]
    if budget is None or reserved!=prior:writes.append(("gcs-storage-budget",budget,{"kind":"gcsStorageBudget","reservedBytes":reserved,"reservation":str(uuid.uuid4())}))
    st.commit(writes,checks=[("head",h),("gcs-cutover-receipt",None)])
    return st.get("gcs-migration-plan")

def validate_plan(st):
    need(not st.get("gcs-cutover-receipt"),"ALREADY_CUT_OVER")
    row=st.get("gcs-migration-plan"); need(row is not None,"NO_PLAN")
    v=row[1]; p=v["plan"]; es=p["entries"]
    need(v["kind"]=="gcsMigrationPlan" and v["config"]=={"bucket":BUCKET,"signer":SIGNER} and type(v["cursor"]) is int and 0<=v["cursor"]<=p["count"]==len(es)<=448,"INVALID_PLAN")
    need(p["bytes"]==sum(e["size"] for e in es)<=20*GIB,"INVALID_PLAN_SIZE")
    h=st.get("head")
    need(h and h[1]["format"]=="native-v3" and h[1]["mediaCount"]==p["count"] and h[1]["mediaBytes"]==p["bytes"],"INVENTORY_CHANGED")
    seen=set()
    for e in es:
        need(validid(e["id"]) and e["rowId"]=="m-"+e["id"] and validid(e["source"]["key"]) and not e["source"]["key"].startswith("gcs-") and validkey(e["key"]) and e["key"] not in seen and e["key"]=="gcs-"+sha(compact([e["id"],e["source"]["key"],e["sha256"]])) and re.fullmatch(r"[a-f0-9]{64}",e["sha256"]) and e["source"]["sha256"]==e["sha256"] and e["source"]["bytes"]==e["size"] and type(e["size"]) is int and 0<e["size"]<=20*GIB and re.fullmatch(r"[a-z0-9.+-]+/[a-z0-9.+-]+",e["mime"]),"INVALID_ENTRY")
        seen.add(e["key"])
    return row

def media(st,e):
    r=st.get(e["rowId"]); need(r is not None,"SOURCE_CHANGED")
    m=r[1]["value"]
    need(r[1]["kind"]=="media" and m["id"]==e["id"] and m["raw"]==e["source"] and m["size"]==e["size"] and m["sha256"]==e["sha256"] and m["mime"]==e["mime"],"SOURCE_CHANGED")
    return r
def object_info(api,e):
    m=api.get(OBJECT+e["key"],expected=(200,404))
    if m is None:return None
    need(m["bucket"]==BUCKET and m["name"]==e["key"] and int(m["size"])==e["size"] and m["contentType"]==e["mime"] and m.get("metadata",{}).get("nyanzSha256")==e["sha256"] and re.fullmatch(r"[0-9]+",m["generation"]) and re.fullmatch(r"[A-Za-z0-9+/]{6}==",m["crc32c"]) and not m.get("contentEncoding"),"OBJECT_MISMATCH")
    return {"key":e["key"],"bytes":e["size"],"sha256":e["sha256"],"generation":m["generation"],"crc32c":m["crc32c"]}
def ready(e,o):
    return {"schema":1,"key":e["key"],"phase":"ready","session":None,"offset":e["size"],"object":o,"checkpoint":None}
def proof(e,o):
    return {"kind":"gcsProof","entry":e,"state":ready(e,o)}
def reserve(st,plan,kind,n):
    month=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")
    id="gcs-usage-"+month; old=st.get(id)
    usage=old[1]["usage"] if old else {"month":month,"counts":{}}
    need(usage["month"]==month and all(type(x) is int and x>=0 for x in usage["counts"].values()),"BUDGET_STATE")
    c=usage["counts"]; c[kind]=c.get(kind,0)+n
    need(c[kind]<=4*GIB and sum(c.get(k,0) for k in ("serve","backup","verify"))<=12*GIB,"TRANSFER_BUDGET")
    st.commit([(id,old,{"kind":"gcsUsage","usage":usage,"reservation":str(uuid.uuid4())})],checks=[("gcs-migration-plan",plan),("gcs-cutover-receipt",None)])

def stream_hash(api,url,e,fp=None,params=None):
    h=hashlib.sha256(); n=0
    with api.request("GET",url,stream=True,params=params,headers={"Accept-Encoding":"identity"}) as r:
        for b in r.iter_content(1024*1024):
            n+=len(b);need(n<=e["size"],"SIZE_MISMATCH");h.update(b)
            if fp:fp.write(b)
    need(n==e["size"] and h.hexdigest()==e["sha256"],"SHA256_MISMATCH")

def upload(api,e,path):
    meta={"name":e["key"],"contentType":e["mime"],"cacheControl":"private, no-store","metadata":{"nyanzSha256":e["sha256"]}}
    with api.request("POST",UPLOAD,params={"uploadType":"resumable","ifGenerationMatch":"0"},json=meta,headers={"X-Upload-Content-Type":e["mime"],"X-Upload-Content-Length":str(e["size"])},expected=(200,201)) as r:
        loc=r.headers.get("Location","")
    u=urlsplit(loc)
    need(u.scheme=="https" and u.netloc=="storage.googleapis.com" and u.path==urlsplit(UPLOAD).path and parse_qs(u.query).get("upload_id") and not u.fragment,"UNSAFE_UPLOAD_SESSION")
    with open(path,"rb") as f:
        with api.request("PUT",loc,auth=False,data=f,headers={"Content-Type":e["mime"],"Content-Length":str(e["size"]),"Content-Range":"bytes 0-"+str(e["size"]-1)+"/"+str(e["size"])},expected=(200,201)):pass

def source_meta(api,e):
    m=api.get(DRIVE+"/files/"+e["source"]["key"],params={"fields":"id,size,sha256Checksum,mimeType,trashed,parents,owners(emailAddress)"})
    need(m["id"]==e["source"]["key"] and int(m["size"])==e["size"] and m["sha256Checksum"]==e["sha256"] and m["mimeType"]==e["mime"] and m["trashed"] is False and len(m["parents"])==1 and any(x.get("emailAddress")==OWNER for x in m["owners"]),"DRIVE_SOURCE_MISMATCH")

def preflight(api):
    need(cmd("gcloud","config","get-value","account")==OWNER,"ACCOUNT_MISMATCH")
    need(cmd("gcloud","billing","projects","describe",FS,"--format=value(billingEnabled)")=="False","FIRESTORE_BILLING_CHANGED")
    need(cmd("gcloud","billing","projects","describe",GCS,"--format=value(billingEnabled)")=="True","GCS_BILLING_DISABLED")
    user=api.get(DRIVE+"/about",params={"fields":"user(emailAddress)"})
    need(user["user"]["emailAddress"]==OWNER,"DRIVE_ACCOUNT_MISMATCH")
    b=api.get("https://storage.googleapis.com/storage/v1/b/"+BUCKET)
    need(b["name"]==BUCKET and b["projectNumber"]=="671424795102" and b["location"].upper()=="ASIA-NORTHEAST1" and b["storageClass"]=="STANDARD" and b["iamConfiguration"]["publicAccessPrevention"]=="enforced" and b["iamConfiguration"]["uniformBucketLevelAccess"]["enabled"] is True and not b.get("lifecycle",{}).get("rule",[]),"BUCKET_MISMATCH")

def run(api,apply,refresh=False):
    preflight(api); st=locate(api)
    if refresh:
        need(apply,"REFRESH_REQUIRES_APPLY")
        refresh_current_plan(st)
    row=validate_plan(st); v=row[1]; p=v["plan"]
    print("PREFLIGHT_OK: verified="+str(v["cursor"])+"/"+str(p["count"])+" bytes="+str(p["bytes"]),flush=True)
    if not apply:return
    copied=0; reused=0
    for i,e in enumerate(p["entries"]):
        row=st.get("gcs-migration-plan"); v=row[1]
        need(v["plan"]==p and v["config"]=={"bucket":BUCKET,"signer":SIGNER},"PLAN_CHANGED")
        src=media(st,e); proofid="gcs-proof-"+e["key"]; old=st.get(proofid); o=object_info(api,e)
        if old:
            need(o is not None and old[1]==proof(e,o),"PREVIOUS_PROOF_MISMATCH")
            reused+=1
        else:
            need(v["cursor"]==i,"CURSOR_MISMATCH")
            print("PROCESSING "+str(i+1)+"/"+str(p["count"])+" bytes="+str(e["size"])+" mime="+e["mime"],flush=True)
            if o is None:
                source_meta(api,e)
                reserve(st,row,"copy",e["size"])
                with tempfile.TemporaryDirectory(prefix="nyanz-direct-") as d:
                    path=os.path.join(d,"original")
                    with open(path,"wb") as f:stream_hash(api,DRIVE+"/files/"+e["source"]["key"],e,f,{"alt":"media"})
                    source_meta(api,e)
                    upload(api,e,path)
                o=object_info(api,e);need(o is not None,"MISSING_OBJECT")
                copied+=1
            reserve(st,row,"verify",e["size"])
            stream_hash(api,"https://storage.googleapis.com/download/storage/v1/b/"+BUCKET+"/o/"+e["key"],e,params={"alt":"media","generation":o["generation"]})
            need(object_info(api,e)==o,"OBJECT_CHANGED")
        if i<v["cursor"]:
            need(old is not None,"MISSING_PROOF");continue
        need(v["cursor"]==i,"CURSOR_MISMATCH")
        nextv=dict(v,cursor=i+1,active=None)
        rows=[("gcs-migration-plan",row,nextv)]
        if old is None: rows.append((proofid,None,proof(e,o)))
        st.commit(rows,checks=[(e["rowId"],src),("gcs-cutover-receipt",None)])
        print("VERIFIED "+str(i+1)+"/"+str(p["count"]),flush=True)
    final=validate_plan(st)[1];need(final["cursor"]==p["count"],"INCOMPLETE")
    print("DIRECT_MIGRATION_OK: "+str(p["count"])+" verified; newly_copied="+str(copied)+" reused_proofs="+str(reused)+"; no cutover",flush=True)

def main():
    p=argparse.ArgumentParser();p.add_argument("--apply-after-gas-paused",action="store_true");p.add_argument("--refresh-current-plan",action="store_true");a=p.parse_args()
    os.umask(0o077)
    try: run(API(),a.apply_after_gas_paused,a.refresh_current_plan)
    except Stop as e: print("STOP: "+str(e),flush=True);raise SystemExit(1) from None
    except (KeyError,ValueError,TypeError,AttributeError,requests.RequestException,OSError):print("STOP: UNEXPECTED_RESPONSE_OR_IO",flush=True);raise SystemExit(1) from None
if __name__=="__main__":main()
