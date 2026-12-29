import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import worker,{validBody} from './worker-cloudflare.mjs';
import {verificarAccess} from './access-oficial.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const origin='https://sigep-5bpm.bpmcoxim.workers.dev';
const issuer='https://sigep-test.cloudflareaccess.com',aud='a'.repeat(64);
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'};
const env={SIGEP_OFFICIAL_ENABLED:'SIM',SIGEP_ACCESS_TEAM_DOMAIN:issuer,SIGEP_ACCESS_AUD:aud,SIGEP_OFFICIAL_EMAILS:'operador@example.invalid',ASSETS:{fetch:async()=>new Response('perfil=__SIGEP_PROFILE__')}};
const req=(path,headers={},method='GET',body)=>new Request(origin+path,{headers,method,body});
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(changes={},header={}){
  const p={iss:issuer,aud:[aud],email:'operador@example.invalid',sub:'test-user',exp:Math.floor(Date.now()/1000)+600,...changes};
  const s=b64({alg:'RS256',kid:'test',...header})+'.'+b64(p);
  return s+'.'+sign('RSA-SHA256',Buffer.from(s),privateKey).toString('base64url');
}
const fetcher=async(url)=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
const opts={fetcher,subtle:webcrypto.subtle};
test('JWT real: assinatura válida, usuário autorizado, emissor e audiência',async()=>{
  const result=await verificarAccess(req('/',{'Cf-Access-Jwt-Assertion':jwt()}),env,opts);
  assert.equal(result.email,'operador@example.invalid');
});
test('Rejeita ausência, assinatura alterada, e-mail não autorizado, audiência e expiração',async()=>{
  const valid=jwt(),parts=valid.split('.');
  const altered=parts[0]+'.'+parts[1]+'.'+(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);
  for(const token of ['',altered,jwt({email:'externo@example.invalid'}),jwt({aud:['errado']}),jwt({iss:'https://outro.cloudflareaccess.com'}),jwt({exp:1}),jwt({}, {alg:'none'})]){
    await assert.rejects(verificarAccess(req('/',{'Cf-Access-Jwt-Assertion':token}),env,opts));
  }
});
test('Worker fechado por padrão e acesso anônimo bloqueado em todas as rotas',async()=>{
  for(const path of ['/','/teste','/entrar','/index.html','/api/sigep']){
    assert.equal((await worker.fetch(req(path),{})).status,503);
    assert.equal((await worker.fetch(req(path),env)).status,403);
  }
  assert.equal((await worker.fetch(req('/api/sigep',{Origin:origin,'Content-Type':'application/json'},'POST','{"method":"lerNuvem","args":[]}'),env)).status,403);
});
test('Worker autorizado: interface usa perfil individual e API rejeita comandos administrativos',async()=>{
  const headers={'Cf-Access-Jwt-Assertion':jwt()};
  const r=await worker.fetch(req('/',headers),env);
  assert.equal(r.status,200);assert.match(await r.text(),/^perfil=[a-f0-9]{64}$/);
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  const api=await worker.fetch(req('/api/sigep',{...headers,Origin:origin,'Content-Type':'application/json'},'POST','{"method":"configurarSIGEP","args":[]}'),env);
  assert.equal(api.status,400);
  assert.equal(validBody({method:'listarRecentes',args:[]}),true);
  assert.equal(validBody({method:'listarRecentes',args:[1]}),false);
  assert.equal(validBody({method:'__proto__',args:[]}),false);
});
