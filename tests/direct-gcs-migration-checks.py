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
if __name__=="__main__":unittest.main()
