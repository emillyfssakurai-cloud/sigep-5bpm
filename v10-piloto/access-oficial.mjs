// Validação da asserção JWT do Cloudflare Access, inclusive em Workers com Static Assets.
const alphabet=/^[A-Za-z0-9_-]+$/;
const decode=s=>{
  if(!alphabet.test(s)||s.length%4===1)throw Error('Token inválido');
  const b=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));
  return Uint8Array.from(b,c=>c.charCodeAt(0));
};
const jsonPart=s=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(s)));
const cache=new Map();
async function getKeys(issuer,fetcher,now){
  const existing=cache.get(issuer);
  if(existing&&existing.until>now)return existing.keys;
  const r=await fetcher(issuer+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Chaves indisponíveis');
  const x=await r.json();
  if(!Array.isArray(x.keys)||!x.keys.length||x.keys.length>20)throw Error('Chaves inválidas');
  cache.set(issuer,{keys:x.keys,until:now+300000});
  return x.keys;
}
export async function verificarAccess(request,env,{fetcher=fetch,subtle=crypto.subtle,now=Date.now()}={}){
  const issuer=String(env.SIGEP_ACCESS_TEAM_DOMAIN||'').replace(/\/$/,'');
  const aud=String(env.SIGEP_ACCESS_AUD||'').trim();
  const allowed=new Set(String(env.SIGEP_OFFICIAL_EMAILS||'').split(/[\s,;]+/).map(x=>x.toLowerCase().trim()).filter(Boolean));
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!/^[a-f0-9]{64}$/i.test(aud)||!allowed.size||[...allowed].some(x=>!(/^[^@\s*]+@[^@\s*]+\.[^@\s*]+$/.test(x))))throw Error('Controle de acesso não configurado');
  const token=request.headers.get('Cf-Access-Jwt-Assertion')||'';
  if(!token||token.length>16000)throw Error('Autenticação necessária');
  const parts=token.split('.');
  if(parts.length!==3)throw Error('Token inválido');
  const h=jsonPart(parts[0]),p=jsonPart(parts[1]),seconds=Math.floor(now/1000);
  if(!h||h.alg!=='RS256'||typeof h.kid!=='string'||!h.kid||h.crit!==undefined||h.b64===false)throw Error('Token inválido');
  if(!p||p.iss!==issuer||!Array.isArray(p.aud)||!p.aud.includes(aud)||!Number.isSafeInteger(p.exp)||p.exp<=seconds||p.nbf!==undefined&&(!Number.isSafeInteger(p.nbf)||p.nbf>seconds)||p.iat!==undefined&&(!Number.isSafeInteger(p.iat)||p.iat>seconds+60)||typeof p.sub!=='string'||!p.sub||typeof p.email!=='string'||!allowed.has(p.email.toLowerCase()))throw Error('Acesso não autorizado');
  const keys=await getKeys(issuer,fetcher,now);
  const matches=keys.filter(k=>k.kid===h.kid&&k.kty==='RSA'&&k.alg==='RS256'&&k.use==='sig');
  if(matches.length!==1)throw Error('Chave não encontrada');
  const key=await subtle.importKey('jwk',matches[0],{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))throw Error('Assinatura inválida');
  return {sub:p.sub,email:p.email.toLowerCase()};
}
