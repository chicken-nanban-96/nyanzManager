// Node-only reference adapter. Keys below are supplied by the TEST runner.
// No network/JWKS discovery; not a deployable Google verifier.
import {createPublicKey,verify,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
export const random=()=>randomBytes(32).toString('base64url');
export const digest=s=>createHash('sha256').update(s,'utf8').digest('base64url');
export const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function referenceVerifier(keys){
  const trusted=new Map(keys.map(k=>[k.kid,createPublicKey(k.pem)]));
  return async token=>{
    const parts=token.split('.');if(parts.length!==3||parts.some(s=>!s||!/^[A-Za-z0-9_-]+$/.test(s)))throw Error('INVALID');
    const [h,p,s]=parts,decode=v=>{const b=Buffer.from(v,'base64url');if(b.toString('base64url')!==v)throw Error('INVALID');return b};
    const header=JSON.parse(decode(h).toString('utf8'));
    if(header.alg!=='RS256'||typeof header.kid!=='string'||Object.keys(header).some(k=>!['alg','kid','typ'].includes(k))||(header.typ!==undefined&&header.typ!=='JWT'))throw Error('INVALID');
    const key=trusted.get(header.kid);if(!key||key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048||key.asymmetricKeyDetails.publicExponent!==65537n)throw Error('INVALID');
    if(!verify('RSA-SHA256',Buffer.from(h+'.'+p,'ascii'),key,decode(s)))throw Error('INVALID');
    return JSON.parse(decode(p).toString('utf8'));
  };
}
