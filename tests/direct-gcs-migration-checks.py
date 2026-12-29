import importlib.util, pathlib, unittest, sys, types
# Offline tests do not import or contact a real HTTP client.
sys.modules.setdefault("requests",types.SimpleNamespace())
p=pathlib.Path(__file__).resolve().parents[1]/"scripts"/"direct-gcs-migration.py"
s=importlib.util.spec_from_file_location("migration",p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class FakeStore:
 def __init__(self):self.rows={};self.writes=[]
 def get(self,k):return self.rows.get(k)
 def inventory_rows(self):return {k:v for k,v in self.rows.items() if v[1].get("kind") in ("head","media")}
 def commit(self,rows,checks=()):
  for k,old in checks:assert self.rows.get(k)==old
  for k,old,v in rows:assert self.rows.get(k)==old;self.rows[k]=("new",v)
  self.writes.extend(k for k,_,_ in rows)
class Test(unittest.TestCase):
 def test_reservation(self):
  st=FakeStore();p=("p",{});st.rows["gcs-migration-plan"]=p
  m.reserve(st,p,"copy",123)
  key=next(k for k in st.rows if k.startswith("gcs-usage-"))
  self.assertEqual(st.rows[key][1]["usage"]["counts"],{"copy":123})
  with self.assertRaises(m.Stop):m.reserve(st,p,"copy",4*m.GIB)
 def test_proof_shape(self):
  e={"key":"gcs-"+"a"*64,"size":5,"sha256":"b"*64}
  o={"key":e["key"],"bytes":5,"sha256":e["sha256"],"generation":"1","crc32c":"AAAAAA=="}
  self.assertEqual(list(m.ready(e,o)),["schema","key","phase","session","offset","object","checkpoint"])
  self.assertEqual(m.proof(e,o)["state"]["offset"],5)
 def test_hash(self):
  self.assertEqual(m.sha(m.compact(["abc","123","f"])),__import__("hashlib").sha256(b'["abc","123","f"]').hexdigest())
class RefreshTest(unittest.TestCase):
 def test_delta_preserves_originals(self):
  from unittest.mock import patch
  st=FakeStore();cfg={"bucket":m.BUCKET,"signer":m.SIGNER};digest="a"*64
  def media(mid,rawid,n):
   return {"id":mid,"name":"sample.pdf","mime":"application/pdf","ext":"pdf","size":n,"sha256":digest,"raw":{"key":rawid,"bytes":n,"sha256":digest}}
  def entry(x):return {"id":x["id"],"rowId":"m-"+x["id"],"source":x["raw"],"size":x["size"],"sha256":x["sha256"],"mime":x["mime"],"name":x["name"],"ext":x["ext"],"key":"gcs-"+m.sha(m.compact([x["id"],x["raw"]["key"],x["sha256"]]))}
  a=media("local-a","drive-a",5);b=media("local-b","drive-b",7);e=entry(a)
  st.rows={"head":("h",{"kind":"head","format":"native-v3","generation":2,"mediaCount":2,"mediaBytes":12}),"m-local-a":("a",{"kind":"media","value":a,"access":["fixture-admin"]}),"m-local-b":("b",{"kind":"media","value":b,"access":["fixture-member"]}),"gcs-migration-plan":("p",{"kind":"gcsMigrationPlan","config":cfg,"plan":{"generation":1,"entries":[e],"count":1,"bytes":5},"cursor":1,"active":None}),"gcs-proof-"+e["key"]:("proof",{"kind":"gcsProof"}),"gcs-storage-budget":("budget",{"kind":"gcsStorageBudget","reservedBytes":5})}
  original={k:st.rows[k] for k in ("head","m-local-a","m-local-b","gcs-proof-"+e["key"])}
  with patch.object(m.subprocess,"run",return_value=types.SimpleNamespace(returncode=0,stdout='["local-a","local-b"]')):
   row=m.refresh_current_plan(st)
   self.assertEqual(row[1]["plan"]["entries"],[e,entry(b)])
   self.assertEqual(row[1]["cursor"],0)
   self.assertEqual(st.rows["gcs-storage-budget"][1]["reservedBytes"],12)
   self.assertEqual(st.writes,["gcs-migration-plan","gcs-storage-budget"])
   self.assertEqual({k:st.rows[k] for k in original},original)
   st.writes.clear();m.refresh_current_plan(st);self.assertEqual(st.writes,[])
class FakeResponse:
 def __init__(self,status,reason):self.status_code=status;self.reason=reason;self.closed=False
 def json(self):return {"error":{"errors":[{"reason":self.reason}]}}
 def close(self):self.closed=True
class RetryTest(unittest.TestCase):
 def test_reason_redaction(self):
  self.assertEqual(m.error_reason(FakeResponse(403,"downloadQuotaExceeded")),"downloadQuotaExceeded")
  self.assertEqual(m.error_reason(FakeResponse(403,"private-id-or-message")),"UNKNOWN_REASON")
 def test_retry_only_transient(self):
  from unittest.mock import patch
  a=object.__new__(m.API);a.token="test";a.issued=m.time.monotonic()
  first=FakeResponse(403,"userRateLimitExceeded");ok=FakeResponse(200,"")
  a.session=types.SimpleNamespace(request=lambda *a,**k:next(responses))
  responses=iter([first,ok])
  with patch.object(m.time,"sleep"):
   self.assertIs(a.request("GET",m.DRIVE+"/files/a",auth=False),ok)
  self.assertTrue(first.closed)
  forbidden=FakeResponse(403,"cannotDownloadAbusiveFile")
  responses=iter([forbidden])
  with patch.object(m.time,"sleep") as sleep:
   with self.assertRaisesRegex(m.Stop,"DRIVE_HTTP_403_METADATA_cannotDownloadAbusiveFile"):
    a.request("GET",m.DRIVE+"/files/a",auth=False)
   sleep.assert_not_called()

class ThumbnailTest(unittest.TestCase):
 def test_preview_format_and_idempotent_write(self):
  import importlib.util
  q=p.with_name("create-gcs-thumbnails.py")
  spec=importlib.util.spec_from_file_location("thumbs",q);thumb=importlib.util.module_from_spec(spec);spec.loader.exec_module(thumb)
  media={"id":"local-test","sha256":"b"*64}
  jpeg=bytes.fromhex("ffd8ff00ffd9")
  st=FakeStore();cut=("v",{"kind":"gcsCutoverReceipt"});row=("v",{"kind":"media"});proof=("v",{"kind":"gcsProof"})
  st.rows={"gcs-cutover-receipt":cut,"m-local-test":row,"proof":proof}
  self.assertEqual(thumb.save_missing(st,cut,"m-local-test",row,"proof",proof,media,jpeg),"created")
  k="preview-"+thumb.preview_key(media);self.assertTrue(thumb.valid_preview(st.get(k),media))
  self.assertEqual(st.writes,[k])
  self.assertEqual(thumb.save_missing(st,cut,"m-local-test",row,"proof",proof,media,jpeg),"existing")
  self.assertEqual(st.writes,[k])
  st.rows[k]=("bad",{"kind":"preview"})
  self.assertEqual(thumb.save_missing(st,cut,"m-local-test",row,"proof",proof,media,jpeg),"invalid_existing")
  self.assertEqual(st.writes,[k])

if __name__=="__main__":unittest.main()
