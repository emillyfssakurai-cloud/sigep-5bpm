// Teste E2E do PILOTO. Executar na rede autorizada, sem outras sessões editando.
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url);
const {chromium}=require(join(process.env.TEMP,'sigep-teste-online','node_modules','playwright-core'));
const origin='https://sigep-5bpm.bpmcoxim.workers.dev';
const accessLink=process.env.SIGEP_TEST_ACCESS_LINK||'';
if(!accessLink.startsWith(origin+'/#')||! /^[a-f0-9]{64}$/.test(accessLink.split('#')[1]||''))throw Error('Configure SIGEP_TEST_ACCESS_LINK com o link privado do piloto. Não publique a chave.');
const marker='[TESTE AUTOMATICO SIGEP '+randomUUID()+']';
const field='#f-observacao';
let browser, a, b, original, inserted, initial, observed, changed=false;
const read=async page=>page.evaluate(async()=>{
  const r=await fetch('/api/sigep',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:'lerNuvem',args:[]}),cache:'no-store'});
  if(!r.ok)throw Error('Consulta recusada: HTTP '+r.status);
  const x=await r.json();
  if(x.ok!==true||x.mode!=='piloto'||!Number.isSafeInteger(x.result?.revision)||!x.result.snapshot)throw Error('Estado do piloto não confirmado');
  return x.result;
});
const comparable=x=>JSON.stringify([x.state,x.drafts,x.history]);
const expected=(base,obs)=>{const x=structuredClone(base);x.state.observacao=obs;return comparable(x);};
async function until(page,check){
  const deadline=Date.now()+100000;
  do{
    const r=await read(page);
    if(check(r))return r;
    await new Promise(resolve=>setTimeout(resolve,4000));
  }while(Date.now()<deadline);
  throw Error('O salvamento automático não foi confirmado no prazo do teste.');
}
async function open(ctx){
  const page=await ctx.newPage();
  const r=await page.goto(accessLink,{waitUntil:'domcontentloaded',timeout:60000});
  if(!r||!r.ok())throw Error('Acesso ao SIGEP recusado: HTTP '+(r?.status()??'desconhecido'));
  await page.getByRole('button',{name:'Alterações',exact:true}).click({timeout:90000});
  await page.locator(field).waitFor({state:'visible'});
  return page;
}
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  a=await browser.newContext();
  const p=await open(a);
  initial=await read(p);
  original=initial.snapshot.state.observacao;
  if(typeof original!=='string'||await p.locator(field).inputValue()!==original)throw Error('O rascunho inicial não corresponde à nuvem.');
  console.log('OK: acesso pela internet e leitura do piloto.');
  inserted=original+(original?'\n':'')+marker;
  if((await read(p)).revision!==initial.revision)throw Error('Outra sessão alterou os dados. Teste interrompido.');
  await p.locator(field).fill(inserted); changed=true;
  observed=await until(p,r=>{
    if(r.revision===initial.revision)return false;
    if(comparable(r.snapshot)!==expected(initial.snapshot,inserted))throw Error('Alteração simultânea detectada. Nenhum dado de terceiros será sobrescrito.');
    return true;
  });
  console.log('OK: salvamento automático no servidor, revisão '+observed.revision+' (sem clicar em salvar).');
  b=await browser.newContext();
  const second=await open(b);
  if(await second.locator(field).inputValue()!==inserted)throw Error('Falha na recuperação em sessão independente.');
  console.log('OK: recuperação em navegador com armazenamento independente.');
  await b.close(); b=null;
  const current=await read(p);
  if(current.revision!==observed.revision||comparable(current.snapshot)!==expected(initial.snapshot,inserted))throw Error('Estado mudou durante o teste. Não será restaurado automaticamente.');
  await p.locator(field).fill(original);
  const restored=await until(p,r=>{
    if(r.revision===observed.revision)return false;
    if(comparable(r.snapshot)!==expected(initial.snapshot,original))throw Error('Conflito durante a restauração.');
    return true;
  });
  changed=false;
  console.log('OK: texto fictício removido; estado original restaurado, revisão '+restored.revision+'.');
  console.log('RESULTADO: 4 etapas aprovadas.');
}catch(e){
  console.error('TESTE INTERROMPIDO: '+e.message);
  if(changed)console.error('Confira o campo Observações: pode ter ficado um marcador de teste. Não exclua outros dados.');
  process.exitCode=1;
}finally{
  if(browser)await browser.close();
}
