import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{validBody} from './worker-cloudflare.mjs';
const origin='https://sigep-5bpm.bpmcoxim.workers.dev';
const token='a'.repeat(64);
const env={SIGEP_ACCESS_TOKEN:token,ASSETS:{fetch:async()=>new Response('interface de teste')}};
const req=(path,opts={})=>new Request(origin+path,opts);
const access=(value=token,o=origin)=>worker.fetch(req('/acesso',{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify({token:value})}),env);
const session=async()=>{
  const r=await access();assert.equal(r.status,204);
  const c=r.headers.get('Set-Cookie');
  assert.match(c,/Secure; HttpOnly; SameSite=Strict/);
  assert.ok(!c.includes(token));
  return c.split(';')[0];
};
test('sem configuração não libera dados',async()=>{assert.equal((await worker.fetch(req('/'),{})).status,503);});
test('sem link a interface e API são protegidas',async()=>{
  const r=await worker.fetch(req('/'),env);assert.match(await r.text(),/link de acesso/);
  assert.equal((await worker.fetch(req('/api/sigep'),env)).status,403);
  assert.equal((await access('b'.repeat(64))).status,403);
  assert.equal((await access(token,'https://example.test')).status,403);
});
test('link permite acesso em redes diferentes e aceita parâmetros',async()=>{
  const cookie=await session();
  for(const ip of ['192.0.2.1','192.0.2.2']){
    const r=await worker.fetch(req('/?utm_source=test',{headers:{Cookie:cookie,'CF-Connecting-IP':ip}}),env);
    assert.equal(await r.text(),'interface de teste');assert.equal(r.headers.get('Cache-Control'),'no-store');
  }
});
test('API rejeita origem ou cookie inválido e operações indevidas',async()=>{
  const cookie=await session();
  const opts={method:'POST',headers:{Origin:'https://example.test','Content-Type':'application/json',Cookie:cookie},body:'{"method":"lerNuvem","args":[]}'};
  assert.equal((await worker.fetch(req('/api/sigep',opts),env)).status,403);
  assert.equal((await worker.fetch(req('/api/sigep',{...opts,headers:{...opts.headers,Origin:origin,Cookie:'x=1'}}),env)).status,403);
  assert.equal(validBody({method:'configurarSIGEP',args:[]}),false);
});
test('troca da chave invalida sessão anterior',async()=>{
  const cookie=await session();
  assert.equal((await worker.fetch(req('/api/sigep',{headers:{Cookie:cookie}}),{...env,SIGEP_ACCESS_TOKEN:'b'.repeat(64)})).status,403);
});
test('pré-visualização não autorizada',async()=>{assert.equal((await worker.fetch(new Request('https://preview.example.test/'),env)).status,403);});

test('rota dedicada processa o link e navega para a interface',async()=>{const cookie=await session();const r=await worker.fetch(req('/entrar',{headers:{Cookie:cookie}}),env);assert.match(await r.text(),/entrada=1/);const home=await worker.fetch(req('/?entrada=1',{headers:{Cookie:cookie}}),env);assert.equal(await home.text(),'interface de teste');});
