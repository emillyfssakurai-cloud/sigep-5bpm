import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import worker,{validBody} from './worker-cloudflare.mjs';
import {issueSession,hasSession,sessionInfo,renewalCookie} from './auth-session.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const origin='https://sigep-5bpm-v13.bpmcoxim.workers.dev';
// Valores exclusivamente sintéticos de teste, não usar na implantação.
const env={SIGEP_ACCESS_PASSWORD:'senha-ficticia-exclusiva-teste',SIGEP_SESSION_SECRET:'a'.repeat(64),ASSETS:{fetch:async()=>new Response('interface de teste')}};
const req=(path,opts={})=>new Request(origin+path,opts);
const login=(password=env.SIGEP_ACCESS_PASSWORD,opts={})=>req('/entrar',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...opts.headers},body:new URLSearchParams({password,...(opts.remember===false?{}:{remember:'1'})}).toString()});
const api=(cookie,body={method:'lerNuvem',args:[]},extra={})=>req('/api/sigep',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie||'',...extra},body:JSON.stringify(body)});
const cookieOnly=r=>r.headers.get('Set-Cookie').split(';')[0];
test('sem configuração: acesso bloqueado',async()=>assert.equal((await worker.fetch(req('/'),{})).status,503));
test('sem sessão: páginas e APIs protegidas',async()=>{
  for(const path of ['/','/index.html','/teste']){const r=await worker.fetch(req(path),env);assert.equal(r.status,303);assert.equal(r.headers.get('Location'),origin+'/entrar');}
  assert.equal((await worker.fetch(api(''),env)).status,401);
  assert.equal((await worker.fetch(req('/api/session'),env)).status,401);
});
test('login exibe formulário e nunca o segredo',async()=>{
  const r=await worker.fetch(req('/entrar'),env);assert.equal(r.status,200);
  const html=await r.text();assert.match(html,/type="password"/);assert.ok(!html.includes(env.SIGEP_ACCESS_PASSWORD));
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.equal(r.headers.get('Referrer-Policy'),'same-origin');
  assert.match(html,/<details[^>]*><summary[^>]*>Dica da senha<\/summary><p>Dica: 190190<\/p><\/details>/);
  assert.ok(!html.includes('7 dias')&&html.includes('name="remember" value="1" checked'));
});
test('senha incorreta sem bloqueio por quantidade de tentativas e origem inválida',async()=>{
  for(let i=0;i<20;i++)assert.equal((await worker.fetch(login('senha-errada'),env)).status,401);
  assert.equal((await worker.fetch(login(),env)).status,303);
  assert.equal((await worker.fetch(login(env.SIGEP_ACCESS_PASSWORD,{headers:{Origin:'https://example.test'}}),env)).status,403);
  assert.equal((await worker.fetch(login(env.SIGEP_ACCESS_PASSWORD,{headers:{Origin:'null'}}),env)).status,403);
});
test('senha de homologação com seis caracteres é aceita; cinco não configura acesso',async()=>{
  const short={...env,SIGEP_ACCESS_PASSWORD:'aB7!xQ'};
  assert.equal((await worker.fetch(login(short.SIGEP_ACCESS_PASSWORD),short)).status,303);
  assert.equal((await worker.fetch(req('/'),{...env,SIGEP_ACCESS_PASSWORD:'aB7!x'})).status,503);
});
test('senha correta: sessão segura e acesso autenticado',async()=>{
  const r=await worker.fetch(login(),env);assert.equal(r.status,303);
  const sc=r.headers.get('Set-Cookie');assert.match(sc,/Secure; HttpOnly; SameSite=Strict; Max-Age=34560000/);
  const cookie=cookieOnly(r);
  const page=await worker.fetch(req('/',{headers:{Cookie:cookie}}),env);
  assert.equal(await page.text(),'interface de teste');assert.equal(page.headers.get('Cache-Control'),'no-store');
  assert.equal(page.headers.get('Referrer-Policy'),'same-origin');
  const renewed=await worker.fetch(req('/api/session',{headers:{Cookie:cookie}}),env);assert.equal(renewed.status,200);assert.equal(renewed.headers.get('Set-Cookie'),null);
});
test('cookies alterados, vencidos, duplicados, senha trocada e origem diferente',async()=>{
  const now=Date.now(),c=(await issueSession(env,origin,true,now)).split(';')[0],opts={headers:{Cookie:c}};
  assert.equal(await hasSession(req('/',opts),env,origin,now),true);
  assert.equal(await hasSession(req('/',opts),env,origin,now+8*86400000),true);
  assert.equal(await hasSession(req('/',opts),env,origin,now+399*86400000),true);
  assert.equal(await hasSession(req('/',opts),env,origin,now+400*86400000),false);
  assert.equal(await hasSession(req('/',opts),{...env,SIGEP_ACCESS_PASSWORD:'senha-ficticia-modificada'},origin,now),false);
  assert.equal(await hasSession(req('/',opts),env,'https://example.test',now),false);
  assert.equal(await hasSession(req('/',{headers:{Cookie:c+'; '+c}}),env,origin,now),false);
  const forged=c.slice(0,-1)+(c.endsWith('0')?'1':'0');
  assert.equal(await hasSession(req('/',{headers:{Cookie:forged}}),env,origin,now),false);
});
test('saída exige POST mesma origem e apaga cookie',async()=>{
  assert.equal((await worker.fetch(req('/sair'),env)).status,403);
  const r=await worker.fetch(req('/sair',{method:'POST',headers:{Origin:origin}}),env);assert.equal(r.status,303);assert.match(r.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('API autenticada continua exigindo origem e operação permitida',async()=>{
  const c=cookieOnly(await worker.fetch(login(),env));
  assert.equal((await worker.fetch(api(c,{method:'lerNuvem',args:[]},{Origin:'https://example.test'}),env)).status,403);
  assert.equal((await worker.fetch(api(c,{method:'configurarSIGEP',args:[]}),env)).status,400);
  assert.equal(validBody({method:'configurarSIGEP',args:[]}),false);
  // Sem conexão real: falha fechada, não tenta acessar o Drive de produção.
  assert.equal((await worker.fetch(api(c),env)).status,502);
});
test('origem de produção e prévias não autorizadas',async()=>{
  for(const url of ['https://sigep-5bpm.bpmcoxim.workers.dev/','https://preview.example.test/'])assert.equal((await worker.fetch(new Request(url),env)).status,403);
});

test('opção de manter acesso salvo respeita escolha, inclusive na renovação',async()=>{
  const temp=await worker.fetch(login(env.SIGEP_ACCESS_PASSWORD,{remember:false}),env);
  assert.equal(temp.status,303);
  assert.doesNotMatch(temp.headers.get('Set-Cookie'),/Max-Age=/);
  const cookie=cookieOnly(temp);
  assert.equal((await sessionInfo(req('/',{headers:{Cookie:cookie}}),env,origin)).remember,false);
  assert.equal((await worker.fetch(req('/',{headers:{Cookie:cookie}}),env)).headers.get('Set-Cookie'),null);
  assert.equal(await renewalCookie(req('/',{headers:{Cookie:cookie}}),env,origin),null);
  const now=Date.now(),persistent=(await issueSession(env,origin,true,now)).split(';')[0];
  const temporary=(await issueSession(env,origin,false,now)).split(';')[0];
  const tempRenewed=await renewalCookie(req('/',{headers:{Cookie:temporary}}),env,origin,now+31*86400000);
  assert.ok(tempRenewed);assert.doesNotMatch(tempRenewed,/Max-Age=/);
  const renewed=await renewalCookie(req('/',{headers:{Cookie:persistent}}),env,origin,now+380*86400000);
  assert.match(renewed,/Max-Age=34560000/);
  const changed=persistent.replace(/\.1\./,'.0.');
  assert.equal(await hasSession(req('/',{headers:{Cookie:changed}}),env,origin,now),false);
});
