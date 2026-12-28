// No account credentials, cookies, persistent storage, or live app access.
// Each user-started run is single-use per loaded page. Only synthetic objects.
const MiB=1024*1024,SIZE=32*MiB,REGIONS=["us-west1","asia-northeast1"];
// gcloud emits lowercase X-Goog query names; the web API also documents title case.
// Inspect case-insensitively, without changing any byte of the signed URL sent to GCS.
function signedParams(u){
 const params=new Map();
 for(const [name,value] of u.searchParams){const key=name.toLowerCase();if(params.has(key))throw Error("DUPLICATE_PARAM");params.set(key,value)}
 return params;
}
function validate(input){
 let obj;try{obj=typeof input==="string"?JSON.parse(input.replace(/^\uFEFF/,"")):input}catch{throw Error("BAD_JSON")}
 if(!obj||Object.keys(obj).length!==2)throw Error("BAD_REGIONS");
 let run=null,project=null;
 for(const r of REGIONS){
  const v=obj[r];if(!v||Object.keys(v).length!==2)throw Error("BAD_REGIONS");
  for(const k of ["read","write"]){
   const u=new URL(v[k]),p=signedParams(u),m=new RegExp("^/nyanz-test-([0-9]+)-"+r+"/nyanz-bench-([a-f0-9]{24})-"+k+"\\.bin$").exec(u.pathname);
   if(u.origin!=="https://storage.googleapis.com"||u.username||u.password||u.hash||!m)throw Error("BAD_TEST_PATH");
   if(p.get("x-goog-algorithm")!=="GOOG4-RSA-SHA256"||!/^(?:[0-9a-f]{2}){128,512}$/.test(p.get("x-goog-signature")||"")||!/^\d{8}T\d{6}Z$/.test(p.get("x-goog-date")||"")||!p.get("x-goog-credential")||!/^\d{1,3}$/.test(p.get("x-goog-expires")||"")||Number(p.get("x-goog-expires"))<1||Number(p.get("x-goog-expires"))>600)throw Error("BAD_SIGNATURE_FIELDS");
   if(run!==null&&(run!==m[2]||project!==m[1]))throw Error("BAD_PAIR");run=m[2];project=m[1];
   if(k==="write"&&!p.get("x-goog-signedheaders")?.includes("x-goog-if-generation-match"))throw Error("BAD_WRITE_HEADERS");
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
 const input=document.getElementById("ticket"),run=document.getElementById("run"),stop=document.getElementById("stop"),out=document.getElementById("output"),status=document.getElementById("status"),ticketFile=document.getElementById("ticketFile");
 let started=false,controller=null,reading=false;
 const setStatus=s=>{status.textContent=s};
 const readFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error("FILE_READ"));reader.onabort=()=>reject(Error("FILE_READ"));reader.readAsText(file)});
 function checkTicket(value){
  const ticket=validate(value);
  for(const r of REGIONS)for(const k of ["read","write"]){
   const u=new URL(ticket[r][k]),p=signedParams(u),d=p.get("x-goog-date"),expires=Number(p.get("x-goog-expires"));
   const t=Date.UTC(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8),+d.slice(9,11),+d.slice(11,13),+d.slice(13,15));
   if(Date.now()>=t+expires*1000)throw Error("EXPIRED");
  }
  return ticket;
 }
 const errorText=e=>e?.message==="EXPIRED"?"試験情報の有効期限が切れています。再発行が必要です。":e?.message==="FILE_READ"?"ファイルを読み取れませんでした。":"試験情報を確認できませんでした（"+({BAD_JSON:"JSON形式",BAD_REGIONS:"地域情報",BAD_TEST_PATH:"試験URLのパス",BAD_SIGNATURE_FIELDS:"署名項目",BAD_PAIR:"試験ファイルの組合せ",BAD_WRITE_HEADERS:"送信条件",DUPLICATE_PARAM:"署名項目の重複",TEST_INPUT:"ファイルサイズ"}[e?.message]||"形式エラー")+"）。";
 async function loadFile(file){
  if(!file||started||reading)return;
  reading=true;run.disabled=true;setStatus("試験情報を読み込み中…");
  try{if(file.size>32768)throw Error("TEST_INPUT");const value=await readFile(file);checkTicket(value);input.value=value;setStatus("読み込み完了。測定開始を押してください。")}
  catch(e){input.value="";setStatus(errorText(e))}
  finally{reading=false;run.disabled=false}
 }
 ticketFile.addEventListener("change",()=>loadFile(ticketFile.files?.[0]));
 run.addEventListener("click",async()=>{
  if(started||reading)return;
  setStatus("試験情報を確認中…");
  let payload;try{payload=checkTicket(input.value)}catch(e){setStatus(input.value.trim()?errorText(e):"先に試験情報ファイルを選択してください。");return}
  started=true;run.disabled=true;ticketFile.disabled=true;input.value="";input.disabled=true;ticketFile.value="";controller=new AbortController();stop.disabled=false;
  setStatus("測定を開始しました。");const timeout=setTimeout(()=>controller.abort(),120000);
  try{const result=await measure(payload,{signal:controller.signal,report:(r,p)=>{setStatus((r==="us-west1"?"オレゴン":"東京")+"："+({range:"部分取得",download:"全体取得",upload:"送信"})[p]+" 中…")}});
   out.textContent=JSON.stringify(result,null,2);setStatus("測定終了。結果をスクリーンショットで共有できます。");
  }catch{setStatus("測定できませんでした。")}
  finally{clearTimeout(timeout);stop.disabled=true;payload=null}
 });
 stop.addEventListener("click",()=>controller?.abort());
 run.disabled=false;ticketFile.disabled=false;setStatus("準備完了。試験情報ファイルを選択してください。");
}
