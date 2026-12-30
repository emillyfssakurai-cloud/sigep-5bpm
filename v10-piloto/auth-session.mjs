// Autenticação do SIGEP. Não armazene credenciais neste arquivo.
const enc=new TextEncoder();
const COOKIE='__Host-sigep_session';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const bytes=s=>new Uint8Array(s.match(/../g).map(x=>parseInt(x,16)));
const DAY=86400000;
// Limite de persistência dos navegadores modernos; renovado durante o uso.
const SESSION_DAYS=400;
export function authConfigured(env){
  return typeof env.SIGEP_ACCESS_PASSWORD==='string'&&env.SIGEP_ACCESS_PASSWORD.length>=16&&env.SIGEP_ACCESS_PASSWORD.length<=256&&/^[a-f0-9]{64}$/.test(env.SIGEP_SESSION_SECRET||'')&&typeof env.SIGEP_LOGIN_LIMIT?.limit==='function';
}
async function secretKey(env){
  // Alterar a senha ou a chave de sessão invalida todas as sessões antigas.
  const material=await crypto.subtle.importKey('raw',bytes(env.SIGEP_SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const derived=await crypto.subtle.sign('HMAC',material,enc.encode('sigep-session-v1:'+env.SIGEP_ACCESS_PASSWORD));
  return crypto.subtle.importKey('raw',derived,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function passwordMatches(env,password){
  if(typeof password!=='string'||password.length>256)return false;
  const key=await secretKey(env);
  const expected=await crypto.subtle.sign('HMAC',key,enc.encode('password:'+env.SIGEP_ACCESS_PASSWORD));
  return crypto.subtle.verify('HMAC',key,expected,enc.encode('password:'+password));
}
export async function issueSession(env,origin,remember=false,now=Date.now()){
  const expiry=now+SESSION_DAYS*DAY;
  const nonce=hex(crypto.getRandomValues(new Uint8Array(24)));
  const payload=expiry+'.'+nonce+'.'+(remember?'1':'0');
  const mac=hex(await crypto.subtle.sign('HMAC',await secretKey(env),enc.encode(origin+'|'+payload)));
  return COOKIE+'='+payload+'.'+mac+'; Path=/; Secure; HttpOnly; SameSite=Strict'+(remember?'; Max-Age='+String(SESSION_DAYS*86400):'');
}
export const expiredCookie=()=>COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
export async function sessionInfo(request,env,origin,now=Date.now()){
  if(!authConfigured(env))return null;
  const matches=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  if(matches.length!==1)return null;
  const token=matches[0].slice(COOKIE.length+1),m=/^(\d{13})\.([a-f0-9]{48})\.([01])\.([a-f0-9]{64})$/.exec(token);
  if(!m)return null;
  const exp=Number(m[1]);
  if(exp<=now||exp>now+SESSION_DAYS*DAY)return null;
  const verified=await crypto.subtle.verify('HMAC',await secretKey(env),bytes(m[4]),enc.encode(origin+'|'+m[1]+'.'+m[2]+'.'+m[3]));
  return verified?{remember:m[3]==='1',expires:exp}:null;
}
export async function hasSession(request,env,origin,now=Date.now()){
  return Boolean(await sessionInfo(request,env,origin,now));
}
export async function renewalCookie(request,env,origin,now=Date.now()){
  const session=await sessionInfo(request,env,origin,now);
  // Sessão temporária nunca vira persistente; renovar apenas perto do limite.
  return session?.remember&&session.expires-now<30*DAY?issueSession(env,origin,true,now):null;
}
export async function tryLogin(request,env,origin){
  if(!authConfigured(env))return {status:503};
  if(request.method!=='POST'||request.headers.get('Origin')!==origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')||''))return {status:403};
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  // Limitação Cloudflare por ponto de presença; não é contador global.
  if(!(await env.SIGEP_LOGIN_LIMIT.limit({key:'ip:'+ip})).success||!(await env.SIGEP_LOGIN_LIMIT.limit({key:'all'})).success)return {status:429};
  if(Number(request.headers.get('Content-Length')||0)>4096)return {status:413};
  const reader=request.body?.getReader();
  if(!reader)return {status:400};
  const parts=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>4096){await reader.cancel();return {status:413};}parts.push(value);}}finally{reader.releaseLock();}
  const data=new Uint8Array(total);let offset=0;for(const part of parts){data.set(part,offset);offset+=part.length;}
  const form=new URLSearchParams(new TextDecoder().decode(data));
  if(form.getAll('password').length!==1||!await passwordMatches(env,form.get('password')))return {status:401};
  return {status:303,cookie:await issueSession(env,origin,form.get('remember')==='1')};
}
export function loginPage(message=''){
  // Mensagens são constantes do servidor, nunca conteúdo da requisição.
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIGEP — Acesso</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eaf1f5;font-family:system-ui,sans-serif;color:#17394d}main{width:min(90vw,440px);box-sizing:border-box;background:white;border-radius:14px;padding:32px;box-shadow:0 8px 30px #17394d22}h1{font-size:30px;margin:0;color:#164b6c;text-align:center}p{text-align:center;line-height:1.5}label{display:block;font-weight:600;margin:18px 0 6px}input[type=password]{box-sizing:border-box;width:100%;padding:12px;border:1px solid #9cb0bd;border-radius:6px;font:inherit}button{width:100%;border:0;border-radius:6px;background:#19753b;color:white;padding:14px;font:inherit;font-weight:bold;margin-top:22px}small{display:block;text-align:center;margin-top:18px;color:#4c6473}.error{color:#a52222;font-weight:600}</style></head><body><main><h1>SIGEP — 5º BPM</h1><p>Sistema Integrado de Gestão da Permanência<br>Acesso restrito aos autorizados</p>'+(message?'<p class="error" role="alert">'+message+'</p>':'')+'<form method="post" action="/entrar"><label for="password">Senha de acesso</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><label><input type="checkbox" name="remember" value="1"> Manter acesso salvo neste navegador</label><button type="submit">ACESSAR SIGEP</button></form><details style="margin-top:18px;text-align:center"><summary style="cursor:pointer;color:#164b6c;font-weight:600">Dica da senha</summary><p>Dica: 190190</p></details><small>Utilize somente computadores autorizados.</small></main></body></html>';
}
