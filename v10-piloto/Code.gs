// SIGEP 10 — piloto isolado; não instalar no projeto operacional.
const CONTA_SIGEP = String(PropertiesService.getScriptProperties().getProperty('SIGEP_OWNER_EMAIL') || '').toLowerCase();
const PASTAS_SIGEP = ['01 – Serviço em andamento','02 – Histórico de serviços encerrados','03 – Partes Diárias – Word','04 – Backups de segurança'];
const NOME_RAIZ = 'TESTE SIGEP 10';
const ESTADO_ARQ = 'estado-atual.json';

function verificarConta_(interativo) {
  const efetiva = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  const ativa = String(Session.getActiveUser().getEmail()).toLowerCase();
  if (!CONTA_SIGEP || efetiva !== CONTA_SIGEP || (interativo && ativa !== CONTA_SIGEP)) {
    throw new Error('Acesso restrito à conta do BPM. Entre com ' + CONTA_SIGEP);
  }
}
function pasta_(pai, nome) {
  const itens = pai.getFoldersByName(nome);
  if (!itens.hasNext()) return pai.createFolder(nome);
  const item = itens.next();
  if (itens.hasNext()) throw new Error('Pastas duplicadas: ' + nome);
  return item;
}
function configurarSIGEP() {
  verificarConta_(true);
  const raiz = raizTeste_();
  const ids = PASTAS_SIGEP.map(n => pasta_(raiz,n).getId());
  PropertiesService.getScriptProperties().setProperty('SIGEP_PASTAS', JSON.stringify(ids));
  console.log('Estrutura confirmada: ' + raiz.getUrl());
}
function pastas_() {
  const raw = PropertiesService.getScriptProperties().getProperty('SIGEP_PASTAS');
  if (!raw) throw new Error('Execute configurarSIGEP primeiro.');
  const ids = JSON.parse(raw);
  if (!Array.isArray(ids) || ids.length !== 4) throw new Error('Configuração de pastas inválida.');
  const raiz = raizTeste_();
  return ids.map((id,i) => {
    const p = DriveApp.getFolderById(id);
    const pais = p.getParents();
    if (p.getName() !== PASTAS_SIGEP[i] || !pais.hasNext() || pais.next().getId() !== raiz.getId()) throw new Error('Pasta fora do ambiente de teste.');
    return p;
  });
}
function exclusivo_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function arquivo_(pasta, nome) {
  const itens = pasta.getFilesByName(nome);
  if (!itens.hasNext()) return null;
  const f = itens.next();
  if (itens.hasNext()) throw new Error('Arquivos duplicados: ' + nome);
  return f;
}
function json_(pasta,nome,obj) {
  const texto = JSON.stringify(obj);
  if (texto.length > 5000000) throw new Error('Registro grande demais. Preserve a cópia local.');
  const f = arquivo_(pasta,nome);
  if (f) { f.setContent(texto); return f; }
  return pasta.createFile(nome,texto,'application/json');
}
function lerEstado_(pasta) {
  const f = arquivo_(pasta,ESTADO_ARQ);
  if (!f) return {revision:0,snapshot:null,savedAt:null};
  const d = JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if (!Number.isSafeInteger(d.revision) || d.revision < 1 || !d.snapshot) throw new Error('Estado remoto inválido. Não sobrescreva.');
  validarSnapshot_(d.snapshot);
  return d;
}
function validarSnapshot_(x) {
  if (!x || x.version !== 1 || !x.state || !Array.isArray(x.state.people) || !Array.isArray(x.state.docs) || !Array.isArray(x.state.rot) || !Array.isArray(x.history)) throw new Error('Formato de dados inválido.');
  if (JSON.stringify(x).length > 4500000) throw new Error('Histórico excede o limite desta versão.');
  if (x.history.some(e => !e || !/^[a-zA-Z0-9-]{8,80}$/.test(e.id || '') || !e.closedAt || !e.state)) throw new Error('Histórico inválido.');
  if (new Set(x.history.map(e=>e.id)).size !== x.history.length) throw new Error('Registros duplicados.');
}
function validarRevisao_(atual, esperada) {
  if (!Number.isSafeInteger(esperada) || atual.revision !== esperada) throw new Error('CONFLITO: outra sessão salvou dados. Não sobrescreva; recupere a versão remota.');
}
function lerNuvem_() {
  verificarConta_(false);
  return exclusivo_(() => lerEstado_(pastas_()[0]));
}
function salvarNuvem_(snapshot, revisaoEsperada) {
  verificarConta_(false);
  validarSnapshot_(snapshot);
  return exclusivo_(() => {
    const p = pastas_();
    const atual = lerEstado_(p[0]);
    validarRevisao_(atual,revisaoEsperada);
    if (atual.snapshot && JSON.stringify(atual.snapshot.history) !== JSON.stringify(snapshot.history)) throw new Error('O histórico só pode mudar pelo encerramento.');
    const novo = {revision:atual.revision+1,savedAt:new Date().toISOString(),snapshot:snapshot};
    json_(p[0],ESTADO_ARQ,novo);
    return {revision:novo.revision,savedAt:novo.savedAt};
  });
}
function gravarImutavel_(pasta,nome,blob) {
  const existente = arquivo_(pasta,nome);
  if (existente) {
    const digest = b => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b.getBytes()));
    if (digest(existente.getBlob()) !== digest(blob)) throw new Error('Já existe um arquivo diferente com este nome: ' + nome);
    return existente;
  }
  return pasta.createFile(blob.setName(nome));
}
function encerrarNuvem_(snapshot,revisaoEsperada,id,nomeWord,wordBase64) {
  verificarConta_(false);
  validarSnapshot_(snapshot);
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id || '') || !/^[^\\/\u0000-\u001f]{1,180}\.docx$/i.test(nomeWord || '')) throw new Error('Identificação do documento inválida.');
  if (typeof wordBase64 !== 'string' || wordBase64.length > 14000000) throw new Error('Documento inválido ou muito grande.');
  const bytes = Utilities.base64Decode(wordBase64);
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error('O arquivo não tem formato ZIP/DOCX válido.');
  const entry = snapshot.history[snapshot.history.length-1];
  if (!entry || entry.id !== id) throw new Error('Serviço encerrado não encontrado.');
  const data = String(entry.state.ini || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(data)) throw new Error('Data inicial inválida.');
  return exclusivo_(() => {
    const p = pastas_();
    const atual = lerEstado_(p[0]);
    if (atual.snapshot && atual.snapshot.history.some(e=>e.id===id)) {
      const anterior = atual.snapshot.history.find(e=>e.id===id);
      if (JSON.stringify(anterior) !== JSON.stringify(entry)) throw new Error('Identificador já utilizado por outro serviço.');
      return {revision:atual.revision,savedAt:atual.savedAt,alreadyClosed:true};
    }
    validarRevisao_(atual,revisaoEsperada);
    if (atual.snapshot && JSON.stringify(atual.snapshot.history) !== JSON.stringify(snapshot.history.slice(0,-1))) throw new Error('Histórico divergente. Não sobrescreva.');
    const ano = pasta_(p[2],data.slice(0,4));
    const mes = pasta_(ano,data.slice(5,7));
    const word = gravarImutavel_(mes,nomeWord,Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',nomeWord));
    gravarImutavel_(p[1],id+'.json',Utilities.newBlob(JSON.stringify(entry),'application/json',id+'.json'));
    const novo = {revision:atual.revision+1,savedAt:new Date().toISOString(),snapshot:snapshot};
    json_(p[0],ESTADO_ARQ,novo);
    return {revision:novo.revision,savedAt:novo.savedAt,wordId:word.getId()};
  });
}
function backupDiarioSIGEP_() {
  verificarConta_(false);
  return exclusivo_(() => {
    const p = pastas_();
    const atual = lerEstado_(p[0]);
    if (!atual.snapshot) { console.log('Ainda não há serviço sincronizado.'); return; }
    const dia = Utilities.formatDate(new Date(),'America/Campo_Grande','yyyy-MM-dd');
    const nome = 'backup-'+dia+'-r'+atual.revision+'.json';
    gravarImutavel_(p[3],nome,Utilities.newBlob(JSON.stringify(atual),'application/json',nome));
    console.log('Backup confirmado: '+nome);
  });
}
function ativarBackupDiarioSIGEP() {
  verificarConta_(true);
  const gatilhos = ScriptApp.getProjectTriggers();
  if (!gatilhos.some(t=>t.getHandlerFunction()==='backupDiarioSIGEP_')) ScriptApp.newTrigger('backupDiarioSIGEP_').timeBased().everyDays(1).atHour(3).inTimezone('America/Campo_Grande').create();
  gatilhos.filter(t=>t.getHandlerFunction()==='backupDiarioSIGEP').forEach(t=>ScriptApp.deleteTrigger(t));
  console.log('Agendamento diário configurado.');
}
function testarSIGEP() {
  verificarConta_(true);
  const p = pastas_();
  const nome = 'TESTE-SIGEP-'+Utilities.getUuid()+'.json';
  const texto = JSON.stringify({teste:true,mensagem:'Registro fictício, sem dados reais'});
  p.forEach((pasta,i) => {
    const f = pasta.createFile(nome,texto,'application/json');
    try {
      if (f.getBlob().getDataAsString('UTF-8')!==texto) throw new Error('Falha na leitura do teste.');
      console.log('OK: '+PASTAS_SIGEP[i]+' – gravação e leitura.');
    } finally { f.setTrashed(true); }
  });
  console.log('TESTE CONCLUÍDO: quatro pastas acessíveis. Arquivos de teste enviados à lixeira.');
}



function raizTeste_() {
  const id = PropertiesService.getScriptProperties().getProperty('SIGEP_TEST_FOLDER_ID');
  if (!id) throw new Error('Configure SIGEP_TEST_FOLDER_ID.');
  const p = DriveApp.getFolderById(id);
  if (p.getName() !== NOME_RAIZ) throw new Error('A pasta deve chamar-se exatamente TESTE SIGEP 10.');
  return p;
}
function resposta_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return resposta_({ok:false,error:'Utilize o gateway do piloto.'}); }
function igual_(a,b) {
  if(typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
function autenticarGateway_(x) {
  const props=PropertiesService.getScriptProperties();
  const secret=props.getProperty('SIGEP_GATEWAY_SECRET');
  if(!secret || !/^[a-f0-9]{64}$/.test(secret))throw new Error('Acesso negado');
  if(!x || !Number.isSafeInteger(x.ts) || Math.abs(Date.now()-x.ts)>60000 || !/^[a-f0-9]{32}$/.test(x.nonce||'') || typeof x.payload!=='string' || x.payload.length>20000000 || !/^[a-f0-9]{64}$/.test(x.sig||''))throw new Error('Acesso negado');
  const raw=x.ts+'.'+x.nonce+'.'+x.payload;
  const sig=Utilities.computeHmacSha256Signature(raw,secret,Utilities.Charset.UTF_8).map(b=>((b+256)%256).toString(16).padStart(2,'0')).join('');
  if(!igual_(sig,x.sig))throw new Error('Acesso negado');
  // Armazena nonces recentes em propriedade persistente, sob lock.
  exclusivo_(()=>{
    const now=Date.now();
    const seen=JSON.parse(props.getProperty('SIGEP_NONCES')||'{}');
    for(const k of Object.keys(seen))if(seen[k]<now)delete seen[k];
    if(seen[x.nonce]||Object.keys(seen).length>=150)throw new Error('Acesso negado');
    seen[x.nonce]=x.ts+60001;
    props.setProperty('SIGEP_NONCES',JSON.stringify(seen));
  });
}
function doPost(e) {
  let body;
  try{
    const raw=e&&e.postData&&e.postData.contents;
    if(typeof raw!=='string'||raw.length>30000000)throw new Error('Acesso negado');
    const envelope=JSON.parse(raw);
    autenticarGateway_(envelope);
    body=JSON.parse(envelope.payload);
  }catch(_){return resposta_({ok:false,error:'Acesso negado'});}
  try{
    const a=body.args;
    if(!Array.isArray(a))throw new Error('Argumentos inválidos.');
    let result;
    switch(body.method){
      case 'lerNuvem': if(a.length!==0)throw new Error('Argumentos inválidos.');result=lerNuvem_();break;
      case 'salvarNuvem': if(a.length!==2)throw new Error('Argumentos inválidos.');result=salvarNuvem_(...a);break;
      case 'encerrarNuvem': if(a.length!==5)throw new Error('Argumentos inválidos.');result=encerrarNuvem_(...a);break;
      default:throw new Error('Operação não permitida.');
    }
    return resposta_({ok:true,mode:'piloto',result});
  }catch(err){return resposta_({ok:false,mode:'piloto',error:String(err.message||err)});}
}
