function moduloPassagemSIGEP_() {
  'use strict';
  function itens(state) {
    const lista = [];
    function incluir(registro, indice, tipo, nome, tela) {
      lista.push({registro, indice, tipo, nome, tela, nota: registro.repasse?.[tipo] || ''});
    }
    state.people.forEach((p, i) => {
      const pessoa = [personName(p), p.entrada].filter(Boolean).join(' · ');
      if (!p.saida) incluir(p, i, 'saida', 'Saída por registrar — ' + pessoa, 'Pessoas');
      if (p.cracha && !['Sim', 'NA'].includes(p.devolucao)) incluir(p, i, 'cracha', 'Crachá ' + p.cracha + ' a conferir — ' + pessoa, 'Pessoas');
      if (cadgNeedsReview(p)) incluir(p, i, 'cadg', 'Checagem CADG a conferir — ' + pessoa, 'Pessoas');
    });
    state.docs.forEach((d, i) => {
      if (d.situacao === 'Pendente') incluir(d, i, 'documento', [documentIdentity(d), d.destino].filter(Boolean).join(' · '), 'Documentos');
    });
    state.rot.forEach((r, i) => {
      if (r.status === 'P') incluir(r, i, 'rotina', 'Rotina pendente — ' + activities[i], 'Rotina');
    });
    return lista;
  }
  function recebidas(state) { return state.repassesRecebidos || []; }
  function origem(state) {
    return 'Parte ' + partNumber(state) + ' · ' + shiftLabel(state) + ' · ' + dateBR(state.ini);
  }
  function proximo(state) {
    const nova = blank();
    const atual = origem(state);
    const lista = recebidas(state).filter(p => !p.resolvida).map(p => ({nome:p.nome, origem:p.origem, nota:p.nota.trim()}));
    for (const item of itens(state)) lista.push({nome:item.nome, origem:atual, nota:item.nota.trim()});
    if (state.pendencias.trim() || state.providencia.trim()) {
      lista.push({nome:state.pendencias.trim() || 'Orientação do Permanência', origem:atual, nota:state.providencia.trim()});
    }
    if (lista.length) nova.repassesRecebidos = lista;
    return nova;
  }
  const validarBase = validate;
  validate = function () {
    const erros = validarBase();
    for (const item of itens(s)) if (!item.nota.trim()) erros.push('Resolva ou informe a providência para repassar: ' + item.nome);
    for (const p of recebidas(s)) {
      if (p.resolvida && !p.solucao?.trim()) erros.push('Registre como a pendência foi resolvida: ' + p.nome);
      if (!p.resolvida && !p.nota.trim()) erros.push('Informe a providência para repassar: ' + p.nome);
    }
    if (s.pendencias.trim() && !s.providencia.trim()) erros.push('Informe a providência para a pendência descrita em Alterações.');
    return erros;
  };
  const linhasBase = followupRows;
  followupRows = function (state) {
    const linhas = linhasBase(state);
    for (const p of recebidas(state)) {
      const detalhe = p.resolvida ? 'Resolvida neste turno: ' + p.solucao : p.nota;
      linhas.push([p.nome + '\nRecebida da ' + p.origem, detalhe]);
    }
    for (const item of itens(state)) if (item.nota.trim()) linhas.push([item.nome, item.nota]);
    return linhas;
  };
  const contarBase = pending;
  pending = function (state = s) {
    return contarBase(state) + recebidas(state).filter(p => !p.resolvida).length;
  };
  function painel(lista, anteriores) {
    const secao = document.createElement('section');
    secao.className = 'panel';
    secao.id = 'pendenciasPassagem';
    const titulo = document.createElement('h3');
    titulo.textContent = 'Pendências da passagem de serviço';
    secao.append(titulo);
    function linha(nome, detalhe) {
      const bloco = document.createElement('div');
      bloco.style.cssText = 'padding:12px 0;border-top:1px solid #cbd5dc';
      const rotulo = document.createElement('strong');
      rotulo.textContent = nome;
      bloco.append(rotulo);
      if (detalhe) {
        const origem = document.createElement('p');
        origem.textContent = detalhe;
        bloco.append(origem);
      }
      secao.append(bloco);
      return bloco;
    }
    function campo(bloco, titulo, valor, alterar) {
      const label = document.createElement('label');
      label.textContent = titulo;
      const input = document.createElement('textarea');
      input.rows = 2;
      input.value = valor;
      input.oninput = () => alterar(input.value);
      label.append(input);
      bloco.append(label);
    }
    function botao(bloco, titulo, agir) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary';
      b.textContent = titulo;
      b.onclick = agir;
      bloco.append(b);
    }
    for (const p of anteriores) {
      const bloco = linha(p.nome, 'Recebida da ' + p.origem);
      if (p.resolvida) {
        campo(bloco, 'Providência adotada para resolver', p.solucao || '', v => { p.solucao = v; });
        botao(bloco, 'Reabrir pendência', () => { p.resolvida = false; save(); render(); });
      } else {
        campo(bloco, 'Providência para repassar', p.nota, v => { p.nota = v; });
        botao(bloco, 'Registrar resolução', () => { p.resolvida = true; save(); render(); });
      }
    }
    for (const item of lista) {
      const bloco = linha(item.nome);
      campo(bloco, 'Providência para repassar', item.nota, v => {
        if (!item.registro.repasse) item.registro.repasse = {};
        item.registro.repasse[item.tipo] = v;
      });
      botao(bloco, 'Resolver em ' + item.tela, () => {
        go(item.tela);
        const tabela = $('app').querySelector('tbody');
        const linha = tabela?.rows[item.indice];
        const seletor = {saida:'input[aria-label="Saída"]',cracha:'select[aria-label="Devolução"]',cadg:'td:nth-child(7) button',rotina:'select',documento:'select'}[item.tipo];
        const alvo = linha?.querySelector(seletor);
        alvo?.focus();
        alvo?.scrollIntoView({block:'center'});
      });
    }
    return secao;
  }
  const original = render;
  render = function () {
    original();
    const anteriores = recebidas(s);
    if (tab === 'Finalizar') {
      const lista = itens(s);
      if (lista.length || anteriores.length) $('app').querySelector('.actions').before(painel(lista, anteriores));
    } else if (anteriores.length && ['Serviço','Início','Histórico'].includes(tab)) {
      const abertas = anteriores.filter(p => !p.resolvida).length;
      const aviso = document.createElement('section');
      aviso.className = 'panel';
      const rotulo = document.createElement('strong');
      rotulo.textContent = 'Pendências recebidas do turno anterior: ' + abertas + ' em aberto';
      const lista = document.createElement('ul');
      for (const p of anteriores.filter(p => !p.resolvida)) {
        const li = document.createElement('li');
        li.textContent = p.nome + ' — ' + p.nota;
        lista.append(li);
      }
      const b = document.createElement('button');
      b.textContent = 'Conferir pendências';
      b.onclick = () => { go('Finalizar'); $('pendenciasPassagem').scrollIntoView(); };
      aviso.append(rotulo,lista,b);
      $('app').prepend(aviso);
    }
  };
  const exemploBase = example;
  example = function () {
    if (recebidas(s).length) return alert('Há uma passagem de serviço em andamento. O exemplo só está disponível em um turno sem pendências recebidas.');
    exemploBase();
  };
  render();
  return {proximo};
}

function clienteNuvemSIGEP_() {
  'use strict';
  const META = STORAGE_KEY + '-nuvem-v1';
  const PENDING = STORAGE_KEY + '-encerramento-v1';
  const copy = x => JSON.parse(JSON.stringify(x));
  const get = k => { const x = localStorage.getItem(k); return x ? JSON.parse(x) : null; };
  const put = (k,v) => localStorage.setItem(k,JSON.stringify(v));
  const pack = () => { captureDraft(); return copy({version:1,state:s,drafts,tab,savedAt:new Date().toISOString(),history}); };
  const key = x => {
    const t=JSON.stringify([x.state,x.drafts,x.history]);
    let a=2166136261,b=5381;
    for(let i=0;i<t.length;i++){a=Math.imul(a^t.charCodeAt(i),16777619);b=Math.imul(b,33)^t.charCodeAt(i);}
    return t.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
  };
  const direct = async (method,...args) => {
    const response = await fetch(SIGEP_GATEWAY + '/api/sigep', {
      method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'omit',cache:'no-store',
      body:JSON.stringify({method,args}),signal:AbortSignal.timeout(65000)
    });
    if(!response.ok)throw new Error('Gateway indisponível: HTTP '+response.status);
    const reply = await response.json();
    if(reply.ok!==true || reply.mode!=='piloto')throw new Error(reply.error||'Resposta da nuvem não confirmada.');
    return reply.result;
  };
  const rpc = direct;
  let rev=0, synced='', ready=false, busy=false, closing=false, blocked=false, pendingClose=null, remoteCandidate=null;
  const panelCloud=document.createElement('section');
  panelCloud.className='panel';
  panelCloud.innerHTML='<h3 style="margin:0 0 8px">Armazenamento em nuvem</h3><p id="cloudStatus" role="status" aria-live="polite"></p><div class="actions"><button class="secondary" type="button" id="cloudExport">Salvar cópia de segurança local (.json)</button><button class="secondary" type="button" id="cloudRestore" hidden>Recuperar versão da nuvem</button></div><p class="muted">Salvamento automático no Drive a cada 30 segundos quando houver alterações. AMBIENTE DE TESTE: utilize somente dados fictícios. Este piloto usa uma pasta separada no Drive, sem acesso ao armazenamento operacional.</p>';
  document.querySelector('main').insertBefore(panelCloud,$('app'));
  const status=(message,level='wait')=>{const el=$('cloudStatus');el.textContent=message;el.style.color=level==='ok'?'#19753b':level==='err'?'#9c343b':'#8a5700';};
  function lock(on){$('app').inert=on;$('nav').inert=on;$('cloudRestore').disabled=on;$('cloudExport').disabled=on;}
  function mark(x,r){rev=r;synced=key(x);try{put(META,{rev:r,key:synced});}catch(e){status('Dados enviados, mas não foi possível registrar a confirmação neste navegador.','err');}}
  function apply(x){
    if(!x||x.version!==1||!x.state||!Array.isArray(x.history)||!Array.isArray(x.state.people)||!Array.isArray(x.state.docs)||!Array.isArray(x.state.rot)||x.state.rot.length!==activities.length)throw Error('Formato remoto incompatível.');
    if(localStorage.getItem(STORAGE_KEY)!==lastRaw)throw Error('Outra aba alterou o armazenamento local.');
    const raw=JSON.stringify(x);localStorage.setItem(STORAGE_KEY,raw);lastRaw=raw;
    s=copy(x.state);history=copy(x.history);drafts=copy(x.drafts||{Pessoas:null,Documentos:null});tab=nav.includes(x.tab)?x.tab:'Início';
    storedTime=x.savedAt||'';dirty=false;auto=true;conflict=false;storageProblem='';activeReport=null;render();
  }
  function downloadBackup(){try{const blob=new Blob([JSON.stringify(pack(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SIGEP-copia-local-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}catch(e){alert('Não foi possível exportar: '+e.message);}}
  function blockRemote(remote,why){ready=false;blocked=true;remoteCandidate=remote;$('cloudRestore').hidden=!remote.snapshot;status(why+' Salve uma cópia local antes de recuperar a nuvem. Nenhum registro foi sobrescrito.','err');}
  async function boot(){
    if(busy||closing)return;busy=true;lock(true);status('Consultando o Google Drive do BPM…');
    try{
      if(conflict)throw Error('O armazenamento local não está disponível ou há conflito entre abas.');
      const hadLocal=Boolean(lastRaw),local=pack(),meta=get(META);pendingClose=get(PENDING);
      const remote=await rpc('lerNuvem');
      if(!remote||!Number.isSafeInteger(remote.revision))throw Error('Resposta inválida da nuvem.');
      if(pendingClose && remote.snapshot && remote.snapshot.history.some(h=>h.id===pendingClose.id)){
        const entry=remote.snapshot.history.find(h=>h.id===pendingClose.id);
        if(pendingClose.key!==key(local)||JSON.stringify(entry.state)!==JSON.stringify(local.state))return blockRemote(remote,'Encerramento localizado, mas os dados locais divergem.');
        apply(remote.snapshot);mark(remote.snapshot,remote.revision);localStorage.removeItem(PENDING);pendingClose=null;
      }else if(remote.snapshot){
        const rk=key(remote.snapshot),lk=key(local);
        if(!hadLocal||rk===lk||(meta&&meta.key===lk&&!pendingClose)){apply(remote.snapshot);mark(remote.snapshot,remote.revision);}
        else if(meta&&meta.rev===remote.revision&&meta.key===rk){rev=remote.revision;synced=rk;}
        else return blockRemote(remote,'Há alterações locais e remotas diferentes.');
      }else{
        if(meta&&meta.rev>0)return blockRemote(remote,'O estado remoto desapareceu. Não foi recriado automaticamente.');
        if(local.history.length)return blockRemote(remote,'Há histórico local sem migração confirmada.');
        rev=0;synced=key({state:blank(),drafts:{Pessoas:null,Documentos:null},history:[]});put(META,{rev:0,key:synced});
      }
      ready=true;blocked=false;remoteCandidate=null;$('cloudRestore').hidden=true;
      status(pendingClose?'Encerramento pendente: o sistema tentará novamente automaticamente. Não altere o serviço.':key(pack())===synced?'Nuvem conectada. Nenhuma alteração pendente.':'Dados locais aguardando sincronização.',key(pack())===synced&&!pendingClose?'ok':'wait');
    }catch(e){ready=false;status('Nuvem indisponível: '+e.message+' — preserve os dados locais.','err');}
    finally{busy=false;lock(false);if(pendingClose){$('app').inert=true;$('nav').inert=true;}}
  }
  async function sync(){
    if(!ready||busy||closing||blocked||pendingClose||conflict)return;
    const x=pack(),k=key(x);if(k===synced)return;
    if(!persist()){status('Falha local. A sincronização foi suspensa para evitar conflitos.','err');return;}
    busy=true;status('Enviando alterações ao Drive…');
    try{const r=await rpc('salvarNuvem',x,rev);if(!r||r.revision!==rev+1)throw Error('Confirmação inválida');mark(x,r.revision);status(key(pack())===synced?'Sincronizado com o Drive do BPM às '+new Date(r.savedAt).toLocaleTimeString('pt-BR'):'Novas alterações aguardando sincronização.',key(pack())===synced?'ok':'wait');}
    catch(e){ready=false;status('Não sincronizado: '+e.message+' — dados mantidos localmente.','err');}
    finally{busy=false;}
  }
  const toBase64=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Falha na leitura do Word'));r.readAsDataURL(blob);});
  async function closeCloud(automatic=false){
    const quiet=automatic===true;
    const warn=message=>{if(quiet)status(message,'err');else alert(message);};
    if(busy||closing)return warn('Aguarde a operação de salvamento atual terminar.');
    if(!ready||blocked||conflict)return warn('A nuvem precisa estar conectada antes de encerrar. Os dados foram mantidos.');
    const x=pack(),errors=validate();if(errors.length)return warn('Confira os campos: '+errors.join('\n'));
    if(pendingClose&&pendingClose.key!==key(x))return warn('Os dados do encerramento pendente foram alterados. Exporte uma cópia e recupere o registro antes de tentar novamente.');
    if(quiet&&!pendingClose)return;
    if(!pendingClose&&!confirm('Confirma a conferência da Parte Diária? O Word e o histórico serão guardados no Drive do BPM antes de liberar o próximo serviço.'))return;
    if(!persist())return warn('Falha no armazenamento local. O formulário foi mantido.');
    closing=true;lock(true);status('Gerando Word e arquivando serviço no Drive…');
    try{
      if(!pendingClose){pendingClose={id:crypto.randomUUID(),closedAt:new Date().toISOString(),key:key(x)};put(PENDING,pendingClose);}
      const entry={id:pendingClose.id,closedAt:pendingClose.closedAt,state:copy(x.state)};
      const next={version:1,state:PassagemSIGEP.proximo(x.state),drafts:{Pessoas:null,Documentos:null},tab:'Histórico',savedAt:pendingClose.closedAt,history:[...x.history,entry]};
      const name=fileName(x.state)+'.docx',word=await toBase64(makeDoc(x.state));
      await rpc('encerrarNuvem',next,rev,entry.id,name,word);
      const remote=await rpc('lerNuvem');
      if(!remote.snapshot||!remote.snapshot.history.some(h=>h.id===entry.id&&JSON.stringify(h.state)===JSON.stringify(entry.state)))throw Error('O encerramento ainda não foi confirmado.');
      apply(remote.snapshot);mark(remote.snapshot,remote.revision);localStorage.removeItem(PENDING);pendingClose=null;
      status('Serviço encerrado. Histórico e Word confirmados no Drive do BPM.','ok');$('feedback').textContent='Serviço arquivado. Formulário disponível para o próximo turno.';
    }catch(e){ready=false;status('Encerramento não confirmado: '+e.message+' — formulário preservado. Nova tentativa automática quando possível.','err');if(!quiet)alert('O serviço não foi liberado. Preserve os dados; o sistema tentará novamente automaticamente quando possível.');}
    finally{closing=false;lock(false);if(pendingClose){$('app').inert=true;$('nav').inert=true;}}
  }
  newShift=closeCloud;
  $('cloudExport').onclick=downloadBackup;
  $('cloudRestore').onclick=async()=>{
    if(!remoteCandidate||!remoteCandidate.snapshot||!confirm('Você já salvou a cópia local? Recuperar a versão do Drive substituirá o rascunho deste navegador.'))return;
    busy=true;lock(true);try{const latest=await rpc('lerNuvem');if(!latest.snapshot||latest.revision!==remoteCandidate.revision)throw Error('O estado remoto mudou; consulte novamente.');apply(latest.snapshot);mark(latest.snapshot,latest.revision);localStorage.removeItem(PENDING);pendingClose=null;blocked=false;ready=true;remoteCandidate=null;$('cloudRestore').hidden=true;status('Versão da nuvem recuperada.','ok');}catch(e){status(e.message,'err');}finally{busy=false;lock(false);}
  };
  async function autoSync(){
    if(blocked||closing||busy||conflict)return;
    if(!ready)await boot();
    if(!ready||blocked||closing||busy||conflict)return;
    if(pendingClose)await closeCloud(true);else await sync();
  }
  setInterval(autoSync,30000);
  window.addEventListener('online',autoSync);
  window.addEventListener('beforeunload',e=>{try{if(closing||busy||pendingClose||key(pack())!==synced){e.preventDefault();e.returnValue='';}}catch(_){} });
  document.querySelector('footer').textContent='SIGEP — 5º BPM · Versão 10.0 experimental · SOMENTE DADOS FICTÍCIOS';
  autoSync();
}
const PassagemSIGEP = moduloPassagemSIGEP_();
clienteNuvemSIGEP_();
