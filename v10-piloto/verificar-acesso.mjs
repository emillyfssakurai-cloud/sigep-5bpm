import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const password=process.env.SIGEP_TEST_PASSWORD;
if(process.env.SIGEP_HOMOLOGAR!=='SIM'||!password)throw Error('Informe SIGEP_HOMOLOGAR=SIM e SIGEP_TEST_PASSWORD apenas no ambiente local de homologação.');
async function entrarTeste(page,origin){
  await page.goto(origin+'/entrar',{waitUntil:'domcontentloaded',timeout:60000});
  if(new URL(page.url()).origin!==origin)throw Error('Origem diferente da homologação.');
  if(new URL(page.url()).pathname==='/entrar'){
    await page.locator('#password').fill(password);
    await page.getByRole('button',{name:'ACESSAR SIGEP',exact:true}).click();
    await page.waitForURL(origin+'/',{timeout:30000});
  }
  await page.locator('#nav button').first().waitFor({timeout:60000});
}
let browser,stage='inicialização';
try{
  const {chromium}=require(join(process.env.TEMP,'sigep-teste-online','node_modules','playwright-core'));
  const origin='https://sigep-5bpm-v13.bpmcoxim.workers.dev';
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  stage='abertura do endereço público';
  await entrarTeste(page,origin);
  console.log('OK: homologação abriu com senha.');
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
