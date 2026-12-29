// SIGEP 10: piloto com link compartilhado, independente de IP; somente dados fictícios.
const ORIGIN = "https://sigep-5bpm.bpmcoxim.workers.dev";
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow"};
const reply = (body,status=200,type="text/plain; charset=utf-8") => new Response(body,{status,headers:{...headers,"Content-Type":type}});
const json = (x,status=200) => reply(JSON.stringify(x),status,"application/json; charset=utf-8");
const COOKIE="__Host-sigep_session";
const validToken=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function equal(a,b){
  if(!validToken(a)||!validToken(b))return false;
  let diff=0;for(let i=0;i<64;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function sessionToken(secret){
  const k=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC",k,encoder.encode("SIGEP-10-shared-session-v1"))));
}
async function authorized(request,secret){
  if(!validToken(secret))return false;
  const cookie=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
  return !!cookie&&equal(cookie.slice(COOKIE.length+1),await sessionToken(secret));
}
const entrance = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SIGEP — Acesso</title><style>body{font:16px system-ui;margin:12vh auto;padding:24px;max-width:560px;color:#163049}h1{font-size:24px}</style><h1>SIGEP — 5º BPM</h1><p id="msg">Utilize o link de acesso fornecido pelo responsável.</p><script>(async()=>{const token=location.hash.slice(1).trim();const msg=document.getElementById("msg");if(!/^[a-f0-9]{64}$/.test(token)){if(location.search.includes("entrada=1"))msg.textContent="Não foi possível manter a sessão. Confira se os cookies estão habilitados e abra o link completo novamente.";return;}history.replaceState(null,"",location.pathname);msg.textContent="Abrindo SIGEP…";try{const r=await fetch("/acesso",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),credentials:"same-origin",cache:"no-store"});if(!r.ok)throw Error();location.replace("/?entrada=1");}catch{msg.textContent="Link inválido ou indisponível. Solicite o link atualizado ao responsável.";}})();</script></html>';
export function validBody(x){
  const counts={lerNuvem:0,salvarNuvem:2,encerrarNuvem:5};
  return !!x && typeof x==="object" && Object.hasOwn(counts,x.method) && Array.isArray(x.args) && x.args.length===counts[x.method];
}
async function google(env,body){
  const endpoint=env.SIGEP_SCRIPT_URL,secret=env.SIGEP_GATEWAY_SECRET;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||"")||!/^[a-f0-9]{64}$/.test(secret||""))throw Error("Configuração inválida");
  const ts=Date.now(),nonce=hex(crypto.getRandomValues(new Uint8Array(16))),payload=JSON.stringify(body);
  if(payload.length>20000000)throw Error("Dados grandes demais");
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(ts+"."+nonce+"."+payload))));
  let r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({ts,nonce,payload,sig}),redirect:"manual",signal:AbortSignal.timeout(55000)});
  if([301,302,303].includes(r.status)){
    const target=new URL(r.headers.get("Location"));
    if(target.protocol!=="https:"||target.hostname!=="script.googleusercontent.com"||target.username||target.password||target.port)throw Error("Redirecionamento inválido");
    r=await fetch(target,{redirect:"error",signal:AbortSignal.timeout(15000)});
  }
  if(!r.ok)throw Error("Google indisponível");
  const data=await r.json();
  if(data.mode!=="piloto"||data.ok!==true)return {ok:false,error:data.mode==="piloto"&&typeof data.error==="string"?data.error:"Resposta do piloto não confirmada."};
  return {ok:true,mode:"piloto",result:data.result};
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.origin!==ORIGIN)return reply("Endereço não autorizado.",403);
    const accessSecret=env.SIGEP_ACCESS_TOKEN;
    if(!validToken(accessSecret))return reply("SIGEP: acesso ainda não configurado.",503);
    if(url.pathname==="/acesso"){
      if(request.method!=="POST"||request.headers.get("Origin")!==ORIGIN||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return reply("Acesso recusado.",403);
      try{
        const raw=await request.text();if(raw.length>256)return reply("Acesso recusado.",403);
        const body=JSON.parse(raw);
        if(!equal(body.token,accessSecret))return reply("Link inválido.",403);
        const session=await sessionToken(accessSecret);
        return new Response(null,{status:204,headers:{...headers,"Set-Cookie":COOKIE+"="+session+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800"}});
      }catch{return reply("Acesso recusado.",403);}
    }
    if((url.pathname==="/entrar"&&request.method==="GET")||!await authorized(request,accessSecret)){
      if((url.pathname==="/"||url.pathname==="/entrar")&&request.method==="GET")return new Response(entrance,{status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"}});
      return json({ok:false,error:"Abra o link de acesso do SIGEP."},403);
    }
    if(url.pathname==="/teste"&&request.method==="GET"){
      try{const result=await google(env,{method:"lerNuvem",args:[]});return result.ok?reply("SIGEP 10.0 - Conexão com Google Drive confirmada!"):reply("Conexão não confirmada.",502);}
      catch{return reply("Falha na conexão com Google Drive.",502);}
    }
    if(url.pathname==="/"&&request.method==="GET"){
      if(!env.ASSETS)return reply("Interface ainda não implantada.",503);
      const asset=await env.ASSETS.fetch(new Request(ORIGIN+"/",request));
      const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
      return new Response(asset.body,{status:asset.status,headers:h});
    }
    if(url.pathname!=="/api/sigep")return reply("Não encontrado.",404);
    if(request.method!=="POST"||request.headers.get("Origin")!==ORIGIN||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({ok:false,error:"Requisição não permitida."},403);
    try{
      const length=Number(request.headers.get("Content-Length")||0);
      if(length>30000000)return json({ok:false,error:"Dados grandes demais."},413);
      const raw=await request.text();
      if(raw.length>20000000)return json({ok:false,error:"Dados grandes demais."},413);
      const body=JSON.parse(raw);
      if(!validBody(body))return json({ok:false,error:"Operação inválida."},400);
      const data=await google(env,body);
      return json(data,data.ok?200:502);
    }catch{return json({ok:false,error:"Operação não confirmada. O rascunho foi mantido localmente."},502);}
  }
};
