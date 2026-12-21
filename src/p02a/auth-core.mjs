// P02a reference only: no production endpoint or Drive access.
// Dependencies are server-side; verifyAssertion must authenticate signature.
export function createAuth({verifyAssertion, random, digest, equal, now, members}) {
  const users = structuredClone(members);
  const challenges = new Map(), sessions = new Map();
  const IDLE = 30*60, ABSOLUTE = 8*60*60, TTL = 300;
  const opaque = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x);
  const fail = code => ({ok:false,code});
  const ok = data => ({ok:true,code:'OK',data});
  const own = (u) => ({userId:u.userId,displayName:u.displayName,role:u.role});
  const clean = t => {for(const [k,c] of challenges)if(c.exp<=t)challenges.delete(k);for(const [k,s] of sessions)if(s.exp<=t||s.last+IDLE<=t)sessions.delete(k)};
  const validClaims = (c,n,t) => c && ['accounts.google.com','https://accounts.google.com'].includes(c.iss) &&
    typeof c.aud==='string' && c.aud===users.clientId && (c.azp===undefined||c.azp===users.clientId) &&
    Number.isSafeInteger(c.exp)&&c.exp>t&&Number.isSafeInteger(c.iat)&&c.iat<=t+60&&c.iat>=t-3600&&c.exp>c.iat&&
    c.nonce===n&&typeof c.sub==='string'&&c.sub.length>0&&c.sub.length<=255&&c.email_verified===true&&typeof c.email==='string';
  function challenge(proofHash){
    const t=now();clean(t);if(!opaque(proofHash))return fail('VALIDATION_ERROR');if(challenges.size>=100)return fail('RATE_LIMIT');
    const id=random(),nonce=random();challenges.set(id,{nonce,proofHash,exp:t+TTL});return ok({challengeId:id,nonce,expiresAt:t+TTL});
  }
  async function login({challengeId,proof,idToken}={}){
    if(!opaque(challengeId)||!opaque(proof)||typeof idToken!=='string'||idToken.length>12000)return fail('UNAUTHENTICATED');
    const c=challenges.get(challengeId),t=now();if(!c||c.exp<=t||!equal(c.proofHash,digest(proof)))return fail('UNAUTHENTICATED');
    let claims;try{claims=await verifyAssertion(idToken)}catch{return fail('UNAUTHENTICATED')}
    const time=now();if(challenges.get(challengeId)!==c||c.exp<=time||!validClaims(claims,c.nonce,time))return fail('UNAUTHENTICATED');
    // Synchronous commit in this reference. GAS must perform this block in a persistent locked transaction.
    challenges.delete(challengeId);
    let u=users.list.find(x=>x.state==='active'&&x.subject===claims.sub);
    if(!u){u=users.list.find(x=>x.state==='invited'&&!x.subject&&x.inviteExpires>time&&x.email===claims.email.toLowerCase()&&/@gmail\.com$/.test(claims.email.toLowerCase()));
      if(!u||users.list.some(x=>x.subject===claims.sub))return fail('FORBIDDEN');u.subject=claims.sub;u.state='active';}
    clean(time);if(sessions.size>=100)return fail('RATE_LIMIT');
    const token=random();sessions.set(digest(token),{userId:u.userId,last:time,exp:time+ABSOLUTE});return ok({user:own(u),session:token,expiresAt:time+ABSOLUTE});
  }
  const actions=new Set(['session.me','session.logout','record.list','settings.get','admin.members']);
  function request({action,auth,payload}={}){
    if(!actions.has(action))return fail('NOT_IMPLEMENTED');
    if(!opaque(auth))return fail('UNAUTHENTICATED');const key=digest(auth),t=now(),s=sessions.get(key);
    if(!s||s.exp<=t||s.last+IDLE<=t){sessions.delete(key);return fail('SESSION_EXPIRED')}
    const u=users.list.find(x=>x.userId===s.userId&&x.state==='active');if(!u){sessions.delete(key);return fail('FORBIDDEN')}
    if(payload!==undefined&&(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length))return fail('VALIDATION_ERROR');
    if(action==='admin.members'&&u.role!=='admin')return fail('FORBIDDEN');s.last=t;
    if(action==='session.logout'){sessions.delete(key);return ok({revoked:true})}
    if(action==='session.me')return ok({user:own(u),expiresAt:s.exp});
    if(action==='admin.members')return ok({members:users.list.map(x=>({...own(x),state:x.state}))});
    if(action==='settings.get')return ok({userId:u.userId,theme:u.theme});
    return ok({items:[{id:'fixture-1',title:'架空の記録'}]});
  }
  // Internal fixture control only; never exposed as an API or public admin operation.
  function revokeForTest(id){const u=users.list.find(x=>x.userId===id);if(!u)return false;if(u.role==='admin'&&users.list.filter(x=>x.state==='active'&&x.role==='admin').length<=1)return false;u.state='revoked';for(const [k,s] of sessions)if(s.userId===id)sessions.delete(k);return true}
  return {challenge,login,request,revokeForTest};
}
