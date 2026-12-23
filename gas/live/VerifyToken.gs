// Verify RS256 signatures against Google's fixed HTTPS JWKS endpoint.
// The existing OAuth flow separately validates claims, PKCE, nonce and invitations.
function liveDecodeBytes_(s){
 if(typeof s!=="string"||!s||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error("TOKEN_FORMAT");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",out=[];let b=0,k=0;
 for(const c of s){b=(b<<6)|alphabet.indexOf(c);k+=6;if(k>=8){k-=8;out.push((b>>>k)&255)}}
 if(k&&(b&((1<<k)-1)))throw Error("TOKEN_FORMAT");return new Uint8Array(out);
}
function liveVerifyJwt_(jwt,keys,hash,decode){
 const parts=jwt.split(".");if(parts.length!==3||parts.some(p=>!p)||!Array.isArray(keys)||keys.length>32)throw Error("TOKEN_FORMAT");
 const h=JSON.parse(decode(parts[0]));if(h.alg!=="RS256"||typeof h.kid!=="string")throw Error("TOKEN_FORMAT");
 const matches=keys.filter(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
 if(matches.length!==1)throw Error("TOKEN_KEY");
 const key=matches[0],nBytes=liveDecodeBytes_(key.n),e=liveDecodeBytes_(key.e),sig=liveDecodeBytes_(parts[2]);
 if(nBytes.length<256||nBytes.length>512||nBytes[0]<128||sig.length!==nBytes.length||e.length!==3||e[0]!==1||e[1]!==0||e[2]!==1)throw Error("TOKEN_KEY");
 const toInt=a=>BigInt("0x"+Array.from(a,x=>x.toString(16).padStart(2,"0")).join("")),n=toInt(nBytes);
 let x=toInt(sig),power=65537n,result=1n;if(x>=n)throw Error("TOKEN_SIGNATURE");
 while(power){if(power&1n)result=result*x%n;x=x*x%n;power>>=1n}
 const digest=hash(parts[0]+"."+parts[1]);if(!/^[a-f0-9]{64}$/.test(digest))throw Error("TOKEN_SIGNATURE");
 const der="3031300d060960864801650304020105000420"+digest;
 const expected="0001"+"ff".repeat(nBytes.length-3-der.length/2)+"00"+der;
 const actual=result.toString(16).padStart(nBytes.length*2,"0");let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^actual.charCodeAt(i);if(diff)throw Error("TOKEN_SIGNATURE");return true;
}
function liveVerifiedExchange_(d,config,code,verifier){
 return p03gDirectExchange_({decode:d.decode,fetch:(url,opts)=>{
  const response=d.fetch(url,opts);if(response.getResponseCode()!==200)return response;
  const raw=response.getContentText();if(typeof raw!=="string"||raw.length>32000)throw Error("TOKEN_EXCHANGE");
  const jwt=JSON.parse(raw).id_token;if(typeof jwt!=="string"||jwt.length>12000)throw Error("TOKEN_FORMAT");
  const k=d.fetch("https://www.googleapis.com/oauth2/v3/certs",{method:"get",followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});
  if(k.getResponseCode()!==200)throw Error("TOKEN_KEY");const keys=k.getContentText();if(typeof keys!=="string"||keys.length>100000)throw Error("TOKEN_KEY");
  liveVerifyJwt_(jwt,JSON.parse(keys).keys,d.hash,d.decode);return response;
 }},config,code,verifier)
}
