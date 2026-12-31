// SIGEP 11 — publicação direta para demonstração. Somente dados fictícios.
const CONTA_SIGEP = String(PropertiesService.getScriptProperties().getProperty('SIGEP_OWNER_EMAIL') || '').toLowerCase();
const PASTAS_SIGEP = ['01 – Serviço em andamento','02 – Histórico de serviços encerrados','03 – Partes Diárias – Word','04 – Backups de segurança'];
const SIGEP_AMBIENTE = 'homologacao';
const NOME_RAIZ = SIGEP_AMBIENTE==='producao'?'SIGEP – 5º BPM':'TESTE SIGEP 13';
const SIGEP_RAIZ_PROP = SIGEP_AMBIENTE==='producao'?'SIGEP_FROTA_PRODUCAO_RAIZ_ID':'SIGEP_TEST_FOLDER_ID';
function sigepPropAmbiente_(k){return SIGEP_AMBIENTE==='producao'?k+'_PRODUCAO':k;}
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
function conferirProducaoSIGEP14(){
 verificarConta_(true);
 if(SIGEP_AMBIENTE!=='producao')throw Error('Use o código gerado para produção.');
 const p=pastas_(),b=chaves13Ler_(p[0]),a=lerEstado_(p[0]);
 const r={ambiente:SIGEP_AMBIENTE,viaturas:b.viaturas.length,quatroRodas:b.viaturas.filter(v=>v.rodas==='4').length,duasRodas:b.viaturas.filter(v=>v.rodas==='2').length,revision:b.revision,servicoPreservado:!!a.snapshot};console.log(JSON.stringify(r));return r;
}
function configurarSIGEP() {
  verificarConta_(true);
  const raiz = raizTeste_();
  const dirs = PASTAS_SIGEP.map(n => SIGEP_AMBIENTE==='producao'?pastaExistente_(raiz,n):pasta_(raiz,n));
  if(SIGEP_AMBIENTE==='producao'&&dirs.some(p=>!p||p.getSharingAccess()!==DriveApp.Access.PRIVATE))throw Error('Confira as quatro pastas privadas existentes.');
  const ids=dirs.map(p=>p.getId());
  if(SIGEP_AMBIENTE==='producao'){const banco=chaves13Ler_(dirs[0]);if(!banco.viaturas.length)throw Error('Banco de viaturas ainda não localizado.');lerEstado_(dirs[0]);}
  PropertiesService.getScriptProperties().setProperty(sigepPropAmbiente_('SIGEP_PASTAS'), JSON.stringify(ids));
  console.log('Estrutura confirmada: ' + raiz.getUrl());
}
function pastas_() {
  const raw = PropertiesService.getScriptProperties().getProperty(sigepPropAmbiente_('SIGEP_PASTAS'));
  if (!raw) throw new Error('Execute configurarSIGEP primeiro.');
  const ids = JSON.parse(raw);
  if (!Array.isArray(ids) || ids.length !== 4) throw new Error('Configuração de pastas inválida.');
  const raiz = raizTeste_();
  return ids.map((id,i) => {
    const p = DriveApp.getFolderById(id);
    const pais = p.getParents();
    if (p.getName() !== PASTAS_SIGEP[i] || !pais.hasNext() || pais.next().getId() !== raiz.getId()) throw new Error('Pasta fora do ambiente autorizado.');
    if(SIGEP_AMBIENTE==='producao'&&p.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Pasta institucional não privada.');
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
  const gestao=lerGestao_(raiz);
  const f=arquivo_(raiz,'recentes.json');
  if(f){
    const d=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
    if(d.version===1&&(d.identidades!==2||(d.gestaoRevision||0)!==gestao.revision))return reconstruirRecentes_(raiz);
    if(!validarRecentes_(d))throw new Error('Índice rápido inválido. Preserve o histórico e execute reconstruirRecentesSIGEP.');
    return d;
  }
  return reconstruirRecentes_(raiz);
}
function reconstruirRecentes_(raiz) {
  const gestao=lerGestao_(raiz);
  let rows=[],months=[];
  const anos=raiz.getFolders();
  while(anos.hasNext()){
    const ano=anos.next(),y=ano.getName();if(!/^\d{4}$/.test(y))continue;
    const it=ano.getFolders();
    while(it.hasNext()){
      const mes=it.next(),n=mes.getName();
      if(!/^(0[1-9]|1[0-2])$/.test(n)||!arquivo_(mes,'indice.json'))continue;
      const a=linhasAtivas_(lerIndice_(mes),gestao,y+'-'+n);
      if(a.length){months.push(y+'-'+n);rows=ordenarRecentes_([...rows,...a]);}
    }
  }
  const d={version:1,identidades:2,gestaoRevision:gestao.revision,rows,months:[...new Set(months)].sort().reverse()};
  if(!validarRecentes_(d))throw new Error('Não foi possível reconstruir o índice rápido.');
  json_(raiz,'recentes.json',d);
  return d;
}
function atualizarRecentes_(raiz,e) {
  const a=lerRecentes_(raiz),m=mesRegistro_(e),gestao=lerGestao_(raiz),row=linhaAtiva_(resumoHistorico_(e),gestao,m);
  if(!row)return a;
  const d={version:1,identidades:2,gestaoRevision:gestao.revision,rows:ordenarRecentes_([...a.rows.filter(x=>x.id!==row.id),row]),months:[...new Set([...a.months,m])].sort().reverse()};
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
  if(atual.pendingHistory)concluirGestaoPendente_(p,atual.pendingHistory);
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
    const gestao=lerGestao_(p[1]),meses=m?[m]:lerRecentes_(p[1]).months;
    const a=meses.flatMap(periodo=>{
      const pasta=pastaMes_(p[1],periodo,false);
      return pasta?linhasAtivas_(lerIndiceConsulta_(pasta),gestao,periodo):[];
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
    return versaoHistorica_(p[1],e,lerGestao_(p[1]),m);
  });
}

function lerNuvem_() {
  verificarConta_(false);
  return exclusivo_(() => { const p=pastas_(),a=lerEstado_(p[0]);garantirMensal_(p,a);return {...a,schema:2,historyRevision:lerGestao_(p[1]).revision}; });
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
    if(atual.snapshot?.serviceId&&snapshot.serviceId!==atual.snapshot.serviceId)throw Error('Atualize a interface antes de editar este turno.');
    if (atual.snapshot && JSON.stringify(atual.snapshot.history) !== JSON.stringify(snapshot.history)) throw new Error('O histórico só pode mudar pelo encerramento.');
    const novo = {revision:atual.revision+1,savedAt:new Date().toISOString(),snapshot:snapshot,recentOps:atual.recentOps||[]};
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

function numeroParteValor13_(value){
 const m=/^(\d{1,8})(?:\s*[/_-]\s*\d{4})?$/.exec(String(value||'').trim());
 return m&&Number(m[1])>0?Number(m[1]):null;
}
function numerosAno13_(p,year){
 const out=new Set();
 for(let n=1;n<=12;n++){
  const month=year+'-'+String(n).padStart(2,'0'),folder=pastaMes_(p[1],month,false);
  if(folder)for(const row of lerIndice_(folder)){
   if(String(row.ini||'').slice(0,4)!==year)continue;
   const num=numeroParteValor13_(row.num);if(num!==null)out.add(num);
  }
 }
 for(const row of lerGestao_(p[1]).items){
  const item=row.summary;if(String(item?.ini||'').slice(0,4)===year){const num=numeroParteValor13_(item.num);if(num!==null)out.add(num);}
 }
 return out;
}
function sugerirNumero13_(year,serviceId){
 verificarConta_(false);
 if(!/^\d{4}$/.test(year)||!/^[a-zA-Z0-9-]{1,100}$/.test(serviceId))throw Error('Identificação do turno inválida.');
 return exclusivo_(()=>{
  const p=pastas_(),a=lerEstado_(p[0]);garantirMensal_(p,a);
  if(a.snapshot&&sigepEpoch_(a.snapshot)!==serviceId)throw Error('O turno mudou. Atualize os dados.');
  const current=a.snapshot?.state,used=numerosAno13_(p,year);
  const saved=String(current?.ini||'').slice(0,4)===year?numeroParteValor13_(current.num):null;
  if(saved&&!used.has(saved))return {num:String(saved),year,serviceId};
  let max=0;for(const n of used)if(n>max)max=n;
  return {num:String(max+1),year,serviceId};
 });
}
function conferirNumero13_(p,entry){
 const year=String(entry.state.ini||'').slice(0,4),num=numeroParteValor13_(entry.state.num);
 // Campos em branco ou incompletos não impedem o arquivamento. O identificador interno continua único.
 if(!/^\d{4}$/.test(year)||num===null)return;
 if(numerosAno13_(p,year).has(num))throw Error('Já existe uma Parte Diária com este número e ano. Confira o histórico.');
}

function encerrarNuvem_(snapshot,revisaoEsperada,id,nomeWord,wordBase64,pdfBase64) {
  verificarConta_(false);
  validarSnapshot_(snapshot);
  if(snapshot.archiveVersion!==2||snapshot.history.length!==1)throw new Error('Atualize o SIGEP para a versão mensal.');
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id || '') || !/^[^\\/\u0000-\u001f]{1,180}\.docx$/i.test(nomeWord || '')) throw new Error('Identificação do documento inválida.');
  if (typeof wordBase64 !== 'string' || wordBase64.length > 14000000) throw new Error('Documento inválido ou muito grande.');
  const bytes = Utilities.base64Decode(wordBase64);
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error('O arquivo não tem formato ZIP/DOCX válido.');
  let pdf=null;
  if(pdfBase64!==undefined){if(typeof pdfBase64!=='string'||pdfBase64.length>11200000)throw Error('PDF local inválido.');pdf=Utilities.newBlob(Utilities.base64Decode(pdfBase64),'application/pdf',id+'-original.pdf');pdfBytes13_(pdf);}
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
      if(pdf){gravarImutavel_(mesAnterior,id+'-original.pdf',pdf);gravarImutavel_(pastaMes_(pasta_(p[3],'Historico PDF'),data,true),id+'-original.pdf',pdf);}
      return {revision:atual.revision,savedAt:atual.savedAt,alreadyClosed:true};
    }
    validarRevisao_(atual,revisaoEsperada);
    conferirNumero13_(p,entry);
    const chaves=chaves13Ler_(p[0]),idAtual=sigepEpoch_(atual.snapshot||{serviceId:'primeiro'});
    if(entry.state.chavesRevision!==chaves.revision||!sigepEqual_(entry.state.chavesResumo,chaves13Resumo_(chaves,idAtual)))throw Error('CHAVES_ATUALIZADAS13: atualize o resumo das chaves antes de encerrar.');
    if(atual.snapshot?.serviceId&&snapshot.serviceId!==entry.id)throw Error('Atualize a interface antes de encerrar este turno.');
    const ano = pasta_(p[2],data.slice(0,4));
    const mes = pasta_(ano,data.slice(5,7));
    const word = gravarImutavel_(mes,arquivoWord,Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',nomeWord));
    const copiaWord=pastaMes_(pasta_(p[3],'Historico Word'),data,true);
    gravarImutavel_(copiaWord,arquivoWord,Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',nomeWord));
    if(pdf){gravarImutavel_(pastaMes_(p[1],data,true),id+'-original.pdf',pdf);gravarImutavel_(pastaMes_(pasta_(p[3],'Historico PDF'),data,true),id+'-original.pdf',pdf);}
    const novo = {revision:atual.revision+1,savedAt:new Date().toISOString(),snapshot:snapshot,recentOps:atual.recentOps||[]};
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
    const g=lerGestao_(p[1]),props=PropertiesService.getScriptProperties(),manifesto=chaves13Manifesto_(p[0]),pre=lerPreCadastros_(p[0]);
    const chaves=manifesto||chaves13Ler_(p[0]),marca=atual.revision+':'+g.revision+':'+chaves.revision+':'+pre.revision+(manifesto?':seg2':'');
    const anterior=props.getProperty(sigepPropAmbiente_('SIGEP_BACKUP_INCREMENTAL_FILE'));
    if(props.getProperty(sigepPropAmbiente_('SIGEP_BACKUP_INCREMENTAL_REV'))===marca&&anterior&&arquivo_(p[3],anterior)&&(!manifesto||chaves13BackupDiarioPresente_(p[3],anterior,chaves.revision))){console.log('Backup diário: nenhuma alteração nova.');return;}
    const nome = 'backup-'+dia+'-r'+atual.revision+(g.revision?'-g'+g.revision:'')+'-k'+chaves.revision+'-p'+pre.revision+(manifesto?'-seg2':'')+'.json';
    let dados;
    if(manifesto){
      const completo=chaves13Ler_(p[0]);
      const ref=chaves13BackupDiarioGravar_(p[3],nome,completo,sigepEpoch_(atual.snapshot));
      dados={...atual,gestao:g,chaves:ref,preCadastro:pre};
    }else dados={...atual,gestao:g,chaves,preCadastro:pre};
    gravarImutavel_(p[3],nome,Utilities.newBlob(JSON.stringify(dados),'application/json',nome));
    props.setProperty(sigepPropAmbiente_('SIGEP_BACKUP_INCREMENTAL_REV'),marca);props.setProperty(sigepPropAmbiente_('SIGEP_BACKUP_INCREMENTAL_FILE'),nome);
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
  if(SIGEP_AMBIENTE==='producao')throw Error('Teste de gravação permitido somente na homologação.');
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
  const props=PropertiesService.getScriptProperties(),id=props.getProperty(SIGEP_RAIZ_PROP);
  if(!id)throw Error('Configure '+SIGEP_RAIZ_PROP+'.');
  if(SIGEP_AMBIENTE==='producao'&&id===props.getProperty('SIGEP_TEST_FOLDER_ID'))throw Error('Produção não pode usar a raiz de homologação.');
  const p = DriveApp.getFolderById(id);
  if (p.getName() !== NOME_RAIZ) throw new Error('A pasta deve chamar-se exatamente '+NOME_RAIZ+'.');
  if(SIGEP_AMBIENTE==='producao'&&p.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('A raiz institucional precisa ser privada.');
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
    if((body.ambiente||'homologacao')!==SIGEP_AMBIENTE)throw Error('Ambiente diferente. Recarregue o SIGEP; o rascunho anterior permanece preservado.');
    const a=body.args;
    if(!Array.isArray(a))throw new Error('Argumentos inválidos.');
    let result;
    switch(body.method){
      case 'listarRecentes': if(a.length!==0)throw new Error('Argumentos inválidos.');result=listarRecentes_();break;
      case 'listarMeses': if(a.length!==0)throw new Error('Argumentos inválidos.');result=listarMeses_();break;
      case 'buscarHistorico': if(a.length!==3)throw new Error('Argumentos inválidos.');result=buscarHistorico_(...a);break;
      case 'listarLixeira': if(a.length!==1)throw new Error('Argumentos inválidos.');result=listarLixeira_(...a);break;
      case 'gerirHistorico': if(a.length!==8)throw new Error('Argumentos inválidos.');result=gerirHistorico_(...a);break;
      case 'lerHistorico': if(a.length!==2)throw new Error('Argumentos inválidos.');result=lerHistorico_(...a);break;
      case 'catalogoHistorico': if(a.length!==1)throw Error('Argumentos inválidos.');result=catalogoHistorico_(...a);break;
      case 'listarPreCadastros': if(a.length!==1)throw Error('Argumentos inválidos.');result=listarPreCadastros_(...a);break;
      case 'buscarPreCadastro': if(a.length!==1)throw Error('Argumentos inválidos.');result=buscarPreCadastro_(...a);break;
      case 'salvarPreCadastro': if(a.length!==1)throw Error('Argumentos inválidos.');result=salvarPreCadastro_(...a);break;
      case 'chaves13PreFrota': if(a.length!==0)throw Error('Argumentos inválidos.');result=chaves13PreFrota_();break;
      case 'chaves13Consultar': if(a.length!==0)throw Error('Argumentos inválidos.');result=chaves13Consultar_();break;
      case 'chaves13Historico': if(a.length!==1)throw Error('Argumentos inválidos.');result=chaves13Historico_(a[0]);break;
      case 'chaves13Operar': if(a.length!==1)throw Error('Argumentos inválidos.');result=chaves13Operar_(a[0]);break;
      case 'cartilha13': if(a.length!==0)throw Error('Argumentos inválidos.');result=cartilha13_();break;
      case 'pdf13': if(a.length!==2)throw Error('Argumentos inválidos.');result=pdf13_(...a);break;
      case 'envioStatus13': if(a.length!==2)throw Error('Argumentos inválidos.');result=envioStatus13_(...a);break;
      case 'anexarAssinado13': if(a.length!==4)throw Error('Argumentos inválidos.');result=anexarAssinado13_(...a);break;
      case 'simularEnvio13': if(a.length!==2)throw Error('Argumentos inválidos.');result=simularEnvio13_(...a);break;
      case 'encaminharP313': if(a.length!==6)throw Error('Argumentos inválidos.');result=encaminharP313_(...a);break;
      case 'baixarAssinado13': if(a.length!==2)throw Error('Argumentos inválidos.');result=baixarAssinado13_(...a);break;
      case 'sugerirNumero13': if(a.length!==2)throw Error('Argumentos inválidos.');result=sugerirNumero13_(...a);break;
      case 'lerNuvem': if(a.length!==0)throw new Error('Argumentos inválidos.');result=lerNuvem_();break;
      case 'mesclarNuvem': if(a.length!==3)throw new Error('Argumentos inválidos.');result=mesclarNuvem_(...a);break;
      case 'salvarNuvem': if(a.length!==2)throw new Error('Argumentos inválidos.');result=salvarNuvem_(...a);break;
      case 'encerrarNuvem': if(a.length!==5&&a.length!==6)throw new Error('Argumentos inválidos.');result=encerrarNuvem_(...a);break;
      default:throw new Error('Operação não permitida.');
    }
    return resposta_({ok:true,mode:'piloto',ambiente:SIGEP_AMBIENTE,result});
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
  // Datas, horas e tipo de turno são um conjunto dependente: não combinar
  // o início de uma edição com o término calculado em outra.
  const camposPeriodo=['ini','hi','fim','hf','turno','periodoManual13','periodoPrevisto13'];
  const grupo=x=>Object.fromEntries(camposPeriodo.map(k=>[k,x.state[k]]));
  const pb=grupo(base),pl=grupo(local),pr=grupo(remote);
  if(!sigepEqual_(pb,pl)&&!sigepEqual_(pb,pr)&&!sigepEqual_(pl,pr)){
    for(const k of camposPeriodo){
      if(!sigepEqual_(local.state[k],remote.state[k])&&!conflicts.includes('state.'+k))conflicts.push('state.'+k);
      if(local.state[k]===undefined)delete snapshot.state[k];else snapshot.state[k]=sigepCopy_(local.state[k]);
    }
  }
  // Se o ano escolhido mudou em relação à origem do número, não herdar
  // silenciosamente a numeração de outro exercício.
  const ano=x=>String(x.state.ini||'').slice(0,4);
  if(ano(snapshot)!==ano(local)&&!sigepEqual_(snapshot.state.num,remote.state.num))snapshot.state.num=remote.state.num||'';
  if(ano(snapshot)!==ano(remote)&&sigepEqual_(snapshot.state.num,remote.state.num)&&!sigepEqual_(ano(local),ano(remote)))snapshot.state.num=local.state.num||'';
  // A primeira assunção confirmada não pode ser substituída por uma aba que ainda não a conhecia.
  if(!base.state.assumidoEm&&remote.state.assumidoEm&&local.state.assumidoEm!==remote.state.assumidoEm){
    for(const k of ['assumidoEm','ini','hi','fim','hf','turno','num','periodoManual13','periodoPrevisto13','resp','respGrad','respMat','anterior','anteriorGrad','anteriorMat']){
      if(!sigepEqual_(local.state[k],base.state[k])&&!sigepEqual_(local.state[k],remote.state[k])&&!conflicts.includes('state.'+k))conflicts.push('state.'+k);
      if(remote.state[k]===undefined)delete snapshot.state[k];else snapshot.state[k]=sigepCopy_(remote.state[k]);
    }
  }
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
function sigepDigest_(obj){
  const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Utilities.newBlob(canonical(obj),'application/json').getBytes()));
}
function mesclarNuvem_(base,local,revisaoBase){
  verificarConta_(false);
  validarSnapshot_(base);validarSnapshot_(local);
  if(base.archiveVersion!==2||local.archiveVersion!==2||base.history.length>1||local.history.length>1||!Number.isSafeInteger(revisaoBase)||revisaoBase<0)throw Error('Versão de sincronização inválida.');
  const opid=local._sigepOp;
  if(typeof opid!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(opid))throw Error('Operação de sincronização sem identificação.');
  const b=sigepNormalize_(base),l=sigepNormalize_(local);delete l._sigepOp;
  const digest=sigepDigest_([revisaoBase,sigepContent_(b),sigepContent_(l)]);
  return exclusivo_(()=>{
    const p=pastas_(),atual=lerEstado_(p[0]);garantirMensal_(p,atual);
    if(revisaoBase>atual.revision)throw Error('Revisão de origem inválida.');
    const ops=Array.isArray(atual.recentOps)?atual.recentOps:[],seen=ops.find(x=>x.id===opid);
    if(seen){if(seen.digest!==digest)throw Error('Identificador de sincronização reutilizado.');return {...atual,snapshot:sigepNormalize_(atual.snapshot),alreadyApplied:true};}
    const recentOps=[...ops,{id:opid,digest}].slice(-1024);
    if(!atual.snapshot&&(revisaoBase!==0||b.history.length))throw Error('O estado anterior não foi localizado. Preserve a cópia local.');
    const remoto=atual.snapshot?sigepNormalize_(atual.snapshot):b;
    if(revisaoBase===atual.revision&&!sigepEqual_(sigepContent_(b),sigepContent_(remoto)))throw Error('Base de sincronização divergente.');
    const m=sigepMerge_(b,l,remoto);
    if(m.epochConflict){guardarConflitoSIGEP_(p,atual,local,['turno']);return {...atual,epochConflict:true};}
    if(m.conflicts.length)guardarConflitoSIGEP_(p,atual,local,m.conflicts);
    if(atual.snapshot&&sigepEqual_(sigepContent_(m.snapshot),sigepContent_(remoto))){const same={...atual,recentOps};json_(p[0],ESTADO_ARQ,same);return {...same,snapshot:remoto,conflicts:m.conflicts.length};}
    const savedAt=new Date().toISOString();
    const novo={revision:atual.revision+1,savedAt,snapshot:{...m.snapshot,savedAt,archiveVersion:2,version:1},recentOps};
    validarSnapshot_(novo.snapshot);
    json_(p[0],ESTADO_ARQ,novo);
    return {...novo,conflicts:m.conflicts.length};
  });
}


// Gestão reversível: os arquivos originais e o índice mensal original não são apagados.
function lerGestao_(raiz){
  const f=arquivo_(raiz,'gestao.json');
  if(!f)return {version:1,revision:0,items:[]};
  const g=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(g.version!==1||!Number.isSafeInteger(g.revision)||g.revision<0||!Array.isArray(g.items)||
     new Set(g.items.map(x=>x.id)).size!==g.items.length||g.items.some(x=>!x||!['ativo','cancelado','reaberto'].includes(x.status)||!Number.isSafeInteger(x.version)||x.version<1||!x.summary))
    throw Error('Índice de gestão do histórico inválido. Preserve os arquivos.');
  return g;
}
function itemGestao_(g,id){return g.items.find(x=>x.id===id)||null}
function linhaAtiva_(row,g,month){
  const item=itemGestao_(g,row.id);
  if(!item)return row;
  if(item.month!==month)throw Error('Mês de origem divergente.');
  return item.status==='ativo'?{...item.summary,archiveMonth:month,gestaoVersion:item.version}:null;
}
function linhasAtivas_(rows,g,month){return rows.map(row=>linhaAtiva_(row,g,month)).filter(Boolean)}
function pastaGestao_(raiz,nome,criar){
  const root=criar?pasta_(raiz,'Gestao do historico'):pastaExistente_(raiz,'Gestao do historico');
  return root?(criar?pasta_(root,nome):pastaExistente_(root,nome)):null;
}
function versaoHistorica_(raiz,original,g,month){
  const item=itemGestao_(g,original.id);
  if(!item||!item.currentFile)return original;
  if(item.month!==month)throw Error('Mês de origem divergente.');
  const folder=pastaGestao_(raiz,'Retificacoes',false),f=folder&&arquivo_(folder,item.currentFile);
  if(!f)throw Error('Versão retificada ausente. Original preservado no Drive.');
  const entry=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(entry.id!==original.id||!entry.state)throw Error('Versão retificada inválida.');
  return entry;
}
function concluirGestaoPendente_(p,item){
  const g=lerGestao_(p[1]),ant=itemGestao_(g,item.id);
  if(ant&&ant.version>=item.version)return;
  if((ant?.version||0)!==item.version-1)throw Error('Revisão da gestão divergente.');
  invalidarCacheHistorico_();
  json_(p[1],'gestao.json',{version:1,revision:g.revision+1,items:[...g.items.filter(x=>x.id!==item.id),item]});
  reconstruirRecentes_(p[1]);
}
function listarLixeira_(offset){
  verificarConta_(false);
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Página inválida.');
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    const g=lerGestao_(p[1]),rows=g.items.filter(x=>x.status==='cancelado').sort((a,b)=>b.at.localeCompare(a.at))
      .map(x=>({...x.summary,archiveMonth:x.month,gestaoVersion:x.version,cancelledAt:x.at,actor:x.actor,reason:x.reason}));
    return {rows:rows.slice(offset,offset+25),total:rows.length,offset};
  });
}
function turnoLivreParaReabrir_(snapshot){
  if(!snapshot)return true;
  if(snapshot.drafts?.Pessoas||snapshot.drafts?.Documentos)return false;
  const state=snapshot.state;
  if(state.people.length||state.docs.length||state.rot.some(r=>r.status||r.obs||r.repasse))return false;
  // Não substituir pendências já recebidas pelo próximo turno.
  if(state.repassesRecebidos?.length)return false;
  return Object.keys(state).filter(k=>!['people','docs','rot','repassesRecebidos'].includes(k)).every(k=>state[k]===''||state[k]===null||state[k]===undefined||state[k]===false);
}
function gerirHistorico_(month,id,action,expected,actor,reason,opid,payload){
  verificarConta_(false);mesValido_(month);
  if(!/^[a-zA-Z0-9-]{8,80}$/.test(id||'')||!/^[a-zA-Z0-9-]{8,80}$/.test(opid||'')||
     !['cancelar','restaurar','retificar','reabrir'].includes(action)||!Number.isSafeInteger(expected)||expected<0||
     typeof actor!=='string'||!actor.trim()||actor.length>200||typeof reason!=='string'||!reason.trim()||reason.length>2000)
    throw Error('Informe identificação, justificativa e operação válidas.');
  actor=actor.trim();reason=reason.trim();
  return exclusivo_(()=>{
    const p=pastas_(),atual=lerEstado_(p[0]);garantirMensal_(p,atual);
    const mes=pastaMes_(p[1],month,false);
    if(!mes||!lerIndice_(mes).some(x=>x.id===id))throw Error('Serviço não localizado.');
    const f=arquivo_(mes,id+'.json');
    if(!f)throw Error('Arquivo original ausente.');
    const original=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
    if(original.id!==id||mesRegistro_(original)!==month)throw Error('Registro original divergente.');
    const g=lerGestao_(p[1]),ant=itemGestao_(g,id),version=ant?.version||0,status=ant?.status||'ativo';
    if(ant?.lastOp===opid)return {ok:true,status:ant.status,version:ant.version,revision:atual.revision};
    if(version!==expected)throw Error('O histórico foi atualizado por outra sessão. Consulte novamente.');
    if((action==='restaurar'&&status!=='cancelado')||(action!=='restaurar'&&status!=='ativo'))throw Error('Operação incompatível com a situação do serviço.');
    if(action==='reabrir'&&!turnoLivreParaReabrir_(atual.snapshot))throw Error('Há um serviço ou pendências em andamento. Não é possível reabrir sem preservar o turno atual.');
    const current=versaoHistorica_(p[1],original,g,month),audit=pastaGestao_(p[1],'Auditoria',true),eventName=opid+'.json';
    const prior=arquivo_(audit,eventName);
    const at=prior?JSON.parse(prior.getBlob().getDataAsString('UTF-8')).at:new Date().toISOString();
    let item={id,month,status:action==='cancelar'?'cancelado':action==='reabrir'?'reaberto':'ativo',version:version+1,summary:resumoHistorico_(current),currentFile:ant?.currentFile||null,lastOp:opid,actor,reason,at};
    if(action==='retificar'){
      if(!payload||!payload.state||typeof payload.wordBase64!=='string'||payload.wordBase64.length>14000000||!/^[^\\/\u0000-\u001f]{1,180}\.docx$/i.test(payload.wordName||''))
        throw Error('Documento retificado inválido.');
      validarSnapshot_({version:1,state:payload.state,history:[]});
      const bytes=Utilities.base64Decode(payload.wordBase64);
      if(bytes.length<4||bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw Error('Word retificado inválido.');
      const entry={...current,state:payload.state,retifiedAt:at,retifiedBy:actor,retificationReason:reason};
      mesRegistro_(entry);
      const dest=pastaGestao_(p[1],'Retificacoes',true),name=opid+'.json';
      gravarImutavel_(dest,name,Utilities.newBlob(JSON.stringify(entry),'application/json',name));
      gravarImutavel_(dest,payload.wordName.slice(0,-5)+' - retificacao - '+opid+'.docx',Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
      item={...item,currentFile:name,summary:resumoHistorico_(entry)};
    }
    if(action==='cancelar'){
      const lixeira=pastaGestao_(p[1],'Lixeira',true);
      gravarImutavel_(lixeira,opid+'.json',Utilities.newBlob(JSON.stringify({item,entry:current}),'application/json',opid+'.json'));
    }
    const evento={id,month,action,version:version+1,previousVersion:version,actor,reason,at,item};
    gravarImutavel_(audit,eventName,Utilities.newBlob(JSON.stringify(evento),'application/json',eventName));
    const backupGestao=pasta_(p[3],'Gestao');
    gravarImutavel_(backupGestao,'evento-'+eventName,Utilities.newBlob(JSON.stringify(evento),'application/json'));
    if(action==='retificar'){
      const versao=pastaGestao_(p[1],'Retificacoes',false),jsonFile=arquivo_(versao,item.currentFile),wordName=payload.wordName.slice(0,-5)+' - retificacao - '+opid+'.docx';
      gravarImutavel_(backupGestao,item.currentFile,jsonFile.getBlob());
      gravarImutavel_(backupGestao,wordName,arquivo_(versao,wordName).getBlob());
    }
    if(action==='reabrir'){
      const backup=pastaGestao_(p[1],'Auditoria',true);
      gravarImutavel_(backup,opid+'-estado-anterior.json',Utilities.newBlob(JSON.stringify(atual),'application/json'));
      const snapshot=sigepNormalize_({version:1,archiveVersion:2,serviceId:opid,state:current.state,drafts:{Pessoas:null,Documentos:null},tab:'Serviço',savedAt:at,history:atual.snapshot?.history||[],reopenedFrom:{month,id}});
      const novo={revision:atual.revision+1,savedAt:at,snapshot,pendingHistory:item,recentOps:atual.recentOps||[]};
      validarSnapshot_(snapshot);
      json_(p[0],ESTADO_ARQ,novo);
      concluirGestaoPendente_(p,item);
      return {ok:true,status:item.status,version:item.version,revision:novo.revision,snapshot};
    }
    concluirGestaoPendente_(p,item);
    return {ok:true,status:item.status,version:item.version,revision:atual.revision};
  });
}


// Rotinas silenciosas. Somente pastas de backup do ambiente de demonstração.
const SIGEP_FUSO_BACKUP='America/Campo_Grande';
function ativarBackupsSIGEP12(){
  verificarConta_(true);
  const existing=ScriptApp.getProjectTriggers();
  const names=['backupDiarioSIGEP_','backupMensalSIGEP_','limpezaSIGEP_','backupDiarioSIGEP'];
  for(const t of existing)if(names.includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('backupDiarioSIGEP_').timeBased().everyDays(1).atHour(3).inTimezone(SIGEP_FUSO_BACKUP).create();
  // Acorda às 04h para iniciar no dia 1 ou retomar um backup mensal grande.
  ScriptApp.newTrigger('backupMensalSIGEP_').timeBased().everyDays(1).atHour(4).inTimezone(SIGEP_FUSO_BACKUP).create();
  ScriptApp.newTrigger('limpezaSIGEP_').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(5).inTimezone(SIGEP_FUSO_BACKUP).create();
  console.log('Gatilhos SIGEP configurados: diário 03h, mensal 04h, domingo 05h.');
}
function backupMensalSIGEP_(){
  verificarConta_(false);
  const props=PropertiesService.getScriptProperties(),now=new Date(),day=Utilities.formatDate(now,SIGEP_FUSO_BACKUP,'yyyy-MM-dd');
  const pendingKey=sigepPropAmbiente_('SIGEP_BACKUP_MENSAL_PENDENTE'),leaseKey=sigepPropAmbiente_('SIGEP_BACKUP_MENSAL_LEASE');
  let month=props.getProperty(pendingKey);
  if(!month&&day.slice(8)!=='01')return;
  if(!month)month=day.slice(0,7);
  mesValido_(month);
  const lease=Utilities.getUuid();
  const acquired=exclusivo_(()=>{
    const old=JSON.parse(props.getProperty(leaseKey)||'null');
    if(old&&old.until>Date.now())return false;
    props.setProperty(leaseKey,JSON.stringify({id:lease,until:Date.now()+10*60*1000}));return true;
  });
  if(!acquired)return;
  try{
    const p=pastas_(),mensais=pasta_(p[3],'Mensais'),destino=pasta_(mensais,month);
    const manifestFile=arquivo_(destino,'manifesto.json');
    let job=manifestFile?JSON.parse(manifestFile.getBlob().getDataAsString('UTF-8')):null;
    if(job?.complete){props.deleteProperty(pendingKey);return;}
    if(!job){
      // Trava apenas a captura do estado e da gestão; as cópias grandes ocorrem fora da trava.
      job=exclusivo_(()=>{
        const atual=lerEstado_(p[0]);garantirMensal_(p,atual);
        const estado=pasta_(destino,PASTAS_SIGEP[0]),hist=pasta_(destino,PASTAS_SIGEP[1]),word=pasta_(destino,PASTAS_SIGEP[2]);
        const startedAt=new Date().toISOString();
        json_(estado,ESTADO_ARQ,atual);
        const pre=arquivo_(p[0],SIGEP_PRE_ARQ);if(pre)json_(estado,SIGEP_PRE_ARQ,lerPreCadastros_(p[0]));
        const chavesBackup=chaves13Ler_(p[0]);
        if(chaves13Manifesto_(p[0]))chaves13CopiarBackup_(estado,chavesBackup,atual.snapshot?sigepEpoch_(atual.snapshot):'primeiro');
        else json_(estado,'chaves-v13.json',chavesBackup);
        json_(hist,'gestao.json',lerGestao_(p[1]));
        const recent=arquivo_(p[1],'recentes.json');if(recent)json_(hist,'recentes.json',JSON.parse(recent.getBlob().getDataAsString('UTF-8')));
        const data={version:1,month,startedAt,complete:false,copied:0,derivedSkipped:0,
          queue:[{src:p[1].getId(),dst:hist.getId(),token:null},{src:p[2].getId(),dst:word.getId(),token:null}]};
        json_(destino,'manifesto.json',data);return data;
      });
    }
    props.setProperty(pendingKey,month);
    const deadline=Date.now()+4*60*1000;
    let batch=0;
    while(job.queue.length&&Date.now()<deadline&&batch<120){
      const task=job.queue[0],src=DriveApp.getFolderById(task.src),dst=DriveApp.getFolderById(task.dst);
      let files;
      try{files=task.token?DriveApp.continueFileIterator(task.token):src.getFiles();}
      catch(_){files=src.getFiles();}
      while(files.hasNext()&&Date.now()<deadline&&batch<120){
        const file=files.next(),name=file.getName();batch++;
        if(file.getDateCreated().getTime()>new Date(job.startedAt).getTime())continue;
        if(arquivo_(dst,name))continue;
        // Índices mensais são derivados; se mudaram após a captura, os JSON originais
        // e a gestão capturada continuam suficientes para reconstrução.
        if(name==='indice.json'&&file.getLastUpdated().getTime()>new Date(job.startedAt).getTime()){job.derivedSkipped++;continue;}
        if(['gestao.json','recentes.json'].includes(name))continue;
        file.makeCopy(name,dst);job.copied++;
      }
      if(files.hasNext()){task.token=files.getContinuationToken();json_(destino,'manifesto.json',job);break;}
      const folders=src.getFolders();
      while(folders.hasNext()){
        const folder=folders.next(),child=pasta_(dst,folder.getName());
        job.queue.push({src:folder.getId(),dst:child.getId(),token:null});
      }
      job.queue.shift();
      json_(destino,'manifesto.json',job);
    }
    if(!job.queue.length){
      job.complete=true;job.finishedAt=new Date().toISOString();json_(destino,'manifesto.json',job);props.deleteProperty(pendingKey);
      console.log('Backup mensal concluído: '+month+' — '+job.copied+' arquivo(s).');
    }else console.log('Backup mensal parcial: '+month+' — retomada na próxima madrugada.');
  }finally{
    exclusivo_(()=>{const cur=JSON.parse(props.getProperty(leaseKey)||'null');if(cur?.id===lease)props.deleteProperty(leaseKey);});
  }
}
function limpezaSIGEP_(){
  verificarConta_(false);
  const p=pastas_(),backup=p[3],now=Date.now(),day=86400000;
  let removed=0;
  // Considerar as cópias antigas e as atuais, inclusive as segmentadas.
  // A limpeza é autorizada somente se a cópia de referência estiver íntegra.
  removed+=exclusivo_(()=>{
    const snapshots=[],files=backup.getFiles();
    const pattern=/^backup-\d{4}-\d{2}-\d{2}-r\d+(?:-g\d+)?(?:-k\d+-p\d+(?:-seg2)?)?\.json$/;
    while(files.hasNext()){
      const f=files.next();
      if(pattern.test(f.getName()))snapshots.push(f);
    }
    snapshots.sort((a,b)=>b.getLastUpdated().getTime()-a.getLastUpdated().getTime()||b.getName().localeCompare(a.getName()));
    const pointer=PropertiesService.getScriptProperties().getProperty(sigepPropAmbiente_('SIGEP_BACKUP_INCREMENTAL_FILE'));
    const ref=snapshots.find(f=>f.getName()===pointer)||snapshots[0];
    if(!ref)return 0;
    try{
      const data=JSON.parse(ref.getBlob().getDataAsString('UTF-8'));
      if(!data.snapshot||!Number.isSafeInteger(data.revision))return 0;
      validarSnapshot_(data.snapshot);
      if(data.chaves?.formato==='segmentado')chaves13BackupDiarioLer_(backup,ref.getName(),data.chaves);
      else if(data.chaves)chaves13Validar_(data.chaves);
    }catch(_){return 0;}
    let count=0;
    for(const f of snapshots.slice(1)){
      const name=f.getName();
      if(name===ref.getName()||name===pointer||now-f.getLastUpdated().getTime()<=30*day)continue;
      // Cópias segmentadas são movidas à lixeira junto do respectivo marcador;
      // nenhuma pasta órfã, original ou geração ativa é eliminada.
      const dir=name.endsWith('-seg2.json')?chaves13BackupDiarioPasta_(backup,name,false):null;
      f.setTrashed(true);count++;
      if(dir){dir.setTrashed(true);count++;}
    }
    return count;
  });
  for(const [folderName,pattern,days] of [
    ['Conflitos',/^conflito-\d{4}-\d{2}-\d{2}-r\d+-[a-zA-Z0-9-]+-(?:local|remoto)\.json$/,30],
    ['Temporarios',/^tmp-[a-zA-Z0-9._-]+$/,7],
    ['Logs',/^log-[a-zA-Z0-9._-]+$/,30]
  ]){
    const dir=pastaExistente_(backup,folderName);if(!dir)continue;
    const it=dir.getFiles();while(it.hasNext()){const f=it.next();if(pattern.test(f.getName())&&now-f.getLastUpdated().getTime()>days*day){f.setTrashed(true);removed++;}}
  }
  const mensais=pastaExistente_(backup,'Mensais');
  if(mensais){
    const completed=[],it=mensais.getFolders();
    while(it.hasNext()){
      const folder=it.next(),name=folder.getName();if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(name))continue;
      const f=arquivo_(folder,'manifesto.json');if(!f)continue;
      const job=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
      if(job.version===1&&job.month===name&&job.complete===true)completed.push(folder);
    }
    completed.sort((a,b)=>b.getName().localeCompare(a.getName()));
    // Últimas doze cópias completas; nunca apagar um backup incompleto ou os originais.
    for(const folder of completed.slice(12)){folder.setTrashed(true);removed++;}
  }
  console.log('Limpeza SIGEP concluída: '+removed+' cópia(s) obsoleta(s) movida(s) à lixeira do Drive.');
}

// Pré-cadastro isolado de demonstração: nunca reutilizar CPF ou dados operacionais.
const SIGEP_PRE_ARQ='pre-cadastros-ficticios.json';
function preNorm_(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ');}
function preCadastroDemo_(x){
 if(!x||typeof x!=='object')throw Error('Pré-cadastro inválido.');
 const nome=String(x.nome||'').trim().replace(/\s+/g,' '),doc=preNorm_(x.doc),cat=String(x.cat||''),grad=String(x.grad||'').trim();
 if(nome.length<2||nome.length>150||!/\p{L}/u.test(nome)||/[\u0000-\u001f]/.test(nome)||!doc||doc.length>80||/[\u0000-\u001f]/.test(doc))throw Error('Informe nome e documento válidos. Utilize apenas dados fictícios nesta homologação.');
 if(!['V','PS','PM'].includes(cat))throw Error('Categoria inválida.');
 const rank=cat==='PM'?grad:'';
 if(rank&&!/^(Cel|Ten Cel|TC|Maj|Cap|1º Ten|2º Ten|Asp Of|Asp|Cad|Subten|1º Sgt|2º Sgt|3º Sgt|Cb|Sd|Al Sd|Al Cb|Al Sgt|Al Of) PM$/i.test(rank))throw Error('Graduação inválida.');
 const grupo=x.grupo||'pessoas';
 if(!['pessoas','permanencia','chaves'].includes(grupo)||grupo!=='pessoas'&&cat!=='PM')throw Error('Grupo de cadastro inválido.');
 return {nome,doc,cat,grad:rank,...(grupo==='pessoas'?{}:{grupo})};
}
function preCadastroChave13_(r){return JSON.stringify([r.grupo||'pessoas',r.doc]);}
function lerPreCadastros_(p){
  const f=arquivo_(p,SIGEP_PRE_ARQ);
  if(!f)return {version:1,revision:0,rows:[]};
  const x=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  if(x.version!==1||!Array.isArray(x.rows)||x.rows.length>5000)throw Error('Banco de pré-cadastros incompatível. Preserve o arquivo.');
  if(x.revision===undefined)x.revision=0;
  if(!Number.isSafeInteger(x.revision)||x.revision<0)throw Error('Revisão do pré-cadastro inválida.');
  const rows=x.rows.map(preCadastroDemo_);
  if(new Set(rows.map(preCadastroChave13_)).size!==rows.length)throw Error('Documentos duplicados no catálogo. Preserve o arquivo para conferência.');
  return {...x,rows:rows.map((row,i)=>({...x.rows[i],...row}))};
}
function salvarPreCadastro_(x){
  verificarConta_(false);
  const item=preCadastroDemo_(x);
  return exclusivo_(()=>{
    const p=pastas_()[0],b=lerPreCadastros_(p),i=b.rows.findIndex(r=>preCadastroChave13_(r)===preCadastroChave13_(item));
    if(i>=0&&preNorm_(b.rows[i].nome)!==preNorm_(item.nome))throw Error('Documento fictício já cadastrado para outro nome. Confira o identificador.');
    if(i>=0&&sigepEqual_(preCadastroDemo_(b.rows[i]),item))return {saved:true,existing:true};
    if(i<0&&b.rows.length>=5000)throw Error('Limite do banco de demonstração atingido.');
    const row={...item,updatedAt:new Date().toISOString()};
    if(i>=0)b.rows[i]=row;else b.rows.push(row);
    b.revision++;
    json_(p,SIGEP_PRE_ARQ,b);
    return {saved:true,existing:i>=0};
  });
}
function buscarPreCadastro_(query){
  verificarConta_(false);
  const q=preNorm_(query);
  if(q.length<3||q.length>100)throw Error('Informe pelo menos três caracteres do nome fictício ou documento de teste.');
  return exclusivo_(()=>{
    const p=pastas_()[0],rows=lerPreCadastros_(p).rows.map(preCadastroDemo_).filter(r=>!r.grupo&&(preNorm_(r.nome).includes(q)||r.doc.includes(q))).sort((a,b)=>a.nome.localeCompare(b.nome));
    return {rows:rows.slice(0,20),total:rows.length};
  });
}

// Sincroniza a cópia local do catálogo fictício, uma vez por ciclo.
function listarPreCadastros_(revision){
  verificarConta_(false);
  if(!Number.isSafeInteger(revision)||revision< -1)throw Error('Revisão do catálogo inválida.');
  return exclusivo_(()=>{
    const p=pastas_()[0],b=lerPreCadastros_(p);
    if(revision===b.revision)return {version:1,revision:b.revision,unchanged:true};
    return {version:1,revision:b.revision,rows:b.rows.map(preCadastroDemo_)};
  });
}

// Índice leve para o cache local do histórico de demonstração.
// O catálogo contém somente os resumos já consultáveis pela aba Histórico.
function catalogoHistorico_(known){
  verificarConta_(false);
  if(typeof known!=='string'||known.length>220)throw Error('Identificador de catálogo inválido.');
  return exclusivo_(()=>{
    const p=pastas_();garantirMensal_(p,lerEstado_(p[0]));
    const recent=lerRecentes_(p[1]),g=lerGestao_(p[1]);
    const token=p[1].getId()+':'+(PropertiesService.getScriptProperties().getProperty(CACHE_HIST_GEN)||'0')+':'+g.revision;
    if(known===token)return {version:1,token,unchanged:true};
    const rows=[];
    for(const month of recent.months){
      const dir=pastaMes_(p[1],month,false);
      if(dir)for(const row of linhasAtivas_(lerIndiceConsulta_(dir),g,month)){
        rows.push({...row,archiveMonth:month,gestaoVersion:row.gestaoVersion||0});
        if(rows.length>12000)throw Error('Catálogo grande demais para o cache local. A consulta por mês continua disponível no Drive.');
      }
    }
    rows.sort((a,b)=>String(b.closedAt).localeCompare(String(a.closedAt))||b.id.localeCompare(a.id));
    const data={version:1,token,months:recent.months,rows};
    if(JSON.stringify(data).length>4000000)throw Error('Catálogo grande demais para o cache local. A consulta por mês continua disponível no Drive.');
    return data;
  });
}


// SIGEP 13 — núcleo de chaves. Ambiente de homologação: somente dados fictícios.
// As operações de retirada/devolução são confirmadas sob o mesmo lock do serviço.
function chaves13Vazio_(){return {version:1,revision:0,viaturas:[],protocolos:[],auditoria:[]};}
function chaves13Texto_(v,max,required=false){
 const t=String(v??'').trim();if(t.length>max||required&&!t||/[\u0000-\u001f]/.test(t))throw Error('Campo inválido. Confira a identificação.');return t;
}
function chaves13Id_(v){const t=String(v||'');if(!/^[a-zA-Z0-9-]{8,100}$/.test(t))throw Error('Identificador inválido.');return t;}
function chaves13Placa_(v){const t=chaves13Texto_(v,100,true).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();return t.replace(/[\s-]/g,'')||t;}
function chaves13Viatura_(x){
 const vinculo=chaves13Texto_(x.vinculo||'bpm',10,true);
 if(!['bpm','outra'].includes(vinculo))throw Error('Informe a vinculação da viatura.');
 const placa=chaves13Texto_(x.placa,100,true);
 const rodas=x.rodas==null||x.rodas===''?'':String(x.rodas);
 if(!['','2','4'].includes(rodas))throw Error('Selecione 2 ou 4 rodas.');
 return {id:chaves13Id_(x.id),prefixo:chaves13Texto_(x.prefixo,50).toUpperCase(),placa,rodas,modelo:chaves13Texto_(x.modelo,100,true),secao:chaves13Texto_(x.secao,100),vinculo,unidade:vinculo==='bpm'?'5º BPM':chaves13Texto_(x.unidade,120,true),motivo:vinculo==='outra'?chaves13Texto_(x.motivo,200):'',guarda:chaves13Texto_(x.guarda||'Permanência',120),obs:chaves13Texto_(x.obs,1000)};
}
// A relação de frota é mantida separada do cadastro ativo, em arquivo privado do Drive.
function chaves13PreFrotaValidar_(x){
 if(x?.version!==1||!['homologacao','producao'].includes(x.ambiente)||!Array.isArray(x.rows)||!x.rows.length||x.rows.length>500)throw Error('Relação de pré-cadastro inválida.');
 const campos=['quadro','prefixo','placa','identificadorOriginal','modelo','secao','vinculacao','statusFrota','situacaoChave','guarda','proposta','observacoes'];
 const rows=x.rows.map(r=>{
  if(!Number.isSafeInteger(r.numero)||r.numero<1||r.numero>999999)throw Error('Identificador de origem inválido.');
  if(!['QAP','Baixada','Baixar','Não informado'].includes(r.statusFrota))throw Error('Situação da frota inválida.');
  const item={numero:r.numero};
  for(const k of campos)item[k]=chaves13Texto_(r[k],k==='observacoes'?1000:250,k==='identificadorOriginal');
  if(r.pagina!==undefined&&(!Number.isSafeInteger(r.pagina)||r.pagina<1))throw Error('Página de origem inválida.');
  item.pagina=r.pagina||null;
  // A fonte não comprova a localização física de nenhuma chave.
  item.situacaoChave='Não conferida';
  return item;
 });
 if(new Set(rows.map(r=>r.numero)).size!==rows.length)throw Error('Identificadores de origem duplicados.');
 const placas=rows.filter(r=>r.placa).map(r=>chaves13Placa_(r.placa));
 if(new Set(placas).size!==placas.length)throw Error('Placas duplicadas na relação de pré-cadastro.');
 return {version:1,ambiente:x.ambiente,origem:chaves13Texto_(x.origem,200,true),rows};
}
function chaves13PreFrota_(){
 verificarConta_(false);
 if(SIGEP_AMBIENTE==='producao')return {rows:[],configurado:false};
 return exclusivo_(()=>{
  const id=PropertiesService.getScriptProperties().getProperty('SIGEP_FROTA_PRECADASTRO_FILE_ID');
  if(!id)return {rows:[],configurado:false};
  const raiz=raizTeste_(),f=DriveApp.getFileById(id),parents=f.getParents();
  if(!parents.hasNext()||parents.next().getId()!==raiz.getId()||parents.hasNext()||f.isTrashed())throw Error('Relação de frota fora da pasta autorizada.');
  if(f.getSize()>1000000)throw Error('Arquivo de pré-cadastro grande demais.');
  const data=chaves13PreFrotaValidar_(JSON.parse(f.getBlob().getDataAsString('UTF-8')));
  if(data.ambiente!=='homologacao')throw Error('Dados reais não podem ser carregados na homologação.');
  return {...data,configurado:true};
 });
}
function conferirPreCadastroFrotaSIGEP13(){
 verificarConta_(true);
 const data=chaves13PreFrota_();
 const resumo={configurado:data.configurado,total:data.rows.length,semPrefixo:data.rows.filter(r=>!r.prefixo).length,aConferir:data.rows.filter(r=>r.vinculacao==='A confirmar').length};
 console.log(JSON.stringify(resumo));return resumo;
}

/* Carga única da frota institucional: executada somente pelo administrador no editor.
   A aplicação publicada continua usando sua raiz de homologação.
   O arquivo de origem permanece privado, fora do GitHub. */
function chaves13ImportacaoCoximValidar_(data){
 if(data?.version!==1||data.ambiente!=='producao'||!Array.isArray(data.rows)||!data.rows.length||data.rows.length>500)throw Error('Arquivo de frota de produção inválido.');
 const rows=data.rows.map(r=>{
  const placa=chaves13Placa_(r.placa),rodas=String(r.rodas||'');
  if(!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)||!['4','2'].includes(rodas))throw Error('Confira placa e categoria da frota.');
  return {placa,modelo:chaves13Texto_(r.modelo,100,true),rodas};
 });
 if(new Set(rows.map(r=>r.placa)).size!==rows.length)throw Error('Placas duplicadas no arquivo de importação.');
 return rows;
}
function chaves13MesclarFrotaCoxim_(b,rows,ctx){
 chaves13Validar_(b);
 const existentes=new Map();
 for(const v of b.viaturas){const placa=chaves13Placa_(v.placa);if(existentes.has(placa))throw Error('Existem placas duplicadas na base. Confira antes de importar.');existentes.set(placa,v);}
 const anterior=b.auditoria.find(e=>e.opId===ctx.batchId);
 if(anterior)return {changed:false,...anterior.result,jaImportada:true};
 let inseridas=0,preservadas=0,categorias=0;
 for(const r of rows){
  const old=existentes.get(r.placa);
  if(old){preservadas++;if(old.vinculo==='bpm'&&!old.rodas){old.rodas=r.rodas;categorias++;}continue;}
  const v=chaves13Viatura_({id:ctx.newId(),placa:r.placa,modelo:r.modelo,rodas:r.rodas,vinculo:'bpm'});
  const next={...v,ativo:true,condicao:'Não conferida',updatedAt:ctx.now};
  b.viaturas.push(next);existentes.set(r.placa,next);inseridas++;
 }
 const result={inseridas,preservadas,categorias,total:rows.length};
 b.auditoria.push({opId:ctx.batchId,tipo:'importacao-frota',request:JSON.stringify({origem:'arquivo institucional privado',total:rows.length}),em:ctx.now,por:{nome:'Administração SIGEP',matricula:'',graduacao:''},serviceId:ctx.serviceId,result});
 b.revision++;chaves13Validar_(b);
 return {changed:true,...result};
}
function importarFrotaProducaoSIGEP13(){
 verificarConta_(true);
 if(CONTA_SIGEP!=='bpmcoxim@gmail.com')throw Error('Use a conta institucional.');
 return exclusivo_(()=>{
  const props=PropertiesService.getScriptProperties(),id=props.getProperty('SIGEP_FROTA_PRODUCAO_RAIZ_ID');
  if(!id||id===props.getProperty('SIGEP_TEST_FOLDER_ID'))throw Error('Configure a raiz institucional de produção, diferente da homologação.');
  const raiz=DriveApp.getFolderById(id);
  if(raiz.getName()!=='SIGEP – 5º BPM'||raiz.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('A raiz de produção deve ser a pasta institucional privada SIGEP – 5º BPM.');
  const file=arquivo_(raiz,'SIGEP_Coxim_frota_importacao.json');
  if(!file||file.isTrashed()||file.getSize()>1000000||file.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Arquivo privado de importação não localizado ou inválido.');
  const data=JSON.parse(file.getBlob().getDataAsString('UTF-8')),rows=chaves13ImportacaoCoximValidar_(data);
  const dir=pastaExistente_(raiz,PASTAS_SIGEP[0]);
  if(!dir||dir.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Pasta do serviço de produção não localizada ou não privada.');
  const a=lerEstado_(dir),serviceId=a.snapshot?sigepEpoch_(a.snapshot):'primeiro';
  const b=chaves13Ler_(dir),manifesto=chaves13Manifesto_(dir);
  const r=chaves13MesclarFrotaCoxim_(b,rows,{batchId:'frota-coxim-importacao-v1',serviceId,now:new Date().toISOString(),newId:()=>Utilities.getUuid()});
  if(r.changed){PropertiesService.getScriptProperties().deleteProperty(chaves13IndiceKey_(dir));chaves13GravarSegmentado_(dir,b,serviceId,manifesto);}
  console.log(JSON.stringify(r));return r;
 });
}

function chaves13Militar_(x){
 return {nome:chaves13Texto_(x?.nome,120,true),matricula:chaves13Texto_(x?.matricula,40,true),graduacao:chaves13Texto_(x?.graduacao,40,true)};
}
function chaves13Validar_(b){
 if(b?.version!==1||!Number.isSafeInteger(b.revision)||b.revision<0||!['viaturas','protocolos','auditoria'].every(k=>Array.isArray(b[k])))throw Error('Banco de chaves inválido. Preserve o arquivo.');
 if(new Set(b.viaturas.map(v=>v.id)).size!==b.viaturas.length||new Set(b.protocolos.map(p=>p.id)).size!==b.protocolos.length||new Set(b.auditoria.map(e=>e.opId)).size!==b.auditoria.length)throw Error('Banco de chaves com identificadores duplicados.');
 const abertos=b.protocolos.filter(p=>!p.devolucao);
 if(new Set(abertos.map(p=>p.viaturaId)).size!==abertos.length||abertos.some(p=>!b.viaturas.some(v=>v.id===p.viaturaId&&v.ativo)))throw Error('Protocolo de chaves inconsistente.');
 return b;
}
function chaves13Momento_(op,ctx){
 if(op.em==null)return ctx.now;
 const em=String(op.em),n=Date.parse(em),server=Date.parse(ctx.now);
 if(!Number.isFinite(n)||new Date(n).toISOString()!==em||n>server+300000)throw Error('Data ou horário inválido. Confira o relógio do dispositivo.');
 return em;
}
function chaves13Aplicar_(b,op,ctx){
 chaves13Validar_(b);
 const opId=chaves13Id_(op?.opId),tipo=chaves13Texto_(op?.tipo,20,true),request=JSON.stringify(op);
 if(request.length>12000)throw Error('Operação muito extensa.');
 const anterior=b.auditoria.find(e=>e.opId===opId);
 if(anterior){if(anterior.request!==request)throw Error('Identificador reutilizado.');return {changed:false,result:anterior.result};}
 const byId=id=>b.viaturas.find(v=>v.id===id);
 const aberto=id=>b.protocolos.find(p=>p.viaturaId===id&&!p.devolucao);
 const porLocal=op.v14===true&&op.actorLocal?{nome:chaves13Texto_(op.actorLocal.nome,120,true),graduacao:chaves13Texto_(op.actorLocal.graduacao,40)}:null;
 const event={opId,tipo,request,em:ctx.now,por:ctx.actor,serviceId:ctx.serviceId,...(porLocal?{porLocal}:{})};
 let result;
 if(tipo==='cadastrar'||tipo==='editar'){
  const v=chaves13Viatura_(op.viatura),old=byId(v.id);
  // Alterações de cadastro válidas são ordenadas pela confirmação do servidor. Não substituir protocolos nem dados históricos.
  if(tipo==='cadastrar'&&old||tipo==='editar'&&!old)throw Error('Cadastro existente ou não localizado.');
  if(b.viaturas.some(p=>p.id!==v.id&&chaves13Placa_(p.placa)===chaves13Placa_(v.placa)))throw Error('Placa já cadastrada.');
  if(old&&aberto(old.id)&&(chaves13Placa_(old.placa)!==chaves13Placa_(v.placa)||old.unidade!==v.unidade))throw Error('Devolva a chave antes de modificar a identificação da viatura.');
  const next={...old,...v,prefixo:old?.prefixo||v.prefixo,ativo:old?old.ativo:true,condicao:old?.condicao||'Não conferida',updatedAt:ctx.now};
  if(old)event.original=JSON.parse(JSON.stringify(old));
  if(old)b.viaturas[b.viaturas.indexOf(old)]=next;else b.viaturas.push(next);
  result={id:v.id};
 }else if(['inativar','excluir','reativar','conferir'].includes(tipo)){
  const id=chaves13Id_(op.viaturaId),v=byId(id);if(!v)throw Error('Viatura não localizada.');
  if(aberto(id))throw Error('Há retirada pendente; registre a devolução primeiro.');
  if(tipo==='excluir'){if(b.protocolos.some(p=>p.viaturaId===id))throw Error('Há histórico. Utilize inativação.');b.viaturas.splice(b.viaturas.indexOf(v),1);}
  else if(tipo==='conferir'){
   if(!v.ativo)throw Error('Viatura inativa.');
   if(!['Disponível','Com alterações'].includes(op.condicao))throw Error('Condição inválida.');
   v.condicao=op.condicao;v.conferenciaObs=chaves13Texto_(op.obs,1000,op.condicao==='Com alterações');v.conferidaEm=ctx.now;
  }else v.ativo=tipo==='reativar';
  result={id};
 }else if(tipo==='retirar'){
  const id=chaves13Id_(op.viaturaId),v=byId(id);
  const inicial=op.localizacaoInicial===true;
  if(!v?.ativo||aberto(id)||(!inicial&&v.condicao!=='Disponível')||(inicial&&v.condicao==='Disponível'))throw Error('Situação da chave mudou. Atualize a consulta.');
  const simples=Object.prototype.hasOwnProperty.call(op,'nome')||Object.prototype.hasOwnProperty.call(op,'setor');
  if(inicial&&!simples)throw Error('Informe o nome da localização inicial.');
  const militar=simples?{nome:chaves13Texto_(op.nome,120,true),matricula:'',graduacao:''}:chaves13Militar_(op.militar),setor=simples?chaves13Texto_(op.setor,120,op.v14!==true):'',finalidade=simples?'':chaves13Texto_(op.finalidade,300,true),obs=chaves13Texto_(op.obs,1000);
  const protocol={id:opId,numero:opId,viaturaId:id,veiculo:{prefixo:v.prefixo,placa:v.placa,secao:v.secao,unidade:v.unidade,modelo:v.modelo},retirada:{em:chaves13Momento_(op,ctx),confirmadaEm:ctx.now,ordem:b.revision+1,serviceId:ctx.serviceId,por:ctx.actor,...(porLocal?{porLocal}:{}),militar,finalidade,obs,...(simples?{setor,localizacaoInicial:inicial}:{})},devolucao:null};
  b.protocolos.push(protocol);result={id:protocol.id};
 }else if(tipo==='devolver'){
  const id=chaves13Id_(op.protocoloId),p=b.protocolos.find(r=>r.id===id);
  if(!p||p.devolucao)throw Error('Retirada não localizada ou já devolvida.');
  // A devolução exige somente o ID interno da retirada; horário confirmado pelo servidor.
  const em=chaves13Momento_(op,ctx);
  if(Date.parse(em)<Date.parse(p.retirada.em))throw Error('O horário da devolução é anterior ao da retirada. Confira o relógio do dispositivo.');
  p.devolucao={em,confirmadaEm:ctx.now,ordem:b.revision+1,serviceId:ctx.serviceId,por:ctx.actor,...(porLocal?{porLocal}:{}),nome:chaves13Texto_(op.nomeDevolucao,120),condicao:'Disponível',obs:''};
  const v=byId(p.viaturaId);v.condicao='Disponível';result={id};
 }else if(tipo==='retificar'){
  const p=b.protocolos.find(x=>x.id===chaves13Id_(op.protocoloId));if(!p)throw Error('Protocolo não encontrado.');
  const motivo=chaves13Texto_(op.motivo,500,true),alteracoes=op.alteracoes||{};
  const atual=p.retificadaEm||p.devolucao?.confirmadaEm||p.retirada.confirmadaEm||'';
  if(String(op.baseVersao||'')!==atual)throw Error('Protocolo atualizado em outra sessão. Consulte novamente.');
  event.original=JSON.parse(JSON.stringify(p));event.motivo=motivo;
  const next=JSON.parse(JSON.stringify(p));
  if(Object.prototype.hasOwnProperty.call(alteracoes,'nome'))next.retirada.militar={...next.retirada.militar,nome:chaves13Texto_(alteracoes.nome,120,true)};
  if(Object.prototype.hasOwnProperty.call(alteracoes,'setor'))next.retirada.setor=chaves13Texto_(alteracoes.setor,120);
  if(Object.prototype.hasOwnProperty.call(alteracoes,'obs'))next.retirada.obs=chaves13Texto_(alteracoes.obs,1000);
  if(Object.prototype.hasOwnProperty.call(alteracoes,'nomeDevolucao')){if(!next.devolucao)throw Error('Devolução ainda não registrada.');next.devolucao.nome=chaves13Texto_(alteracoes.nomeDevolucao,120,true);}
  next.retificadaEm=ctx.now;b.protocolos[b.protocolos.indexOf(p)]=next;result={id:p.id};
 }else throw Error('Operação de chaves inválida.');
 event.result=result;b.auditoria.push(event);b.revision++;
 chaves13Validar_(b);return {changed:true,result};
}
function chaves13Resumo_(b,serviceId){
 const pendentes=b.protocolos.filter(p=>!p.devolucao),ids=new Set(pendentes.map(p=>p.viaturaId));
 return {retiradas:b.protocolos.filter(p=>p.retirada.serviceId===serviceId),devolucoes:b.protocolos.filter(p=>p.devolucao?.serviceId===serviceId),pendentes,disponiveis:b.viaturas.filter(v=>v.ativo&&v.condicao==='Disponível'&&!ids.has(v.id)).length,alteracoes:b.viaturas.filter(v=>v.ativo&&v.condicao!=='Disponível'&&!ids.has(v.id)).map(v=>({prefixo:v.prefixo,placa:v.placa,condicao:v.condicao,obs:v.conferenciaObs||''}))};
}
// Armazenamento segmentado. O manifesto é o único ponto de publicação.
// Blocos novos são escritos primeiro, sem substituir os anteriores.
// O arquivo legado permanece intacto; jamais retornar ao legado se o manifesto for inválido.
const CHAVES13_MANIFESTO='chaves-v13-manifesto.json';
const CHAVES13_BLOCO_MAX=500000;
function chaves13Manifesto_(p){
 const f=arquivo_(p,CHAVES13_MANIFESTO);if(!f)return null;
 const m=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
 if(m?.version!==2||!Number.isSafeInteger(m.revision)||m.revision<0||!Array.isArray(m.viaturas)||!Array.isArray(m.blocos)||!m.painel||m.painel.revision!==m.revision)throw Error('Manifesto de chaves inválido. Preserve os arquivos.');
 const keys=new Set();
 for(const b of m.blocos){
  if(!['protocolos','auditoria'].includes(b.tipo)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes)||!Array.isArray(b.files)||b.files.some(n=>!/^r\d+-[a-zA-Z0-9-]+-\d+\.json$/.test(n)))throw Error('Blocos de chaves inválidos.');
  if(new Set(b.files).size!==b.files.length||!b.files.length)throw Error('Arquivos de bloco inválidos.');
  if(b.integridade!==undefined&&(!Array.isArray(b.integridade)||b.integridade.length!==b.files.length||b.integridade.some(x=>!Number.isSafeInteger(x?.quantidade)||x.quantidade<1||typeof x.sha256!=='string'||!x.sha256)))throw Error('Integridade do bloco inválida.');
  const k=b.tipo+':'+b.mes;if(keys.has(k))throw Error('Blocos duplicados.');keys.add(k);
 }
 return m;
}
function chaves13PastaBloco_(p,tipo,mes,criar){
 const raiz=criar?pasta_(p,'Chaves - armazenamento mensal v13'):pastaExistente_(p,'Chaves - armazenamento mensal v13');
 if(!raiz)return null;
 const grupo=criar?pasta_(raiz,tipo):pastaExistente_(raiz,tipo);
 return grupo?pastaMes_(grupo,mes,criar):null;
}
function chaves13Grupos_(b){
 const groups=new Map();
 for(const tipo of ['protocolos','auditoria']){
  b[tipo].forEach((row,pos)=>{
   const mes=chaves13Mes_(tipo==='protocolos'?row.retirada.em:row.em),k=tipo+':'+mes;
   mesValido_(mes);if(!groups.has(k))groups.set(k,{tipo,mes,rows:[]});
   groups.get(k).rows.push({pos,row});
  });
 }
 return groups;
}
function chaves13Partir_(rows){
 const out=[];let bloco=[],size=2;
 for(const row of rows){
  const n=JSON.stringify(row).length+1;
  if(n+2>CHAVES13_BLOCO_MAX)throw Error('Registro de chave grande demais.');
  if(size+n>CHAVES13_BLOCO_MAX){out.push(bloco);bloco=[];size=2;}
  bloco.push(row);size+=n;
 }
 if(bloco.length)out.push(bloco);
 return out;
}
function chaves13Painel_(b,serviceId){
 return {schemaChaves:14,revision:b.revision,viaturas:b.viaturas,protocolos:b.protocolos.slice(-20),movimentos:chaves13Movimentos_(b).slice(0,20),abertos:b.protocolos.filter(p=>!p.devolucao),sugestoes:chaves13Sugestoes_(b),resumo:chaves13Resumo_(b,serviceId),serviceId};
}
function chaves13GravarSegmentado_(p,b,serviceId,anterior=null,afetados=null){
 chaves13Validar_(b);
 const groups=chaves13Grupos_(b),blocos=[],geracao=Utilities.getUuid();
 const antigos=new Map((anterior?.blocos||[]).map(x=>[x.tipo+':'+x.mes,x]));
 for(const [k,g] of groups){
  if(afetados&&!afetados.has(k)&&antigos.get(k)?.integridade){blocos.push(antigos.get(k));continue;}
  const dir=chaves13PastaBloco_(p,g.tipo,g.mes,true),files=[],integridade=[];
  chaves13Partir_(g.rows).forEach((rows,i)=>{
   const nome='r'+b.revision+'-'+geracao+'-'+i+'.json';
   const sha256=sigepDigest_(rows);
   json_(dir,nome,rows);
   const saved=arquivo_(dir,nome);
   if(!saved||sigepDigest_(JSON.parse(saved.getBlob().getDataAsString('UTF-8')))!==sha256)throw Error('Gravação do bloco não confirmada.');
   files.push(nome);integridade.push({quantidade:rows.length,sha256});
  });
  blocos.push({tipo:g.tipo,mes:g.mes,files,integridade});
 }
 const painel=chaves13Painel_(b,serviceId);
 // Evitar repetir o cadastro no manifesto; o painel o recupera em tempo de leitura.
 delete painel.viaturas;
 const m={version:2,revision:b.revision,viaturas:b.viaturas,blocos,painel,totais:{protocolos:b.protocolos.length,auditoria:b.auditoria.length}};
 // Somente esta última gravação torna os blocos novos visíveis.
 json_(p,CHAVES13_MANIFESTO,m);return m;
}
function chaves13Ler_(p){
 const m=chaves13Manifesto_(p);
 if(!m){const f=arquivo_(p,'chaves-v13.json');return f?chaves13Validar_(JSON.parse(f.getBlob().getDataAsString('UTF-8'))):chaves13Vazio_();}
 const b={version:1,revision:m.revision,viaturas:m.viaturas,protocolos:[],auditoria:[]};
 for(const g of m.blocos){
  const dir=chaves13PastaBloco_(p,g.tipo,g.mes,false);
  if(!dir)throw Error('Pasta de chaves ausente. Preserve o manifesto.');
  for(const [i,nome] of g.files.entries()){
   const f=arquivo_(dir,nome);if(!f)throw Error('Bloco de chaves ausente. Preserve o manifesto.');
   const rows=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
   if(!Array.isArray(rows)||rows.some(x=>!Number.isSafeInteger(x?.pos)||x.pos<0||!x.row))throw Error('Bloco de chaves inválido.');
   const esperado=g.integridade?.[i];
   if(esperado&&(rows.length!==esperado.quantidade||sigepDigest_(rows)!==esperado.sha256))throw Error('Bloco de chaves alterado ou incompleto. Preserve os arquivos.');
   b[g.tipo].push(...rows);
  }
 }
 for(const tipo of ['protocolos','auditoria']){
  b[tipo].sort((a,z)=>a.pos-z.pos);
  if(b[tipo].some((x,i)=>x.pos!==i)||(m.totais!==undefined&&m.totais[tipo]!==b[tipo].length))throw Error('Sequência de chaves incompleta.');
  b[tipo]=b[tipo].map(x=>x.row);
 }
 return chaves13Validar_(b);
}
function chaves13MesesAfetados_(b,op,r){
 const event=b.auditoria[b.auditoria.length-1],affected=new Set(['auditoria:'+chaves13Mes_(event.em)]);
 if(['retirar','devolver','retificar'].includes(op.tipo)){
  const item=b.protocolos.find(p=>p.id===r.id);
  if(!item)throw Error('Movimentação ausente.');
  affected.add('protocolos:'+chaves13Mes_(item.retirada.em));
 }
 return affected;
}
function chaves13CopiarBackup_(destino,b,serviceId){
 // Formato segmentado também na cópia mensal; sem referência aos blocos da origem.
 return chaves13GravarSegmentado_(destino,b,serviceId);
}
// Backups diários independentes: o marcador principal só é gravado depois da validação.
const CHAVES13_DIARIOS='Diários - chaves segmentadas';
function chaves13BackupDiarioNome_(nome){
 if(!/^backup-\d{4}-\d{2}-\d{2}-r\d+(?:-g\d+)?-k\d+-p\d+-seg2\.json$/.test(nome))throw Error('Identificador de backup diário inválido.');
 return nome.slice(0,-5);
}
function chaves13BackupDiarioPasta_(backup,nome,criar){
 const n=chaves13BackupDiarioNome_(nome),raiz=criar?pasta_(backup,CHAVES13_DIARIOS):pastaExistente_(backup,CHAVES13_DIARIOS);
 return raiz?(criar?pasta_(raiz,n):pastaExistente_(raiz,n)):null;
}
function chaves13BackupRef_(b,nome){
 return {version:2,formato:'segmentado',revision:b.revision,pasta:chaves13BackupDiarioNome_(nome),viaturas:b.viaturas.length,protocolos:b.protocolos.length,auditoria:b.auditoria.length};
}
function chaves13BackupDiarioLer_(backup,nome,ref){
 const dir=chaves13BackupDiarioPasta_(backup,nome,false);
 if(!dir||!chaves13Manifesto_(dir))throw Error('Backup segmentado incompleto.');
 const b=chaves13Ler_(dir),esperado=chaves13BackupRef_(b,nome);
 if(!ref||Object.keys(esperado).some(k=>ref[k]!==esperado[k]))throw Error('Backup segmentado divergente.');
 return b;
}
function chaves13BackupDiarioPresente_(backup,nome,revision){
 try{
  const f=arquivo_(backup,nome);if(!f)return false;
  const ref=JSON.parse(f.getBlob().getDataAsString('UTF-8')).chaves;
  if(ref?.revision!==revision)return false;
  // Confirmar os blocos e as contagens, não apenas a existência do manifesto.
  const b=chaves13BackupDiarioLer_(backup,nome,ref);
  return b.revision===revision;
 }catch(_){return false;}
}
function chaves13BackupDiarioGravar_(backup,nome,b,serviceId){
 const dir=chaves13BackupDiarioPasta_(backup,nome,true),ref=chaves13BackupRef_(b,nome);
 let existente=null;
 try{existente=chaves13BackupDiarioLer_(backup,nome,ref);}catch(_){}
 if(!existente||JSON.stringify(existente)!==JSON.stringify(b)){
  chaves13CopiarBackup_(dir,b,serviceId);
 }
 const copia=chaves13BackupDiarioLer_(backup,nome,ref);
 if(JSON.stringify(copia)!==JSON.stringify(b))throw Error('A conferência do backup de chaves falhou.');
 return ref;
}
function conferirBackupChavesSIGEP13(nome){
 verificarConta_(true);
 return exclusivo_(()=>{
  if(!/^backup-\d{4}-\d{2}-\d{2}-r\d+(?:-g\d+)?(?:-k\d+-p\d+)?(?:-seg2)?\.json$/.test(String(nome||'')))throw Error('Informe o nome exato do backup diário.');
  const backup=pastas_()[3],f=arquivo_(backup,nome);
  if(!f)throw Error('Backup diário não localizado.');
  const ref=JSON.parse(f.getBlob().getDataAsString('UTF-8')).chaves;
  if(!ref)throw Error('Este backup não contém controle de chaves.');
  const b=ref.formato==='segmentado'?chaves13BackupDiarioLer_(backup,nome,ref):chaves13Validar_(ref);
  const dir=ref.formato==='segmentado'?chaves13BackupDiarioPasta_(backup,nome,false):null;
  const manifesto=dir?chaves13Manifesto_(dir):null;
  const resultado={nome,revision:b.revision,viaturas:b.viaturas.length,movimentacoes:b.protocolos.length,retiradas:b.protocolos.filter(p=>!p.devolucao).length,auditoria:b.auditoria.length,conferido:true,integridadePorBloco:Boolean(manifesto?.totais&&manifesto.blocos.every(g=>g.integridade))};
  console.log(JSON.stringify(resultado));return resultado;
 });
}
function chaves13Ordem_(a,b){return String(b.confirmadaEm||b.em).localeCompare(String(a.confirmadaEm||a.em))||(Number(b.ordem||0)-Number(a.ordem||0))||String(b.em).localeCompare(String(a.em))||b.id.localeCompare(a.id);}
function chaves13Linhas_(p){
 const r=p.retirada,d=p.devolucao,base={protocolo:p.numero||p.id,protocoloId:p.id,versao:p.retificadaEm||d?.confirmadaEm||r.confirmadaEm||'',veiculo:p.veiculo,militar:r.militar,retiradaEm:r.em,devolucaoEm:d?.em||'',nomeDevolucao:d?.nome||'',setor:r.setor||'',obs:r.obs||'',responsavelRetirada:r.porLocal||r.por||null,responsavelDevolucao:d?.porLocal||d?.por||null,localizacaoInicial:!!r.localizacaoInicial,situacao:d?'Devolvida':'Retirada',retificadaEm:p.retificadaEm||''};
 const rows=[{...base,id:p.id+':r',tipo:'Retirada',em:r.em,confirmadaEm:r.confirmadaEm||r.em,ordem:r.ordem||0}];
 if(d)rows.push({...base,id:p.id+':d',tipo:'Devolução',em:d.em,confirmadaEm:d.confirmadaEm||d.em,ordem:d.ordem||0});
 return rows;
}
function chaves13Sugestoes_(b){
 const nomes=new Map(),setores=new Map();
 const put=(map,value)=>{const v=String(value||'').trim();if(v)map.set(chaves13BuscaNorm_(v),v);};
 for(const p of b.protocolos){put(nomes,p.retirada.militar?.nome);put(nomes,p.devolucao?.nome);put(setores,p.retirada.setor);}
 return {nomes:[...nomes.values()].slice(-2000),setores:[...setores.values()].slice(-1000)};
}
function chaves13Movimentos_(b){return b.protocolos.flatMap(chaves13Linhas_).sort(chaves13Ordem_);}
function chaves13Mes_(em){return Utilities.formatDate(new Date(em),'America/Campo_Grande','yyyy-MM');}
// Índice derivado mensal; a fonte oficial é o manifesto segmentado ou o legado antes da migração.
// Invalida antes de gravar a fonte e publica somente após concluir o índice.
function chaves13IndiceKey_(p){return 'SIGEP_CHAVES_INDICE_V2_'+p.getId();}
function chaves13IndiceMeta_(p){
 const raw=PropertiesService.getScriptProperties().getProperty(chaves13IndiceKey_(p));
 if(!raw)return null;
 const m=JSON.parse(raw);
 if(m.version!==1||!Number.isSafeInteger(m.revision)||m.revision<0||!Array.isArray(m.meses)||m.meses.some(x=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(x))||new Set(m.meses).size!==m.meses.length)throw Error('Índice de chaves inválido.');
 return m;
}
function chaves13IndicePasta_(p){return pasta_(p,'Índice mensal de chaves v14');}
function chaves13IndiceLerMes_(p,mes){
 mesValido_(mes);
 const f=arquivo_(p,mes+'.json');
 if(!f)throw Error('Mês do índice de chaves ausente.');
 const rows=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
 if(!Array.isArray(rows)||rows.some(x=>!x?.id||!x.em||!x.veiculo||!x.militar))throw Error('Mês do índice de chaves inválido.');
 return rows;
}
function chaves13IndicePublicar_(p,b,meses){
 const m={version:1,revision:b.revision,meses:[...new Set(meses)].sort().reverse()};
 PropertiesService.getScriptProperties().setProperty(chaves13IndiceKey_(p),JSON.stringify(m));
 return m;
}
function chaves13IndiceReconstruir_(p,b){
 PropertiesService.getScriptProperties().deleteProperty(chaves13IndiceKey_(p));
 const dir=chaves13IndicePasta_(p),groups=new Map();
 for(const row of chaves13Movimentos_(b)){
  const mes=chaves13Mes_(row.confirmadaEm||row.em);
  if(!groups.has(mes))groups.set(mes,[]);
  groups.get(mes).push(row);
 }
 for(const [mes,rows] of groups)json_(dir,mes+'.json',rows);
 return chaves13IndicePublicar_(p,b,[...groups.keys()]);
}
function chaves13IndiceAtualizar_(p,b,meta,op,result){
 if(!meta||meta.revision!==b.revision-1)return chaves13IndiceReconstruir_(p,b);
 const meses=meta.meses.slice();
 if(['retirar','devolver','retificar'].includes(op.tipo)){
  const reg=b.protocolos.find(x=>x.id===result.id);if(!reg)throw Error('Movimentação ausente no índice.');
  const groups=new Map(),dir=chaves13IndicePasta_(p);
  for(const row of chaves13Linhas_(reg)){
   const mes=chaves13Mes_(row.confirmadaEm||row.em);
   if(!groups.has(mes))groups.set(mes,meses.includes(mes)?chaves13IndiceLerMes_(dir,mes):[]);
   groups.set(mes,[...groups.get(mes).filter(x=>x.id!==row.id),row]);meses.push(mes);
  }
  for(const [mes,rows] of groups)json_(dir,mes+'.json',rows.sort(chaves13Ordem_));
 }
 return chaves13IndicePublicar_(p,b,meses);
}
function* chaves13IndiceLinhas_(p,meta,ano='',mes=''){
 if(!meta.meses.length)return;
 const dir=chaves13IndicePasta_(p);
 for(const m of meta.meses){
  if(ano&&m.slice(0,4)!==ano||mes&&m.slice(5,7)!==mes)continue;
  yield* chaves13IndiceLerMes_(dir,m);
 }
}
function chaves13BuscaNorm_(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();}
function chaves13Pagina_(b,f,lerLinhas=null){
 if(!f||typeof f!=='object'||Array.isArray(f))throw Error('Filtro inválido.');
 const q=chaves13BuscaNorm_(chaves13Texto_(f.q,120)),ano=chaves13Texto_(f.ano,4),mes=chaves13Texto_(f.mes,2),tipo=chaves13Texto_(f.tipo,10);
 if(ano&&!/^\d{4}$/.test(ano)||mes&&!/^(0[1-9]|1[0-2])$/.test(mes)||tipo&&!['Retirada','Devolução'].includes(tipo))throw Error('Filtro inválido.');
 const situacao=chaves13Texto_(f.situacao,12),inicio=chaves13Texto_(f.inicio,10),fim=chaves13Texto_(f.fim,10);
 if(situacao&&!['Retirada','Devolvida'].includes(situacao)||inicio&&!/^\d{4}-\d{2}-\d{2}$/.test(inicio)||fim&&!/^\d{4}-\d{2}-\d{2}$/.test(fim)||inicio&&fim&&inicio>fim)throw Error('Período ou situação inválidos.');
 const cursor=f.cursor;
 if(cursor&&(typeof cursor!=='object'||!Number.isSafeInteger(cursor.offset)||cursor.offset<0||cursor.offset%50!==0||!Number.isSafeInteger(cursor.revision)))throw Error('Página inválida.');
 if(cursor&&cursor.revision!==b.revision)return {revision:b.revision,rows:[],next:null,changed:true};
 const offset=cursor?.offset||0,rows=[],tokens=q.split(/\s+/).filter(Boolean);
 let count=0;
 for(const m of lerLinhas?lerLinhas('',''):chaves13Movimentos_(b)){
  if(tipo&&m.tipo!==tipo||situacao&&m.situacao!==situacao)continue;
  if(ano||mes||inicio||fim){const d=Utilities.formatDate(new Date(m.em),'America/Campo_Grande','yyyy-MM-dd');if(ano&&d.slice(0,4)!==ano||mes&&d.slice(5,7)!==mes||inicio&&d<inicio||fim&&d>fim)continue;}
  const hay=chaves13BuscaNorm_([m.protocolo,m.id,m.veiculo.prefixo,m.veiculo.placa,m.veiculo.modelo,m.veiculo.secao,m.veiculo.unidade,m.militar?.nome,m.nomeDevolucao,m.setor,m.obs].join(' ')),compact=hay.replace(/[^A-Z0-9]/g,'');
  if(!tokens.every(t=>hay.includes(t)||Boolean(t.replace(/[^A-Z0-9]/g,''))&&compact.includes(t.replace(/[^A-Z0-9]/g,''))))continue;
  if(count++<offset)continue;
  rows.push(m);if(rows.length===51)break;
 }
 const next=rows.length>50?{revision:b.revision,offset:offset+50}:null;
 return {revision:b.revision,rows:rows.slice(0,50),next,changed:false};
}
function chaves13Historico_(f){
 verificarConta_(false);
 return exclusivo_(()=>{
  const p=pastas_()[0];let meta;
  try{
   meta=chaves13IndiceMeta_(p);
   if(!meta)meta=chaves13IndiceReconstruir_(p,chaves13Ler_(p));
   return chaves13Pagina_(meta,f,(ano,mes)=>chaves13IndiceLinhas_(p,meta,ano,mes));
  }catch(e){
   // A fonte oficial é usada se houver falha de índice.
   return chaves13Pagina_(chaves13Ler_(p),f);
  }
 });
}
function chaves13Consultar_(){
 verificarConta_(false);
 return exclusivo_(()=>{const p=pastas_(),a=lerEstado_(p[0]),id=a.snapshot?sigepEpoch_(a.snapshot):'primeiro',manifesto=chaves13Manifesto_(p[0]);
 // A consulta normal não precisa ler os blocos históricos quando o turno coincide.
 if(manifesto?.painel?.serviceId===id&&manifesto.painel.schemaChaves===14)return {...manifesto.painel,viaturas:manifesto.viaturas};
 const b=chaves13Ler_(p[0]);let movimentos=[];
 try{
  const meta=chaves13IndiceMeta_(p[0]);
  if(!meta||meta.revision!==b.revision)throw Error('Índice ainda não confirmado.');
  for(const row of chaves13IndiceLinhas_(p[0],meta)){movimentos.push(row);if(movimentos.length===20)break;}
 }catch(_){movimentos=chaves13Movimentos_(b).slice(0,20);}
 return {...chaves13Painel_(b,id),movimentos};});
}
function chaves13IndiceAtualizarLote14_(p,b,meta,revisionInicial,ids){
 if(!meta||meta.revision!==revisionInicial)return chaves13IndiceReconstruir_(p,b);
 const meses=meta.meses.slice(),groups=new Map(),dir=chaves13IndicePasta_(p);
 for(const reg of b.protocolos.filter(r=>ids.has(r.id)))for(const row of chaves13Linhas_(reg)){
  const mes=chaves13Mes_(row.confirmadaEm||row.em);
  if(!groups.has(mes))groups.set(mes,meses.includes(mes)?chaves13IndiceLerMes_(dir,mes):[]);
  const group=groups.get(mes);const index=group.findIndex(x=>x.id===row.id);
  if(index>=0)group[index]=row;else group.push(row);meses.push(mes);
 }
 for(const [mes,rows] of groups)json_(dir,mes+'.json',rows.sort(chaves13Ordem_));
 return chaves13IndicePublicar_(p,b,meses);
}
function chaves13Operar_(input){
 verificarConta_(false);
 const lote=Array.isArray(input),ops=lote?input:[input];
 if(!ops.length||ops.length>30||ops.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('Lote inválido.');
 return exclusivo_(()=>{
  const p=pastas_(),anterior=chaves13Manifesto_(p[0]),b=chaves13Ler_(p[0]),a=lerEstado_(p[0]),revisionInicial=b.revision;
  const serviceId=a.snapshot?sigepEpoch_(a.snapshot):'primeiro',resultados=[],afetados=new Set(),ids=new Set();
  let erro='';
  for(const op of ops){
   try{
    const confirmado=b.auditoria.find(e=>e.opId===op.opId);
    if(confirmado){if(confirmado.request!==JSON.stringify(op))throw Error('Identificador reutilizado.');resultados.push({...confirmado.result,opId:op.opId,saved:true,alreadyApplied:true});continue;}
    if(!a.snapshot||serviceId!==op.serviceId)throw Error('Operação de turno anterior não confirmada. Preserve o registro para conferência.');
    const st=a.snapshot.state,actor=chaves13Militar_({nome:st.resp,matricula:st.respMat,graduacao:st.respGrad}),now=new Date();
    const r=chaves13Aplicar_(b,op,{actor,serviceId,now:now.toISOString(),year:Utilities.formatDate(now,'America/Campo_Grande','yyyy')});
    if(r.changed){for(const k of chaves13MesesAfetados_(b,op,r.result))afetados.add(k);if(['retirar','devolver','retificar'].includes(op.tipo))ids.add(r.result.id);}
    resultados.push({...r.result,opId:op.opId,saved:true});
   }catch(e){erro=String(e.message||e);break;}
  }
  if(b.revision!==revisionInicial){
   chaves13Validar_(b);let meta=null;try{meta=chaves13IndiceMeta_(p[0]);}catch(_){}
   PropertiesService.getScriptProperties().deleteProperty(chaves13IndiceKey_(p[0]));
   chaves13GravarSegmentado_(p[0],b,serviceId,anterior,anterior?afetados:null);
   try{chaves13IndiceAtualizarLote14_(p[0],b,meta,revisionInicial,ids);}catch(e){console.log('Índice de chaves será reconstruído: '+e.message);}
  }
  if(lote)return {resultados,erro,revision:b.revision,painel:chaves13Painel_(b,serviceId)};
  if(erro)throw Error(erro);
  return {...resultados[0],revision:b.revision};
 });
}

// Apoio e fluxo de assinatura da versão 13. Homologação: nenhum e-mail real é enviado.
function pdfBytes13_(blob,limite=8*1024*1024){
 const bytes=blob.getBytes();
 if(bytes.length<8||bytes.length>limite||String.fromCharCode(...bytes.slice(0,5).map(b=>(b+256)%256))!=='%PDF-')throw Error('Arquivo PDF inválido ou acima do limite permitido.');
 return bytes;
}
function pdfResposta13_(blob,name,limite=8*1024*1024){const bytes=pdfBytes13_(blob,limite);return {nome:name,base64:Utilities.base64Encode(bytes),size:bytes.length};}
function cartilha13_(){
 verificarConta_(false);
 const id=PropertiesService.getScriptProperties().getProperty('SIGEP_CARTILHA_FILE_ID');
 if(!id)throw Error('Cartilha do COPOM ainda não disponibilizada pelo administrador.');
 const raiz=raizTeste_(),f=DriveApp.getFileById(id),parents=f.getParents();
 if(!parents.hasNext()||parents.next().getId()!==raiz.getId()||parents.hasNext()||f.isTrashed()||f.getMimeType()!=='application/pdf')throw Error('A Cartilha deve ser um PDF dentro da raiz autorizada.');
 return pdfResposta13_(f.getBlob(),'Cartilha do COPOM.pdf');
}
function parteArquivada13_(p,month,id){
 mesValido_(month);chaves13Id_(id);
 const folder=pastaMes_(p[1],month,false);
 if(!folder||!lerIndice_(folder).some(r=>r.id===id))throw Error('Parte Diária não localizada.');
 const f=arquivo_(folder,id+'.json');if(!f)throw Error('Original não localizado.');
 const original=JSON.parse(f.getBlob().getDataAsString('UTF-8'));
 if(original.id!==id||mesRegistro_(original)!==month)throw Error('Registro inconsistente.');
 const gestao=itemGestao_(lerGestao_(p[1]),id);
 if(gestao&&(gestao.status!=='ativo'||gestao.currentFile))throw Error('Parte cancelada, reaberta ou retificada. O fluxo de assinatura desta versão requer tratamento administrativo.');
 return {folder,entry:original};
}
function nomePdf13_(entry){
 const a=entry.state,num=String(a.num||'').trim().replace(/\s*[/_-]\s*\d{4}$/,'').replace(/[^0-9]/g,'').slice(0,12);
 const turno=String(a.turno)==='24'?'24 horas':['1','2'].includes(String(a.turno))?String(a.turno)+'º turno':'Turno';
 const data=d=>String(d||'').slice(0,10).split('-').reverse().join('-');
 return 'Parte Diária Permanência '+num+'-'+String(a.ini||'').slice(0,4)+' - '+turno+' - Serviço de '+data(a.ini)+' a '+data(a.fim)+'.pdf';
}
function pdf13_(month,id){
 verificarConta_(false);
 return exclusivo_(()=>{
  const p=pastas_(),a=parteArquivada13_(p,month,id),name=nomePdf13_(a.entry),saved=arquivo_(a.folder,id+'-original.pdf');
  if(saved){
   const blob=saved.getBlob();pdfBytes13_(blob);
   // Se a primeira geração foi interrompida após gravar o original, completar o backup.
   gravarImutavel_(pastaMes_(pasta_(p[3],'Historico PDF'),month,true),id+'-original.pdf',blob);
   return pdfResposta13_(blob,name);
  }
  const words=pastaMes_(p[2],month,false);if(!words)throw Error('Word arquivado não localizado.');
  const it=words.getFiles();let word=null;
  while(it.hasNext()){const f=it.next();if(f.getName().endsWith(' - '+id+'.docx')){if(word)throw Error('Word duplicado.');word=f;}}
  if(!word)throw Error('Word arquivado não localizado.');
  if(typeof Drive==='undefined'||!Drive.Files)throw Error('Ative o serviço avançado do Drive para gerar PDF automaticamente.');
  const temp=Drive.Files.create({name:'SIGEP conversao '+id,mimeType:'application/vnd.google-apps.document',parents:[a.folder.getId()]},word.getBlob(),{fields:'id'});
  let blob;
  try{blob=DriveApp.getFileById(temp.id).getAs('application/pdf');pdfBytes13_(blob);}
  finally{DriveApp.getFileById(temp.id).setTrashed(true);}
  gravarImutavel_(a.folder,id+'-original.pdf',blob);
  const backup=pastaMes_(pasta_(p[3],'Historico PDF'),month,true);
  gravarImutavel_(backup,id+'-original.pdf',blob);
  return pdfResposta13_(blob,name);
 });
}
function envioResumo13_(a){
 const s=a.state,num=String(s.num||'').replace(/\s*[/_-]\s*\d{4}$/,'')+'/'+String(s.ini||'').slice(0,4);
 const id=[s.respGrad,s.resp,s.respMat].filter(Boolean).join(' '),k=s.chavesResumo||{};
 const rot=s.rot||[],people=s.people||[],docs=s.docs||[],repasses=(s.repassesRecebidos||[]).filter(p=>!p.resolvida);
 const atividades=['Atendimento 190 e despacho de ocorrências às VTRs','Planilha de operações vigentes','Planilha de atendimento 190','Planilha diária de área (CPA-6)','Documento de ocorrência de vulto/e-mail CPA-6'];
 const limpa=v=>String(v??'').trim()||'Não informado';
 const identificar=(grad,nome,mat)=>limpa([grad,nome].map(v=>String(v??'').trim()).filter(Boolean).join(' '))+(String(mat??'').trim()?' — Matrícula: '+String(mat).trim():'');
 const labels={C:'Cumprida',P:'Pendente',NA:'Não aplicável'};
 const ingressos=people.filter(x=>!x.herdado),recebidos=docs.filter(x=>!x.herdado);
 const turno=String(s.turno)==='24'?'24 horas':['1','2'].includes(String(s.turno))?String(s.turno)+'º turno':'Turno não informado';
 const dataBR=v=>{const d=String(v||'');return /^\d{4}-\d{2}-\d{2}$/.test(d)?d.split('-').reverse().join('/'):limpa(d);};
 const assunto='SIGEP – Encaminhamento da Parte Diária nº '+num+' – '+dataBR(s.ini)+' – '+turno;
 const corpo=[
 'Chefe da P3,','','Encaminho, para conhecimento e providências pertinentes, a Parte Diária do serviço de Permanência do 5º Batalhão de Polícia Militar, devidamente assinada, conforme o procedimento do SIGEP.','','IDENTIFICAÇÃO DO SERVIÇO',
 'Parte Diária nº: '+num,'Período: '+dataBR(s.ini)+' '+s.hi+' a '+dataBR(s.fim)+' '+s.hf,'Turno: '+turno,'Permanência responsável: '+id,
 '','ROTINA DO SERVIÇO','Atividades cumpridas: '+rot.filter(x=>x.status==='C').length+' de '+rot.length,
 ...rot.map((r,i)=>(i+1)+'. '+(atividades[i]||'Atividade')+' — '+(labels[r.status]||limpa(r.status))+(r.obs?.trim()?' | '+r.obs.trim():'')+(r.status==='P'&&r.repasse?.rotina?' | Providência: '+r.repasse.rotina:'')),
 '','PESSOAS E DOCUMENTOS','Pessoas que ingressaram: '+ingressos.length,
 'Visitantes: '+ingressos.filter(x=>x.cat==='V').length+' | Prestadores: '+ingressos.filter(x=>x.cat==='PS').length+' | Militares: '+ingressos.filter(x=>x.cat==='PM').length,
 'Pessoas ainda na unidade ou sem saída registrada: '+people.filter(x=>!x.saida).length,
 'Saídas registradas neste turno: '+people.filter(x=>x.saida&&!x.saidaHerdada).length,
 'Documentos recebidos: '+recebidos.length,'Documentos entregues: '+docs.filter(x=>x.situacao==='Entregue').length,'Documentos pendentes de entrega: '+docs.filter(x=>x.situacao!=='Entregue').length,
 '','CONTROLE DE CHAVES','Retiradas no turno: '+(k.retiradas?.length||0),'Devoluções no turno: '+(k.devolucoes?.length||0),'Chaves atualmente na Permanência: '+(k.disponiveis??'Não informado'),'Chaves atualmente retiradas: '+(k.pendentes?.length||0),
 '','ALTERAÇÕES E PROVIDÊNCIAS','Material: '+limpa(s.mat),'Pessoal: '+limpa(s.pes),'Outras alterações: '+limpa(s.alt),'Observações: '+limpa(s.observacao),
 'Pendências administrativas: '+limpa(s.pendencias),'Providências para o próximo turno: '+limpa(s.providencia),'Pendências anteriores ainda não resolvidas: '+repasses.length,
 ...repasses.map(p=>'- '+limpa(p.nome)+' | Origem: '+limpa(p.origem)+' | Providência: '+limpa(p.nota)),
 '','PASSAGEM DE SERVIÇO','Assumi o serviço de: '+identificar(s.anteriorGrad,s.anterior,s.anteriorMat),'Permanência responsável pelo turno: '+identificar(s.respGrad,s.resp,s.respMat),'Passei o serviço para: '+identificar(s.proxGrad,s.prox,s.proxMat),'','As demais informações encontram-se detalhadas na Parte Diária anexa.','','Respeitosamente,',[s.respGrad,s.resp].filter(Boolean).join(' '),'Permanência do 5º BPM','','Mensagem gerada automaticamente pelo SIGEP – Sistema Integrado de Gestão da Permanência.'].join('\n');
 return {destinatario:'p3_5bpm@pm.ms.gov.br',remetente:'bpmcoxim@gmail.com',assunto,corpo};
}
function digestPdf13_(blob,limite=8*1024*1024){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,pdfBytes13_(blob,limite)));}
function conferirAnexoEnvio13_(folder,id,status){
 const f=arquivo_(folder,id+'-assinado.pdf');
 if(!f||!status?.sha256)throw Error('Anexe o PDF assinado para encaminhamento.');
 const blob=f.getBlob();
 if(digestPdf13_(blob)!==status.sha256)throw Error('O PDF assinado arquivado diverge do anexo confirmado. Solicite conferência administrativa.');
 const original=arquivo_(folder,id+'-original.pdf');
 if(!original||digestPdf13_(original.getBlob())===status.sha256)throw Error('PDF original ausente ou anexo idêntico ao original sem assinatura.');
 return {blob,sha256:status.sha256,tamanho:blob.getBytes().length};
}
function lerEnvio13_(folder,id){
 const f=arquivo_(folder,id+'-encaminhamento.json'),old=f?JSON.parse(f.getBlob().getDataAsString('UTF-8')):{status:'aguardando_assinatura'};
 const recibo=arquivo_(folder,id+'-envio-p3.json'),intencao=arquivo_(folder,id+'-envio-intencao.json');
 if(recibo){const x=JSON.parse(recibo.getBlob().getDataAsString('UTF-8'));if(x.status!=='enviado'||!x.sha256)throw Error('Recibo de envio inconsistente. Consulte o administrador.');return x;}
 if(intencao){const x=JSON.parse(intencao.getBlob().getDataAsString('UTF-8'));return {...x,status:'envio_incerto',mensagem:'Tentativa de envio registrada. Não reenvie antes da conferência administrativa.'};}
 return old;
}
// Autorizar o escopo de envio sem disparar mensagens.
function autorizarEnvioSIGEP13(){
 verificarConta_(true);
 if(CONTA_SIGEP!=='bpmcoxim@gmail.com')throw Error('Use exclusivamente a conta de Coxim.');
 const quota=MailApp.getRemainingDailyQuota();console.log('Autorização de envio disponível. Cota restante: '+quota);return quota;
}
// Executar uma única vez pelo administrador no editor do Apps Script; não envia e-mail.
function ativarEnvioDefinitivoSIGEP14(){
 verificarConta_(true);
 if(SIGEP_AMBIENTE!=='producao'||CONTA_SIGEP!=='bpmcoxim@gmail.com')throw Error('Ative apenas no projeto institucional de produção.');
 return exclusivo_(()=>{
  const raiz=raizTeste_(),p=pastas_(),props=PropertiesService.getScriptProperties(),root=raiz.getId();
  if(!p[0]||p[0].getSharingAccess()!==DriveApp.Access.PRIVATE||p[1].getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Confira a configuração privada da produção.');
  const quota=MailApp.getRemainingDailyQuota();
  if(quota<1)throw Error('Cota de envio indisponível. Nenhuma ativação foi realizada.');
  const anterior=props.getProperty('SIGEP_ENVIO_REAL_DESDE')||'';
  const manter=props.getProperty('SIGEP_ENVIO_REAL_P3')==='SIM'&&props.getProperty('SIGEP_ENVIO_REAL_RAIZ_ID')===root&&Number.isFinite(Date.parse(anterior));
  const desde=manter?anterior:new Date().toISOString();
  let codigo=props.getProperty('SIGEP_ENVIO_CODIGO')||'';
  if(codigo.length<32||codigo.length>200)codigo=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  props.setProperties({SIGEP_ENVIO_REAL_P3:'SIM',SIGEP_ENVIO_REAL_RAIZ_ID:root,SIGEP_ENVIO_REAL_DESDE:desde,SIGEP_ENVIO_CODIGO:codigo});
  const resumo={modo:'real',destinatario:'p3_5bpm@pm.ms.gov.br',remetente:CONTA_SIGEP,desde,cotaRestante:quota};
  console.log('ENVIO REAL HABILITADO. '+JSON.stringify(resumo)+' Consulte SIGEP_ENVIO_CODIGO nas propriedades do script. Nenhum e-mail foi disparado.');
  return resumo;
 });
}
function modoEnvioP313_(entry){
 const p=PropertiesService.getScriptProperties(),desde=Date.parse(p.getProperty('SIGEP_ENVIO_REAL_DESDE')||''),fechado=Date.parse(entry.closedAt||'');
 // Nunca habilitar o envio por parâmetro vindo do navegador. A ativação é uma decisão administrativa.
 const code=p.getProperty('SIGEP_ENVIO_CODIGO')||'',root=p.getProperty(SIGEP_RAIZ_PROP)||'';
 return SIGEP_AMBIENTE==='producao'&&CONTA_SIGEP==='bpmcoxim@gmail.com'&&p.getProperty('SIGEP_ENVIO_REAL_P3')==='SIM'&&root&&p.getProperty('SIGEP_ENVIO_REAL_RAIZ_ID')===root&&code.length>=32&&code.length<=200&&Number.isFinite(desde)&&Number.isFinite(fechado)&&fechado>=desde?'real':'homologacao';
}
function envioStatus13_(month,id){
 verificarConta_(false);
 return exclusivo_(()=>{
  const p=pastas_(),a=parteArquivada13_(p,month,id),old=lerEnvio13_(a.folder,id),resumo=envioResumo13_(a.entry);
  let anexo=null,erroAnexo='';
  if(['assinatura_declarada_conferida','simulado','enviado','envio_incerto','enviando'].includes(old.status)){
   try{const conf=conferirAnexoEnvio13_(a.folder,id,old);anexo={nome:nomePdf13_(a.entry).replace(/\.pdf$/,' - ASSINADO.pdf'),sha256:conf.sha256,tamanho:conf.tamanho};}catch(e){erroAnexo=e.message;}
  }
  // Após a simulação, exibir a mensagem registrada, não um resumo recalculado por versão posterior.
  const mensagem=['simulado','enviado','envio_incerto','enviando'].includes(old.status)&&typeof old.corpo==='string'&&typeof old.assunto==='string'?{destinatario:old.destino,remetente:old.remetente,assunto:old.assunto,corpo:old.corpo}:resumo;
  const modo=modoEnvioP313_(a.entry),pronto=old.status==='assinatura_declarada_conferida'&&Boolean(anexo);
  return {...old,...mensagem,modo,anexo,erroAnexo,podeSimular:modo==='homologacao'&&pronto,podeEnviar:modo==='real'&&pronto};
 });
}
function anexarAssinado13_(month,id,base64,confirmacao){
 verificarConta_(false);
 if(confirmacao!==true||typeof base64!=='string'||base64.length>11184812)throw Error('Selecione um PDF de até 8 MB para encaminhamento.');
 const blob=Utilities.newBlob(Utilities.base64Decode(base64),'application/pdf');const digest=digestPdf13_(blob);
 return exclusivo_(()=>{
  const p=pastas_(),a=parteArquivada13_(p,month,id),old=lerEnvio13_(a.folder,id);
  if(['simulado','enviado','envio_incerto','enviando'].includes(old.status))throw Error('Encaminhamento já registrado. Não substitua o anexo.');
  const original=arquivo_(a.folder,id+'-original.pdf');if(!original)throw Error('Gere primeiro o PDF original.');
  if(digestPdf13_(original.getBlob())===digest)throw Error('O PDF é idêntico ao original sem assinatura.');
  const name=id+'-assinado.pdf';
  gravarImutavel_(a.folder,name,blob);
  gravarImutavel_(pastaMes_(pasta_(p[3],'Historico PDF'),month,true),name,blob);
  const out={status:'assinatura_declarada_conferida',em:old.sha256===digest&&old.em?old.em:new Date().toISOString(),sha256:digest,verificacao:'Arquivo selecionado pelo operador para encaminhamento; assinatura digital e correspondência ao serviço não validadas pelo SIGEP.'};
  json_(a.folder,id+'-encaminhamento.json',out);return out;
 });
}
function baixarAssinado13_(month,id){
 verificarConta_(false);
 return exclusivo_(()=>{const p=pastas_(),a=parteArquivada13_(p,month,id),f=arquivo_(a.folder,id+'-assinado.pdf');if(!f)throw Error('PDF assinado não anexado.');return pdfResposta13_(f.getBlob(),nomePdf13_(a.entry).replace(/\.pdf$/,' - ASSINADO.pdf'));});
}
function simularEnvio13_(month,id,sha256=null){
 verificarConta_(false);
 return exclusivo_(()=>{
  const p=pastas_(),a=parteArquivada13_(p,month,id),old=lerEnvio13_(a.folder,id);
  if(old.status==='simulado')return old;
  if(modoEnvioP313_(a.entry)!=='homologacao')throw Error('Modo de encaminhamento mudou. Atualize a tela.');
  if(sha256!==null&&old.sha256!==sha256)throw Error('O anexo mudou. Confira novamente.');
  if(old.status!=='assinatura_declarada_conferida')throw Error('Anexe o PDF assinado antes de simular.');
  const conf=conferirAnexoEnvio13_(a.folder,id,old),resumo=envioResumo13_(a.entry);
  // Nenhum e-mail real é enviado na homologação. Registro imutável do conteúdo e anexo.
  const out={...old,status:'simulado',simuladoEm:new Date().toISOString(),destino:resumo.destinatario,remetente:resumo.remetente,assunto:resumo.assunto,corpo:resumo.corpo,anexo:{nome:nomePdf13_(a.entry).replace(/\.pdf$/,' - ASSINADO.pdf'),sha256:conf.sha256,tamanho:conf.tamanho},mensagem:'Simulação registrada. Nenhum e-mail foi enviado.'};
  const nome=id+'-simulacao-p3.json',prev=arquivo_(a.folder,nome);
  // Reutilizar o registro se a tentativa anterior parou antes de atualizar o status.
  const final=prev?JSON.parse(prev.getBlob().getDataAsString('UTF-8')):out;
  if(final.status!=='simulado'||final.anexo?.sha256!==conf.sha256||final.destino!==resumo.destinatario)throw Error('Registro de simulação inconsistente. Solicite conferência administrativa.');
  gravarImutavel_(a.folder,nome,Utilities.newBlob(JSON.stringify(final),'application/json',nome));
  gravarImutavel_(pastaMes_(pasta_(p[3],'Historico PDF'),month,true),nome,Utilities.newBlob(JSON.stringify(final),'application/json',nome));
  json_(a.folder,id+'-encaminhamento.json',final);return final;
 });
}

// Um clique explícito, destinatário fixo, arquivo conferido e trilha persistente antes do envio.
function encaminharP313_(month,id,sha256,modo,codigo,confirmacao){
 verificarConta_(false);
 if(confirmacao!==true||typeof sha256!=='string'||!sha256||!['real','homologacao'].includes(modo))throw Error('Confirme o encaminhamento.');
 if(modo==='homologacao')return simularEnvio13_(month,id,sha256);
 return exclusivo_(()=>{
  const p=pastas_(),a=parteArquivada13_(p,month,id),old=lerEnvio13_(a.folder,id);
  if(modoEnvioP313_(a.entry)!=='real')throw Error('Envio real não autorizado nesta implantação.');
  const esperado=PropertiesService.getScriptProperties().getProperty('SIGEP_ENVIO_CODIGO')||'';
  if(typeof codigo!=='string'||!igual_(codigo,esperado))throw Error('Código de autorização de envio incorreto.');
  if(old.status==='enviado')return old;
  if(['envio_incerto','enviando'].includes(old.status))throw Error('Já existe uma tentativa de envio. Solicite conferência administrativa, sem repetir.');
  if(old.status!=='assinatura_declarada_conferida'||old.sha256!==sha256)throw Error('Anexo não confirmado ou alterado. Confira novamente.');
  const conf=conferirAnexoEnvio13_(a.folder,id,old),resumo=envioResumo13_(a.entry);
  if(resumo.destinatario!=='p3_5bpm@pm.ms.gov.br'||resumo.remetente!=='bpmcoxim@gmail.com')throw Error('Endereço institucional não autorizado.');
  if(MailApp.getRemainingDailyQuota()<1)throw Error('Cota de envio indisponível. Tente novamente após a liberação da cota.');
  const nome=nomePdf13_(a.entry).replace(/\.pdf$/,' - ASSINADO.pdf'),backup=pastaMes_(pasta_(p[3],'Historico PDF'),month,true);
  const out={...old,status:'enviando',tentativaEm:new Date().toISOString(),destino:resumo.destinatario,remetente:resumo.remetente,assunto:resumo.assunto,corpo:resumo.corpo,anexo:{nome,sha256:conf.sha256,tamanho:conf.tamanho},responsavel:[a.entry.state.respGrad,a.entry.state.resp,a.entry.state.respMat].filter(Boolean).join(' '),autoria:'Responsável declarado no serviço; não comprova identidade do operador.'};
  const guardar=(n,x)=>{const b=Utilities.newBlob(JSON.stringify(x),'application/json',n);gravarImutavel_(a.folder,n,b);gravarImutavel_(backup,n,b);};
  // Persistir antes da chamada externa: resposta perdida nunca gera reenvio automático.
  guardar(id+'-envio-intencao.json',out);json_(a.folder,id+'-encaminhamento.json',out);
  try{MailApp.sendEmail({to:resumo.destinatario,subject:resumo.assunto,body:resumo.corpo,attachments:[conf.blob.setName(nome)],name:'Permanência do 5º BPM'});}
  catch(_){throw Error('O resultado do envio não pôde ser confirmado. Consulte o e-mail institucional antes de qualquer nova tentativa.');}
  const recibo={...out,status:'enviado',enviadoEm:new Date().toISOString(),mensagem:'Envio aceito pelo serviço de e-mail. Recebimento pela P3 não confirmado.'};
  guardar(id+'-envio-p3.json',recibo);json_(a.folder,id+'-encaminhamento.json',recibo);return recibo;
 });
}
