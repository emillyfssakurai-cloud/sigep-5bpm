import {readFileSync} from 'node:fs';

function testarArquivoMensal(source){
  const cp=x=>JSON.parse(JSON.stringify(x)),assert=(c,m)=>{if(!c)throw Error(m)},report=[];
  const continuations=new Map();let calendarDay='2026-12-29',tokenNumber=0;
  const iter=a=>{let i=0;return {hasNext:()=>i<a.length,next:()=>a[i++],getContinuationToken:()=>{const token='token-'+(++tokenNumber);continuations.set(token,a.slice(i));return token}}};
  let seq=0,locked=false,failIndex=false;
  const folders=new Map(),triggers=[],cacheMap=new Map();
  let cacheHit=0,cacheFail=false,cacheClock=0,indexReads=0;
  const cache={get:k=>{if(cacheFail)throw Error('Cache indisponível');const e=cacheMap.get(k);if(e&&e.until>cacheClock){cacheHit++;return e.raw}return null},put:(k,raw,ttl)=>{if(cacheFail)throw Error('Cache indisponível');assert(ttl===120,'TTL');cacheMap.set(k,{raw,until:cacheClock+ttl});}};
  function blob(data,mime,name){const bytes=typeof data==='string'?Array.from(data,ch=>ch.charCodeAt(0)):Array.from(data);return {getBytes:()=>bytes.slice(),getDataAsString:()=>bytes.map(n=>String.fromCharCode(n)).join(''),setName:n=>blob(bytes,mime,n),getName:()=>name,mime};}
  function folder(name,parent=null){
    const fs=[],ds=[],id='folder'+(++seq);let trashed=false;
    const o={getName:()=>name,getId:()=>id,getUrl:()=>id,getParents:()=>iter(parent?[parent]:[]),getFoldersByName:n=>iter(ds.filter(x=>!x.isTrashed()&&x.getName()===n)),getFolders:()=>iter(ds.filter(x=>!x.isTrashed())),getFilesByName:n=>iter(fs.filter(x=>!x.isTrashed()&&x.getName()===n)),getFiles:()=>iter(fs.filter(x=>!x.isTrashed())),isTrashed:()=>trashed,setTrashed:v=>{trashed=v},createFolder:n=>{const d=folder(n,o);ds.push(d);return d},createFile:(n,d,m)=>{
      if(failIndex&&n==='indice.json')throw Error('FALHA INJETADA');
      let b=typeof n==='string'?blob(d,m,n):n;const fid='file'+(++seq);let deleted=false,created=new Date(Date.now()-1000),updated=created;
      const f={getName:()=>b.getName(),getId:()=>fid,getBlob:()=>{if(b.getName()==='indice.json')indexReads++;return b},setContent:s=>{if(failIndex&&b.getName()==='indice.json')throw Error('FALHA INJETADA');b=blob(s,b.mime,b.getName());return f},getLastUpdated:()=>updated,getDateCreated:()=>created,setMockDate:v=>{updated=v;created=v},isTrashed:()=>deleted,setTrashed:v=>{deleted=v},makeCopy:(name,dest)=>dest.createFile(b.setName(name))};fs.push(f);return f;
    }};folders.set(id,o);return o;
  }
  const root=folder('TESTE SIGEP 13'),props=new Map([['SIGEP_TEST_FOLDER_ID',root.getId()],['SIGEP_OWNER_EMAIL','teste@example.invalid']]);
  const env={CacheService:{getScriptCache:()=>cache},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},Session:{getEffectiveUser:()=>({getEmail:()=>'teste@example.invalid'}),getActiveUser:()=>({getEmail:()=>'teste@example.invalid'})},DriveApp:{getFolderById:id=>folders.get(id),continueFileIterator:token=>iter(continuations.get(token)||[])},LockService:{getScriptLock:()=>({waitLock:()=>{if(locked)throw Error('lock ocupado');locked=true},releaseLock:()=>{locked=false}})},Utilities:{newBlob:blob,base64Decode:s=>s.split(',').map(Number),base64Encode:x=>JSON.stringify(x),computeDigest:(_a,b)=>b,DigestAlgorithm:{SHA_256:'simulado'},formatDate:(d,z,f)=>f==='yyyy-MM'?d.toISOString().slice(0,7):f==='yyyy'?d.toISOString().slice(0,4):calendarDay,getUuid:()=>String(++seq)},ScriptApp:{getProjectTriggers:()=>triggers.slice(),deleteTrigger:t=>{const i=triggers.indexOf(t);if(i>=0)triggers.splice(i,1)},WeekDay:{SUNDAY:'SUNDAY'},newTrigger:name=>{const item={getHandlerFunction:()=>name};const b={timeBased:()=>b,everyDays:n=>{item.days=n;return b},atHour:h=>{item.hour=h;return b},inTimezone:z=>{item.zone=z;return b},onWeekDay:d=>{item.weekday=d;return b},create:()=>{triggers.push(item);return item}};return b}},console:{log:()=>{}}};
  const api=new Function(...Object.keys(env),source+'\nreturn {chaves13Operar_,chaves13Consultar_,chaves13Historico_,chaves13Ler_,chaves13Resumo_,sigepEpoch_,configurarSIGEP,pastas_,lerEstado_,lerNuvem_,salvarNuvem_,encerrarNuvem_,backupDiarioSIGEP_,arquivo_,json_,migrarHistoricoMensalSIGEP,listarMeses_,buscarHistorico_,lerHistorico_,pastaMes_,listarRecentes_,reconstruirRecentesSIGEP,limparCacheHistoricoSIGEP,consultarCacheHistorico_,mesclarNuvem_,gerirHistorico_,listarLixeira_,lerGestao_,pastaGestao_,backupMensalSIGEP_,limpezaSIGEP_,ativarBackupsSIGEP12,sigepNormalize_,salvarPreCadastro_,buscarPreCadastro_,lerPreCadastros_,listarPreCadastros_,catalogoHistorico_};')(...Object.values(env));
  const encerrar=api.encerrarNuvem_;
  api.encerrarNuvem_=(snapshot,rev,id,nome,word,pdf)=>{
    const n=api.lerEstado_(api.pastas_()[0]);
    const entry=snapshot.history[0],bank=api.chaves13Ler_(api.pastas_()[0]);
    // Preparação equivalente à interface atual, sem substituir as validações do servidor.
    if(entry.state.chavesRevision===undefined){
      entry.state.chavesRevision=bank.revision;
      entry.state.chavesResumo=api.chaves13Resumo_(bank,api.sigepEpoch_(n.snapshot||{}));
    }
    snapshot.serviceId=id;
    return encerrar(snapshot,rev,id,nome,word,pdf);
  };
  api.configurarSIGEP();const p=api.pastas_();
  const state=(date,num,resp='Militar Fictício')=>({ini:date,fim:date,num:String(num),turno:'1',resp,respGrad:'Sd PM',respMat:'000'+num,people:[],docs:[],rot:[],observacao:'FICTÍCIO'});
  const entry=(date,num,resp)=>({id:'teste-id-'+num,closedAt:date+'T21:00:00Z',state:state(date,num,resp)});
  const snap=(s,h,modern=true)=>({version:1,...(modern?{archiveVersion:2}:{}),state:s,history:h,drafts:{Pessoas:null,Documentos:null},tab:'Histórico'});
  const a=entry('2026-11-30',1,'João Fictício'),b=entry('2026-12-01',2,'Maria Fictícia');
  const old={revision:10,savedAt:'2026-12-01T21:00:00Z',snapshot:snap(state('2026-12-02',3),[a,b],false)};
  api.json_(p[0],'estado-atual.json',old);
  api.json_(p[1],a.id+'.json',a);
  const run=(name,fn)=>{fn();report.push('PASSOU: '+name)};
  run('Migração conserva original, arquivos antigos e separa meses',()=>{
    api.migrarHistoricoMensalSIGEP();
    const n=api.lerNuvem_();
    assert(n.schema===2&&n.revision===11&&n.snapshot.history.length===1&&n.snapshot.history[0].id===b.id,'estado não compactado');
    assert(JSON.stringify(JSON.parse(api.arquivo_(p[3],'pre-migracao-r10.json').getBlob().getDataAsString()))===JSON.stringify(old),'backup original divergente');
    assert(api.arquivo_(p[1],a.id+'.json'),'registro legado perdido');
    assert(JSON.stringify(api.listarMeses_())==='["2026-12","2026-11"]','meses incorretos');
    assert(JSON.stringify(api.lerHistorico_('2026-11',a.id))===JSON.stringify(a),'histórico novembro divergente');
    assert(api.arquivo_(api.pastaMes_(p[3].getFoldersByName('Historico').next(),'2026-11',false),a.id+'.json'),'backup histórico ausente');
    api.migrarHistoricoMensalSIGEP();assert(api.lerNuvem_().revision===11,'migração duplicada');
  });
  run('Busca por nome sem acento, número, data e matrícula',()=>{
    for(const q of ['joao','1/2026','30/11/2026','0001','sd pm joao'])assert(api.buscarHistorico_('2026-11',q,0).total===1,'busca '+q);
    assert(api.buscarHistorico_('2026-12','joao',0).total===0,'mês incorreto');
    assert(api.buscarHistorico_('2026-12','maria',0).rows[0].id===b.id,'resultado errado');
  });
  run('Cliente antigo não sobrescreve estado migrado',()=>{
    let failed=false;try{api.salvarNuvem_(old.snapshot,11)}catch(e){failed=true}assert(failed&&api.lerNuvem_().revision===11,'cliente antigo aceito');
  });
  run('32 encerramentos, paginação e arquivo de estado limitado',()=>{
    for(let i=3;i<=34;i++){
      const e=entry('2026-12-'+String((i-3)%28+2).padStart(2,'0'),i);
      const n=api.lerNuvem_();
      const res=api.encerrarNuvem_(snap(state('2026-12-29',i+1),[e]),n.revision,e.id,'TESTE-'+i+'.docx','80,75,3,4,1');
      assert(res.wordId,'Word ausente');
      assert(api.lerNuvem_().snapshot.history.length===1,'histórico acumulando');
    }
    const p1=api.buscarHistorico_('2026-12','',0),p2=api.buscarHistorico_('2026-12','',25);
    assert(p1.total===33&&p1.rows.length===25&&p2.rows.length===8,'paginação incorreta');
    assert(new Set([...p1.rows,...p2.rows].map(r=>r.id)).size===33,'duplicação');
    assert(api.lerHistorico_('2026-11',a.id).id===a.id,'arquivo antigo perdido');
    assert(JSON.stringify(api.lerNuvem_()).length<3000,'estado não compacto');
  });
  run('Repetição de fechamento antigo não cria duplicata',()=>{
    const n=api.lerNuvem_();const oldEntry=api.lerHistorico_('2026-12','teste-id-3');
    const res=api.encerrarNuvem_(snap(state('2026-12-29',4),[oldEntry]),11,oldEntry.id,'TESTE-3.docx','80,75,3,4,1');
    assert(res.alreadyClosed&&api.lerNuvem_().revision===n.revision,'fechamento repetido');
  });
  run('Falha após gravar estado: índice recuperado na próxima leitura',()=>{
    const e=entry('2027-01-01',35),n=api.lerNuvem_();let failed=false;failIndex=true;
    try{api.encerrarNuvem_(snap(state('2027-01-01',36),[e]),n.revision,e.id,'TESTE-35.docx','80,75,3,4,1')}catch(err){failed=/FALHA INJETADA/.test(err.message)}
    finally{failIndex=false;}
    assert(failed,'falha não injetada');
    assert(api.lerNuvem_().revision===n.revision+1,'estado não confirmado');
    assert(api.lerHistorico_('2027-01',e.id).id===e.id,'arquivo não recuperado');
    assert(api.buscarHistorico_('2027-01','',0).total===1,'índice não reparado');
  });
  run('Backup diário não acumula todos os turnos',()=>{
    const n=api.lerNuvem_();api.backupDiarioSIGEP_();
    const f=api.arquivo_(p[3],'backup-2026-12-29-r'+n.revision+'-k0-p0.json');
    assert(JSON.parse(f.getBlob().getDataAsString()).snapshot.history.length===1,'backup não compacto');
  });
  run('Revisão concorrente rejeitada',()=>{
    const n=api.lerNuvem_(),s=cp(n.snapshot);
    api.salvarNuvem_(s,n.revision);let failed=false;
    try{api.salvarNuvem_(s,n.revision)}catch(e){failed=/CONFLITO/.test(e.message)}
    assert(failed,'sobrescrita');
  });
  run('Cache reaproveita índice mensal, sem reler seu arquivo',()=>{
    api.limparCacheHistoricoSIGEP();
    const first=api.buscarHistorico_('2026-11','joao',0);
    const h=cacheHit,reads=indexReads;
    const second=api.buscarHistorico_('2026-11','joao',0);
    assert(JSON.stringify(first)===JSON.stringify(second),'resultado divergente');
    assert(cacheHit>h&&indexReads-reads===1,'cache não evitou releitura do índice consultado'); // 1 leitura para recuperação do último encerramento de janeiro
    api.listarMeses_();const hits=cacheHit;
    api.listarMeses_();assert(cacheHit>hits,'lista de meses não reutilizada');
  });
  run('Novo encerramento invalida lista de meses e índices',()=>{
    const before=api.listarMeses_();assert(!before.includes('2027-02'),'mês preexistente');
    const e=entry('2027-02-01',36),n=api.lerNuvem_();
    api.encerrarNuvem_(snap(state('2027-02-01',37),[e]),n.revision,e.id,'TESTE-36.docx','80,75,3,4,1');
    assert(api.listarMeses_().includes('2027-02'),'lista desatualizada');
    const first=api.buscarHistorico_('2027-02','',0);assert(first.total===1,'índice inicial incorreto');
    const f=entry('2027-02-02',37),fresh=api.lerNuvem_();
    api.encerrarNuvem_(snap(state('2027-02-02',38),[f]),fresh.revision,f.id,'TESTE-37.docx','80,75,3,4,1');
    assert(api.buscarHistorico_('2027-02','',0).total===2,'cache desatualizado após encerramento');
  });
  run('Falha de cache não impede consulta ou novo encerramento',()=>{
    cacheFail=true;
    try{
      assert(api.buscarHistorico_('2026-11','joao',0).total===1,'consulta não recuperada');
      const e=entry('2027-02-03',38),n=api.lerNuvem_();
      api.encerrarNuvem_(snap(state('2027-02-03',39),[e]),n.revision,e.id,'TESTE-38.docx','80,75,3,4,1');
      assert(api.buscarHistorico_('2027-02','',0).total===3,'consulta não recuperada');
    }finally{cacheFail=false}
    assert(api.buscarHistorico_('2027-02','',0).total===3,'cache antigo reutilizado após falha');
  });
  run('Cache expirado ou corrompido consulta o Drive',()=>{
    api.buscarHistorico_('2026-11','',0);
    const h=cacheHit;cacheClock+=121;
    assert(api.buscarHistorico_('2026-11','',0).total===1&&cacheHit===h,'expiração ignorada');
    for(const e of cacheMap.values())if(e.until>cacheClock)e.raw='inválido';
    assert(api.buscarHistorico_('2026-11','joao',0).total===1,'cache inválido não recuperado');
  });
  run('Resumos grandes não são guardados no cache',()=>{
    const size=cacheMap.size;
    const result=api.consultarCacheHistorico_(p[1],'oversize',()=>['x'.repeat(21000)],Array.isArray);
    assert(result[0].length===21000&&cacheMap.size===size,'cache excedeu limite');
  });
  run('Últimos sete: ordem de encerramento, meses diferentes e consulta dos antigos',()=>{
    api.reconstruirRecentesSIGEP();
    const start=api.listarRecentes_();
    assert(start.rows.length===7,'lista diferente de sete');
    assert(start.months.includes('2026-11')&&start.months.includes('2027-01'),'meses anteriores ausentes');
    // O serviço com data inicial antiga, encerrado hoje, entra entre os recentes.
    const n=api.lerNuvem_(),e=entry('2026-10-01',900,'Recente retroativo');
    e.closedAt='2027-03-01T12:00:00Z';
    api.encerrarNuvem_(snap(state('2027-03-01',901),[e]),n.revision,e.id,'TESTE-900.docx','80,75,3,4,1');
    const after=api.listarRecentes_();
    assert(after.rows.length===7&&after.rows[0].id===e.id,'ordem de encerramento incorreta');
    assert(after.months.includes('2026-10'),'mês antigo ausente');
    assert(after.rows.every((x,i)=>i===0||after.rows[i-1].closedAt>=x.closedAt),'ordenação');
    const removed=start.rows[6];assert(!after.rows.some(x=>x.id===removed.id),'oitavo permaneceu na lista');
    assert(api.lerHistorico_(removed.ini.slice(0,7),removed.id).id===removed.id,'registro removido do arquivo');
    assert(api.buscarHistorico_(removed.ini.slice(0,7),removed.num,0).rows.some(x=>x.id===removed.id),'registro antigo não pesquisável');
    assert(JSON.stringify(api.listarRecentes_())===JSON.stringify(after),'leitura repetida duplicou ou mudou registros');
  });
  run('Reconstrução dos sete recentes recupera índice rápido a partir dos arquivos mensais',()=>{
    const before=api.listarRecentes_();
    api.json_(p[1],'recentes.json',{version:1,rows:[],months:[]});
    api.reconstruirRecentesSIGEP();
    assert(JSON.stringify(api.listarRecentes_())===JSON.stringify(before),'reconstrução divergente');
  });
  run('Nome sem mês e recuperação da identidade arquivada',()=>{
    const mes=api.pastaMes_(p[1],'2026-11',false);
    const rows=JSON.parse(api.arquivo_(mes,'indice.json').getBlob().getDataAsString());
    rows[0].resp='Nome desatualizado';rows[0].respMat='0000';
    api.json_(mes,'indice.json',rows);
    props.delete('SIGEP_INDICE_2_'+mes.getId());
    api.json_(p[1],'recentes.json',{version:1,rows:[],months:[]});
    api.limparCacheHistoricoSIGEP();
    const result=api.buscarHistorico_('','joao',0);
    assert(result.total===1&&result.rows[0].respMat===a.state.respMat,'identidade antiga na busca');
    assert(api.buscarHistorico_('2026-11','',0).rows[0].resp===a.state.resp,'lista mensal incorreta');
  });
  run('Mesclagem real do servidor: dois dispositivos, campos e documentos distintos',()=>{
    const n=api.lerNuvem_(),base=api.sigepNormalize_(n.snapshot),l=cp(base),r=cp(base);
    l.state.resp='Sessao A';l.state.docs.push({_sigepId:'doc-aaaa',protocolo:'1'});l._sigepOp='operacao-aaaa';
    r.state.observacao='Sessao B';r.state.docs.push({_sigepId:'doc-bbbb',protocolo:'2'});r._sigepOp='operacao-bbbb';
    api.mesclarNuvem_(base,l,n.revision);const merged=api.mesclarNuvem_(base,r,n.revision);
    assert(merged.snapshot.state.resp==='Sessao A'&&merged.snapshot.state.observacao==='Sessao B','campos perdidos');
    assert(merged.snapshot.state.docs.length===2,'cadastro independente perdido');
  });
  run('Conflito no mesmo campo preserva as versões e não reaplica tentativa confirmada',()=>{
    const n=api.lerNuvem_(),base=api.sigepNormalize_(n.snapshot),l=cp(base),r=cp(base);
    l.state.resp='Primeira';l._sigepOp='operacao-cccc';r.state.resp='Ultima';r._sigepOp='operacao-dddd';
    api.mesclarNuvem_(base,l,n.revision);const last=api.mesclarNuvem_(base,r,n.revision);
    assert(last.snapshot.state.resp==='Ultima'&&last.conflicts===1,'ultima alteracao');
    const replay=api.mesclarNuvem_(base,l,n.revision);
    assert(replay.alreadyApplied&&replay.snapshot.state.resp==='Ultima'&&replay.revision===last.revision,'tentativa antiga reaplicada');
    const folders=p[3].getFoldersByName('Conflitos');assert(folders.hasNext(),'backup de conflito ausente');
    const files=folders.next().getFiles();let count=0;while(files.hasNext()){files.next();count++}assert(count===2,'versoes nao preservadas');
  });
  run('Mover para lixeira não apaga original, não reaparece e restauração funciona',()=>{
    const row=api.listarRecentes_().rows[0],m=(row.ini||row.closedAt).slice(0,7),original=api.lerHistorico_(m,row.id);
    const done=api.gerirHistorico_(m,row.id,'cancelar',0,'Militar ficticio','Teste de retirada','operacao-lixeira',null);
    assert(done.status==='cancelado'&&api.listarLixeira_(0).total===1,'lixeira ausente');
    assert(!api.listarRecentes_().rows.some(x=>x.id===row.id),'cancelado reapareceu');
    assert(!api.buscarHistorico_(m,'',0).rows.some(x=>x.id===row.id),'cancelado na busca');
    assert(JSON.stringify(api.lerHistorico_(m,row.id))===JSON.stringify(original),'original modificado');
    api.gerirHistorico_(m,row.id,'restaurar',1,'Militar ficticio','Teste de restauracao','operacao-restaura',null);
    assert(api.listarLixeira_(0).total===0&&api.listarRecentes_().rows.some(x=>x.id===row.id),'restauração falhou');
  });
  run('Retificação mantém JSON original e cria nova versão pesquisável',()=>{
    const original=api.lerHistorico_('2026-11',a.id),corrected=cp(original.state);corrected.resp='Nome retificado teste';
    api.gerirHistorico_('2026-11',a.id,'retificar',0,'Militar ficticio','Correcao','operacao-retifica',{state:corrected,wordName:'Retificada.docx',wordBase64:'80,75,3,4,1'});
    const active=api.lerHistorico_('2026-11',a.id),raw=api.arquivo_(api.pastaMes_(p[1],'2026-11',false),a.id+'.json');
    assert(active.state.resp==='Nome retificado teste','versão não atualizada');
    assert(JSON.parse(raw.getBlob().getDataAsString()).state.resp===original.state.resp,'original alterado');
    assert(api.buscarHistorico_('','nome retificado teste',0).total===1,'versão não pesquisável');
    const versoes=api.pastaGestao_(p[1],'Retificacoes',false);
    assert(api.arquivo_(versoes,'operacao-retifica.json')&&api.arquivo_(versoes,'Retificada - retificacao - operacao-retifica.docx'),'versões não guardadas');
  });
  run('Reabrir rejeita serviço em andamento e preserva original quando turno livre',()=>{
    let refused=false;try{api.gerirHistorico_('2026-11',a.id,'reabrir',1,'Militar','Teste','operacao-reabrir1',null)}catch(e){refused=/andamento/.test(e.message)}
    assert(refused,'serviço ocupado sobrescrito');
    const n=api.lerNuvem_(),next=cp(n.snapshot);next.state={ini:'',fim:'',num:'',turno:'',resp:'',respGrad:'',respMat:'',people:[],docs:[],rot:[],observacao:''};
    api.salvarNuvem_(next,n.revision);
    const reopened=api.gerirHistorico_('2026-11',a.id,'reabrir',1,'Militar','Teste','operacao-reabrir2',null);
    assert(reopened.snapshot.state.resp==='Nome retificado teste','reabertura incorreta');
    assert(!api.buscarHistorico_('2026-11','',0).rows.some(x=>x.id===a.id),'reaberto ainda no histórico ativo');
    assert(api.lerHistorico_('2026-11',a.id).id===a.id,'histórico original perdido');
    const stale=cp(next);stale.state.resp='Edicao de turno antigo';stale._sigepOp='operacao-stale';
    const response=api.mesclarNuvem_(next,stale,n.revision+1);
    assert(response.epochConflict&&api.lerNuvem_().snapshot.serviceId===reopened.snapshot.serviceId,'mistura de turnos');
  });
  run('Backup incremental não duplica estado sem alterações',()=>{
    api.backupDiarioSIGEP_();const before=props.get('SIGEP_BACKUP_INCREMENTAL_FILE');api.backupDiarioSIGEP_();
    assert(before&&before===props.get('SIGEP_BACKUP_INCREMENTAL_FILE')&&api.arquivo_(p[3],before),'backup incremental');
  });
  run('Pré-cadastro fictício persiste separado, deduplica e pesquisa por nome e documento',()=>{
    const p1={nome:'TESTE Pessoa Á',doc:'teste-001',cat:'V',grad:'',cadg:'Não guardar',placa:'Não guardar',destino:'Não guardar'};
    api.salvarPreCadastro_(p1);api.salvarPreCadastro_(p1);
    assert(api.buscarPreCadastro_('pessoa a').total===1,'Busca e deduplicação');
    const row=api.buscarPreCadastro_('TESTE-001').rows[0];
    assert(row.doc==='TESTE-001'&&!('cadg'in row)&&!('placa'in row)&&!('destino'in row),'Dados operacionais não podem ser copiados');
    api.salvarPreCadastro_({...p1,cat:'PS'});
    assert(api.buscarPreCadastro_('TESTE-001').rows[0].cat==='PS','Categoria não atualizada');
    let refused=false;try{api.salvarPreCadastro_({...p1,nome:'Outro Nome',doc:'TESTE-001'})}catch(e){refused=true}
    assert(refused,'Identificador de outro cadastro aceito');
    refused=false;try{api.salvarPreCadastro_({...p1,nome:'TESTE Outro'})}catch(e){refused=true}
    assert(refused,'Documento de outro cadastro sobrescrito');
    const n=api.lerNuvem_();assert(n.snapshot.state.people.length===0&&api.lerPreCadastros_(p[0]).rows.length===1,'Banco alterou serviço');
  });
  run('Catálogo local: leitura integral, revisão condicional, mudança e campos mínimos',()=>{
    const first=api.listarPreCadastros_(-1);
    assert(first.version===1&&first.rows.length===1&&first.revision>=1,'Carga inicial');
    assert(api.listarPreCadastros_(first.revision).unchanged===true,'Consulta condicional');
    api.salvarPreCadastro_({nome:'TESTE Outro Cadastro',doc:'TESTE-002',cat:'V',grad:'',destino:'Não copiar',cadg:'Não copiar'});
    const second=api.listarPreCadastros_(first.revision);
    assert(second.revision===first.revision+1&&second.rows.length===2,'Atualização após gravação');
    assert(!('destino'in second.rows[1])&&!('cadg'in second.rows[1]),'Dados operacionais expostos');
    let refused=false;try{api.listarPreCadastros_(-2)}catch(e){refused=true}
    assert(refused,'Revisão inválida aceita');
  });
  run('Pré-cadastro fictício sem prefixo e rejeição de identificação inválida',()=>{
    const pessoa={nome:'Ana Oliveira',doc:'127',cat:'V',grad:''};
    api.salvarPreCadastro_(pessoa);
    api.salvarPreCadastro_({...pessoa,nome:'Ana Oliveira'});
    assert(api.buscarPreCadastro_('Ana Oliveira').total===1,'Cadastro sem prefixo ausente ou duplicado');
    assert(api.buscarPreCadastro_('127').rows.some(r=>r.nome==='Ana Oliveira'&&r.doc==='127'),'Documento de simulação não localizado');
    for(const doc of ['', 'x'.repeat(81)]){
      let refused=false;try{api.salvarPreCadastro_({...pessoa,doc})}catch(e){refused=true}
      assert(refused,'Identificação inválida aceita');
    }
    assert(api.buscarPreCadastro_('TESTE-001').total===1,'Cadastro legado perdido');
  });
  run('Catálogo do histórico: todos os meses, revisão e exclusão de cancelados/reabertos',()=>{
    const first=api.catalogoHistorico_('');
    assert(first.version===1&&first.rows.length>7&&first.months.length>=2,'Catálogo incompleto');
    assert(first.rows.every(r=>r.archiveMonth&&Number.isSafeInteger(r.gestaoVersion)&&!r.state),'Resumos incompatíveis');
    assert(api.catalogoHistorico_(first.token).unchanged===true,'Token não reaproveitado');
    const row=first.rows[0];
    api.gerirHistorico_(row.archiveMonth,row.id,'cancelar',row.gestaoVersion,'Militar teste','Teste catálogo','catalogo-cancelar',null);
    const second=api.catalogoHistorico_(first.token);
    assert(second.token!==first.token&&!second.rows.some(r=>r.id===row.id),'Cancelamento não refletido');
    api.gerirHistorico_(row.archiveMonth,row.id,'restaurar',row.gestaoVersion+1,'Militar teste','Teste catálogo','catalogo-restaurar',null);
    const third=api.catalogoHistorico_(second.token);
    assert(third.rows.some(r=>r.id===row.id&&r.gestaoVersion===row.gestaoVersion+2),'Restauração não refletida');
    assert(new Set(third.rows.map(r=>r.id)).size===third.rows.length,'Duplicação');
  });
  run('Backup mensal copia arquivos originais e retomada de lote',()=>{
    calendarDay='2027-01-01';
    for(let i=0;i<12;i++)api.backupMensalSIGEP_();
    const root=p[3].getFoldersByName('Mensais').next(),month=root.getFoldersByName('2027-01').next();
    const manifest=JSON.parse(api.arquivo_(month,'manifesto.json').getBlob().getDataAsString());
    assert(manifest.complete&&manifest.copied>0,'backup mensal não concluído');
    const historyFolder=month.getFoldersByName('02 – Histórico de serviços encerrados').next(),nov=api.pastaMes_(historyFolder,'2026-11',false);
    assert(api.arquivo_(nov,a.id+'.json')&&api.arquivo_(historyFolder,'gestao.json'),'histórico mensal não copiado');
    const estado=month.getFoldersByName('01 – Serviço em andamento').next();assert(api.arquivo_(estado,'pre-cadastros-ficticios.json'),'pré-cadastros não copiados');
  });
  run('Limpeza remove somente cópias vencidas, preserva originais e a última diária',()=>{
    const old=p[3].createFile('backup-2020-01-01-r1.json','{}','application/json');old.setMockDate(new Date(Date.now()-60*86400000));
    const permanent=p[3].createFile('pre-migracao-r10.json','{}','application/json');permanent.setMockDate(new Date(Date.now()-90*86400000));
    api.limpezaSIGEP_();
    assert(old.isTrashed()&&!permanent.isTrashed(),'limpeza atingiu arquivo permanente');
    assert(api.arquivo_(p[3],props.get('SIGEP_BACKUP_INCREMENTAL_FILE')),'última diária removida');
    assert(api.lerHistorico_('2026-11',a.id).id===a.id,'original removido');
  });
  run('Limpeza não descarta a única recuperação se a referência estiver danificada',()=>{
    const ref=api.arquivo_(p[3],props.get('SIGEP_BACKUP_INCREMENTAL_FILE'));
    const content=ref.getBlob().getDataAsString();
    const old=p[3].createFile('backup-2020-01-02-r2-k0-p0.json',content,'application/json');
    old.setMockDate(new Date(Date.now()-90*86400000));
    ref.setContent('invalido');
    try{api.limpezaSIGEP_();assert(!old.isTrashed(),'cópia antiga removida com referência inválida');}
    finally{ref.setContent(content);}
  });
  run('Gatilhos silenciosos: 03h diário, 04h mensal retomável e 05h domingo',()=>{
    api.ativarBackupsSIGEP12();api.ativarBackupsSIGEP12();
    assert(triggers.length===3,'gatilhos duplicados');
    assert(triggers.map(t=>t.hour).join(',')==='3,4,5'&&triggers[2].weekday==='SUNDAY'&&triggers.every(t=>t.zone==='America/Campo_Grande'),'agenda incorreta');
  });

  run('Encerramento sem número, data ou responsável: histórico preservado com identificador único',()=>{
    const e=entry('2027-04-05',999);Object.assign(e.state,{ini:'',fim:'',num:'',resp:'',respMat:'',respGrad:''});
    e.rascunhosNaoRegistrados={Pessoas:[{pn:'Pessoa fictícia incompleta'}],Documentos:null};
    const n=api.lerNuvem_();
    api.encerrarNuvem_(snap(state('',0),[e]),n.revision,e.id,'Parte.docx','80,75,3,4,1');
    const archived=api.lerHistorico_('2027-04',e.id);
    assert(archived.id===e.id&&archived.state.ini===''&&archived.state.num===''&&archived.state.resp===''&&archived.rascunhosNaoRegistrados.Pessoas[0].pn==='Pessoa fictícia incompleta','Dados ausentes ou rascunhos alterados');
  });
  run('PDF local original e backup preservam os mesmos bytes',()=>{
    const e=entry('2027-04-06',1000),n=api.lerNuvem_(),pdf='37,80,68,70,45,49,46,55,10';
    const next=snap(state('',0),[e]);
    api.encerrarNuvem_(next,n.revision,e.id,'Parte.docx','80,75,3,4,1',pdf);
    const f=api.arquivo_(api.pastaMes_(p[1],'2027-04',false),e.id+'-original.pdf');
    assert(f&&f.getBlob().getBytes().join(',')===pdf,'PDF original diferente');
    const dir=p[3].getFoldersByName('Historico PDF').next(),backup=api.arquivo_(api.pastaMes_(dir,'2027-04',false),e.id+'-original.pdf');
    assert(backup&&backup.getBlob().getBytes().join(',')===pdf,'Backup diferente');
    api.encerrarNuvem_(next,n.revision,e.id,'Parte.docx','80,75,3,4,1',pdf);
    let rejected=false;try{api.encerrarNuvem_(next,n.revision,e.id,'Parte.docx','80,75,3,4,1',pdf+',65')}catch(_){rejected=true}
    assert(rejected,'PDF arquivado substituído');
  });
  run('Catálogo segregado: Permanência, Pessoas e Chaves independentes',()=>{
    const a={nome:'Militar fictício',doc:'M-ESCOPO',cat:'PM',grad:'Sd PM'};
    api.salvarPreCadastro_(a);
    api.salvarPreCadastro_({...a,grupo:'permanencia'});
    api.salvarPreCadastro_({...a,grupo:'chaves'});
    api.salvarPreCadastro_({...a,grupo:'permanencia'});
    const rows=api.listarPreCadastros_(-1).rows.filter(r=>r.doc===a.doc);
    assert(rows.length===3&&rows.some(r=>!r.grupo)&&rows.some(r=>r.grupo==='permanencia')&&rows.some(r=>r.grupo==='chaves'),'Catálogos misturados ou duplicados');
    assert(api.buscarPreCadastro_(a.doc).total===1,'Busca geral retornou militar de catálogo reservado');
    let rejected=false;try{api.salvarPreCadastro_({...a,grupo:'permanencia',nome:'Outro militar'})}catch(_){rejected=true}
    assert(rejected,'Duplicidade dentro do mesmo grupo aceita');
  });

  run('Chaves: lotes, retry, continuidade, devolução, retificação e índice',()=>{
    const n=api.lerNuvem_(),serviceId=api.sigepEpoch_(n.snapshot),em=new Date().toISOString();
    const cad={opId:'teste-chave-cadastro-001',tipo:'cadastrar',serviceId,v14:true,viatura:{id:'teste-chave-vtr-001',placa:'FIC-1234',modelo:'Modelo fictício',rodas:'4',vinculo:'bpm'}};
    const ret={opId:'teste-chave-retirada-001',tipo:'retirar',serviceId,v14:true,viaturaId:cad.viatura.id,nome:'Pessoa fictícia',setor:'',obs:'Observação fictícia',localizacaoInicial:true,em};
    const lote=api.chaves13Operar_([cad,ret]);assert(!lote.erro&&lote.resultados.length===2&&lote.painel.abertos.length===1,'lote incompleto '+lote.erro);
    const repeat=api.chaves13Operar_([cad,ret]);assert(repeat.revision===lote.revision&&repeat.resultados.every(x=>x.alreadyApplied),'repetição duplicou');
    const dup=api.chaves13Operar_([{...ret,opId:'teste-chave-retirada-002'}]);assert(dup.erro&&dup.revision===lote.revision,'retirada duplicada aceita');
    const d=api.chaves13Operar_([{...cad,opId:'teste-chave-cadastro-002',viatura:{...cad.viatura,id:'teste-chave-vtr-002',placa:'FIC1234'}}]);assert(d.erro&&d.revision===lote.revision,'placa duplicada aceita');
    const panel=api.chaves13Consultar_();assert(panel.schemaChaves===14&&panel.abertos[0].retirada.obs==='Observação fictícia','painel sem dados');
    const e=entry('2027-04-07',1001),next=snap(state('2027-04-08',1002),[e]);
    api.encerrarNuvem_(next,n.revision,e.id,'Teste-chave.docx','80,75,3,4,1');
    const current=api.chaves13Consultar_();assert(current.serviceId!==serviceId&&current.abertos.some(x=>x.id===ret.opId),'chave sumiu após encerrar');
    const dev={opId:'teste-chave-devolucao-001',tipo:'devolver',serviceId:current.serviceId,v14:true,protocoloId:ret.opId,em:new Date().toISOString()};
    const devolucao=api.chaves13Operar_([dev]);assert(!devolucao.erro&&devolucao.painel.abertos.length===0&&devolucao.painel.movimentos[0].nomeDevolucao===''&&Boolean(devolucao.painel.movimentos[0].responsavelDevolucao?.nome)&&Boolean(devolucao.painel.movimentos[0].devolucaoEm),'devolução inválida '+devolucao.erro);
    const repetida=api.chaves13Operar_([{...dev,opId:'teste-chave-devolucao-002'}]);assert(repetida.erro&&repetida.revision===devolucao.revision,'devolução duplicada aceita');
    const rows=api.chaves13Historico_({q:'FIC-1234'}).rows;assert(rows.length===2&&rows.every(x=>x.nomeDevolucao===''&&x.situacao==='Devolvida'),'índice não atualizado');
    assert(devolucao.painel.sugestoes.nomes.includes(ret.nome),'autocomplete incompleto');
    const row=devolucao.painel.movimentos[0];
    const corrigido=api.chaves13Operar_([{opId:'teste-chave-retificacao-001',tipo:'retificar',serviceId:current.serviceId,v14:true,protocoloId:row.protocoloId,baseVersao:row.versao,motivo:'Teste',alteracoes:{nome:'Nome corrigido',obs:'Observação corrigida'}}]);
    assert(!corrigido.erro,'retificação falhou '+corrigido.erro);
    const bank=api.chaves13Ler_(p[0]),audit=bank.auditoria.find(x=>x.opId==='teste-chave-retificacao-001');assert(audit.original.retirada.militar.nome==='Pessoa fictícia','original perdido');
    assert(api.chaves13Historico_({q:'Nome corrigido'}).rows.length===2,'índice não retificado');
  });
  run('Chaves: identificação livre e preservação da grafia, sem duplicidades',()=>{
    const serviceId=api.chaves13Consultar_().serviceId;
    const base={tipo:'cadastrar',serviceId,v14:true,viatura:{id:'teste-chave-livre-001',placa:'VTR12345',modelo:'66536',rodas:'2',vinculo:'bpm'},opId:'teste-chave-livre-cad-001'};
    const r=api.chaves13Operar_([base]);assert(!r.erro&&r.painel.viaturas.some(v=>v.placa==='VTR12345'),'identificação livre recusada');
    const a=api.chaves13Operar_([{...base,opId:'teste-chave-livre-cad-002',viatura:{...base.viatura,id:'teste-chave-livre-002',placa:'Viatura de teste / 99'}}]);assert(!a.erro&&a.painel.viaturas.some(v=>v.placa==='Viatura de teste / 99'),'texto livre não preservado');
    const d=api.chaves13Operar_([{...base,opId:'teste-chave-livre-cad-003',viatura:{...base.viatura,id:'teste-chave-livre-003',placa:'vtr-12345'}}]);assert(d.erro&&d.revision===a.revision,'duplicidade aceita');
  });
  return report;
}

for(const linha of testarArquivoMensal(readFileSync(new URL('./Code.gs',import.meta.url),'utf8')))console.log(linha);
