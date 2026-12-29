// SIGEP 10: piloto restrito à rede de teste; nunca usar dados reais.
const ORIGIN = "https://sigep-5bpm.bpmcoxim.workers.dev";
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow"};
const reply = (body,status=200,type="text/plain; charset=utf-8") => new Response(body,{status,headers:{...headers,"Content-Type":type}});
const json = (x,status=200) => reply(JSON.stringify(x),status,"application/json; charset=utf-8");
export function allowed(ip,configured){
  return typeof ip==="string" && ip.length>0 && String(configured||"").split(",").map(s=>s.trim()).filter(Boolean).includes(ip);
}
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
    const ip=request.headers.get("CF-Connecting-IP");
    if(url.pathname==="/meu-ip"&&request.method==="GET")return reply(ip||"Endereço indisponível.");
    // A lista é exigida para TODAS as operações com dados e para a interface.
    // O Origin sozinho nunca é usado como autorização.
    if(!allowed(ip,env.SIGEP_ALLOWED_IPS))return reply("SIGEP 10 - piloto restrito. Rede ainda não autorizada. Consulte /meu-ip e configure SIGEP_ALLOWED_IPS.",403);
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
