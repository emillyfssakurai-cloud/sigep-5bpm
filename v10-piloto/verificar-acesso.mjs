import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
let browser,stage='inicialização';
try{
  const {chromium}=require(join(process.env.TEMP,'sigep-teste-online','node_modules','playwright-core'));
  const origin='https://sigep-5bpm.bpmcoxim.workers.dev';
  const link=process.env.SIGEP_TEST_ACCESS_LINK||'';
  if(!link.startsWith(origin+'/entrar#')||!/^[a-f0-9]{64}$/.test(link.split('#')[1]||''))throw Error();
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  stage='abertura do link privado';
  const r=await page.goto(link,{waitUntil:'domcontentloaded',timeout:60000});
  if(!r?.ok())throw Error();
  await page.locator('#nav button').first().waitFor({timeout:45000});
  console.log('OK: link privado abriu a interface sem login.');
  stage='leitura do Google Drive';
  const result=await page.evaluate(async()=>{
    const r=await fetch('/api/sigep',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:'lerNuvem',args:[]})});
    if(!r.ok)return {ok:false,status:r.status};
    const d=await r.json();
    return {ok:d.ok===true&&d.mode==='piloto'&&Number.isSafeInteger(d.result?.revision)};
  });
  if(!result.ok)throw Error();
  console.log('OK: leitura do Drive confirmada; nenhum registro modificado.');
}catch{
  console.error('FALHA NA ETAPA: '+stage+'. Nenhuma credencial exibida.');
  process.exitCode=1;
}finally{if(browser)await browser.close();}
