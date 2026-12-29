import importlib.util, pathlib, unittest, sys, types
# Offline tests do not import or contact a real HTTP client.
sys.modules.setdefault("requests",types.SimpleNamespace())
p=pathlib.Path(__file__).resolve().parents[1]/"scripts"/"direct-gcs-migration.py"
s=importlib.util.spec_from_file_location("migration",p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class FakeStore:
 def __init__(self):self.rows={};self.writes=[]
 def get(self,k):return self.rows.get(k)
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
if __name__=="__main__":unittest.main()
