import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{validBody} from './worker-cloudflare.mjs';
const origin='https://sigep-5bpm.bpmcoxim.workers.dev';
const env={ASSETS:{fetch:async()=>new Response('interface de teste')}};
const req=(path,opts={})=>new Request(origin+path,opts);
test('interface sem chave, cookie ou restrição de IP',async()=>{
  for(const ip of ['192.0.2.1','192.0.2.2']){
    const r=await worker.fetch(req('/?utm_source=test',{headers:{'CF-Connecting-IP':ip}}),env);
    assert.equal(await r.text(),'interface de teste');
    assert.equal(r.headers.get('Cache-Control'),'no-store');
  }
});
test('links antigos voltam ao endereço raiz',async()=>{
  const r=await worker.fetch(req('/entrar'),env);
  assert.equal(r.status,303);assert.equal(r.headers.get('Location'),origin+'/#');
});
test('API preserva verificação de origem, método, conteúdo e operações permitidas',async()=>{
  const opts={method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"method":"lerNuvem","args":[]}'};
  assert.equal((await worker.fetch(req('/api/sigep'),env)).status,403);
  assert.equal((await worker.fetch(req('/api/sigep',{...opts,headers:{...opts.headers,Origin:'https://example.test'}}),env)).status,403);
  assert.equal((await worker.fetch(req('/api/sigep',{...opts,body:'{"method":"configurarSIGEP","args":[]}'}),env)).status,400);
  assert.equal(validBody({method:'configurarSIGEP',args:[]}),false);
  assert.equal((await worker.fetch(req('/api/sigep',opts),env)).status,502);
});
test('pré-visualização não autorizada',async()=>{assert.equal((await worker.fetch(new Request('https://preview.example.test/'),env)).status,403);});
