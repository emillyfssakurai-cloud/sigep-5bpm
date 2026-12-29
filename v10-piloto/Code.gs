// SIGEP 11 — publicação direta para demonstração. Somente dados fictícios.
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

function mesValido_(m) {
  if(typeof m!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))throw new Error('Mês inválido.');
  return m;
}
function mesRegistro_(e) {
  const d=String(e.state.ini||String(e.closedAt).slice(0,10));
  if(!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(d))throw new Error('Data do histórico inválida.');
  return mesValido_(d.slice(0,7));
}
function pastaExistente_(pai,nome) {
  const it=pai.getFoldersByName(nome);
  if(!it.hasNext())return null;
  const p=it.next();
  if(it.hasNext())throw new Error('Pastas duplicadas: '+nome);
  return p;
}
function pastaMes_(pai,m,criar) {
  mesValido_(m);
  const ano=criar?pasta_(pai,m.slice(0,4)):pastaExistente_(pai,m.slice(0,4));
  return ano?(criar?pasta_(ano,m.slice(5)):pastaExistente_(ano,m.slice(5))):null;
}
function resumoHistorico_(e) {
  const s=e.state;
  const lim=(v)=>String(v||'').slice(0,250);
  return {id:e.id,closedAt:e.closedAt,ini:lim(s.ini),fim:lim(s.fim),num:lim(s.num),turno:lim(s.turno),resp:lim(s.resp),respGrad:lim(s.respGrad),respMat:lim(s.respMat)};
}
// Cache privado do projeto: apenas lista de meses e resumos para consultas.
// O Drive continua sendo a fonte oficial. Nunca usar cache em validação de gravação.
const CACHE_HIST_TTL = 120;
const CACHE_HIST_GEN = 'SIGEP_HIST_CACHE_GENERATION';
function chaveCacheHistorico_(pasta,tipo) {
  const gen=PropertiesService.getScriptProperties().getProperty(CACHE_HIST_GEN)||'0';
  return 'sigep11-hist-v2:'+pasta.getId()+':'+gen+':'+tipo;
}
function consultarCacheHistorico_(pasta,tipo,ler,validar) {
  let cache=null,chave=null;
  try {
    cache=CacheService.getScriptCache();
    chave=chaveCacheHistorico_(pasta,tipo);
    const raw=cache.get(chave);
    if(raw!==null){
      const obj=JSON.parse(raw);
      if(validar(obj))return obj;
    }
  }catch(_){/* Cache indisponível ou inválido: consultar o Drive. */}
  const valor=ler();
  if(cache&&chave){
    try {
      const raw=JSON.stringify(valor);
      // Limite conservador: até 80 KB mesmo com caracteres UTF-8 multibyte.
      if(raw.length<=20000)cache.put(chave,raw,CACHE_HIST_TTL);
    }catch(_){/* Falha de cache não altera o resultado. */}
  }
  return valor;
}
function invalidarCacheHistorico_() {
  // Chamado sob o mesmo lock das gravações, ANTES de modificar o índice.
  // A chave muda mesmo que o CacheService esteja indisponível.
  PropertiesService.getScriptProperties().setProperty(CACHE_HIST_GEN,Utilities.getUuid());
}
function indiceValido_(a) {
  return Array.isArray(a)&&a.every(e=>e&&/^[a-zA-Z0-9-]{8,80}$/.test(e.id||'')&&typeof e.ini==='string'&&typeof e.closedAt==='string')&&new Set(a.map(e=>e.id)).size===a.length;
}
function lerIndiceConsulta_(mes) {
  return consultarCacheHistorico_(mes,'indice',()=>lerIndice_(mes),indiceValido_);
}
function limparCacheHistoricoSIGEP() {
  verificarConta_(true);
  return exclusivo_(()=>{invalidarCacheHistorico_();console.log('Cache do histórico invalidado. Nenhum registro foi alterado.');});
}

function lerIndice_(mes) {
  const f=arquivo_(mes,'indice.json');
  if(!f)return [];
  const a=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(!indiceValido_(a))throw new Error('Índice mensal inválido.');
  // Os resumos antigos podem ter a identificação desatualizada.
  // Refazer uma vez a partir dos registros arquivados, sob o lock do histórico.
  const props=PropertiesService.getScriptProperties(), marca='SIGEP_INDICE_2_'+mes.getId();
  if(props.getProperty(marca)==='ok')return a;
  const corrigido=a.map(row=>{
    const registro=arquivo_(mes,row.id+'.json');
    if(!registro)throw Error('Registro histórico ausente.');
    const entrada=JSON.parse(registro.getBlob().getDataAsString('UTF-8'));
    if(entrada.id!==row.id)throw Error('Registro histórico divergente.');
    return resumoHistorico_(entrada);
  });
  if(JSON.stringify(corrigido)!==JSON.stringify(a))json_(mes,'indice.json',corrigido);
  props.setProperty(marca,'ok');
  return corrigido;
}
// Índice rápido permanente: somente resumos dos 7 últimos encerramentos.
function ordenarRecentes_(rows) {
  return rows.slice().sort((a,b)=>String(b.closedAt).localeCompare(String(a.closedAt))||b.id.localeCompare(a.id)).slice(0,7);
}
function validarRecentes_(d) {
  return d&&d.version===1&&Array.isArray(d.rows)&&d.rows.length<=7&&Array.isArray(d.months)&&
    d.rows.every(e=>e&&/^[a-zA-Z0-9-]{8,80}$/.test(e.id||'')&&typeof e.closedAt==='string'&&typeof e.ini==='string'&&/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(e.ini||e.closedAt.slice(0,10)))&&
    new Set(d.rows.map(e=>e.id)).size===d.rows.length&&
    d.months.every(m=>typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m))&&new Set(d.months).size===d.months.length;
}
function lerRecentes_(raiz) {
  const f=arquivo_(raiz,'recentes.json');
  if(f){
    const d=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
    if(d.version===1&&d.identidades!==2)return reconstruirRecentes_(raiz);
    if(!validarRecentes_(d))throw new Error('Índice rápido inválido. Preserve o histórico e execute reconstruirRecentesSIGEP.');
    return d;
  }
  return reconstruirRecentes_(raiz);
}
function reconstruirRecentes_(raiz) {
  let rows=[],months=[];
  const anos=raiz.getFolders();
  while(anos.hasNext()){
    const ano=anos.next(),y=ano.getName();if(!/^\d{4}$/.test(y))continue;
    const it=ano.getFolders();
    while(it.hasNext()){
      const mes=it.next(),n=mes.getName();
      if(!/^(0[1-9]|1[0-2])$/.test(n)||!arquivo_(mes,'indice.json'))continue;
      const a=lerIndice_(mes);
      if(a.length){months.push(y+'-'+n);rows=ordenarRecentes_([...rows,...a]);}
    }
  }
  const d={version:1,identidades:2,rows,months:[...new Set(months)].sort().reverse()};
  if(!validarRecentes_(d))throw new Error('Não foi possível reconstruir o índice rápido.');
  json_(raiz,'recentes.json',d);
  return d;
}
function atualizarRecentes_(raiz,e) {
  const a=lerRecentes_(raiz),m=mesRegistro_(e),row=resumoHistorico_(e);
  const d={version:1,identidades:2,rows:ordenarRecentes_([...a.rows.filter(x=>x.id!==row.id),row]),months:[...new Set([...a.months,m])].sort().reverse()};
  if(!validarRecentes_(d))throw new Error('Índice rápido inválido.');
  if(JSON.stringify(a)!==JSON.stringify(d))json_(raiz,'recentes.json',d);
  return d;
}
function listarRecentes_() {
  verificarConta_(false);
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    return lerRecentes_(p[1]);
  });
}
function reconstruirRecentesSIGEP() {
  verificarConta_(true);
  return exclusivo_(()=>{
    const p=pastas_();
    // Primeiro reconstituir a partir dos índices mensais; depois reparar o último encerramento.
    reconstruirRecentes_(p[1]);
    garantirMensal_(p,lerEstado_(p[0]));
    const d=lerRecentes_(p[1]);
    console.log('Índice rápido atualizado: '+d.rows.length+' serviço(s). Nenhum histórico foi excluído.');
  });
}

function arquivarRegistro_(p,e) {
  validarSnapshot_({version:1,state:e.state,history:[e]});
  const m=mesRegistro_(e),mes=pastaMes_(p[1],m,true),indice=lerIndice_(mes);
  const resumo=resumoHistorico_(e),ant=indice.find(x=>x.id===e.id);
  const nome=e.id+'.json',texto=JSON.stringify(e);
  if(ant){
    if(JSON.stringify(ant)!==JSON.stringify(resumo)||!arquivo_(mes,nome))throw new Error('Histórico inconsistente.');
    atualizarRecentes_(p[1],e);
    return;
  }
  invalidarCacheHistorico_();
  gravarImutavel_(mes,nome,Utilities.newBlob(texto,'application/json',nome));
  // Uma cópia independente por registro encerrado, sem repetir todo o histórico a cada dia.
  const backup=pastaMes_(pasta_(p[3],'Historico'),m,true);
  gravarImutavel_(backup,nome,Utilities.newBlob(texto,'application/json',nome));
  json_(mes,'indice.json',[...indice,resumo]);
  atualizarRecentes_(p[1],e);
}
function garantirMensal_(p,atual) {
  if(!atual.snapshot)return;
  if(atual.snapshot.archiveVersion!==2||atual.snapshot.history.length>1)throw new Error('Execute migrarHistoricoMensalSIGEP no editor antes de atualizar a interface.');
  const e=atual.snapshot.history[0];
  if(e)arquivarRegistro_(p,e);
}
function migrarHistoricoMensalSIGEP() {
  verificarConta_(true);
  return exclusivo_(()=>{
    const p=pastas_(),a=lerEstado_(p[0]);
    if(!a.snapshot){console.log('Sem registros anteriores. Histórico mensal pronto.');return;}
    if(a.snapshot.archiveVersion===2){garantirMensal_(p,a);console.log('Migração já concluída.');return;}
    const nome='pre-migracao-r'+a.revision+'.json';
    gravarImutavel_(p[3],nome,Utilities.newBlob(JSON.stringify(a),'application/json',nome));
    // Preserva todos os arquivos antigos e a cópia completa anterior à migração.
    for(const e of a.snapshot.history)arquivarRegistro_(p,e);
    const snapshot={...a.snapshot,archiveVersion:2,history:a.snapshot.history.slice(-1)};
    json_(p[0],ESTADO_ARQ,{revision:a.revision+1,savedAt:new Date().toISOString(),snapshot});
    console.log('Migração concluída: '+a.snapshot.history.length+' registro(s). Cópia original preservada.');
  });
}
function listarMeses_() {
  verificarConta_(false);
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    return consultarCacheHistorico_(p[1],'meses',()=>{
    const meses=[],anos=p[1].getFolders();
    while(anos.hasNext()){
      const ano=anos.next(),y=ano.getName();if(!/^\d{4}$/.test(y))continue;
      const it=ano.getFolders();
      while(it.hasNext()){const m=it.next(),n=m.getName();if(/^(0[1-9]|1[0-2])$/.test(n)&&arquivo_(m,'indice.json'))meses.push(y+'-'+n);}
    }
    return [...new Set(meses)].sort().reverse();
    },a=>Array.isArray(a)&&a.every(m=>typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)));
  });
}
function normalizarBusca_(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
function buscarHistorico_(m,q,offset) {
  verificarConta_(false);if(m!=='')mesValido_(m);
  if(typeof q!=='string'||q.length>150||!Number.isSafeInteger(offset)||offset<0)throw new Error('Busca inválida.');
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    const meses=m?[m]:lerRecentes_(p[1]).months;
    const a=meses.flatMap(periodo=>{
      const pasta=pastaMes_(p[1],periodo,false);
      return pasta?lerIndiceConsulta_(pasta):[];
    });
    const termos=normalizarBusca_(q).split(/\s+/).filter(Boolean);
    const rows=a.filter(e=>{
      const ano=e.ini.slice(0,4);
      const data=v=>String(v||'').split('-').reverse().join('/');
      const parte=String(e.num||'').replace(/\s*[/_-]\s*\d{4}$/,'')+'/'+ano;
      const hay=normalizarBusca_([parte,e.num,e.resp,e.respGrad,e.respMat,e.ini,e.fim,data(e.ini),data(e.fim)].join(' '));
      return termos.every(t=>hay.includes(t));
    }).sort((a,b)=>String(b.closedAt).localeCompare(String(a.closedAt))||b.id.localeCompare(a.id));
    return {rows:rows.slice(offset,offset+25),total:rows.length,offset};
  });
}
function lerHistorico_(m,id) {
  verificarConta_(false);mesValido_(m);
  if(typeof id!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(id))throw new Error('Identificador inválido.');
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    const mes=pastaMes_(p[1],m,false);
    if(!mes||!lerIndice_(mes).some(x=>x.id===id))return null;
    const f=arquivo_(mes,id+'.json');if(!f)throw new Error('Registro histórico ausente.');
    const e=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
    if(e.id!==id||mesRegistro_(e)!==m)throw new Error('Registro histórico divergente.');
    return e;
  });
}

function lerNuvem_() {
  verificarConta_(false);
  return exclusivo_(() => { const p=pastas_(),a=lerEstado_(p[0]);garantirMensal_(p,a);return {...a,schema:2}; });
}
function salvarNuvem_(snapshot, revisaoEsperada) {
  verificarConta_(false);
  validarSnapshot_(snapshot);
  if(snapshot.archiveVersion!==2||snapshot.history.length>1)throw new Error('Atualize o SIGEP para a versão mensal.');
  return exclusivo_(() => {
    const p = pastas_();
    const atual = lerEstado_(p[0]);
    garantirMensal_(p,atual);
    if(!atual.snapshot&&snapshot.history.length)throw new Error('Histórico local não migrado.');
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
  if(snapshot.archiveVersion!==2||snapshot.history.length!==1)throw new Error('Atualize o SIGEP para a versão mensal.');
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id || '') || !/^[^\\/\u0000-\u001f]{1,180}\.docx$/i.test(nomeWord || '')) throw new Error('Identificação do documento inválida.');
  if (typeof wordBase64 !== 'string' || wordBase64.length > 14000000) throw new Error('Documento inválido ou muito grande.');
  const bytes = Utilities.base64Decode(wordBase64);
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error('O arquivo não tem formato ZIP/DOCX válido.');
  const entry = snapshot.history[snapshot.history.length-1];
  if (!entry || entry.id !== id) throw new Error('Serviço encerrado não encontrado.');
  const data = mesRegistro_(entry);
  // Dois serviços com datas e números iguais também precisam de arquivos próprios.
  const arquivoWord=nomeWord.slice(0,-5)+' - '+id+'.docx';
  return exclusivo_(() => {
    const p = pastas_();
    const atual = lerEstado_(p[0]);
    garantirMensal_(p,atual);
    const mesAnterior=pastaMes_(p[1],mesRegistro_(entry),false);
    if(mesAnterior&&lerIndice_(mesAnterior).some(x=>x.id===id)){
      const f=arquivo_(mesAnterior,id+'.json');
      if(!f||JSON.stringify(JSON.parse(f.getBlob().getDataAsString('UTF-8')))!==JSON.stringify(entry))throw new Error('Identificador já utilizado por outro serviço.');
      return {revision:atual.revision,savedAt:atual.savedAt,alreadyClosed:true};
    }
    validarRevisao_(atual,revisaoEsperada);
    const ano = pasta_(p[2],data.slice(0,4));
    const mes = pasta_(ano,data.slice(5,7));
    const word = gravarImutavel_(mes,arquivoWord,Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',nomeWord));
    const novo = {revision:atual.revision+1,savedAt:new Date().toISOString(),snapshot:snapshot};
    json_(p[0],ESTADO_ARQ,novo);
    arquivarRegistro_(p,entry);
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
      case 'listarRecentes': if(a.length!==0)throw new Error('Argumentos inválidos.');result=listarRecentes_();break;
      case 'listarMeses': if(a.length!==0)throw new Error('Argumentos inválidos.');result=listarMeses_();break;
      case 'buscarHistorico': if(a.length!==3)throw new Error('Argumentos inválidos.');result=buscarHistorico_(...a);break;
      case 'lerHistorico': if(a.length!==2)throw new Error('Argumentos inválidos.');result=lerHistorico_(...a);break;
      case 'lerNuvem': if(a.length!==0)throw new Error('Argumentos inválidos.');result=lerNuvem_();break;
      case 'mesclarNuvem': if(a.length!==3)throw new Error('Argumentos inválidos.');result=mesclarNuvem_(...a);break;
      case 'salvarNuvem': if(a.length!==2)throw new Error('Argumentos inválidos.');result=salvarNuvem_(...a);break;
      case 'encerrarNuvem': if(a.length!==5)throw new Error('Argumentos inválidos.');result=encerrarNuvem_(...a);break;
      default:throw new Error('Operação não permitida.');
    }
    return resposta_({ok:true,mode:'piloto',result});
  }catch(err){return resposta_({ok:false,mode:'piloto',error:String(err.message||err)});}
}


// SIGEP: núcleo de mesclagem em três vias. Sem dependências de navegador ou Drive.
function sigepCopy_(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v))}
function sigepEqual_(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const ka=Object.keys(a),kb=Object.keys(b);
  return ka.length===kb.length&&ka.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&sigepEqual_(a[k],b[k]));
}
function sigepEpoch_(x){return x.serviceId||x.history?.[0]?.id||'primeiro'}
function sigepNormalize_(x){
  if(!x||!x.state||!Array.isArray(x.history))throw Error('Rascunho incompatível.');
  const out=sigepCopy_(x);
  out.serviceId=sigepEpoch_(out);
  if(typeof out.serviceId!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(out.serviceId))throw Error('Identificador de turno inválido.');
  out.drafts={Pessoas:out.drafts?.Pessoas??null,Documentos:out.drafts?.Documentos??null};
  for(const key of ['people','docs']){
    if(!Array.isArray(out.state[key]))throw Error('Lista de registros inválida.');
    const seen=new Set();
    for(const [i,row] of out.state[key].entries()){
      if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Registro inválido.');
      if(!row._sigepId)row._sigepId='legacy-'+key+'-'+i;
      if(typeof row._sigepId!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(row._sigepId)||seen.has(row._sigepId))throw Error('Identificador de registro inválido ou duplicado.');
      seen.add(row._sigepId);
    }
  }
  return out;
}
function sigepContent_(x){
  const n=sigepNormalize_(x);
  return {serviceId:n.serviceId,state:n.state,drafts:n.drafts,history:n.history};
}
function sigepMerge_(base,local,remote){
  base=sigepNormalize_(base);local=sigepNormalize_(local);remote=sigepNormalize_(remote);
  const conflicts=[];
  if(base.serviceId!==local.serviceId||!sigepEqual_(base.history,local.history))throw Error('O histórico só pode mudar pelo encerramento ou gestão do serviço.');
  if(base.serviceId!==remote.serviceId||!sigepEqual_(base.history,remote.history)){
    return {snapshot:remote,conflicts,epochConflict:!sigepEqual_(sigepContent_(base),sigepContent_(local))};
  }
  function merge(b,l,r,path){
    if(sigepEqual_(l,r))return sigepCopy_(l);
    if(sigepEqual_(b,l))return sigepCopy_(r);
    if(sigepEqual_(b,r))return sigepCopy_(l);
    const k=path[path.length-1];
    if((k==='people'||k==='docs')&&[b,l,r].every(Array.isArray)){
      const maps=[b,l,r].map(a=>new Map(a.map(v=>[v._sigepId,v])));
      return [...new Set([...maps[2].keys(),...maps[1].keys(),...maps[0].keys()])]
        .map(id=>merge(maps[0].get(id),maps[1].get(id),maps[2].get(id),path.concat(id))).filter(v=>v!==undefined);
    }
    if(k==='rot'&&[b,l,r].every(Array.isArray)&&b.length===l.length&&b.length===r.length)
      return b.map((v,i)=>merge(v,l[i],r[i],path.concat(String(i))));
    // Um rascunho de cadastro ainda não registrado é indivisível, para não combinar dados de duas pessoas.
    if(path[0]!=='drafts'||path.length!==2){
      if([b,l,r].every(v=>v&&typeof v==='object'&&!Array.isArray(v))){
        const out=Object.create(null);
        for(const key of new Set([...Object.keys(b),...Object.keys(r),...Object.keys(l)])){
          if(['__proto__','prototype','constructor'].includes(key))throw Error('Campo inválido.');
          const v=merge(b[key],l[key],r[key],path.concat(key));if(v!==undefined)out[key]=v;
        }
        return out;
      }
    }
    conflicts.push(path.join('.'));
    // Não ressuscitar um cadastro excluído enquanto outro dispositivo o editava.
    // A versão anterior é preservada pelo chamador; nos demais conflitos, a última alteração aceita vence.
    if(b!==undefined&&(l===undefined||r===undefined)&&path.length===3&&['people','docs'].includes(path[1]))return undefined;
    return sigepCopy_(l);
  }
  const snapshot={...remote,state:merge(base.state,local.state,remote.state,['state']),drafts:merge(base.drafts,local.drafts,remote.drafts,['drafts'])};
  return {snapshot:sigepNormalize_(snapshot),conflicts,epochConflict:false};
}

function guardarConflitoSIGEP_(p,atual,local,campos){
  const destino=pasta_(p[3],'Conflitos');
  const data=Utilities.formatDate(new Date(),'America/Campo_Grande','yyyy-MM-dd');
  const id='conflito-'+data+'-r'+atual.revision+'-'+Utilities.getUuid();
  // Arquivos independentes: não truncar nenhuma versão para caber no limite do JSON ativo.
  gravarImutavel_(destino,id+'-remoto.json',Utilities.newBlob(JSON.stringify(atual),'application/json'));
  gravarImutavel_(destino,id+'-local.json',Utilities.newBlob(JSON.stringify({campos,snapshot:local}),'application/json'));
}
function mesclarNuvem_(base,local,revisaoBase){
  verificarConta_(false);
  validarSnapshot_(base);validarSnapshot_(local);
  if(base.archiveVersion!==2||local.archiveVersion!==2||base.history.length>1||local.history.length>1||!Number.isSafeInteger(revisaoBase)||revisaoBase<0)throw Error('Versão de sincronização inválida.');
  const b=sigepNormalize_(base),l=sigepNormalize_(local);
  return exclusivo_(()=>{
    const p=pastas_(),atual=lerEstado_(p[0]);garantirMensal_(p,atual);
    if(revisaoBase>atual.revision)throw Error('Revisão de origem inválida.');
    if(!atual.snapshot&&(revisaoBase!==0||b.history.length))throw Error('O estado anterior não foi localizado. Preserve a cópia local.');
    const remoto=atual.snapshot?sigepNormalize_(atual.snapshot):b;
    if(revisaoBase===atual.revision&&!sigepEqual_(sigepContent_(b),sigepContent_(remoto)))throw Error('Base de sincronização divergente.');
    const m=sigepMerge_(b,l,remoto);
    if(m.epochConflict){guardarConflitoSIGEP_(p,atual,local,['turno']);return {...atual,epochConflict:true};}
    if(m.conflicts.length)guardarConflitoSIGEP_(p,atual,local,m.conflicts);
    if(atual.snapshot&&sigepEqual_(sigepContent_(m.snapshot),sigepContent_(remoto)))return {...atual,snapshot:remoto,conflicts:m.conflicts.length};
    const savedAt=new Date().toISOString();
    const novo={revision:atual.revision+1,savedAt,snapshot:{...m.snapshot,savedAt,archiveVersion:2,version:1}};
    validarSnapshot_(novo.snapshot);
    json_(p[0],ESTADO_ARQ,novo);
    return {...novo,conflicts:m.conflicts.length};
  });
}
