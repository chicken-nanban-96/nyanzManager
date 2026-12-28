// Incremental SHA-256 for local File/Blob slices. No full-file buffer.
// A digest is finalized once. Byte counts are bounded by Number safe integers.
const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const rot=(x,n)=>(x>>>n)|(x<<(32-n));
function createIncrementalSHA256(checkpoint=null){
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64),tail=new Uint8Array(64);let used=0,total=0,done=false;
 if(checkpoint!==null){
  const v=checkpoint,word=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff,byte=x=>Number.isInteger(x)&&x>=0&&x<=255;
  if(!v||!Array.isArray(v.h)||v.h.length!==8||!v.h.every(word)||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.tail)||v.tail.length!==v.total%64||!v.tail.every(byte))throw Error("INVALID_HASH_CHECKPOINT");
  h.set(v.h);tail.set(v.tail);used=v.tail.length;total=v.total;
 }
 function block(v,off){for(let i=0;i<16;i++){const j=off+4*i;w[i]=(v[j]<<24)|(v[j+1]<<16)|(v[j+2]<<8)|v[j+3]}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2],s0=rot(x,7)^rot(x,18)^(x>>>3),s1=rot(y,17)^rot(y,19)^(y>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0}let [a,b,c,d,e,f,g,z]=h;for(let i=0;i<64;i++){const s1=rot(e,6)^rot(e,11)^rot(e,25),ch=(e&f)^(~e&g),t1=(z+s1+ch+K[i]+w[i])>>>0,s0=rot(a,2)^rot(a,13)^rot(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0}h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=z}
 function update(v){if(done||!(v instanceof Uint8Array)||!Number.isSafeInteger(total+v.length))throw Error("INVALID_HASH_INPUT");total+=v.length;let i=0;if(used){const n=Math.min(64-used,v.length);tail.set(v.subarray(0,n),used);used+=n;i=n;if(used===64){block(tail,0);used=0}}for(;i+64<=v.length;i+=64)block(v,i);if(i<v.length){tail.set(v.subarray(i),0);used=v.length-i}}
 function digest(){if(done)throw Error("HASH_FINALIZED");done=true;tail[used++]=128;tail.fill(0,used);if(used>56){block(tail,0);tail.fill(0)}const dv=new DataView(tail.buffer);dv.setUint32(56,Math.floor(total/0x20000000));dv.setUint32(60,(total%0x20000000)*8);block(tail,0);return Array.from(h,n=>n.toString(16).padStart(8,"0")).join("")}
 function exportCheckpoint(){if(done)throw Error("HASH_FINALIZED");return {h:Array.from(h),total,tail:Array.from(tail.subarray(0,used))}}
 return {update,digest,checkpoint:exportCheckpoint}
}
async function hashBlob(blob,{chunkSize=1024*1024,progress=()=>{},cancelled=()=>false}={}){if(!blob||!Number.isSafeInteger(blob.size)||blob.size<0||typeof blob.slice!=="function"||!Number.isSafeInteger(chunkSize)||chunkSize<1||chunkSize>8*1024*1024)throw Error("INVALID_FILE");const h=createIncrementalSHA256();for(let offset=0;offset<blob.size;){if(cancelled())throw Error("CANCELLED");const end=Math.min(blob.size,offset+chunkSize),b=new Uint8Array(await blob.slice(offset,end).arrayBuffer());if(b.length!==end-offset||cancelled())throw Error(cancelled()?"CANCELLED":"READ_FAILED");h.update(b);offset=end;progress(offset,blob.size)}return h.digest()}
export {createIncrementalSHA256,hashBlob};
