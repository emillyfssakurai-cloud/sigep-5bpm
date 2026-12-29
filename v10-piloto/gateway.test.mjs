import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {makeServer,signRequest,validateRequest,validEndpoint} from './gateway.mjs';
const secret='a'.repeat(64);
const endpoint='https://script.google.com/macros/s/EXEMPLO/exec';
test('somente métodos e argumentos previstos',()=>{
 assert.equal(validateRequest({method:'lerNuvem',args:[]}),true);
 assert.equal(validateRequest({method:'salvarNuvem',args:[]}),false);
 assert.equal(validateRequest({method:'configurarSIGEP',args:[]}),false);
 assert.equal(validateRequest({method:'__proto__',args:[]}),false);
 assert.equal(validEndpoint(endpoint),true);
 assert.equal(validEndpoint('https://example.com/exec'),false);
});
test('HMAC corresponde ao envelope e muda ao alterar conteúdo',()=>{
 const x=signRequest({method:'lerNuvem',args:[]},secret,123,'b'.repeat(32));
 assert.equal(x.sig,createHmac('sha256',secret).update(x.ts+'.'+x.nonce+'.'+x.payload).digest('hex'));
 assert.notEqual(x.sig,signRequest({method:'salvarNuvem',args:[{},0]},secret,123,'b'.repeat(32)).sig);
});
test('gateway local: origem, método e confirmação de escrita simulada',async()=>{
 let calls=0;
 const origin='https://sigep.example';
 const server=makeServer({endpoint,secret,origin,html:'teste',fetcher:async(url,opts)=>{
  calls++;const e=JSON.parse(opts.body);assert.equal(url,endpoint);
  assert.equal(e.sig,createHmac('sha256',secret).update(e.ts+'.'+e.nonce+'.'+e.payload).digest('hex'));
  return new Response(JSON.stringify({ok:true,mode:'piloto',result:{revision:1}}),{status:200});
 }});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port+'/api/sigep';
  const send=(o,body)=>fetch(url,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await send('https://outra.example',{method:'lerNuvem',args:[]})).status,403);
  assert.equal((await send(origin,{method:'configurarSIGEP',args:[]})).status,400);
  assert.equal(calls,0);
  const r=await send(origin,{method:'salvarNuvem',args:[{},0]});
  assert.equal(r.status,200);assert.equal((await r.json()).result.revision,1);assert.equal(calls,1);
 }finally{await new Promise(r=>server.close(r));}
});
