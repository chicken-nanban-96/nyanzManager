// Verify RS256 signatures against Google's fixed HTTPS JWKS endpoint.
// The existing OAuth flow separately validates claims, PKCE, nonce and invitations.
function liveDecodeBytes_(s){
 if(typeof s!=="string"||!s||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error("TOKEN_FORMAT");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",out=[];let b=0,k=0;
 for(const c of s){b=(b<<6)|alphabet.indexOf(c);k+=6;if(k>=8){k-=8;out.push((b>>>k)&255)}}
 if(k&&(b&((1<<k)-1)))throw Error("TOKEN_FORMAT");return new Uint8Array(out);
}
// GAS V8 does not reliably accept BigInt syntax. Use exact base-65536 limbs.
// RSA's public exponent is fixed to 65537; all values here are public.
function liveRsa65537Hex_(sig,modulus){
 const width=Math.ceil(modulus.length/2);
 const limbs=bytes=>{const a=new Uint32Array(width);for(let i=0;i<bytes.length;i++)a[i>>>1]|=bytes[bytes.length-1-i]<<((i&1)*8);return a};
 const n=limbs(modulus),x=limbs(sig);
 function cmp(a,b){for(let i=width-1;i>=0;i--){if(a[i]!==b[i])return a[i]>b[i]?1:-1}return 0}
 if(cmp(x,n)>=0||!(n[0]&1))throw Error("TOKEN_SIGNATURE");
 // a and b are residues below n. Carry and each limb sum fit exactly in Number.
 function addMod(a,b){
  let carry=0;
  for(let i=0;i<width;i++){const s=a[i]+b[i]+carry;a[i]=s&65535;carry=s>>>16}
  if(carry||cmp(a,n)>=0){let borrow=0;for(let i=0;i<width;i++){const d=a[i]-n[i]-borrow;a[i]=d&65535;borrow=d<0?1:0}}
 }
 function mulMod(a,b){
  const r=new Uint32Array(width);
  for(let i=width-1;i>=0;i--)for(let bit=15;bit>=0;bit--){addMod(r,r);if((b[i]>>>bit)&1)addMod(r,a)}
  return r
 }
 let r=x;for(let i=0;i<16;i++)r=mulMod(r,r);r=mulMod(r,x);
 let hex="";for(let i=modulus.length-1;i>=0;i--)hex+=((r[i>>>1]>>>((i&1)*8))&255).toString(16).padStart(2,"0");
 return hex
}
function liveVerifyJwt_(jwt,keys,hash,decode){
 const parts=jwt.split(".");if(parts.length!==3||parts.some(p=>!p)||!Array.isArray(keys)||keys.length>32)throw Error("TOKEN_FORMAT");
 const h=JSON.parse(decode(parts[0]));if(h.alg!=="RS256"||typeof h.kid!=="string")throw Error("TOKEN_FORMAT");
 const matches=keys.filter(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
 if(matches.length!==1)throw Error("TOKEN_KEY");
 const key=matches[0],nBytes=liveDecodeBytes_(key.n),e=liveDecodeBytes_(key.e),sig=liveDecodeBytes_(parts[2]);
 if(nBytes.length<256||nBytes.length>512||nBytes[0]<128||sig.length!==nBytes.length||e.length!==3||e[0]!==1||e[1]!==0||e[2]!==1)throw Error("TOKEN_KEY");
 const actual=liveRsa65537Hex_(sig,nBytes);
 const digest=hash(parts[0]+"."+parts[1]);if(!/^[a-f0-9]{64}$/.test(digest))throw Error("TOKEN_SIGNATURE");
 const der="3031300d060960864801650304020105000420"+digest;
 const expected="0001"+"ff".repeat(nBytes.length-3-der.length/2)+"00"+der;
 let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^actual.charCodeAt(i);if(diff)throw Error("TOKEN_SIGNATURE");return true;
}
function liveVerifiedExchange_(d,config,code,verifier){
 // Diagnostics use only fixed codes. Never print token, code, secret, email, or upstream error descriptions.
 let response;
 try{response=d.fetch("https://oauth2.googleapis.com/token",{method:"post",contentType:"application/x-www-form-urlencoded",payload:{code,code_verifier:verifier,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,grant_type:"authorization_code"},followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true})}catch{throw Error("AUTH_TOKEN_HTTP")}
 if(response.getResponseCode()!==200){
  let reason;try{reason=JSON.parse(response.getContentText()).error}catch{}
  throw Error(reason==="invalid_client"||reason==="unauthorized_client"?"AUTH_TOKEN_CLIENT":reason==="invalid_grant"?"AUTH_TOKEN_GRANT":"AUTH_TOKEN_HTTP")
 }
 let jwt;try{const raw=response.getContentText();if(typeof raw!=="string"||raw.length>32000)throw Error();jwt=JSON.parse(raw).id_token}catch{throw Error("AUTH_TOKEN_RESPONSE")}
 if(typeof jwt!=="string"||jwt.length>12000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt))throw Error("AUTH_TOKEN_FORMAT");
 let keys;try{const k=d.fetch("https://www.googleapis.com/oauth2/v3/certs",{method:"get",followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});if(k.getResponseCode()!==200)throw Error();const raw=k.getContentText();if(typeof raw!=="string"||raw.length>100000)throw Error();keys=JSON.parse(raw).keys}catch{throw Error("AUTH_JWKS_HTTP")}
 // Verify signature against the fixed Google JWKS; ignore noncritical additional header fields.
 try{liveVerifyJwt_(jwt,keys,d.hash,d.decode)}catch(e){throw Error(e?.message==="TOKEN_SIGNATURE"?"AUTH_SIGNATURE":e?.message==="TOKEN_KEY"?"AUTH_JWKS_KEY":e?.message==="TOKEN_FORMAT"?"AUTH_TOKEN_FORMAT":"AUTH_TOKEN_DECODE")}
 let claims;try{claims=JSON.parse(d.decode(jwt.split(".")[1]))}catch{throw Error("AUTH_TOKEN_DECODE")}
 return claims;
}
