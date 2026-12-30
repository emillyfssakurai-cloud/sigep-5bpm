import {createServer} from 'node:http';
import {createHmac,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';

export function validateRequest(x){
  const counts={lerNuvem:0,mesclarNuvem:3,salvarNuvem:2,encerrarNuvem:5,listarRecentes:0,listarMeses:0,buscarHistorico:3,lerHistorico:2,listarLixeira:1,gerirHistorico:8,buscarPreCadastro:1,salvarPreCadastro:1,listarPreCadastros:1,catalogoHistorico:1};
  return !!x&&typeof x==='object'&&Object.hasOwn(counts,x.method)&&Array.isArray(x.args)&&(x.args.length===counts[x.method]||x.method==='encerrarNuvem'&&x.args.length===6);
}
export function signRequest(x,secret,ts=Date.now(),nonce=randomBytes(16).toString('hex')){
  if(!validateRequest(x))throw Error('Operação inválida');
  if(!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Segredo inválido');
  const payload=JSON.stringify(x);
  if(payload.length>20000000)throw Error('Dados grandes demais');
  return {ts,nonce,payload,sig:createHmac('sha256',secret).update(ts+'.'+nonce+'.'+payload,'utf8').digest('hex')};
}
export function validEndpoint(s){return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(s||'');}

async function readBody(req,max=30*1024*1024){
  let n=0;const chunks=[];
  for await(const c of req){n+=c.length;if(n>max)throw Error('Corpo grande demais');chunks.push(c);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function makeServer({endpoint,secret,origin,html,fetcher=fetch}){
  if(!validEndpoint(endpoint)||!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Configure URL do Apps Script de TESTE e segredo de 64 caracteres hexadecimais.');
  if(!/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin||'')&&!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin||''))throw Error('Origem inválida');
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    const reply=(code,x)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
    if((req.url||'').split('?')[0]==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;}
    if(req.url!=='/api/sigep')return reply(404,{ok:false,error:'Não encontrado'});
    if(req.headers.origin!==origin)return reply(403,{ok:false,error:'Origem não autorizada'});
    res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
    if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'});res.end();return;}
    if(req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(405,{ok:false,error:'Método não permitido'});
    try{
      const request=await readBody(req);
      if(!validateRequest(request))return reply(400,{ok:false,error:'Operação inválida'});
      const envelope=signRequest(request,secret);
      const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(envelope),redirect:'follow',signal:AbortSignal.timeout(55000)});
      if(!r.ok)throw Error('Falha no Google');
      const x=await r.json();
      if(x.mode!=='piloto'||x.ok!==true)return reply(502,{ok:false,error:x.mode==='piloto'&&typeof x.error==='string'?x.error:'Resposta do piloto não confirmada'});
      return reply(200,{ok:true,mode:'piloto',result:x.result});
    }catch(_){if(!res.headersSent)reply(502,{ok:false,error:'Operação não confirmada. Verifique a conexão antes de repetir.'});}
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const dir=dirname(fileURLToPath(import.meta.url));
  const port=Number(process.env.PORT||8080);
  const html=await readFile(resolve(dir,'dist/index.html'));
  const server=makeServer({endpoint:process.env.SIGEP_SCRIPT_URL,secret:process.env.SIGEP_GATEWAY_SECRET,origin:process.env.SIGEP_FRONTEND_ORIGIN||'http://localhost:'+port,html});
  // Nunca vincular diretamente à internet. Para rede institucional, usar proxy TLS
  // autorizado pela TI, com firewall/VPN/controle de dispositivo. CORS não é autenticação.
  server.listen(port,'127.0.0.1',()=>console.log('Piloto local: http://localhost:'+port));
}
