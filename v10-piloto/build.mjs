import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const dir=dirname(fileURLToPath(import.meta.url));
const ambiente=process.env.SIGEP_AMBIENTE||'homologacao';
if(!['homologacao','producao'].includes(ambiente))throw Error('Ambiente inválido');
const storageKey=ambiente==='producao'?'sigep-v14-producao-v1':'sigep-v13-homologacao-v1';
const bytes=execFileSync('git',['show','c430f30a3079562f1070f59bce676d3f1f771c28:index.html'],{cwd:dir,maxBuffer:8*1024*1024});
const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
if(sha!=='761f76edbafe0926b9fa7aca50998236536a8717')throw Error('Modelo original não confirmado');
let html=bytes.toString('utf8');
const start=html.indexOf('const activities='), end=html.indexOf('</script>',start);
if(start<0||end<0)throw Error('Interface original não localizada');
html=html.slice(0,start)+readFileSync(join(dir,'sync-core.js'),'utf8')+'\n'+readFileSync(join(dir,'interface.js'),'utf8')+html.slice(end);
const gateway=process.env.SIGEP_GATEWAY_ORIGIN||'';
if(gateway&&(!/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(gateway)))throw Error('Informe apenas a origem HTTPS do gateway');
const occurrences=(html.match(/connect-src 'none'/g)||[]).length;
if(occurrences!==2)throw Error('Políticas de conexão inesperadas');
html=html.replaceAll("connect-src 'none'","connect-src "+(gateway||"'self'"))
 .replace('<meta name="referrer" content="no-referrer">','<meta name="referrer" content="same-origin">')
 .replace("STORAGE_KEY='sigep-5bpm-rascunho-v1'",`STORAGE_KEY='${storageKey}'`)
 .replace('Verifique e registre as pendências antes de encerrar.','Para cada item em aberto, atualize o registro de origem ou informe a providência ao substituto.')
 .replace('O serviço será guardado no histórico deste navegador.','O serviço será guardado na nuvem de teste após confirmação.')
 .replace('guardando uma cópia no histórico local.','guardando o histórico e o Word no Drive de teste.')
 .replace('Os serviços ficam neste navegador e perfil. Limpar os dados do site ou trocar de navegador pode remover o acesso ao histórico. Mantenha os documentos exportados no local institucional.','Os serviços encerrados ficam disponíveis no histórico.')
 .replace('Nenhum serviço encerrado neste navegador.','Nenhum serviço encerrado no histórico carregado.')
 .replace('Versão 9.2 · Salvamento automático local','Versão 14 — '+(ambiente==='producao'?'produção':'homologação'));
if(ambiente==='producao')html=html.replaceAll('nuvem de teste','nuvem institucional').replaceAll('Drive de teste','Drive institucional');
const oldDraft=/<div class="panel autosave"><h3[^>]*>Rascunho do serviço<\/h3><div id="saveState" role="status"><\/div><p class="muted"[^>]*>[^<]*<\/p><\/div>/;
if(!oldDraft.test(html))throw Error('Quadro de rascunho original não localizado');
html=html.replace(oldDraft,'<div id="saveState" role="status" hidden></div>');
if(!html.includes('<meta name="referrer" content="same-origin">')||html.includes('<meta name="referrer" content="no-referrer">'))throw Error('Política de origem incompatível com login e sincronização');
const client=readFileSync(join(dir,'client.js'),'utf8');
// Modelo único de e-mail, utilizado também antes do arquivamento.
const server=readFileSync(join(dir,'Code.gs'),'utf8');
const emailStart=server.indexOf('function envioResumo13_(a){'),emailEnd=server.indexOf('function digestPdf13_(',emailStart);
if(emailStart<0||emailEnd<emailStart)throw Error('Modelo de e-mail não localizado.');
const emailCode=server.slice(emailStart,emailEnd);
if(/<\/script/i.test(emailCode))throw Error('Modelo de e-mail inválido.');

const localPdf=readFileSync(join(dir,'pdf-local.js'),'utf8');
function lib(name,version,file){
  const root=join(dir,'node_modules',name);
  if(JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version!==version)throw Error('Versão de '+name+' não confirmada.');
  const code=readFileSync(join(root,'dist',file),'utf8');
  return code.replace(/\/\/# sourceMappingURL=.*$/gm,'').replace(/<\/script/gi,'<\\/script');
}
const pdfLib=lib('jspdf','4.2.1','jspdf.umd.min.js')+'\n'+lib('jspdf-autotable','5.0.9','jspdf.plugin.autotable.min.js');
if(!html.includes(`STORAGE_KEY='${storageKey}'`)||!html.endsWith('</body></html>')||/<\/script/i.test(client))throw Error('Modelo ou cliente inesperado');
html=html.replace('</body></html>',()=>'<script>const SIGEP_AMBIENTE_CLIENTE='+JSON.stringify(ambiente)+';\nconst SIGEP_GATEWAY='+JSON.stringify(gateway)+';\n'+pdfLib+'\n'+localPdf+'\n'+emailCode+'\n'+client+'</'+'script></body></html>');
mkdirSync(join(dir,'dist'),{recursive:true});writeFileSync(join(dir,'dist','index.html'),html);
console.log('Interface '+ambiente+' gerada em v10-piloto/dist/index.html');
