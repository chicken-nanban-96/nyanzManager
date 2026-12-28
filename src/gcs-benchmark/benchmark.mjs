// No account credentials, cookies, persistent storage, or live app access.
// Each user-started run is single-use per loaded page. Only synthetic objects.
const MiB=1024*1024,SIZE=32*MiB,REGIONS=["us-west1","asia-northeast1"];
function validate(input){
 const obj=typeof input==="string"?JSON.parse(input):input;
 if(!obj||Object.keys(obj).length!==2)throw Error("TEST_INPUT");
 let run=null,project=null;
 for(const r of REGIONS){
  const v=obj[r];if(!v||Object.keys(v).length!==2)throw Error("TEST_INPUT");
  for(const k of ["read","write"]){
   const u=new URL(v[k]),m=new RegExp("^/nyanz-test-([0-9]+)-"+r+"/nyanz-bench-([a-f0-9]{24})-"+k+"\\.bin$").exec(u.pathname);
   if(u.origin!=="https://storage.googleapis.com"||u.username||u.password||u.hash||!m||u.searchParams.get("X-Goog-Algorithm")!=="GOOG4-RSA-SHA256"||!/^(?:[0-9a-f]{2}){128,512}$/.test(u.searchParams.get("X-Goog-Signature")||"")||!/^\d{8}T\d{6}Z$/.test(u.searchParams.get("X-Goog-Date")||"")||!u.searchParams.get("X-Goog-Credential")||!/^\d{1,3}$/.test(u.searchParams.get("X-Goog-Expires")||"")||Number(u.searchParams.get("X-Goog-Expires"))<1||Number(u.searchParams.get("X-Goog-Expires"))>600)throw Error("TEST_INPUT");
   if(run!==null&&(run!==m[2]||project!==m[1]))throw Error("TEST_INPUT");run=m[2];project=m[1];
   if(k==="write"&&!u.searchParams.get("X-Goog-SignedHeaders")?.includes("x-goog-if-generation-match"))throw Error("TEST_INPUT");
  }
 }return obj
}
async function measure(input,{fetcher=fetch,clock=()=>performance.now(),signal,report=()=>{},random=globalThis.crypto}={}){
 const v=validate(input),rows=[];
 const transfer=async(url,opts,n,status)=>{
  const start=clock();const r=await fetcher(url,{credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal,...opts}),first=clock()-start;
  if(r.status!==status)throw Error("HTTP_"+r.status);
  if(n!==null){
   let total=0;if(!r.body?.getReader)throw Error("STREAM_UNAVAILABLE");
   const reader=r.body.getReader();try{for(;;){const q=await reader.read();if(q.done)break;total+=q.value.byteLength;if(total>n)throw Error("TEST_SIZE")}}finally{try{await reader.cancel()}catch{}reader.releaseLock()}
   if(total!==n)throw Error("TEST_SIZE");
  }
  return {firstMs:Math.round(first),ms:Math.round(clock()-start)}
 };
 // Fixed synthetic data generated in the browser, no user file access.
 const bytes=new Uint8Array(SIZE);
 for(let i=0;i<bytes.length;i+=65536)random.getRandomValues(bytes.subarray(i,Math.min(i+65536,bytes.length)));
 for(const r of REGIONS){
  const row={region:r};
  try{
   report(r,"range");row.range=await transfer(v[r].read,{method:"GET",headers:{Range:"bytes=0-1048575"}},MiB,206);
   report(r,"download");row.download=await transfer(v[r].read,{method:"GET"},SIZE,200);
   report(r,"upload");row.upload=await transfer(v[r].write,{method:"PUT",headers:{"Content-Type":"application/octet-stream","x-goog-if-generation-match":"0"},body:bytes},null,200);
  }catch(e){row.error=signal?.aborted?"CANCELLED":/^HTTP_\d+$|^TEST_SIZE$|^STREAM_UNAVAILABLE$/.test(e?.message)?e.message:"NETWORK_OR_CORS"}
  rows.push(row);if(signal?.aborted)break
 }
 return rows
}
export {validate,measure,SIZE};
if(typeof document!=="undefined"){
 const input=document.getElementById("ticket"),run=document.getElementById("run"),stop=document.getElementById("stop"),out=document.getElementById("output"),status=document.getElementById("status");
 const ticketFile=document.getElementById("ticketFile");
 let started=false,controller=null;
 ticketFile?.addEventListener("change",async()=>{
  if(started)return;const file=ticketFile.files?.[0];if(!file)return;
  try{if(file.size>32768)throw Error("TEST_INPUT");const value=await file.text();validate(value);input.value=value;status.textContent="試験情報を読み込みました。測定開始を押してください。"}catch{input.value="";status.textContent="試験用ファイルを確認してください。"}
  ticketFile.value="";
 });
 run.addEventListener("click",async()=>{
  if(started)return;let payload;try{payload=validate(input.value)}catch{status.textContent="試験用情報を確認してください。";return}
  started=true;run.disabled=true;if(ticketFile)ticketFile.disabled=true;input.value="";input.disabled=true;controller=new AbortController();stop.disabled=false;
  const timeout=setTimeout(()=>controller.abort(),120000);
  try{const result=await measure(payload,{signal:controller.signal,report:(r,p)=>{status.textContent=(r==="us-west1"?"オレゴン":"東京")+"："+({range:"部分取得",download:"全体取得",upload:"送信"})[p]}});
   out.textContent=JSON.stringify(result,null,2);status.textContent="測定終了。結果の数字だけを共有してください。";
  }catch{status.textContent="測定できませんでした。"}
  finally{clearTimeout(timeout);stop.disabled=true;payload=null}
 });
 stop.addEventListener("click",()=>controller?.abort());
}
