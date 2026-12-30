// SIGEP 13: ambiente separado, acesso autenticado; somente dados de teste até homologação.
import {authConfigured,hasSession,tryLogin,loginPage,expiredCookie,renewalCookie} from './auth-session.mjs';
const ORIGIN = "https://sigep-5bpm-v13.bpmcoxim.workers.dev";
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow"};
const reply = (body,status=200,type="text/plain; charset=utf-8") => new Response(body,{status,headers:{...headers,"Content-Type":type}});
const json = (x,status=200) => reply(JSON.stringify(x),status,"application/json; charset=utf-8");
// Aplicar o limite de bytes também quando Content-Length estiver ausente.
export async function lerCorpoLimitado(request,limit){
  const size=Number(request.headers.get('Content-Length')||0);
  if(!Number.isFinite(size)||size<0||size>limit)return null;
  const reader=request.body?.getReader();if(!reader)return '';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let total=0,parts=[];
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>limit){try{await reader.cancel();}catch(_){}return null;}
      parts.push(decoder.decode(value,{stream:true}));
    }
    parts.push(decoder.decode());return parts.join('');
  }finally{reader.releaseLock();}
}
export function validBody(x){
  const counts={cartilha13:0,pdf13:2,envioStatus13:2,anexarAssinado13:4,simularEnvio13:2,encaminharP313:6,baixarAssinado13:2,chaves13PreFrota:0,chaves13Consultar:0,chaves13Operar:1,chaves13Historico:1,sugerirNumero13:2,lerNuvem:0,mesclarNuvem:3,salvarNuvem:2,encerrarNuvem:5,listarRecentes:0,listarMeses:0,buscarHistorico:3,lerHistorico:2,listarLixeira:1,gerirHistorico:8,buscarPreCadastro:1,salvarPreCadastro:1,listarPreCadastros:1,catalogoHistorico:1};
  return !!x && typeof x==="object" && Object.hasOwn(counts,x.method) && Array.isArray(x.args) && (x.args.length===counts[x.method]||x.method==='encerrarNuvem'&&x.args.length===6);
}
async function google(env,body,rawPayload){
  const endpoint=env.SIGEP_SCRIPT_URL,secret=env.SIGEP_GATEWAY_SECRET;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||"")||!/^[a-f0-9]{64}$/.test(secret||""))throw Error("Configuração inválida");
  const ts=Date.now(),nonce=hex(crypto.getRandomValues(new Uint8Array(16))),payload=rawPayload??JSON.stringify(body);
  if(payload.length>(body.method==="anexarAssinado13"?27000000:20000000))throw Error("Dados grandes demais");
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
// A resposta contém os bytes originais do PDF, sem link público do Drive.
export function cartilhaResponse(data,download=false){
  if(!data?.ok||typeof data.result?.base64!=="string")return reply("Cartilha ainda não disponível. Consulte o administrador do SIGEP.",503);
  try{
    const encoded=data.result.base64;
    if(encoded.length>11200000)throw Error("PDF muito grande");
    const raw=atob(encoded),bytes=Uint8Array.from(raw,x=>x.charCodeAt(0));
    if(bytes.length<8||bytes.length>8*1024*1024||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error("PDF inválido");
    if(data.result.size!==bytes.length)throw Error("Tamanho divergente");
    return new Response(bytes,{status:200,headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":(download?"attachment":"inline")+'; filename="Cartilha_Orientacao_COPOM_5BPM.pdf"',"Content-Security-Policy":"frame-ancestors 'none'","Cache-Control":"private, no-store"}});
  }catch{return reply("Não foi possível validar o PDF da cartilha.",502);}
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.origin!==ORIGIN)return reply("Endereço não autorizado.",403);
    if(!authConfigured(env))return reply("SIGEP: acesso ainda não configurado.",503);
    const redirect=(path,cookie)=>new Response(null,{status:303,headers:{...headers,Location:ORIGIN+path,...(cookie?{"Set-Cookie":cookie}:{})}});
    const login=(message="",status=200)=>new Response(loginPage(message),{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"}});
    try{
      if(url.pathname==="/entrar"){
        if(request.method==="GET")return await hasSession(request,env,ORIGIN)?redirect("/"):login();
        const result=await tryLogin(request,env,ORIGIN);
        if(result.status===303)return redirect("/",result.cookie);
        if(result.status===401)return login("Senha incorreta.",401);
        return reply("Solicitação não permitida.",result.status);
      }
      if(url.pathname==="/sair"){
        if(request.method!=="POST"||request.headers.get("Origin")!==ORIGIN)return reply("Solicitação não permitida.",403);
        return redirect("/entrar",expiredCookie());
      }
      if(!await hasSession(request,env,ORIGIN)){
        if(url.pathname.startsWith("/api/"))return json({ok:false,error:"Sessão expirada ou acesso não autorizado."},401);
        return request.method==="GET"?redirect("/entrar"):reply("Acesso não autorizado.",401);
      }
      if(url.pathname==="/api/session"&&request.method==="GET"){
        const r=json({ok:true});const renewal=await renewalCookie(request,env,ORIGIN);if(renewal)r.headers.set("Set-Cookie",renewal);return r;
      }
    }catch{return reply("Não foi possível validar o acesso.",503);}
    // Executado somente após a verificação da sessão acima.
    if(url.pathname==="/apoio/cartilha-copom.pdf"){
      if(request.method!=="GET")return reply("Método não permitido.",405);
      try{return cartilhaResponse(await google(env,{method:"cartilha13",args:[]}),url.searchParams.get("download")==="1");}
      catch{return reply("Não foi possível consultar a cartilha no Drive. Tente novamente.",502);}
    }
    if(url.pathname==="/teste"&&request.method==="GET"){
      try{const result=await google(env,{method:"lerNuvem",args:[]});return result.ok?reply("SIGEP 13 — Conexão com Google Drive confirmada!"):reply("Conexão não confirmada.",502);}
      catch{return reply("Falha na conexão com Google Drive.",502);}
    }
    if((url.pathname==="/"||url.pathname==="/index.html")&&request.method==="GET"){
      if(!env.ASSETS)return reply("Interface ainda não implantada.",503);
      const asset=await env.ASSETS.fetch(new Request(ORIGIN+"/",request));
      const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
      const renewal=await renewalCookie(request,env,ORIGIN);if(renewal)h.set("Set-Cookie",renewal);
      return new Response(asset.body,{status:asset.status,headers:h});
    }
    if(url.pathname!=="/api/sigep")return reply("Não encontrado.",404);
    if(request.method!=="POST"||request.headers.get("Origin")!==ORIGIN||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({ok:false,error:"Requisição não permitida."},403);
    try{
      const raw=await lerCorpoLimitado(request,27000000);
      if(raw===null)return json({ok:false,error:"Dados grandes demais."},413);
      const body=JSON.parse(raw);
      if(!validBody(body))return json({ok:false,error:"Operação inválida."},400);
      if(raw.length>20000000&&body.method!=='anexarAssinado13')return json({ok:false,error:'Dados grandes demais.'},413);
      if(body.method==='anexarAssinado13'&&(typeof body.args[2]!=='string'||body.args[2].length>26666668))return json({ok:false,error:'PDF acima do limite de 20 MB.'},413);
      const data=await google(env,body,raw);
      return json(data,data.ok?200:502);
    }catch{return json({ok:false,error:"Operação não confirmada. O rascunho foi mantido localmente."},502);}
  }
};
