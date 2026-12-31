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
      if (sigepDocAberto_(d)) incluir(d, i, 'documento', [documentIdentity(d), d.destino].filter(Boolean).join(' · '), 'Documentos');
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
    // Preencher a previsão do turno seguinte, sem registrar sua assunção.
    const previsto=sigepProximoPeriodo_(state);
    if(previsto)Object.assign(nova,previsto,{periodoManual13:false,periodoPrevisto13:true});
    // Reutiliza a identificação confirmada na passagem; a graduação pode ser corrigida manualmente.
    Object.assign(nova,{anterior:state.resp||'',anteriorMat:state.respMat||'',anteriorGrad:state.respGrad||'',resp:state.prox||'',respMat:state.proxMat||'',respGrad:state.proxGrad||''});
    const atual = origem(state);
    Object.assign(nova,sigepAbertosProximo_(state,atual));
    nova.people.forEach(p=>{p.saidaHerdada=Boolean(p.saida);});
    const lista = recebidas(state).filter(p => !p.resolvida).map(p => ({nome:p.nome, origem:p.origem, nota:p.nota.trim()}));
    for (const item of itens(state).filter(x=>x.tipo==='rotina')) lista.push({nome:item.nome, origem:atual, nota:item.nota.trim()});
    if (state.pendencias.trim() || state.providencia.trim()) {
      lista.push({nome:state.pendencias.trim() || 'Orientação do Permanência', origem:atual, nota:state.providencia.trim()});
    }
    if (lista.length) nova.repassesRecebidos = lista;
    return nova;
  }
  const validarBase = validate;
  validate = function () {
    const erros = validarBase();
    for (const item of itens(s).filter(x=>x.tipo==='rotina')) if (!item.nota.trim()) erros.push('Resolva ou informe a providência para repassar: ' + item.nome);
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
    for (const item of itens(state)) linhas.push([item.nome, item.nota.trim()||'Registro pendente transmitido ao próximo turno.']);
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
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th scope="col">Item a conferir</th><th scope="col">Providência</th></tr></thead>';
    const body = table.createTBody();
    const scroll = document.createElement('div');
    scroll.className = 'scroll';
    scroll.append(table);
    secao.append(scroll);
    function linha(nome, detalhe) {
      const row = body.insertRow();
      row.insertCell().textContent = [nome, detalhe].filter(Boolean).join(' · ');
      return row.insertCell();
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
        const seletor = {saida:'input[aria-label="Saída"]',cracha:'select[aria-label="Devolução"]',cadg:'td:nth-child(7) button',rotina:'select',documento:'button'}[item.tipo];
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
    if (tab === 'Checkout') {
      const host = $('conferencia');
      const issues = validate();
      const fields = [
        ['Responsável', militaryIdentity(s.respGrad,s.resp,s.respMat)],
        ['Turno', shiftLabel(s)], ['Horário', shiftRange(s)],
        ['Ingressos neste turno', sigepIngressos_(s).length], ['Saídas não registradas', s.people.filter(p=>!p.saida).length], ['Documentos recebidos', sigepRecebidos_(s).length], ['Documentos pendentes', s.docs.filter(sigepDocAberto_).length]
      ];
      host.innerHTML = '<div class="scroll"><table><thead><tr><th scope="col">Item</th><th scope="col">Informação do turno</th></tr></thead><tbody>'
        +fields.map(([label,value])=>'<tr><td>'+esc(label)+'</td><td>'+esc(String(value))+'</td></tr>').join('')
        +issues.map(label=>'<tr style="color:#a52222"><td>'+esc(label)+'</td><td style="font-weight:600">Não preenchido / a conferir</td></tr>').join('')
        +'</tbody></table></div>';
      const notice=document.createElement('p');notice.style.cssText='font-size:13px;color:'+(issues.length?'#a52222':'#19753b');notice.textContent=issues.length?issues.length+' item(ns) a conferir. Os avisos não impedem gerar o PDF nem encerrar o serviço.':'Nenhum campo pendente na conferência.';host.prepend(notice);
      const lista = itens(s);
      if (lista.length || anteriores.length) host.append(painel(lista, anteriores));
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
  const KEY_RECENT_CACHE=STORAGE_KEY+'-chaves-recentes-v1';
  const KEY_FLEET_CACHE=STORAGE_KEY+'-chaves-catalogo-v1';
  const KEY_PANEL_CACHE=STORAGE_KEY+'-chaves-painel-local13';
  function clearFleetCache(){try{localStorage.removeItem(KEY_FLEET_CACHE)}catch(_){}}
  function clearRecentKeys(){try{localStorage.removeItem(KEY_RECENT_CACHE)}catch(_){}}
  const SESSION_EXIT13=STORAGE_KEY+'-sessao-encerrada13';
  let sessaoRevogada13=false;
  function bloquearSessao13(notificar=true){
    if(sessaoRevogada13)return;
    sessaoRevogada13=true;
    // Não apagar rascunhos, filas ou cópias de recuperação.
    try{persist();}catch(_){}
    clearRecentKeys();clearFleetCache();try{localStorage.removeItem(KEY_PANEL_CACHE);localStorage.removeItem(STORAGE_KEY+'-chaves-nome-setor-v1');localStorage.removeItem(STORAGE_KEY+'-chaves-buscas14');}catch(_){}
    if(notificar)try{localStorage.setItem(SESSION_EXIT13,JSON.stringify({em:Date.now(),id:newRecordId()}));}catch(_){}
    document.documentElement.style.visibility='hidden';
    window.location.replace('/entrar');
  }
  window.addEventListener('storage',e=>{if(e.key===SESSION_EXIT13&&e.newValue&&e.newValue!==e.oldValue)bloquearSessao13(false);});
  function loadRecentKeys(){
    try{
      const c=JSON.parse(localStorage.getItem(KEY_RECENT_CACHE)||'null');
      if(c&&Number.isFinite(c.at)&&Date.now()-c.at>=0&&Date.now()-c.at<12*3600000&&Array.isArray(c.rows)&&c.rows.length<=20&&c.rows.every(r=>r?.id&&r.em&&r.veiculo&&r.militar))return c;
    }catch(_){}
    clearRecentKeys();return null;
  }
  const SYNC_OP=STORAGE_KEY+'-operacao-nuvem-v12';
  let pendingSync=null;
  try{pendingSync=JSON.parse(sessionStorage.getItem(SYNC_OP)||'null')}catch(_){}
  function rememberSync(op){pendingSync=op;try{if(op)sessionStorage.setItem(SYNC_OP,JSON.stringify(op));else sessionStorage.removeItem(SYNC_OP)}catch(_){}}

  const copy = x => JSON.parse(JSON.stringify(x));
  const get = k => { const x = localStorage.getItem(k); return x ? JSON.parse(x) : null; };
  const put = (k,v) => localStorage.setItem(k,JSON.stringify(v));
  const pack = () => { captureDraft(); return localSnapshot(); };
  const key = x => {
    const t=JSON.stringify([x.state,x.drafts,x.history]);
    let a=2166136261,b=5381;
    for(let i=0;i<t.length;i++){a=Math.imul(a^t.charCodeAt(i),16777619);b=Math.imul(b,33)^t.charCodeAt(i);}
    return t.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
  };
  // A versão 11 guardava apenas a revisão e a impressão do conteúdo.
  // Reconhecer essa confirmação antes de exigir a base completa da versão 12.
  function legacyBaseDecision(meta,local,raw,remote){
    if(!meta||meta.base||!Number.isSafeInteger(meta.rev)||meta.rev<0||meta.rev>remote.revision||typeof meta.key!=='string')return '';
    if(meta.key===key(remote.snapshot)&&meta.rev===remote.revision)return 'remote-base';
    if(raw&&meta.key===key(raw))return 'local-confirmed';
    const old=sigepCopy_(local);
    for(const k of ['people','docs'])for(const row of old.state[k])if(/^legacy-(people|docs)-\d+$/.test(row._sigepId||''))delete row._sigepId;
    if(meta.key===key(old))return 'local-confirmed';
    return '';
  }
  const direct = async (method,...args) => {
    if(sessaoRevogada13)throw Error('Sessão encerrada. Entre novamente.');
    const response = await fetch(SIGEP_GATEWAY + '/api/sigep', {
      method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'same-origin',cache:'no-store',
      body:JSON.stringify({method,args}),signal:AbortSignal.timeout(65000)
    });
    if(response.status===401){bloquearSessao13();throw Error('Sessão expirada. O rascunho local foi preservado.');}
    if(sessaoRevogada13)throw Error('Sessão encerrada. Entre novamente.');
    if(!response.ok){let detail='';try{detail=(await response.json()).error||'';}catch(_){}throw new Error(detail||('Gateway indisponível: HTTP '+response.status));}
    const reply = await response.json();
    if(reply.ok!==true || reply.mode!=='piloto')throw new Error(reply.error||'Resposta da nuvem não confirmada.');
    return reply.result;
  };
  const rpc = direct;

  // PDF em bytes, sem tornar arquivos do Drive públicos.
  function blobPdf13(data){
    if(!data||typeof data.base64!=='string'||!data.nome)throw Error('PDF não confirmado.');
    const raw=atob(data.base64),bytes=Uint8Array.from(raw,x=>x.charCodeAt(0));
    if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Arquivo inválido.');
    return new Blob([bytes],{type:'application/pdf'});
  }
  function downloadPdf13(data,previewToo=false){
    const url=URL.createObjectURL(blobPdf13(data)),a=document.createElement('a');a.href=url;a.download=data.nome;document.body.append(a);a.click();a.remove();
    if(previewToo)window.open(url,'_blank','noopener,noreferrer');
    setTimeout(()=>URL.revokeObjectURL(url),180000);
  }
  gerarPdfAvulso13=async()=>{try{captureDraft();const pdf=await toBase64(gerarPartePdfLocal13(s));downloadPdf13({nome:fileName(s)+'.pdf',base64:pdf});}catch(e){alert('Não foi possível gerar PDF automático: '+e.message);preview();}};
  sigepBaixarCartilha13=async()=>{try{downloadPdf13(await rpc('cartilha13'));}catch(e){alert(e.message);}};
  const ENTREGA_NOTICE=STORAGE_KEY+'-entrega-pendente-v13';
  let entregaAtiva13=false;
  function guardarEntrega13(month,id,pdfLocal=false){
    const notice={month,id,pdfLocal:Boolean(pdfLocal)};
    put(ENTREGA_NOTICE,notice);
    if(localStorage.getItem(ENTREGA_NOTICE)!==JSON.stringify(notice))throw Error('Não foi possível preservar a orientação de assinatura.');
  }
  function lerEntrega13(){
    try{const x=get(ENTREGA_NOTICE);return x&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x.month)&&/^[a-zA-Z0-9-]{8,80}$/.test(x.id)?x:null;}catch(_){return null;}
  }
  function reconhecerEntrega13(month,id){
    const x=lerEntrega13();if(x?.month===month&&x.id===id)localStorage.removeItem(ENTREGA_NOTICE);
  }
  // Recuperar o PDF e o texto da Parte Diária do cache independente do índice do histórico.
  async function entregaLocal13(month,id){
    try{
      const local=await histReadDB('encerramento:'+id);
      if(!local||typeof local.pdf!=='string'||!local.nome||local.month&&local.month!==month)return null;
      let email=local.email||null;
      if(!email&&pendingClose?.id===id&&pendingClose.key===local.key&&key(pack())===local.key)email=envioResumo13_({state:pack().state});
      if(!email){
        const docs=await histReadDB('docs'),hit=Array.isArray(docs)?docs.find(d=>d.key===month+'/'+id+'/0'&&d.entry?.id===id):null;
        if(hit?.entry?.state)email=envioResumo13_(hit.entry);
      }
      return {nome:local.nome,base64:local.pdf,email};
    }catch(_){return null;}
  }
  function invalidarEntregaLocal13(month,id,motivo){
    reconhecerEntrega13(month,id);
    window.dispatchEvent(new CustomEvent('sigep-entrega-invalidada13',{detail:{month,id,motivo}}));
  }
  function retomarEntrega13(){
    const x=lerEntrega13();
    if(x&&!entregaAtiva13&&!closing&&!busy&&!exitSaving&&!blocked&&(x.pdfLocal||!pendingClose&&navigator.onLine&&ready))void entregaDialog13(x.month,x.id,true).catch(e=>status('Não foi possível recuperar o encaminhamento: '+e.message,'err'));
  }
  function gmailParte13(data,withBody=true){
    if(data?.destinatario!=='p3_5bpm@pm.ms.gov.br'||typeof data.assunto!=='string'||typeof data.corpo!=='string')throw Error('Modelo de e-mail da P3 indisponível.');
    const params={authuser:'bpmcoxim@gmail.com',view:'cm',fs:'1',to:data.destinatario,su:data.assunto,body:withBody?data.corpo:''};
    return 'https://mail.google.com/mail/?'+Object.entries(params).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
  }
  // Reservar as abas ainda no gesto de confirmação, antes das operações assíncronas.
  function reservarAbasParte13(){
    const reservar=()=>{
      try{const w=window.open('about:blank','_blank');if(w){w.opener=null;w.document.title='SIGEP — preparando Parte Diária';w.document.body.textContent='Preparando a Parte Diária…';}return w;}catch(_){return null;}
    };
    return {pdf:reservar(),gov:reservar(),used:false};
  }
  function fecharAbasParte13(tabs){
    if(!tabs||tabs.used)return;
    for(const w of [tabs.pdf,tabs.gov])try{if(w&&!w.closed)w.close();}catch(_){}
  }
  function abrirAbaParte13(w,url){
    try{if(w&&!w.closed){w.location.replace(url);return true;}}catch(_){}
    try{window.open(url,'_blank','noopener,noreferrer');}catch(_){}
    // Com noopener, o retorno nulo não distingue abertura bem-sucedida de bloqueio.
    return false;
  }
  async function entregaDialog13(month,id,auto=false,localPdf=null,tabs=null){
    if(entregaAtiva13){fecharAbasParte13(tabs);return;}
    entregaAtiva13=true;
    const novaEntrega=Boolean(localPdf);
    if(!localPdf&&auto&&lerEntrega13()?.id===id)localPdf=await entregaLocal13(month,id);
    let invalidada=false;
    const dialog=document.createElement('dialog');dialog.className='sigep-entrega13';dialog.setAttribute('aria-labelledby','sigep-entrega-titulo13');
    const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e};
    const el=(tag,cls,value='')=>{const e=text(tag,value);e.className=cls;return e};
    const style=text('style',`
      .sigep-entrega13{box-sizing:border-box;width:min(96vw,960px);max-width:96vw;max-height:94dvh;margin:auto;padding:0;border:1px solid #d9e3eb;border-radius:20px;color:#17394d;background:#f5f7fa;box-shadow:0 24px 80px #071b2b66;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow:hidden}
      .sigep-entrega13[open]{display:flex;flex-direction:column}
      .sigep-entrega13::backdrop{background:#071b2bb3}
      .sigep-entrega13 *{box-sizing:border-box}
      .sigep-entrega13 [hidden]{display:none!important}
      .sigep-entrega13 h2,.sigep-entrega13 h3,.sigep-entrega13 p{margin:0}
      .sigep-entrega13 .ent-header{display:block;position:static;flex:none;padding:22px 26px 16px;background:#fff;border-top:5px solid #19753b;border-bottom:1px solid #dce5eb}
      .sigep-entrega13 .ent-kicker{font-size:11px;letter-spacing:.09em;font-weight:700;color:#586e80;text-transform:uppercase}
      .sigep-entrega13 .ent-title{font-size:clamp(18px,2.9vw,24px);line-height:1.25;color:#19753b;margin:4px 0 5px}
      .sigep-entrega13 .ent-sub{font-size:13px;color:#526a7c;line-height:1.4}
      .sigep-entrega13 .ent-body{overflow:auto;min-height:0;padding:20px 24px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:16px;overscroll-behavior:contain}
      .sigep-entrega13 .ent-step{background:#fff;border:1px solid #dce5eb;border-radius:13px;padding:18px;min-width:0;box-shadow:0 2px 4px #17394d04}
      .sigep-entrega13 .ent-stephead{display:flex;align-items:center;gap:9px;margin-bottom:7px}
      .sigep-entrega13 .ent-n{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:#eaf0f7;color:#204e76;font-size:13px;font-weight:700}
      .sigep-entrega13 .ent-step h3{font-size:16px;color:#17394d;line-height:1.25}
      .sigep-entrega13 .ent-help{font-size:13px;color:#4e6475;line-height:1.45;margin-bottom:8px}
      .sigep-entrega13 .ent-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
      .sigep-entrega13 .ent-btn,.sigep-entrega13 .ent-gov{font:inherit;font-size:13px;font-weight:650;line-height:1.35;display:inline-flex;justify-content:center;align-items:center;gap:5px;border:1px solid #cbd8e3;border-radius:8px;padding:9px 13px;text-decoration:none;cursor:pointer;color:#17394d;background:#fff;margin:0;width:auto;min-width:0;min-height:38px}
      .sigep-entrega13 .ent-gov{background:#17394d;color:#fff;border-color:#17394d}
      .sigep-entrega13 .ent-btn:focus-visible,.sigep-entrega13 .ent-gov:focus-visible,.sigep-entrega13 summary:focus-visible{outline:3px solid #5485bb;outline-offset:2px}
      .sigep-entrega13 .ent-btn:disabled{cursor:not-allowed;opacity:.55}
      .sigep-entrega13 .ent-link{font-size:13px;color:#225a87;text-decoration:underline}
      .sigep-entrega13 .ent-file{display:block;max-width:100%;width:100%;padding:16px 10px;border:1.5px dashed #9ab5ca;border-radius:10px;background:#f5f9fd;font:inherit;font-size:13px;color:#17394d;min-height:70px}
      .sigep-entrega13 .ent-file::file-selector-button{border:0;border-radius:5px;background:#e4edf4;color:#17394d;font:inherit;font-weight:650;padding:8px;margin-right:9px;cursor:pointer}
      .sigep-entrega13 .ent-govmark{display:inline-flex;align-items:center;white-space:nowrap;font-size:19px;font-weight:800;letter-spacing:-.045em;line-height:1;background:white;border-radius:5px;padding:5px 7px;margin-right:4px}
      .sigep-entrega13 .ent-file-status{font-size:12px;overflow-wrap:anywhere;color:#526a7c;margin-top:6px}
      .sigep-entrega13 .ent-meta{display:grid;grid-template-columns:58px minmax(0,1fr);gap:3px 7px;font-size:13px;line-height:1.4;margin:3px 0 7px}
      .sigep-entrega13 .ent-meta dt{font-weight:650;color:#526a7c}
      .sigep-entrega13 .ent-meta dd{margin:0;overflow-wrap:anywhere}
      .sigep-entrega13 .ent-message{border-top:1px solid #e6edf2;padding-top:7px;margin-top:7px}
      .sigep-entrega13 .ent-message summary{cursor:pointer;font-size:13px;font-weight:650;color:#225a87}
      .sigep-entrega13 .ent-message pre{font:inherit;font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f6f9;border-radius:7px;padding:10px;margin:9px 0 0;max-height:230px;overflow:auto}
      .sigep-entrega13 .ent-mode{font-size:12px;line-height:1.4;margin-top:7px;color:#526a7c}
      .sigep-entrega13 .ent-code{display:block;font-size:13px;font-weight:650;margin:8px 0}
      .sigep-entrega13 .ent-code input{display:block;width:100%;margin-top:4px;font:inherit;padding:9px;border:1px solid #cbd8e3;border-radius:7px}
      .sigep-entrega13 .ent-status{font-size:13px;line-height:1.4;color:#425d71;padding:8px 10px;background:#f3f6f9;border-radius:7px;margin-bottom:8px}
      .sigep-entrega13 .ent-footer{flex:none;background:#fff;border-top:1px solid #dce5eb;padding:14px 24px;display:grid;gap:7px}
      .sigep-entrega13 .ent-footer-row{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}
      .sigep-entrega13 .ent-send{background:#19753b;border-color:#19753b;color:white;min-width:240px;font-size:14px;min-height:46px;order:2}
      .sigep-entrega13 .ent-info{font-size:13px;line-height:1.4;color:#a52222;overflow-wrap:anywhere;max-height:90px;overflow:auto}
      .sigep-entrega13 .ent-info:empty{display:none}
      .sigep-entrega13 .ent-ok{color:#19753b;font-weight:650}
      .sigep-entrega13 .ent-review{grid-column:1/-1}
      .sigep-entrega13 .ent-progress{display:inline-flex;align-items:center;gap:8px;margin-top:13px;padding:7px 11px;border-radius:7px;background:#eff5fb;color:#254f73;font-size:13px;font-weight:600}
      .sigep-entrega13 .ent-progress::before{content:"→";font-size:17px}
      .sigep-entrega13 .ent-progress.ent-complete::before{content:"✓"}
      .sigep-entrega13 .ent-step.ent-complete{border-color:#8cba9d}
      .sigep-entrega13 .ent-step.ent-complete .ent-n{background:#e4f3e9;color:#196539}
      .sigep-entrega13 .ent-delivery{margin-top:12px}
      .sigep-entrega13 .ent-status{border-left:3px solid #9ab5ca;margin:0 0 8px}
      .sigep-entrega13 .ent-meta{grid-template-columns:65px minmax(0,1fr);gap:6px 10px}
      .sigep-entrega13 .ent-mode{display:inline-block;background:#f4f6f8;border-radius:6px;padding:5px 8px}
      .sigep-entrega13 .ent-btn:not(:disabled):hover{background:#edf3f8}
      .sigep-entrega13 .ent-send:not(:disabled):hover{background:#125d2e}
      .sigep-entrega13 .ent-gov:hover{background:#24536e}
      .sigep-entrega13 input:focus-visible{outline:3px solid #5485bb;outline-offset:3px}
      @media(max-width:680px){.sigep-entrega13 .ent-body{grid-template-columns:minmax(0,1fr);padding:12px;gap:12px}.sigep-entrega13 .ent-header{padding:16px}.sigep-entrega13 .ent-step{padding:15px}.sigep-entrega13 .ent-progress{display:flex}.sigep-entrega13 .ent-footer{padding:12px}}
      @media(max-width:480px){.sigep-entrega13 .ent-header{padding:13px 15px}.sigep-entrega13 .ent-body{padding:10px;gap:8px}.sigep-entrega13 .ent-step{padding:10px}.sigep-entrega13 .ent-footer{padding:10px}.sigep-entrega13 .ent-footer-row{flex-direction:column}.sigep-entrega13 .ent-footer-row .ent-btn{width:100%}}
    `);
    const header=el('header','ent-header'),body=el('div','ent-body'),footer=el('footer','ent-footer'),footerRow=el('div','ent-footer-row');
    const heading=el('h2','ent-title',auto?'Serviço encerrado com sucesso!':'Assinatura e encaminhamento da Parte Diária');heading.id='sigep-entrega-titulo13';
    header.append(el('p','ent-kicker','SIGEP · 5º BPM / PARTE DIÁRIA'),heading,el('p','ent-sub','Falta apenas preparar o documento assinado para encaminhar à P3.'));
    const progresso=el('p','ent-progress','Próximo passo: assine o PDF no Gov.br.');progresso.setAttribute('role','status');header.append(progresso);
    const info=el('p','ent-info');info.setAttribute('role','alert');footer.append(info,footerRow);
    dialog.append(style,header,body,footer);
    function etapa(n,titulo){const section=el('section','ent-step'),head=el('div','ent-stephead');head.append(el('span','ent-n',String(n)),text('h3',titulo));section.append(head);body.append(section);return section;}
    const etapa1=etapa(1,'Assine no Gov.br'),etapa2=etapa(2,'Anexe o PDF assinado'),etapa3=etapa(3,'Confira e envie à P3');
    etapa1.classList.add('ent-sign');etapa2.classList.add('ent-attach');etapa3.classList.add('ent-review');
    const etapa4=el('div','ent-delivery');etapa3.append(etapa4);
    const pdfEstado=el('p','ent-help','Preparando o PDF. Confira o documento antes de assinar.');
    const assinarAcoes=el('div','ent-actions');etapa1.append(pdfEstado,assinarAcoes);
    etapa2.append(el('p','ent-help','Baixe o arquivo assinado no Gov.br e selecione-o abaixo. Limite: 8 MB.'));
    let entregaOcupada=false;
    const bloqueios=new Map();
    function atualizarBotoesEntrega(){for(const [b,disabled] of bloqueios)b.disabled=entregaOcupada||disabled;}
    function bloquearEntrega(b,disabled){bloqueios.set(b,Boolean(disabled));atualizarBotoesEntrega();}
    const btn=(label,fn,host=etapa4)=>{const b=text('button',label);b.type='button';b.className='ent-btn';bloqueios.set(b,false);b.onclick=async()=>{if(entregaOcupada||bloqueios.get(b))return;entregaOcupada=true;atualizarBotoesEntrega();try{await fn();}catch(e){info.textContent=e.message;}finally{entregaOcupada=false;atualizarBotoesEntrega();}};host.append(b);return b};
    let pdfUrl13=null;
    const pdfPreview=el('a','ent-link','Visualizar PDF');pdfPreview.target='_blank';pdfPreview.rel='noopener noreferrer';pdfPreview.hidden=true;assinarAcoes.append(pdfPreview);
    const pdfSave=el('a','ent-link','Baixar PDF');pdfSave.hidden=true;assinarAcoes.append(pdfSave);
    async function prepararPdf13(automatico){
      const data=localPdf||await rpc('pdf13',month,id);
      if(!dialog.isConnected)return;
      const next=URL.createObjectURL(blobPdf13(data));if(pdfUrl13)URL.revokeObjectURL(pdfUrl13);pdfUrl13=next;
      pdfPreview.href=next;pdfPreview.hidden=auto;pdfPreview.style.display=auto?'none':'block';pdfSave.href=next;pdfSave.download=data.nome;pdfSave.hidden=auto;pdfSave.style.display=auto?'none':'block';
      retryPdf.hidden=true;
      if(automatico&&(novaEntrega||!lerEntrega13()?.pdfLocal)){pdfSave.click();}
      pdfEstado.textContent=auto?'PDF pronto. Localize o arquivo em Downloads, confira e assine pelo Gov.br.':'PDF disponível. Confira o documento e assine pelo Gov.br.';
      pdfEstado.className='ent-help ent-ok';info.textContent='';
    }
    const retryPdf=btn('Tentar gerar PDF novamente',async()=>prepararPdf13(true),assinarAcoes);retryPdf.hidden=true;
    const gov=el('a','ent-gov');const govMark=el('span','ent-govmark');govMark.setAttribute('aria-hidden','true');for(const [ch,color] of [['g','#1351b4'],['o','#ffcd07'],['v','#168821'],['.','#1351b4'],['b','#1351b4'],['r','#ffcd07']]){const letter=text('span',ch);letter.style.color=color;govMark.append(letter);}gov.append(govMark,text('span','Assinar no Gov.br'));gov.href='https://assinador.iti.br/';gov.target='_blank';gov.rel='noopener noreferrer';assinarAcoes.prepend(gov);
    let emailPronto=localPdf?.email||null,ultimoEnvio=null,consultaEnvioSeq=0;
    // Adaptar somente a apresentação de resumos antigos ainda não enviados.
    if(emailPronto){const br=v=>String(v||'').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3/$2/$1');emailPronto={...emailPronto,assunto:br(emailPronto.assunto),corpo:String(emailPronto.corpo||'').replace(/^Período:.*$/m,br)};}
    const formatEmail=data=>'De: '+data.remetente+'\nPara: '+data.destinatario+'\nAssunto: '+data.assunto+'\n\n'+data.corpo;
    const meta=el('dl','ent-meta'),metaCampos={};
    for(const [rotulo,k] of [['De','remetente'],['Para','destinatario'],['Assunto','assunto']]){const value=text('dd','—');metaCampos[k]=value;meta.append(text('dt',rotulo),value);}
    const detalhes=el('details','ent-message'),preview=text('pre','Consultando o encaminhamento…');
    detalhes.append(text('summary','Ver mensagem completa'),preview);etapa3.prepend(meta,detalhes);etapa3.prepend(etapa3.querySelector('.ent-stephead'));
    function mostrarEmail13(data){for(const k of Object.keys(metaCampos))metaCampos[k].textContent=data?.[k]||'—';preview.textContent=data?formatEmail(data):'Consultando o encaminhamento…';}
    mostrarEmail13(emailPronto);
    const modoAviso=el('p','ent-mode',emailPronto?'O modo de envio será confirmado antes do encaminhamento.':'');etapa3.insertBefore(modoAviso,etapa4);
    const f=el('input','ent-file');f.type='file';f.accept='.pdf,application/pdf';f.id='sigep-pdf-assinado';f.setAttribute('aria-label','Selecionar PDF assinado pelo Gov.br');etapa2.append(f);
    const arquivoEstado=el('p','ent-file-status','Nenhum PDF assinado selecionado.');arquivoEstado.id='sigep-arquivo-status13';f.setAttribute('aria-describedby',arquivoEstado.id);etapa2.append(arquivoEstado);
    const codigoLabel=el('label','ent-code','Código de autorização do envio');const codigo=document.createElement('input');codigo.type='password';codigo.autocomplete='off';codigo.maxLength=200;codigoLabel.append(codigo);codigoLabel.hidden=true;codigoLabel.style.display='none';etapa4.append(codigoLabel);
    const situacao=el('p','ent-status',pendingClose?.id===id?'Arquivamento no Drive pendente. Você já pode assinar e selecionar o PDF.':'Selecione o PDF assinado e confirme o encaminhamento.');situacao.setAttribute('role','status');etapa4.append(situacao);
    const concluido=data=>['simulado','enviado','envio_incerto','enviando'].includes(data?.status);
    const pdfSelecionadoValido=file=>Boolean(file&&file.size>0&&file.size<=8*1024*1024&&file.name.toLowerCase().endsWith('.pdf'));
    const atualizarBotao=()=>{const data=ultimoEnvio,temAnexo=Boolean(data?.anexo),file=f.files?.[0],novo=Boolean(file),valido=pdfSelecionadoValido(file);arquivoEstado.textContent=novo?(valido?'PDF selecionado: '+file.name:'Selecione um arquivo PDF de até 8 MB.'):temAnexo?'PDF assinado arquivado no Drive.':'Nenhum PDF assinado selecionado.';arquivoEstado.className='ent-file-status'+((valido||temAnexo&&!novo)?' ent-ok':'');bloquearEntrega(enviar,invalidada||!navigator.onLine||pendingClose?.id===id||concluido(data)||(!temAnexo&&!novo)||(novo&&!valido)||(data?.modo==='real'&&!codigo.value.trim()));};
    const enviar=btn('Encaminhar Parte Diária',async()=>{
      info.textContent='';
      if(invalidada||pendingClose?.id===id)throw Error('O arquivamento ainda não foi confirmado.');
      const anterior=ultimoEnvio;
      situacao.textContent='Conferindo autorização e situação do encaminhamento…';
      const atual=await consultarEnvio13();
      if(!atual||invalidada)return;
      if(concluido(atual))return;
      if(anterior&&atual.modo!==anterior.modo)throw Error('A autorização mudou. Confira a tela e confirme novamente.');
      // Se o primeiro clique revelar o modo real, mostrar o código antes de enviar.
      if(atual.modo==='real'&&!codigo.value.trim()){situacao.textContent='Informe o código de autorização e clique em Enviar e-mail à P3.';codigo.focus();return;}
      const file=f.files?.[0];
      if(file&&!pdfSelecionadoValido(file))throw Error('Selecione um PDF de até 8 MB.');
      if(!file&&!atual.anexo)throw Error('Anexe o PDF assinado.');
      const real=atual.modo==='real',token=real?codigo.value:'';
      if(real&&!token.trim())throw Error('Informe o código de autorização.');
      if(!confirm(real?'Enviar a Parte Diária com o PDF assinado para '+atual.destinatario+'?':'Confirmar a simulação de encaminhamento? Nenhum e-mail real será enviado.'))return;
      try{
        let sha=atual.anexo?.sha256;
        if(file){
          situacao.textContent='Arquivando PDF assinado…';
          const gravado=await rpc('anexarAssinado13',month,id,await toBase64(file),true);
          if(gravado?.status!=='assinatura_declarada_conferida'||!gravado.sha256)throw Error('Anexo não confirmado.');
          sha=gravado.sha256;
        }
        if(!sha||invalidada)throw Error('Anexo não confirmado. Confira novamente.');
        situacao.textContent=real?'Enviando a Parte Diária…':'Registrando simulação…';
        // A autorização, o hash do anexo e a idempotência são revalidados pelo servidor.
        const recibo=await rpc('encaminharP313',month,id,sha,atual.modo,token,true);
        if(!recibo||recibo.status!==(real?'enviado':'simulado'))throw Error('Resultado não confirmado. Consulte a situação antes de repetir.');
        f.value='';
        aplicarEnvio13({...atual,...recibo,destinatario:recibo.destino||atual.destinatario,modo:atual.modo});
      }catch(e){try{await consultarEnvio13();}catch(_){}throw e;}
      finally{codigo.value='';}
    },footerRow);enviar.classList.add('ent-send');bloquearEntrega(enviar,true);
    function atualizarProgresso13(){
      const file=f.files?.[0],valido=pdfSelecionadoValido(file);
      const pronto=Boolean(valido||ultimoEnvio?.anexo&&!file);
      const finalizado=['enviado','simulado'].includes(ultimoEnvio?.status);
      etapa2.classList.toggle('ent-complete',pronto);etapa3.classList.toggle('ent-complete',finalizado);
      progresso.textContent=invalidada?'Confira os dados do serviço antes de continuar.':finalizado?(ultimoEnvio.status==='enviado'?'Encaminhamento concluído.':'Simulação concluída — nenhum e-mail foi enviado.'):pronto?'PDF selecionado. Confira o e-mail e encaminhe à P3.':'Próximo passo: assine no Gov.br e anexe o PDF assinado.';
      progresso.classList.toggle('ent-complete',finalizado);
    }
    f.addEventListener('change',()=>{atualizarBotao();atualizarProgresso13();});codigo.addEventListener('input',atualizarBotao);
    const arquivoAcoes=el('div','ent-actions');etapa2.append(arquivoAcoes);const baixarAssinado=btn('Baixar PDF assinado arquivado',async()=>downloadPdf13(await rpc('baixarAssinado13',month,id)),arquivoAcoes);baixarAssinado.hidden=true;bloquearEntrega(baixarAssinado,true);
    function aplicarEnvio13(data){
      if(!dialog.isConnected||invalidada)return;
      ultimoEnvio=data;emailPronto=data;mostrarEmail13(data);
      const real=data.modo==='real',fim=concluido(data);
      modoAviso.textContent=real?'Envio direto pela conta de Coxim.':'Modo de teste — nenhum e-mail real será enviado.';
      modoAviso.style.color=real?'#19753b':'#91600c';enviar.textContent=real?'Enviar e-mail à P3':'Simular envio à P3';
      codigoLabel.hidden=!real||fim;codigoLabel.style.display=real&&!fim?'block':'none';
      f.disabled=fim;codigo.disabled=fim;
      situacao.textContent=data.erroAnexo||(data.status==='enviado'?'E-mail enviado pelo serviço de e-mail em '+new Date(data.enviadoEm).toLocaleString('pt-BR',{timeZone:'America/Campo_Grande'})+'.':data.status==='simulado'?'Simulação registrada. Nenhum e-mail real enviado.':fim?'Tentativa de envio sem confirmação. Consulte o administrador; não reenvie.':data.anexo?'PDF assinado arquivado. Confira antes de encaminhar.':'Selecione o PDF assinado.');
      baixarAssinado.hidden=!data.anexo;bloquearEntrega(baixarAssinado,!data.anexo);atualizarBotao();atualizarProgresso13();
    }
    let consultaAtiva13=null;
    async function consultarEnvio13(){
      if(invalidada)throw Error('Encerramento não confirmado. Não encaminhe este PDF.');
      if(pendingClose?.id===id){situacao.textContent='Aguardando arquivamento. Você já pode assinar e selecionar o PDF.';atualizarBotao();return null;}
      if(consultaAtiva13)return consultaAtiva13;
      const seq=++consultaEnvioSeq;
      consultaAtiva13=(async()=>{const data=await rpc('envioStatus13',month,id);if(!dialog.isConnected||invalidada||seq!==consultaEnvioSeq)return null;aplicarEnvio13(data);return data;})();
      try{return await consultaAtiva13;}finally{consultaAtiva13=null;}
    }
    const done=btn('Voltar ao sistema',()=>{if(auto&&!pdfUrl13&&!invalidada)throw Error('O PDF ainda não foi confirmado. Utilize a opção de tentar novamente.');if(pendingClose?.id!==id)reconhecerEntrega13(month,id);dialog.close();},footerRow);dialog.addEventListener('cancel',e=>e.preventDefault());dialog.addEventListener('close',()=>{if(pdfUrl13){const url=pdfUrl13;setTimeout(()=>URL.revokeObjectURL(url),180000);}entregaAtiva13=false;dialog.remove();});
    document.body.append(dialog);dialog.showModal();
    // Apenas observar a conclusão local do arquivamento. Não consultar o Drive a cada intervalo.
    let estavaPendente=pendingClose?.id===id;
    const invalidar=e=>{if(e.detail?.id!==id||e.detail?.month!==month)return;invalidada=true;consultaEnvioSeq++;f.disabled=true;codigo.disabled=true;bloquearEntrega(baixarAssinado,true);atualizarBotao();info.textContent=e.detail.motivo+' Não encaminhe este PDF. Encerre novamente após conferir os dados.';situacao.textContent='Encerramento não confirmado.';atualizarProgresso13();};
    window.addEventListener('sigep-entrega-invalidada13',invalidar);
    const observar=()=>{
      if(invalidada)return;
      const pendente=pendingClose?.id===id;
      if(estavaPendente&&!pendente){situacao.textContent='Serviço arquivado. Selecione o PDF assinado e confirme o encaminhamento.';if(!emailPronto)void consultarEnvio13().catch(e=>{situacao.textContent=e.message;});}
      estavaPendente=pendente;atualizarBotao();
    };
    const timer=setInterval(observar,1000);
    dialog.addEventListener('close',()=>{clearInterval(timer);window.removeEventListener('sigep-entrega-invalidada13',invalidar);},{once:true});
    if((!emailPronto||!auto)&&!estavaPendente)void consultarEnvio13().catch(e=>{situacao.textContent=e.message;});
    else atualizarBotao();
    if(auto){try{
      await prepararPdf13(true);
      if(dialog.isConnected&&pdfUrl13&&(novaEntrega||!lerEntrega13()?.pdfLocal)){
        abrirAbaParte13(tabs?.pdf,pdfUrl13);
        abrirAbaParte13(tabs?.gov,gov.href);
        if(tabs)tabs.used=true;
      }else fecharAbasParte13(tabs);
    }catch(e){fecharAbasParte13(tabs);retryPdf.hidden=false;pdfEstado.textContent='PDF ainda não confirmado. Tente novamente.';info.textContent='PDF automático não confirmado: '+e.message+' Use a opção de tentar novamente.';}}
    else{try{await prepararPdf13(false);}catch(e){retryPdf.hidden=false;info.textContent=e.message;}}
  }

  async function preencherNumero13(){
    if(!s.assumidoEm||s.num?.trim()||!s.ini||!navigator.onLine)return;
    const year=s.ini.slice(0,4),id=localServiceId;
    const data=await rpc('sugerirNumero13',year,id);
    if(localServiceId===id&&s.ini.slice(0,4)===year&&!s.num?.trim()&&data?.year===year&&data?.serviceId===id&&/^\d+$/.test(data.num)){s.num=data.num;save();renderPreservingFocus();}
  }

  // Catálogo fictício: pesquisa em memória, cache IndexedDB e Drive como fonte de referência.
  // A fila de gravações fica separada do rascunho e só é descartada após confirmação.
  const prePrefix=STORAGE_KEY+'-pre-cadastro-',preMilPrefix=STORAGE_KEY+'-pre-militar-grupo-';
  const preGroup=p=>p.grupo||'pessoas';
  const preKey=p=>JSON.stringify([preGroup(p),p.doc]);
  const preStorageKey=p=>p.grupo?preMilPrefix+preKey(p):prePrefix+p.doc;
  const preDBName=STORAGE_KEY+'-cache-catalogo';
  let preCatalog={version:1,revision:-1,rows:[]},prePending=new Map(),preBusy=false,preError='',preCacheWarning='',preRetryTimer=null,preLastDoc='',preLastName='',preLastGroup='pessoas';
  const PRE_SEND_DELAY=60000,PRE_RETRY_DELAY=30000;
  function preNorm(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ')}
  function preItem(p){
    if(!p||typeof p!=='object')return null;
    const nome=String(p.nome||'').trim().replace(/\s+/g,' '),doc=preNorm(p.doc),cat=String(p.cat||''),grad=cat==='PM'?String(p.grad||'').trim():'';
    if(nome.length<2||nome.length>150||!/\p{L}/u.test(nome)||/[\u0000-\u001f]/.test(nome)||!doc||doc.length>80||/[\u0000-\u001f]/.test(doc)||!['V','PS','PM'].includes(cat))return null;
    if(grad&&!/^(Cel|Ten Cel|TC|Maj|Cap|1º Ten|2º Ten|Asp Of|Asp|Cad|Subten|1º Sgt|2º Sgt|3º Sgt|Cb|Sd|Al Sd|Al Cb|Al Sgt|Al Of) PM$/i.test(grad))return null;
    const grupo=p.grupo||'pessoas';if(!['pessoas','permanencia','chaves'].includes(grupo)||grupo!=='pessoas'&&cat!=='PM')return null;
    return {nome,doc,cat,grad,...(grupo==='pessoas'?{}:{grupo})};
  }
  function preKeys(){return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k&&(k.startsWith(prePrefix)||k.startsWith(preMilPrefix)))}
  function preQueueRead(k){
    const raw=localStorage.getItem(k);if(!raw)return null;
    try{
      const x=JSON.parse(raw),item=preItem(x);
      if(!item||k!==preStorageKey(item))return null;
      return {k,raw,item,dueAt:Number.isSafeInteger(x.dueAt)&&x.dueAt>=0?x.dueAt:0};
    }catch(_){return null;}
  }
  // O horário de envio fica salvo junto ao item local, inclusive após reabrir a página.
  // A sincronização periódica e a reconexão respeitam o mesmo horário.
  function preSchedulePending(retryOverdue=false){
    if(preRetryTimer!==null){clearTimeout(preRetryTimer);preRetryTimer=null;}
    if(preBusy||exitSaving||!navigator.onLine)return;
    try{
      const now=Date.now(),items=preKeys().map(preQueueRead).filter(Boolean);
      if(!items.length)return;
      const delay=Math.min(...items.map(x=>x.dueAt>now?x.dueAt-now:retryOverdue?PRE_RETRY_DELAY:0));
      preRetryTimer=setTimeout(()=>{preRetryTimer=null;void syncPreCatalog()},Math.max(0,delay));
    }catch(e){preError='Não foi possível agendar o envio: '+e.message;preStatus();}
  }
  function preLoadPending(){
    const next=new Map();
    try{for(const k of preKeys()){const raw=localStorage.getItem(k);if(!raw)continue;let item;try{item=preItem(JSON.parse(raw))}catch(_){}if(item&&k===preStorageKey(item))next.set(preKey(item),item)}prePending=next;}
    catch(e){preError='Não foi possível recuperar a fila local de pré-cadastros.';}
  }
  function preValidateCatalog(data){
    if(!data||data.version!==1||!Number.isSafeInteger(data.revision)||data.revision<0||!Array.isArray(data.rows)||data.rows.length>5000)throw Error('Catálogo de pré-cadastros inválido.');
    const rows=data.rows.map(preItem);
    if(rows.some(p=>!p)||new Set(rows.map(preKey)).size!==rows.length)throw Error('Dados do catálogo de demonstração incompatíveis.');
    return {version:1,revision:data.revision,rows};
  }
  function preOpenDB(){
    return new Promise((resolve,reject)=>{
      if(typeof indexedDB==='undefined'){reject(Error('Armazenamento local indisponível'));return;}
      const req=indexedDB.open(preDBName,1);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('catalogo'))db.createObjectStore('catalogo')};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('Falha no cache'));req.onblocked=()=>reject(Error('Cache ocupado'));
    });
  }
  async function preReadDB(){
    const db=await preOpenDB();
    try{return await new Promise((resolve,reject)=>{
      const req=db.transaction('catalogo','readonly').objectStore('catalogo').get('snapshot');
      req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
    });}finally{db.close();}
  }
  async function preWriteDB(data){
    const db=await preOpenDB();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction('catalogo','readwrite'),store=tx.objectStore('catalogo'),get=store.get('snapshot');
      get.onsuccess=()=>{if(!get.result||!Number.isSafeInteger(get.result.revision)||get.result.revision<=data.revision)store.put(data,'snapshot')};
      tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Falha no cache'));tx.onabort=()=>reject(tx.error||Error('Cache não gravado'));
    });}finally{db.close();}
  }
  function preStatus(){
    const el=$('preCadastroStatus');if(!el)return;
    const formDoc=preNorm($('pd-0')?.value),formName=preNorm($('pn-0')?.value);
    const hasForm=Boolean(formDoc||formName);
    const aviso=!hasForm&&entradaCadastroAviso13?.serviceId===localServiceId?entradaCadastroAviso13:null;
    const visita=aviso&&s.people.find(p=>p._sigepId===aviso.id);
    if(aviso&&!aviso.saved){sigepCadastroAviso13(el,'erro','Entrada ainda não confirmada no armazenamento local.');return;}
    const doc=hasForm?formDoc:visita?preNorm(visita.doc):preLastGroup==='pessoas'?preLastDoc:'',name=hasForm?formName:visita?preNorm(visita.nome):preLastGroup==='pessoas'?preLastName:'';
    const confirmed=preCatalog.rows.find(p=>!p.grupo&&p.doc===doc&&preNorm(p.nome)===name);
    const queued=prePending.get(preKey({doc})),pending=queued&&preNorm(queued.nome)===name?queued:null;
    const relevantError=preError&&preLastGroup==='pessoas'&&doc===preLastDoc&&name===preLastName;
    if(relevantError)sigepCadastroAviso13(el,'erro',preError);
    else if(pending)sigepCadastroAviso13(el,'ok','salvo neste navegador; envio ao Drive pendente.');
    else if(confirmed)sigepCadastroAviso13(el,'ok','confirmado no Drive.');
    else if(visita&&aviso.saved)sigepCadastroAviso13(el,'ok',doc?'entrada salva neste navegador; confirmação do cadastro pendente.':'entrada salva neste navegador; documento não informado.');
    else if(!navigator.onLine)sigepCadastroAviso13(el,'info','Sem conexão — consulte os cadastros locais.');
    else if(preCacheWarning)sigepCadastroAviso13(el,'info',preCacheWarning);
    else sigepCadastroAviso13(el);
  }
  function preNotify(){
    preStatus();if(typeof atualizarSugestoesPreCadastro==='function')atualizarSugestoesPreCadastro();
    if(typeof milAtualizarAvisos13==='function')milAtualizarAvisos13();
  }
  const preInit=(async()=>{
    preLoadPending();
    try{const cached=await preReadDB();if(cached)preCatalog=preValidateCatalog(cached);}
    catch(_){preCacheWarning='Cache persistente indisponível; os cadastros serão carregados do Drive quando houver conexão.';}
    preNotify();
  })();
  function preCombinedRows(){
    const map=new Map(preCatalog.rows.map(p=>[preKey(p),p]));
    for(const [doc,p] of prePending){const old=map.get(doc);if(!old||preNorm(old.nome)===preNorm(p.nome))map.set(doc,p);}
    return [...map.values()];
  }
  function preExact(q,field){
    const query=preNorm(q);if(query.length<3)return null;
    const matches=preCombinedRows().filter(p=>!p.grupo&&preNorm(p[field])===query);
    return matches.length===1?matches[0]:null;
  }
  function preLocalSearch(q){
    const query=preNorm(q);if(query.length<3)return {rows:[],total:0};
    const rows=preCombinedRows().filter(p=>!p.grupo&&(preNorm(p.nome).includes(query)||p.doc.includes(query))).sort((a,b)=>{
      const score=p=>p.doc===query||preNorm(p.nome)===query?0:preNorm(p.nome).startsWith(query)||p.doc.startsWith(query)?1:2;
      return score(a)-score(b)||a.nome.localeCompare(b.nome,'pt-BR');
    });
    return {rows:rows.slice(0,8),total:rows.length};
  }
  async function preRefresh(){
    const data=await rpc('listarPreCadastros',preCatalog.revision);
    if(data?.unchanged===true){
      if(data.version!==1||data.revision!==preCatalog.revision||preCatalog.revision<0)throw Error('Confirmação do catálogo inválida.');
    }else{
      preCatalog=preValidateCatalog(data);
      try{await preWriteDB(preCatalog);preCacheWarning='';}
      catch(_){preCacheWarning='Catálogo disponível nesta sessão; o navegador não conseguiu guardar a cópia para a próxima abertura.';}
    }
    preNotify();
  }
  async function syncPreCatalog(force=false){
    if(!navigator.onLine||preBusy||exitSaving&&!force)return;
    preBusy=true;clearTimeout(preRetryTimer);preRetryTimer=null;
    try{
      await preInit;
      preLoadPending();
      const confirmed=[],errors=[];
      const due=preKeys().map(preQueueRead).filter(x=>x&&(force||x.dueAt<=Date.now())).sort((a,b)=>a.dueAt-b.dueAt);
      for(const queued of due.slice(0,20)){
        // Uma edição em outra aba pode ter alterado o prazo desde a leitura inicial.
        const current=preQueueRead(queued.k);if(!current||!force&&current.dueAt>Date.now())continue;
        const {k,raw,item}=current;
        try{
          const data=await rpc('salvarPreCadastro',item);if(data?.saved!==true)throw Error('Pré-cadastro não confirmado.');
          confirmed.push({k,raw,item});
        }catch(e){errors.push(String(e.message||e));}
      }
      try{
        await preRefresh();
        // A confirmação do Drive e a presença no catálogo permitem limpar a fila.
        for(const {k,raw,item} of confirmed){
          if(preCatalog.rows.some(p=>preKey(p)===preKey(item)&&preNorm(p.nome)===preNorm(item.nome)&&p.cat===item.cat&&p.grad===item.grad)&&localStorage.getItem(k)===raw)localStorage.removeItem(k);
        }
      }catch(e){errors.push('Não foi possível atualizar o catálogo do Drive: '+e.message);}
      preError=errors.length?errors[0]:'';
    }catch(e){preError='Não foi possível sincronizar os pré-cadastros: '+e.message;}
    finally{preBusy=false;preLoadPending();preNotify();preSchedulePending(true);}
  }
  preCadastroBuscarLocal=preLocalSearch;
  preCadastroExato13=preExact;
  preCadastroMilitares13=(grupo='permanencia')=>preCombinedRows().filter(p=>p.cat==='PM'&&p.grupo===grupo).map(p=>({nome:p.nome,mat:p.doc,grad:p.grad||''}));
  preCadastroAtualizarStatus=preStatus;
  preCadastroSituacao13=(p)=>{
    const doc=preNorm(p.doc),nome=preNorm(p.nome),grupo=p.grupo||'permanencia',key=preKey({doc,grupo}),confirmed=preCatalog.rows.find(r=>preKey(r)===key),pending=prePending.get(key);
    if([confirmed,pending].some(r=>r&&(preNorm(r.nome)!==nome||r.cat!=='PM')))return {estado:'erro',detalhe:'Matrícula associada a outra identificação. Confira os dados.'};
    if(pending)return {estado:preError&&preLastGroup===grupo&&preLastDoc===doc?'erro':'ok',detalhe:preError&&preLastGroup===grupo&&preLastDoc===doc?'Salvo localmente; envio não confirmado. '+preError:'salvo neste navegador; envio ao Drive pendente.'};
    if(confirmed)return {estado:'ok',detalhe:'confirmado no Drive.'};
    if(preError&&preLastGroup===grupo&&preLastDoc===doc)return {estado:'erro',detalhe:preError};
    return null;
  };
  preCadastroRegistrar=(p,automatic=false)=>{
    const item=preItem(p);if(!item){preLastDoc='';preLastName='';preError='Informe nome e documento válidos, usando dados fictícios na homologação.';preNotify();return false;}
    preLastDoc=item.doc;preLastName=preNorm(item.nome);preLastGroup=preGroup(item);
    // Documento é a chave: homônimos com documentos diferentes são pessoas distintas.
    const key=preKey(item),confirmed=preCatalog.rows.find(r=>preKey(r)===key),pending=prePending.get(key);
    const existing=confirmed||pending;
    if(existing&&(preNorm(existing.nome)!==preNorm(item.nome)||item.cat==='PM'&&existing.cat!=='PM')){
      preError='Documento já associado a outro nome. Confira os dados antes de continuar.';preNotify();return false;
    }
    // O preenchimento automático nunca modifica uma identificação já confirmada.
    if(automatic&&confirmed&&!pending){preError='';preNotify();return true;}
    if(pending&&JSON.stringify(pending)===JSON.stringify(item)){preNotify();return true;}
    if(!pending&&confirmed&&JSON.stringify(confirmed)===JSON.stringify(item)){preError='';preNotify();return true;}
    try{
      const raw=JSON.stringify({...item,dueAt:Date.now()+PRE_SEND_DELAY});
      localStorage.setItem(preStorageKey(item),raw);
      if(localStorage.getItem(preStorageKey(item))!==raw)throw Error('Gravação local não confirmada.');
      prePending.set(key,item);preError='';preNotify();preSchedulePending();return true;
    }catch(e){preError='Entrada preservada, mas o pré-cadastro não foi salvo: '+e.message;preNotify();return false;}
  };
  window.addEventListener('storage',e=>{if(e.key===null||(e.key?.startsWith(prePrefix)||e.key?.startsWith(preMilPrefix))){preLoadPending();preNotify();preSchedulePending();}});
  
  let rev=0, synced='', baseCloud=null, ready=false, busy=false, closing=false, blocked=false, pendingClose=null, remoteCandidate=null, exitSaving=false;

  const cloudIndicator=document.createElement('small');
  cloudIndicator.id='cloudIndicator';cloudIndicator.setAttribute('role','status');cloudIndicator.setAttribute('aria-live','polite');
  cloudIndicator.style.cssText='justify-self:end;text-align:right;font-size:13px;color:#c5d7e6';
  document.querySelector('header').append(cloudIndicator);
  const exitButton=document.createElement('button');exitButton.type='button';exitButton.className='secondary';exitButton.textContent='Sair do sistema';
  // Sair é diferente de encerrar o serviço: persistir o rascunho atual, sem fechar o turno.
  async function flushBeforeExit(){
    if(!navigator.onLine)throw Error('Sem internet. Reconecte para salvar no Drive antes de sair.');
    if(!persist())throw Error('Falha ao salvar o rascunho neste navegador.');
    // Aguarda operações que já estavam em andamento, sem iniciar um encerramento de turno.
    const deadline=Date.now()+90000;
    while(busy||closing||preBusy||keyBusy){
      if(Date.now()>=deadline)throw Error('Ainda há salvamento em andamento. Tente sair novamente.');
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    if(conflict||blocked||pendingClose||get(PENDING))throw Error('Há conflito ou encerramento pendente. Regularize antes de sair.');
    if(!ready)await boot();
    if(!ready||blocked||conflict||pendingClose)throw Error('Não foi possível confirmar a conexão com o Drive.');
    lock(true);
    // Uma resposta pode confirmar uma operação anterior; reenviar alterações que surgiram depois.
    for(let i=0;i<3;i++){
      const confirmed=await sync();
      if(confirmed===false||!ready||blocked||conflict)throw Error('Salvamento do serviço não confirmado. Confira as informações.');
      if(!pendingSync&&baseCloud&&sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))break;
      if(i===2)throw Error('Ainda existem alterações do serviço aguardando salvamento.');
    }
    // Ignora o prazo normal de um minuto no logout e esvazia a fila por lotes.
    await preInit;
    for(let i=0;i<250;i++){
      preLoadPending();
      const before=preKeys().length;
      if(!before)break;
      await syncPreCatalog(true);
      const after=preKeys().length;
      if(preError||after>=before)throw Error('Há cadastros ainda não confirmados no Drive. '+(preError||'Tente novamente.'));
    }
    if(keyQueue().length&&!await keyFlush(true))throw Error('Cadastros ou operações de chaves não confirmados. '+keyError);
    if(keyQueue().length)throw Error('Ainda existem operações de chaves pendentes.');
    if(preKeys().length||!navigator.onLine||!persist()||!ready||blocked||conflict||pendingClose||pendingSync||!baseCloud||!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))throw Error('Ainda existem dados pendentes. O acesso foi mantido.');
  }
  exitButton.addEventListener('click',async()=>{
    if(exitSaving||!confirm('Salvar todas as alterações no Drive e sair do SIGEP? O serviço continuará em andamento.'))return;
    exitSaving=true;exitButton.disabled=true;exitButton.textContent='Salvando no Drive…';
    clearTimeout(preRetryTimer);preRetryTimer=null;
    try{
      await flushBeforeExit();
      const r=await fetch('/sair',{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000)});
      if(!r.ok||new URL(r.url).pathname!=='/entrar')throw Error('Saída não confirmada.');
      bloquearSessao13();
    }catch(e){
      alert('Não foi possível sair com confirmação do Drive. '+e.message+' Seus dados locais foram preservados.');
      exitSaving=false;exitButton.disabled=false;exitButton.textContent='Sair do sistema';
      lock(Boolean(pendingClose));preSchedulePending();scheduleClose13();
    }
  });
  document.querySelector('header').append(exitButton);
  // Revalida a sessão ao voltar à aba. Não confundir falta de rede com sessão inválida.
  let checandoSessao13=false;
  const checkSession=async()=>{
    if(exitSaving||sessaoRevogada13||checandoSessao13||!navigator.onLine)return;
    checandoSessao13=true;
    try{
      const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(r.status===401)bloquearSessao13();
      // Falha de rede ou do servidor não é prova de revogação.
    }catch(_){}finally{checandoSessao13=false;}
  };
  setInterval(()=>{if(!document.hidden)void checkSession();},60000);
  window.addEventListener('online',()=>void checkSession());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkSession()});
  window.addEventListener('pageshow',()=>void checkSession());
  const panelCloud=document.createElement('section');
  panelCloud.className='panel';
  panelCloud.style.display='none';
  panelCloud.innerHTML='<p id="cloudStatus" role="status" aria-live="polite" style="margin:0"></p><button class="secondary" type="button" id="cloudRestore" hidden>Recuperar versão da nuvem</button>';
  document.querySelector('main').insertBefore(panelCloud,$('app'));
  const status=(message,level='wait')=>{
    const el=$('cloudStatus');
    if(level==='ok'){cloudIndicator.textContent='Sincronizado';cloudIndicator.style.color='#c7edcc';}
    else if(level==='err'){cloudIndicator.textContent=!navigator.onLine?'Sem internet — confira o salvamento local':'Falha no salvamento';cloudIndicator.style.color='#ffd4c9';}
    else{cloudIndicator.textContent='Sincronizando…';cloudIndicator.style.color='#c5d7e6';}
    // Sem quadro de armazenamento na rotina normal. Exibir apenas falhas
    // ou encerramento pendente, preservando os avisos durante novas tentativas.
    const needsAttention=level==='err'||(level==='wait'&&Boolean(pendingClose));
    if(level==='ok'){panelCloud.style.display='none';el.textContent='';return;}
    if(!needsAttention&&panelCloud.style.display==='none')return;
    if(needsAttention)panelCloud.style.display='';
    el.textContent=message;
    el.style.color=level==='err'?'#9c343b':'#8a5700';
  };
  const refreshLocalStatus=refreshSaveStatus;
  refreshSaveStatus=function(){
    refreshLocalStatus();
    if(storageProblem||conflict){cloudIndicator.textContent='Falha no salvamento local';cloudIndicator.style.color='#ffd4c9';}
    else if(!navigator.onLine){cloudIndicator.textContent='Sem internet — salvo localmente';cloudIndicator.style.color='#ffe0a0';}
    else if(ready&&!busy&&!closing&&!blocked){try{const changed=!baseCloud||!sigepEqual_(sigepContent_(localSnapshot()),sigepContent_(baseCloud));cloudIndicator.textContent=changed?'Aguardando sincronização':'Sincronizado';cloudIndicator.style.color=changed?'#c5d7e6':'#c7edcc';}catch(_){}}
  };
  window.addEventListener('offline',()=>refreshSaveStatus());
  function lock(on){$('app').inert=on;$('nav').inert=on;$('cloudRestore').disabled=on;}
  function mark(x,r){
    baseCloud=sigepNormalize_(x);rev=r;synced=key(baseCloud);
    try{put(META,{rev:r,key:synced,base:baseCloud});}catch(e){status('Dados enviados, mas não foi possível registrar a base de recuperação neste navegador.','err');}
  }
  function apply(x, destino=tab){
    if(!x||x.version!==1||!x.state||!Array.isArray(x.history)||!Array.isArray(x.state.people)||!Array.isArray(x.state.docs)||!Array.isArray(x.state.rot)||x.state.rot.length!==activities.length)throw Error('Formato remoto incompatível.');
    const n=sigepNormalize_(x);
    if(localStorage.getItem(STORAGE_KEY)!==lastRaw)throw Error('Outra aba alterou o armazenamento local.');
    const raw=JSON.stringify({...n,tab:destino});localStorage.setItem(STORAGE_KEY,raw);
    if(localStorage.getItem(STORAGE_KEY)!==raw)throw Error('Não foi possível confirmar a gravação local.');
    lastRaw=raw;localBase=sigepCopy_(n);adoptLocalSnapshot(n);tab=destino;
    storedTime=n.savedAt||'';dirty=false;auto=true;conflict=false;storageProblem='';
    notifyLocal();if(destino==='Histórico'&&$('histResults'))refreshSaveStatus();else renderPreservingFocus();
  }
  function blockRemote(remote,why){ready=false;blocked=true;remoteCandidate=remote;$('cloudRestore').hidden=!remote.snapshot;status(why+' Nenhum registro foi sobrescrito. A recuperação preservará uma cópia local automaticamente antes da substituição.','err');}
  async function boot(){
    if(busy||closing)return;busy=true;lock(true);status('Consultando o Google Drive do BPM…');
    try{
      if(conflict)throw Error('O armazenamento local não está disponível ou há conflito entre abas.');
      const hadLocal=Boolean(lastRaw),local=pack(),meta=get(META);pendingClose=get(PENDING);
      const remote=await rpc('lerNuvem');
      if(Number.isSafeInteger(remote?.historyRevision))lastHistoryRevision=remote.historyRevision;
      if(!remote||remote.schema!==2||!Number.isSafeInteger(remote.revision))throw Error('Servidor mensal ainda não implantado. Preserve os dados locais.');
      let archived=null;
      if(pendingClose&&remote.snapshot){
        const month=pendingClose.month||(local.state.ini||pendingClose.closedAt).slice(0,7);
        archived=await rpc('lerHistorico',month,pendingClose.id);
        if(!archived&&Number.isSafeInteger(pendingClose.revision??meta?.rev)&&remote.revision!==(pendingClose.revision??meta.rev)){
          // Uma revisão diferente só libera o rascunho depois de confirmar que o ID
          // do encerramento não foi arquivado. A cópia local continua disponível.
          protectLocalVersions(local,remote.snapshot);
          invalidarEntregaLocal13(month,pendingClose.id,'Outra sessão atualizou o serviço.');localStorage.removeItem(PENDING);pendingClose=null;
          status('Encerramento não efetuado: outra sessão atualizou o serviço. Revise os registros antes de encerrar novamente.','err');
        }
      }
      if(pendingClose&&archived&&remote.snapshot){
        if(pendingClose.key!==key(local)||!sigepEqual_(archived.state,local.state))return blockRemote(remote,'Encerramento localizado, mas os dados locais divergem.');
        guardarEntrega13((archived.state.ini||archived.closedAt).slice(0,7),archived.id,pendingClose.pdfLocal);
        apply(remote.snapshot);mark(remote.snapshot,remote.revision);localStorage.removeItem(PENDING);pendingClose=null;rememberSync(null);
      }else if(remote.snapshot){
        const rr=sigepNormalize_(remote.snapshot);
        if(!hadLocal||sigepEqual_(sigepContent_(local),sigepContent_(rr))){
          apply(rr);mark(rr,remote.revision);
        }else if(meta?.base&&Number.isSafeInteger(meta.rev)&&meta.rev<=remote.revision&&meta.key===key(meta.base)){
          // Reutiliza a base confirmada para preservar as edições realizadas offline.
          baseCloud=sigepNormalize_(meta.base);rev=meta.rev;synced=key(baseCloud);
          if(!pendingClose&&sigepEqual_(sigepContent_(local),sigepContent_(baseCloud))){apply(rr);mark(rr,remote.revision);}
        }else{
          let rawLocal=null;try{rawLocal=lastRaw?JSON.parse(lastRaw):null}catch(_){}
          const migration=legacyBaseDecision(meta,local,rawLocal,remote);
          if(migration==='remote-base'){
            mark(rr,remote.revision);
          }else if(migration==='local-confirmed'&&!pendingClose){
            // Rascunho local comprovadamente já confirmado na versão anterior.
            // A nuvem pode ter avançado desde então. Guardar o original antes de atualizar.
            protectLocalVersions(rawLocal||local,rr);apply(rr);mark(rr,remote.revision);
          }else return blockRemote(remote,'Há alterações locais e remotas sem uma base de comparação confirmada.');
        }
      }else{
        if(meta&&meta.rev>0)return blockRemote(remote,'O estado remoto desapareceu. Não foi recriado automaticamente.');
        if(local.history.length)return blockRemote(remote,'Há histórico local sem migração confirmada.');
        mark(sigepNormalize_({version:1,archiveVersion:2,state:blank(),drafts:{Pessoas:null,Documentos:null},history:[],serviceId:'primeiro'}),0);
      }
      ready=true;blocked=false;remoteCandidate=null;$('cloudRestore').hidden=true;
      // A abertura e a reconexão não definem nem atualizam o período do serviço.
      if(!pendingClose&&!exitSaving)await preencherNumero13();
      status(pendingClose?'Encerramento pendente: o sistema tentará novamente automaticamente. Não altere o serviço.':key(pack())===synced?'Nuvem conectada. Nenhuma alteração pendente.':'Dados locais aguardando sincronização.',key(pack())===synced&&!pendingClose?'ok':'wait');
    }catch(e){ready=false;status('Nuvem indisponível: '+e.message+' — preserve os dados locais.','err');}
    finally{busy=false;lock(false);if(pendingClose){$('app').inert=true;$('nav').inert=true;scheduleClose13();}}
  }
  async function sync(){
    if(!ready||busy||closing||blocked||pendingClose||conflict||!baseCloud)return;
    if(!persist()){status('Falha local. A sincronização foi suspensa para evitar conflitos.','err');return;}
    let sent=pack(),base=copy(baseCloud),revision=rev;
    if(pendingSync&&(pendingSync.revision!==revision||!sigepEqual_(sigepContent_(pendingSync.base),sigepContent_(base))||sigepEpoch_(pendingSync.sent)!==sigepEpoch_(sent)))rememberSync(null);
    if(pendingSync){sent=copy(pendingSync.sent);base=copy(pendingSync.base);revision=pendingSync.revision;}
    const changed=Boolean(pendingSync)||!sigepEqual_(sigepContent_(sent),sigepContent_(base));
    if(changed&&!pendingSync)rememberSync({id:newRecordId(),base,sent,revision});
    busy=true;status(changed?'Enviando alterações ao Drive…':'Consultando novas alterações…');
    try{
      const remote=changed?await rpc('mesclarNuvem',base,{...sent,_sigepOp:pendingSync.id},revision):await rpc('lerNuvem');
      if(!remote||!Number.isSafeInteger(remote.revision)||remote.revision<revision)throw Error('Confirmação inválida.');
      if(remote.epochConflict){rememberSync(null);return blockRemote(remote,'O serviço foi encerrado em outro dispositivo. As alterações do turno anterior foram preservadas.');}
      if(!remote.snapshot){
        if(revision!==0||changed)throw Error('O estado remoto não foi confirmado.');
        status('Nuvem conectada. Nenhuma alteração pendente.','ok');return;
      }
      const confirmed=sigepNormalize_(remote.snapshot);
      if(!persist())throw Error('As alterações locais mais recentes não foram confirmadas.');
      const now=pack();
      // O servidor pode responder enquanto o policial continua digitando.
      const m=sigepMerge_(sent,now,confirmed);
      if(m.epochConflict){protectLocalVersions(now,confirmed);return blockRemote(remote,'O turno mudou durante a sincronização. Preserve as alterações do turno anterior.');}
      if(m.conflicts.length)protectLocalVersions(now,confirmed);
      const revisionChanged=Number.isSafeInteger(remote.historyRevision)&&lastHistoryRevision!==null&&remote.historyRevision!==lastHistoryRevision;
      if(Number.isSafeInteger(remote.historyRevision))lastHistoryRevision=remote.historyRevision;
      const historyChanged=revisionChanged||!sigepEqual_(now.history,confirmed.history)||now.serviceId!==confirmed.serviceId;
      if(historyChanged){histInvalidate();void refreshHistCatalog(true);}
      if(!sigepEqual_(sigepContent_(now),sigepContent_(m.snapshot)))apply(m.snapshot);
      mark(confirmed,remote.revision);if(changed)rememberSync(null);
      // O catálogo será atualizado em segundo plano; não bloquear o salvamento do turno.
      const pending=!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud));
      status(pending?'Novas alterações aguardando sincronização.':'Sincronizado com o Drive do BPM.',pending?'wait':'ok');
      if(exitSaving&&(m.conflicts.length||remote.conflicts>0)){status('Conflito de alterações preservado. Confira os registros antes de sair.','err');return false;}
      return true;
    }catch(e){ready=false;status('Não sincronizado: '+e.message+' — dados mantidos localmente.','err');}
    finally{busy=false;}
  }
  const toBase64=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Falha na leitura do Word'));r.readAsDataURL(blob);});
  const CLOSE_SEND_DELAY13=60000;
  let closeTimer13=null,closeRetryBusy13=false;
  function closeDue13(p,now=Date.now()){
    // Encerramentos pendentes das versões anteriores não possuem prazo.
    return Number.isSafeInteger(p?.dueAt)&&p.dueAt>now?p.dueAt-now:0;
  }
  function scheduleClose13(retry=false){
    clearTimeout(closeTimer13);closeTimer13=null;
    if(!pendingClose||sessaoRevogada13||!navigator.onLine||exitSaving||closeRetryBusy13)return;
    const delay=closeDue13(pendingClose);
    closeTimer13=setTimeout(async()=>{
      closeTimer13=null;
      if(closeRetryBusy13||!pendingClose||sessaoRevogada13)return;
      closeRetryBusy13=true;
      try{
        if(!navigator.onLine||exitSaving||closing||busy||keyBusy||blocked||conflict)return;
        if(!ready)await boot();
        if(pendingClose&&ready&&!busy&&!blocked&&!conflict&&!exitSaving)await closeCloud(true);
      }finally{closeRetryBusy13=false;scheduleClose13(true);}
    },delay|| (retry?30000:0));
  }
  function podeEncerrarLocal13(x,now=Date.now()){
    return Boolean(x.ready&&!x.blocked&&!x.conflict&&!x.pendingSync&&x.baseCloud&&x.baseCloud.serviceId===x.serviceId&&Number.isSafeInteger(x.rev)&&x.rev>=0&&!x.keyError&&x.queueLength===0&&x.keyData?.serviceId===x.serviceId&&Number.isSafeInteger(x.keyData.revision)&&x.keyData.resumo&&Number.isFinite(x.keyRefreshedAt)&&now-x.keyRefreshedAt>=0&&now-x.keyRefreshedAt<60000);
  }
  async function closeCloud(automatic=false){
    const quiet=automatic===true;
    const warn=message=>{if(quiet)status(message,'err');else alert(message);};
    if(pendingClose&&closeDue13(pendingClose)>0){
      status('Encerramento salvo neste navegador. Envio automático ao Drive após 1 minuto.','wait');
      scheduleClose13();return;
    }
    if(!pendingClose&&lerEntrega13()){retomarEntrega13();return warn('Conclua a ciência da Parte Diária anterior antes de encerrar outro serviço.');}
    if(busy||closing||keyBusy)return warn('Aguarde a operação de salvamento atual terminar.');
    let tabs=null;
    if(!pendingClose){
      if(quiet)return;
      captureDraft();
      const draftNotice=draftPending()?'Há rascunhos ainda não registrados. Eles serão preservados separadamente e não entrarão na Parte Diária. ':'';
      if(!confirm(draftNotice+'Encerrar este serviço? O PDF será baixado, a pré-visualização e o Gov.br serão abertos, e o e-mail da P3 ficará pronto no SIGEP. O arquivamento ocorrerá após 1 minuto.'))return;
      tabs=reservarAbasParte13();
    }
    try{
    if(keyQueue().length&&!await keyFlush(true))return warn('Confirme as operações de chaves antes de encerrar: '+keyError);
    if(!ready||blocked||conflict)return warn('A nuvem precisa estar conectada antes de encerrar. Os dados foram mantidos.');
    // Usar a última revisão confirmada e o resumo recente das chaves quando seguros.
    // A revisão e as chaves ainda serão conferidas atomicamente no servidor ao arquivar.
    const fastLocal=!pendingClose&&podeEncerrarLocal13({ready,blocked,conflict,pendingSync,baseCloud,rev,serviceId:localServiceId,keyData,keyRefreshedAt,keyError,queueLength:keyQueue().length});
    if(!pendingClose&&!fastLocal){await sync();if(!ready||blocked||conflict||!baseCloud||!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))return warn('Aguarde a confirmação das alterações mais recentes antes de encerrar.');}
    if(!pendingClose){
      try{
        const fresh=fastLocal?keyData:await keyRefresh();
        if(fresh.serviceId!==localServiceId)return warn('O serviço foi atualizado em outra sessão. Sincronize antes de encerrar.');
        s.chavesResumo=copy(fresh.resumo);s.chavesRevision=fresh.revision;
        if(!save())return warn('Não foi possível salvar o resumo das chaves.');
        if(!fastLocal){const confirmed=await sync();
        if(confirmed===false||!ready||blocked||conflict||pendingSync||!baseCloud||!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))return warn('Confirme o resumo das chaves antes de encerrar.');}
      }catch(e){return warn('Não foi possível confirmar as chaves: '+e.message);}
    }
    const x=pack();
    if(pendingClose&&pendingClose.key!==key(x))return warn('Os dados do encerramento pendente foram alterados. O rascunho foi preservado. Confira o conflito antes de continuar.');
    if(!persist())return warn('Falha no armazenamento local. O formulário foi mantido.');
    if(!pendingClose){
      const now=Date.now(),closedAt=new Date(now).toISOString();
      const staged={id:crypto.randomUUID(),closedAt,key:key(x),revision:rev,month:(x.state.ini||closedAt).slice(0,7),pdfLocal:true};
      // Cópia independente dos rascunhos não registrados, inclusive após a troca de turno.
      if(x.drafts?.Pessoas||x.drafts?.Documentos){try{put(STORAGE_KEY+'-rascunhos-encerramento-'+staged.id,{closedAt,drafts:copy(x.drafts)});}catch(e){return warn('Não foi possível preservar os rascunhos locais. '+e.message);}}
      let local;
      closing=true;lock(true);
      try{
        const pdf=await toBase64(gerarPartePdfLocal13(x.state)),word=await toBase64(makeDoc(x.state));
        local={key:staged.key,month:staged.month,pdf,word,nome:fileName(x.state)+'.pdf',email:envioResumo13_({state:x.state})};
        await histUpdateDB('encerramento:'+staged.id,()=>local);
        const read=await histReadDB('encerramento:'+staged.id);
        if(!read||read.key!==local.key||read.pdf!==pdf||read.word!==word||!sigepEqual_(read.email,local.email))throw Error('Arquivos locais não confirmados.');
        staged.dueAt=Date.now()+CLOSE_SEND_DELAY13;
        put(PENDING,staged);
        const saved=get(PENDING);
        if(!saved||!sigepEqual_(saved,staged))throw Error('Registro local não confirmado.');
        pendingClose=saved;
        guardarEntrega13(staged.month,staged.id,true);
      }catch(e){if(pendingClose)scheduleClose13();return warn('Não foi possível concluir a preparação local. '+e.message);}finally{closing=false;lock(Boolean(pendingClose));}
      lock(true);$('app').inert=true;$('nav').inert=true;
      status('PDF e Word gerados e salvos neste navegador. Envio automático ao Drive após 1 minuto.','wait');
      scheduleClose13();
      const entrega=entregaDialog13(staged.month,staged.id,true,{nome:local.nome,base64:local.pdf,email:local.email},tabs);
      tabs=null; // A tela de entrega passa a ser responsável pelas abas reservadas.
      void entrega.catch(e=>status('Arquivos locais preservados. Não foi possível abrir as orientações: '+e.message,'err'));return;
    }
    if(!navigator.onLine){status('Encerramento salvo neste navegador. Aguardando conexão para enviar ao Drive.','wait');return;}
    closing=true;lock(true);status('Arquivando serviço e documentos no Drive…');
    try{
      const entry={id:pendingClose.id,closedAt:pendingClose.closedAt,state:copy(x.state)};
      if(x.drafts?.Pessoas||x.drafts?.Documentos)entry.rascunhosNaoRegistrados=copy(x.drafts);
      const next={version:1,archiveVersion:2,serviceId:entry.id,state:PassagemSIGEP.proximo(x.state),drafts:{Pessoas:null,Documentos:null},tab:'Histórico',savedAt:pendingClose.closedAt,history:[entry]};
      const name=fileName(x.state)+'.docx';
      if(pendingClose.pdfLocal){const local=await histReadDB('encerramento:'+entry.id);if(!local||local.key!==pendingClose.key||!local.pdf||!local.word)throw Error('Arquivos locais não encontrados. Preserve o registro para recuperação.');await rpc('encerrarNuvem',next,rev,entry.id,name,local.word,local.pdf);}
      else await rpc('encerrarNuvem',next,rev,entry.id,name,await toBase64(makeDoc(x.state)));
      const remote=await rpc('lerNuvem');
      const arquivado=await rpc('lerHistorico',(entry.state.ini||entry.closedAt).slice(0,7),entry.id);
      if(!remote.snapshot||!arquivado||JSON.stringify(arquivado.state)!==JSON.stringify(entry.state))throw Error('O encerramento ainda não foi confirmado.');
      histInvalidate();void histSaveDoc({id:entry.id,archiveMonth:(entry.state.ini||entry.closedAt).slice(0,7),gestaoVersion:0},arquivado).catch(()=>{});void refreshHistCatalog(true);
      guardarEntrega13((entry.state.ini||entry.closedAt).slice(0,7),entry.id,pendingClose.pdfLocal);
      apply(remote.snapshot,'Histórico');mark(remote.snapshot,remote.revision);localStorage.removeItem(PENDING);pendingClose=null;
      try{await preencherNumero13();}catch(e){status('Próximo número ainda não confirmado: '+e.message,'err');}
      status('Serviço encerrado e arquivado no Drive do BPM.','ok');$('feedback').textContent='Serviço arquivado. Confira a Parte Diária e as orientações de assinatura.';
    }catch(e){if(String(e.message).includes('CHAVES_ATUALIZADAS13')){invalidarEntregaLocal13(pendingClose.month,pendingClose.id,'A situação das chaves foi atualizada por outra sessão.');localStorage.removeItem(PENDING);pendingClose=null;keyData=null;keyRefreshedAt=0;status('Chaves atualizadas por outra sessão. Tente encerrar novamente para atualizar o resumo.','err');if(!quiet)alert('Chaves atualizadas por outra sessão. Tente encerrar novamente para atualizar o resumo.');return;}ready=false;status('Encerramento não confirmado: '+e.message+' — formulário preservado. Nova tentativa automática quando possível.','err');if(!quiet)alert('O serviço não foi liberado. Preserve os dados; o sistema tentará novamente automaticamente quando possível.');}
    finally{closing=false;lock(false);if(pendingClose){$('app').inert=true;$('nav').inert=true;scheduleClose13(true);}else{scheduleClose13();retomarEntrega13();}}
    }finally{fecharAbasParte13(tabs);}
  }


  // Editor histórico isolado do rascunho atual. Nunca atribuir ao estado global s.
  function editHistoricalState(source){
    return new Promise(resolve=>{
      const state={...blank(),...copy(source)},dialog=document.createElement('dialog');
      dialog.style.cssText='width:min(900px,94vw);max-height:86vh;overflow:auto;border:0;border-radius:12px;padding:20px;color:#172b42';
      dialog.addEventListener('input',e=>e.stopPropagation());dialog.addEventListener('change',e=>e.stopPropagation());
      const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el};
      const btn=(label,fn,cls='secondary')=>{const b=text('button',label);b.type='button';b.className=cls;b.onclick=fn;return b};
      const actions=()=>{const el=document.createElement('div');el.className='actions';return el};
      function field(parent,obj,k,label,type='text',options=null){
        const host=document.createElement('div');host.className='field';const lab=text('label',label);
        const input=document.createElement(options?'select':type==='textarea'?'textarea':'input');
        if(options){
          const vals=options.map(x=>Array.isArray(x)?x:[x,x]);const cur=String(obj[k]??'');
          if(!vals.some(v=>v[0]===cur))vals.push([cur,cur||'Selecione']);
          for(const [value,caption] of vals){const opt=text('option',caption);opt.value=value;input.append(opt);}
        }else if(type!=='textarea')input.type=type;
        if(type==='checkbox'){input.checked=Boolean(obj[k]);input.onchange=()=>obj[k]=input.checked}
        else{input.value=String(obj[k]??'');input.oninput=()=>obj[k]=input.value;input.onchange=()=>obj[k]=input.value;}
        lab.append(input);host.append(lab);parent.append(host);
      }
      const section=(title)=>{const el=document.createElement('section');el.className='panel';el.append(text('h3',title));dialog.append(el);return el};
      const grid=(parent)=>{const el=document.createElement('div');el.className='fields';parent.append(el);return el};
      dialog.append(text('h2','Retificar Parte Diária'),text('p','Edite somente as informações que precisam de correção. A Parte Diária original será preservada no Drive.'));
      const ident=grid(section('Identificação'));
      for(const [k,label,type,options] of [
        ['num','Número da Parte Diária'],['turno','Turno','text',[['','Selecione'],['1','1º turno'],['2','2º turno'],['24','24 horas']]],
        ['ini','Data inicial','date'],['hi','Hora inicial','time'],['fim','Data final','date'],['hf','Hora final','time'],
        ['respGrad','Graduação do responsável'],['resp','Responsável'],['respMat','Matrícula do responsável'],
        ['anteriorGrad','Graduação do militar anterior'],['anterior','Militar anterior'],['anteriorMat','Matrícula do militar anterior'],
        ['proxGrad','Graduação do substituto'],['prox','Substituto legal'],['proxMat','Matrícula do substituto']
      ])field(ident,state,k,label,type||'text',options||null);
      const routine=section('Rotina do serviço (Checklist)');
      state.rot.forEach((item,i)=>{
        const el=document.createElement('div');el.append(text('strong',activities[i]||'Atividade '+(i+1)));routine.append(el);
        const g=grid(el);field(g,item,'status','Situação','text',[['','Selecione'],['C','Cumprida'],['P','Pendente'],['NA','Não aplicável']]);field(g,item,'obs','Observações','textarea');
        if(item.repasse)for(const k of Object.keys(item.repasse))field(g,item.repasse,k,'Providência — '+k,'textarea');
      });
      function records(title,key,fields,defaults){
        const parent=section(title),host=document.createElement('div');parent.append(host);
        function draw(){
          host.replaceChildren();
          state[key].forEach((item,i)=>{
            const block=document.createElement('div');block.style.cssText='border:1px solid #d8e3ea;border-radius:8px;padding:12px;margin:10px 0';
            block.append(text('strong','Registro '+(i+1)));const g=grid(block);
            for(const [k,l,t,opts] of fields)field(g,item,k,l,t||'text',opts||null);
            if(item.repasse)for(const k of Object.keys(item.repasse))field(g,item.repasse,k,'Providência — '+k,'textarea');
            block.append(btn('Retirar deste registro retificado',()=>{if(confirm('Retirar este registro da versão retificada? O original continuará preservado.')){state[key].splice(i,1);draw()}}));
            host.append(block);
          });
        }
        parent.append(btn('Adicionar registro',()=>{state[key].push({...defaults,_sigepId:newRecordId()});draw()}));draw();
      }
      records('Pessoas','people',[
        ['nome','Nome'],['doc','Identificação / matrícula'],['cat','Categoria','text',[['V','Visitante'],['PS','Prestador'],['PM','Militar']]],
        ['prestacao','Prestação de serviço'],['grad','Posto / graduação'],['placa','Placa / prefixo'],['destino','Destino / autorização','textarea'],
        ['cracha','Crachá'],['entrada','Entrada','time'],['saida','Saída','time'],['devolucao','Devolução','text',['','Sim','Não','NA']],
        ['cadg','Checagem CADG','text',['','Sem alterações','Com alterações','Pendente','NA']],['cadgObs','Observações CADG','textarea'],['cadgHora','Hora da checagem']
      ],{nome:'',doc:'',cat:'V',prestacao:'',grad:'',placa:'',destino:'',cracha:'',entrada:'',saida:'',devolucao:'',cadg:'',cadgObs:'',cadgHora:''});
      records('Documentos','docs',[
        ['hora','Hora','time'],['remetente','Remetente'],['documento','Tipo de documento'],['protocolo','Número do protocolo'],['destino','Destinatário / setor'],['situacao','Situação','text',['Recebido','Entregue','Pendente']]
      ],{hora:'',remetente:'',documento:'',protocolo:'',destino:'',situacao:'Recebido'});
      const alterations=grid(section('Alterações e passagem de serviço'));
      for(const [k,l] of [['mat','Material'],['pes','Pessoal'],['alt','Outras alterações'],['observacao','Observação do Permanência'],['pendencias','Pendências'],['providencia','Providência para o próximo turno']])field(alterations,state,k,l,'textarea');
      if(state.repassesRecebidos?.length){
        const received=section('Pendências recebidas');
        state.repassesRecebidos.forEach(item=>{const g=grid(received);for(const [k,l,t] of [['nome','Pendência'],['origem','Origem'],['nota','Providência','textarea'],['resolvida','Resolvida','checkbox'],['solucao','Solução','textarea']])field(g,item,k,l,t||'text')});
      }
      const foot=actions();let done=false;
      const finish=value=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(value)};
      foot.append(btn('Cancelar',()=>finish(null)),btn('Guardar versão retificada',()=>finish(copy(state)),''));
      dialog.append(foot);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null)});
      document.body.append(dialog);dialog.showModal();
    });
  }

  let recentCache=null,histGeneration=0,lastHistoryRevision=null;

  // Histórico: índice leve completo em RAM e IndexedDB; registros completos sob demanda.
  // Nenhuma alteração no Drive é feita pelo cache. A gestão permanece online.
  const histDBName=STORAGE_KEY+'-cache-historico-v1',histInvalidationKey=STORAGE_KEY+'-historico-invalidado';
  let histCatalog=null,histFlight=null,histAgain=false,histEpoch=0,histCheckedAt=0,histProblem='';
  function histMonth(row){return row.archiveMonth||(row.ini||row.closedAt).slice(0,7)}
  function histNorm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
  function histValidate(data){
    if(!data||data.version!==1||typeof data.token!=='string'||!data.token||!Array.isArray(data.months)||!Array.isArray(data.rows)||data.rows.length>12000)throw Error('Catálogo histórico inválido.');
    if(data.months.some(m=>typeof m!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))||new Set(data.months).size!==data.months.length)throw Error('Meses do histórico inválidos.');
    const fields=['id','closedAt','ini','fim','num','turno','resp','respGrad','respMat','archiveMonth'];
    if(data.rows.some(r=>!r||fields.some(k=>typeof r[k]!=='string')||!/^[a-zA-Z0-9-]{8,80}$/.test(r.id)||!data.months.includes(r.archiveMonth)||!Number.isSafeInteger(r.gestaoVersion)||r.gestaoVersion<0)||new Set(data.rows.map(r=>r.id)).size!==data.rows.length)throw Error('Registros do índice inválidos.');
    return {version:1,token:data.token,months:data.months,rows:data.rows.map(r=>({...Object.fromEntries(fields.map(k=>[k,r[k]])),gestaoVersion:r.gestaoVersion})).sort((a,b)=>b.closedAt.localeCompare(a.closedAt)||b.id.localeCompare(a.id))};
  }
  function histLocalSearch(catalog,month,term,offset){
    const terms=histNorm(term).split(/\s+/).filter(Boolean);
    const rows=catalog.rows.filter(e=>{
      if(month&&e.archiveMonth!==month)return false;
      const date=v=>String(v||'').split('-').reverse().join('/');
      const parte=String(e.num||'').replace(/\s*[/_-]\s*\d{4}$/,'')+'/'+e.ini.slice(0,4);
      const hay=histNorm([parte,e.num,e.resp,e.respGrad,e.respMat,e.ini,e.fim,date(e.ini),date(e.fim)].join(' '));
      return terms.every(t=>hay.includes(t));
    });
    return {rows:rows.slice(offset,offset+25),total:rows.length,offset};
  }
  function histOpenDB(){
    return new Promise((resolve,reject)=>{
      if(typeof indexedDB==='undefined'){reject(Error('Cache indisponível'));return;}
      const req=indexedDB.open(histDBName,1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('cache'))req.result.createObjectStore('cache')};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('Cache indisponível'));req.onblocked=()=>reject(Error('Cache ocupado'));
    });
  }
  async function histReadDB(k){
    const db=await histOpenDB();
    try{return await new Promise((resolve,reject)=>{
      const req=db.transaction('cache','readonly').objectStore('cache').get(k);
      req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
    });}finally{db.close();}
  }
  async function histUpdateDB(k,update){
    const db=await histOpenDB();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction('cache','readwrite'),store=tx.objectStore('cache'),req=store.get(k);
      req.onsuccess=()=>{try{const next=update(req.result||null);if(next===null)store.delete(k);else store.put(next,k)}catch(e){tx.abort();reject(e)}};
      tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Cache não gravado'));tx.onabort=()=>reject(tx.error||Error('Cache não gravado'));
    });}finally{db.close();}
  }
  function histInvalidatedAt(){try{return Number(localStorage.getItem(histInvalidationKey))||0}catch(_){return 0}}
  const histInit=(async()=>{
    try{
      const stored=await histReadDB('catalog');
      if(stored&&Number.isFinite(stored.fetchedAt)&&stored.fetchedAt>=histInvalidatedAt()&&!histEpoch){histCatalog=histValidate(stored.catalog);}
    }catch(_){/* Consulta na nuvem permanece disponível. */}
  })();
  function histRecent(){return histCatalog?{version:1,months:histCatalog.months,rows:histCatalog.rows.slice(0,7)}:null;}
  function histInvalidate(broadcast=true){
    histEpoch++;histCatalog=null;recentCache=null;histCheckedAt=0;histProblem='';
    if(broadcast)try{localStorage.setItem(histInvalidationKey,String(Date.now()))}catch(_){}
    const cutoff=histInvalidatedAt();
    void histUpdateDB('catalog',old=>old&&old.fetchedAt>cutoff?old:null).catch(()=>{});
    if(histFlight)histAgain=true;
  }
  window.addEventListener('storage',e=>{if(e.key===histInvalidationKey){histInvalidate(false);void refreshHistCatalog(true);}});
  async function refreshHistCatalog(force=false){
    if(histFlight){if(force)histAgain=true;return histFlight;}
    if(!navigator.onLine)return false;
    if(!force&&histCheckedAt&&Date.now()-histCheckedAt<60000)return Boolean(histCatalog);
    const epoch=histEpoch;
    histFlight=(async()=>{
      await histInit;
      if(epoch!==histEpoch)return false;
      const started=Date.now(),known=histCatalog?.token||'';
      try{
        const data=await rpc('catalogoHistorico',known);
        if(epoch!==histEpoch||started<histInvalidatedAt())return false;
        if(data?.unchanged===true){if(!histCatalog||data.version!==1||data.token!==known)throw Error('Confirmação histórica inválida.');}
        else histCatalog=histValidate(data);
        histCheckedAt=Date.now();histProblem='';
        const snap={catalog:histCatalog,fetchedAt:started};
        try{await histUpdateDB('catalog',old=>epoch!==histEpoch||started<histInvalidatedAt()?old:old&&old.fetchedAt>started?old:snap);}catch(_){}
        if(epoch===histEpoch&&tab==='Histórico'&&historyRefreshHook)await historyRefreshHook();
        return true;
      }catch(e){histProblem=String(e.message||e);if(epoch===histEpoch&&tab==='Histórico'&&$('histStatus')&&histCatalog)$('histStatus').textContent='Última cópia local — não foi possível atualizar o índice do Drive.';return false;}
    })();
    try{return await histFlight;}finally{
      histFlight=null;if(histAgain){histAgain=false;void refreshHistCatalog(true);}
    }
  }
  function histDocKey(row){return histMonth(row)+'/'+row.id+'/'+(row.gestaoVersion||0)}
  function histDocValid(e,row){return Boolean(e&&e.id===row.id&&e.state&&Array.isArray(e.state.people)&&Array.isArray(e.state.docs)&&Array.isArray(e.state.rot))}
  async function histSaveDoc(row,entry){
    const key=histDocKey(row),epoch=histEpoch;
    if(!histDocValid(entry,row))return;
    await histUpdateDB('docs',old=>{
      if(epoch!==histEpoch)return old;
      let docs=[{key,entry},...(Array.isArray(old)?old:[]).filter(d=>d.key!==key)].slice(0,20);
      while(docs.length&&JSON.stringify(docs).length>8000000)docs.pop();
      return docs;
    });
  }
  async function histReadDoc(row,trash=false){
    const key=histDocKey(row),epoch=histEpoch;
    // A versão do índice deve corresponder; lixeira e operações de gestão sempre usam o Drive.
    const current=histCatalog?.rows.find(x=>x.id===row.id);
    const canCache=!trash&&current&&histDocKey(current)===key;
    if(canCache)try{
      const docs=await histReadDB('docs'),hit=Array.isArray(docs)?docs.find(d=>d.key===key):null;
      if(epoch===histEpoch&&hit&&histDocValid(hit.entry,row))return {entry:hit.entry,local:true};
    }catch(_){}
    const entry=await rpc('lerHistorico',histMonth(row),row.id);
    if(!histDocValid(entry,row))throw Error('Registro não localizado ou incompatível.');
    if(canCache&&epoch===histEpoch)void histSaveDoc(row,entry).catch(()=>{});
    return {entry,local:false};
  }

  historyPanel=function(){
    return panel('Histórico de serviços encerrados',
      '<p>Os últimos sete serviços encerrados aparecem automaticamente. Selecione o mês e o ano para ver todos os serviços do período. Para procurar uma pessoa em qualquer mês, digite o nome e clique em Buscar.</p>'+
      '<form id="histForm" class="fields"><label>Mês de referência<select id="histMonth" aria-label="Mês de referência"><option value="">Todos os meses</option></select></label>'+
      '<label>Nome do responsável ou outro termo (opcional)<input type="search" id="histQuery" maxlength="150" autocomplete="off" placeholder="Nome, matrícula ou número da parte"></label>'+
      '<div class="actions"><button type="submit" id="histSubmit">Buscar</button><button type="button" class="secondary" id="histClear">Limpar</button></div></form>'+
      '<div class="actions"><button type="button" class="secondary" id="histTrash">Lixeira de serviços cancelados</button></div><h3 id="histHeading">Últimos 7 serviços encerrados</h3><p id="histStatus" role="status" aria-live="polite">Consultando histórico...</p><div id="histResults"></div>'+
      '<div class="actions"><button type="button" onclick="go(\'Serviço\')">Preencher próximo serviço</button></div>');
  };
  const renderAntesHistorico=render;
  render=function(){
    renderAntesHistorico();
    const generation=++histGeneration;historyRefreshHook=null;
    if(tab==='Histórico')iniciarHistorico(generation).catch(e=>{
      if(generation===histGeneration&&$('histStatus'))$('histStatus').textContent='Não foi possível consultar: '+e.message;
    });
  };
  async function iniciarHistorico(generation){
    const select=$('histMonth'),query=$('histQuery'),form=$('histForm'),statusEl=$('histStatus'),result=$('histResults'),heading=$('histHeading'),submit=$('histSubmit');
    if(!select||!query||!form||!result||!heading||!submit)return;
    const live=()=>generation===histGeneration&&tab==='Histórico'&&$('histResults')===result;
    form.addEventListener('input',e=>e.stopPropagation());
    form.addEventListener('change',e=>e.stopPropagation());
    let request=0,mode='recent',loaded=histRecent()||recentCache,currentSearch=null,trashOffset=0;
    function mostrar(rows,trash=false){
      result.replaceChildren();
      if(!rows.length)return;
      const scroll=document.createElement('div');scroll.className='scroll';
      const table=document.createElement('table'),head=document.createElement('thead'),tr=document.createElement('tr');
      for(const title of ['Parte / turno','Período','Responsável','Encerramento','Documentos']){
        const th=document.createElement('th');th.textContent=title;tr.append(th);
      }
      head.append(tr);table.append(head);
      const body=document.createElement('tbody');
      for(const row of rows){
        const line=document.createElement('tr');
        const values=[partNumber(row)+' · '+shiftLabel(row),dateBR(row.ini)+' a '+dateBR(row.fim),militaryIdentity(row.respGrad,row.resp,row.respMat),new Date(row.closedAt).toLocaleString('pt-BR')];
        for(const value of values){const td=document.createElement('td');td.textContent=value;line.append(td);}if(trash){const reason=document.createElement('small');reason.textContent='Movido por '+(row.actor||'')+' — '+(row.reason||'');line.cells[3].append(document.createElement('br'),reason);}
        const cell=document.createElement('td'),actions=document.createElement('div');actions.className='actions';
        for(const [label,action] of [['Word',exportWord],['PDF',preview]]){
          const b=document.createElement('button');b.type='button';b.textContent=label;
          b.onclick=async()=>{
            b.disabled=true;
            try{const d=await histReadDoc(row,trash);if(live()){if(d.local)statusEl.textContent='Documento gerado a partir da última versão consultada neste navegador.';action(copy(d.entry.state));}}
            catch(e){if(live())statusEl.textContent='Não foi possível abrir o registro: '+e.message;}
            finally{b.disabled=false;}
          };actions.append(b);
        }
        if(!trash){const b=document.createElement('button');b.type='button';b.textContent='Assinatura / encaminhamento';b.className='secondary';b.onclick=()=>entregaDialog13(row.archiveMonth||(row.ini||row.closedAt).slice(0,7),row.id);actions.append(b);}
        for(const [label,action] of (trash?[['Restaurar','restaurar']]:[['Retificar','retificar'],['Reabrir','reabrir'],['Mover para lixeira','cancelar']])){
          const b=document.createElement('button');b.type='button';b.className=action==='cancelar'?'danger':'secondary';b.textContent=label;
          b.onclick=()=>manageHistory(row,action,b);actions.append(b);
        }
        cell.append(actions);line.append(cell);body.append(line);
      }
      table.append(body);scroll.append(table);result.append(scroll);
    }
    async function manageHistory(row,action,button){
      if(busy||closing||pendingClose)return alert('Há uma operação em andamento. Preserve os dados e tente novamente.');
      const month=row.archiveMonth||(row.ini||row.closedAt).slice(0,7);
      button.disabled=true;
      try{
        let payload=null;
        if(action==='retificar'){
          const e=await rpc('lerHistorico',month,row.id);if(!e)throw Error('Serviço não localizado.');
          const corrected=await editHistoricalState(e.state);if(!corrected)return;
          if(sigepEqual_(corrected,e.state))return alert('Nenhuma alteração foi identificada.');
          payload={state:corrected,wordName:fileName(corrected)+'.docx',wordBase64:await toBase64(makeDoc(corrected))};
        }
        const actor=prompt('Identificação de quem está realizando a operação (nome / graduação):');if(actor===null)return;
        const reason=prompt('Informe o motivo da operação:');if(reason===null)return;
        if(!actor.trim()||!reason.trim())return alert('A identificação e a justificativa são obrigatórias.');
        if(action==='reabrir'){
          await sync();
          if(!ready||blocked||conflict||!baseCloud||!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))throw Error('Confirme o salvamento do turno em andamento antes de reabrir.');
        }
        if(busy||closing)throw Error('Outra operação foi iniciada. Tente novamente.');
        const beforeReopen=action==='reabrir'?pack():null;
        busy=true;if(action==='reabrir')lock(true);
        try{
          const result=await rpc('gerirHistorico',month,row.id,action,row.gestaoVersion||0,actor,reason,newRecordId(),payload);
          if(!result?.ok)throw Error('Alteração não confirmada.');
          histInvalidate();void refreshHistCatalog(true);
          if(action==='reabrir'){
            if(!result.snapshot)throw Error('Reabertura registrada, mas o turno não foi recebido. A sincronização tentará recuperar.');
            if(!sigepEqual_(sigepContent_(pack()),sigepContent_(beforeReopen))){protectLocalVersions(pack(),result.snapshot);return blockRemote(result,'O turno local mudou durante a reabertura. Nenhum rascunho foi apagado.');}
            apply(result.snapshot,'Serviço');mark(result.snapshot,result.revision);rememberSync(null);status('Serviço reaberto.','ok');
          }else if(live()){
            if(mode==='trash')await showTrash(0);
            else if(mode==='search')await pesquisar(select.value,query.value.trim(),0);
            else{loaded=recentCache=await rpc('listarRecentes');preencherMeses(loaded);mostrarRecentes(loaded);}
          }
        }finally{busy=false;if(action==='reabrir')lock(false);}
      }catch(e){if(live())statusEl.textContent='Operação não confirmada: '+e.message;else alert(e.message)}
      finally{button.disabled=false;}
    }
    async function showTrash(offset,quiet=false){
      if(!live())return;
      mode='trash';trashOffset=offset;const seq=++request;heading.textContent='Lixeira de serviços cancelados';if(!quiet){statusEl.textContent='Consultando lixeira...';result.replaceChildren();}
      try{
        const data=await rpc('listarLixeira',offset);if(!live()||seq!==request)return;
        statusEl.textContent=data.total+' serviço(s) na lixeira. Nenhum foi excluído definitivamente.';
        mostrar(data.rows,true);
        if(data.total>25){
          const controls=document.createElement('div');controls.className='actions';
          for(const [label,next,disabled] of [['Anterior',Math.max(0,offset-25),offset===0],['Próxima',offset+25,offset+25>=data.total]]){
            const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.disabled=disabled;b.onclick=()=>showTrash(next);controls.append(b);
          }result.append(controls);
        }
      }catch(e){if(live()&&seq===request)statusEl.textContent='Não foi possível consultar a lixeira: '+e.message;}
    }
    $('histTrash').onclick=()=>showTrash(0);
    function preencherMeses(data){
      const current=select.value;
      select.replaceChildren();
      const empty=document.createElement('option');empty.value='';empty.textContent='Todos os meses';select.append(empty);
      const nomes=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
      for(const month of data.months){const op=document.createElement('option');op.value=month;op.textContent=nomes[Number(month.slice(5))-1]+' / '+month.slice(0,4);select.append(op);}
      select.value=data.months.includes(current)?current:'';
      select.disabled=!data.months.length;submit.disabled=!data.months.length;
    }
    function mostrarRecentes(data,atualizando=false){
      heading.textContent='Últimos 7 serviços encerrados';
      mostrar(data.rows);
      statusEl.textContent=data.rows.length?data.rows.length+' serviço(s) recente(s).'+(atualizando?' Cópia local — atualizando com o Drive…':!navigator.onLine?' Última cópia local — sem conexão.':''):'Nenhum serviço encerrado na lista consultada.';
    }
    async function pesquisar(month,term,offset,quiet=false){
      if(!live())return;
      if(!month&&!term){$('histClear').click();return;}
      mode='search';currentSearch={month,term,offset};
      const seq=++request;heading.textContent='Resultado da busca no histórico';if(!quiet&&!histCatalog){statusEl.textContent='Buscando no Google Drive...';result.replaceChildren();}
      try{
        const local=Boolean(histCatalog)&&(!navigator.onLine||!histProblem.includes('grande demais')),data=local?histLocalSearch(histCatalog,month,term,offset):await rpc('buscarHistorico',month,term,offset);
        if(!live()||seq!==request)return;
        statusEl.textContent=data.total+' serviço(s) encontrado(s).'+(data.total?' Exibindo '+(offset+1)+'–'+(offset+data.rows.length)+'.':'')+(local&&(!navigator.onLine||!histCheckedAt||histProblem)?' Última cópia local; atualização do Drive pendente.':'');
        mostrar(data.rows);
        const controls=document.createElement('div');controls.className='actions';
        for(const [label,next,disabled] of [['Anterior',Math.max(0,offset-25),offset===0],['Próxima',offset+25,offset+25>=data.total]]){
          const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.disabled=disabled;b.onclick=()=>pesquisar(month,term,next);controls.append(b);
        }
        if(data.total>25)result.append(controls);
      }catch(e){if(live()&&seq===request)statusEl.textContent='Falha na consulta: '+e.message;}
    }
    historyRefreshHook=async()=>{
      if(!live())return;
      const local=histRecent();
      if(local){loaded=recentCache=local;preencherMeses(local);}
      if(mode==='trash')return showTrash(trashOffset,true);
      if(mode==='search'&&currentSearch)return pesquisar(currentSearch.month,currentSearch.term,currentSearch.offset,true);
      if(local){mostrarRecentes(local,!histCheckedAt||Boolean(histProblem));return;}
      const seq=++request;try{const data=await rpc('listarRecentes');if(live()&&seq===request&&mode==='recent'){loaded=recentCache=data;preencherMeses(data);mostrarRecentes(data);}}catch(e){if(live()&&seq===request)statusEl.textContent='Última lista preservada. Falha ao atualizar: '+e.message;}
    };
    form.onsubmit=e=>{e.preventDefault();e.stopPropagation();pesquisar(select.value,query.value.trim(),0);};
    $('histClear').onclick=()=>{++request;mode='recent';select.value='';query.value='';if(loaded)mostrarRecentes(loaded);else{heading.textContent='Últimos 7 serviços encerrados';result.replaceChildren();statusEl.textContent='Consultando histórico...';}};
    if(!loaded){await histInit;if(!live())return;loaded=histRecent()||recentCache;}
    if(loaded){preencherMeses(loaded);mostrarRecentes(loaded,!histCheckedAt);}else{select.disabled=true;submit.disabled=true;}
    const ok=await refreshHistCatalog();
    if(!live())return;
    const local=histRecent();
    if(local){
      loaded=recentCache=local;preencherMeses(local);
      if(mode==='recent')mostrarRecentes(local,!ok);
      if(!ok&&mode==='recent')statusEl.textContent=local.rows.length+' serviço(s) recente(s). Última cópia local — sincronização pendente.';
      return;
    }
    try{
      const data=await rpc('listarRecentes');if(!live())return;
      if(!data||data.version!==1||!Array.isArray(data.rows)||data.rows.length>7||!Array.isArray(data.months))throw Error('Índice rápido incompatível.');
      loaded=recentCache=data;preencherMeses(data);if(mode==='recent')mostrarRecentes(data);
    }catch(e){if(live()&&mode==='recent')statusEl.textContent=loaded?'Exibindo última lista recebida. Não foi possível atualizar: '+e.message:'Não foi possível consultar: '+e.message;}

  }


  // Chaves: fila local persistente, apresentação imediata e sincronização em lotes a cada 10 min.
  const keyQueuePrefix=STORAGE_KEY+'-chaves-fila13-';
  let keyData=null,keyBusy=false,keyTimer=null,keyError='',keySearch='',keyHistorySearch='',keyRefreshedAt=0,keyHistoryNeedsRefresh=false;
  let keyHistoryYear='',keyHistoryMonth='',keyHistoryType='',keyHistoryResult=null,keyHistoryTimer=null,keyHistorySeq=0,keyHistoryLoading=false,keyHistoryError='';
  const keyHistoryCache=new Map();
  let keyRecent=loadRecentKeys(),keyFleet=keyLoadFleet(),keySelectedId='',keyHistoryOpen=false;
  let keyCached=keyLoadPanel13();
  let keyRodasFiltro13='4',keySituacaoFiltro13='',keyRetiradaDraft13=null;const keyExpanded13=new Set();
  const KEY_SEND_DELAY13=600000;let keyArea14='controle',keyDevDraft14=null,keyHistorySituation14='',keyInicio14='',keyFim14='',keyLastAttempt14=0,keyRejected14='';
  let keyChannel14=null;try{if(typeof BroadcastChannel==='function'){keyChannel14=new BroadcastChannel(STORAGE_KEY+'-chaves-atualizacoes');keyChannel14.onmessage=()=>keyReloadCache14();}}catch(_){}
  function keyStoreRecent(rows){
    // Cópia reduzida para exibição. Não contém matrícula nem estado autoritativo.
    const safe=rows.slice(0,20).map(r=>({...r,militar:{nome:r.militar?.nome||'',graduacao:r.militar?.graduacao||''},responsavelRetirada:r.responsavelRetirada?{nome:r.responsavelRetirada.nome,graduacao:r.responsavelRetirada.graduacao}:null,responsavelDevolucao:r.responsavelDevolucao?{nome:r.responsavelDevolucao.nome,graduacao:r.responsavelDevolucao.graduacao}:null}));
    keyRecent={at:Date.now(),rows:safe};
    try{localStorage.setItem(KEY_RECENT_CACHE,JSON.stringify(keyRecent))}catch(_){}
  }
  const keyNorm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
  // Catálogo de identificação. A situação exibida em cache é sempre identificada como não atualizada.
  function keyFleetRows(rows){
    if(!Array.isArray(rows)||rows.length>5000)throw Error('Catálogo de viaturas inválido.');
    const campos=['id','placa','modelo','secao','unidade','vinculo'];
    const clean=rows.map(v=>{
      if(!v||!campos.every(k=>typeof v[k]==='string'&&v[k].length<=250)||!v.id||!v.placa||!['bpm','outra'].includes(v.vinculo)||typeof v.ativo!=='boolean')throw Error('Identificação de viatura inválida.');
      return {...Object.fromEntries(campos.map(k=>[k,v[k]])),rodas:['2','4'].includes(String(v.rodas))?String(v.rodas):'',ativo:v.ativo,updatedAt:v.updatedAt||'',prefixo:v.prefixo||'',guarda:v.guarda||'',motivo:v.motivo||'',obs:v.obs||''};
    });
    if(new Set(clean.map(v=>v.id)).size!==clean.length)throw Error('Catálogo de viaturas duplicado.');
    return clean;
  }
  function keyLoadFleet(){
    try{
      const c=JSON.parse(localStorage.getItem(KEY_FLEET_CACHE)||'null');
      if(c?.version!==1||!Number.isSafeInteger(c.revision)||c.revision<0||!Number.isFinite(c.at)||c.at>Date.now()+300000)return null;
      return {...c,rows:keyFleetRows(c.rows)};
    }catch(_){return null;}
  }
  function keySaveFleet(data){
    const rows=keyFleetRows(data.viaturas);
    if(!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Revisão de viaturas inválida.');
    const entry={version:1,revision:data.revision,at:Date.now(),rows};
    keyFleet=entry;
    try{localStorage.setItem(KEY_FLEET_CACHE,JSON.stringify(entry));}catch(_){/* ainda utilizável na memória desta aba */}
  }
  function keyLoadPanel13(){
    try{
      const c=JSON.parse(localStorage.getItem(KEY_PANEL_CACHE)||'null');
      if(c?.version!==1||!Number.isFinite(c.at)||c.at>Date.now()+300000||typeof c.data?.serviceId!=='string'||!Number.isSafeInteger(c.data.revision)||!Array.isArray(c.data.viaturas)||!Array.isArray(c.data.abertos)||!Array.isArray(c.data.movimentos))return null;
      keyFleetRows(c.data.viaturas);
      if(c.data.abertos.some(p=>!p?.id||!p.viaturaId||!p.retirada?.em||!p.retirada?.militar||!p.veiculo))return null;
      return c;
    }catch(_){return null;}
  }
  function keySavePanel13(data){
    // Apenas os dados operacionais necessários à exibição, sem matrículas ou histórico integral.
    const viaturas=keyFleetRows(data.viaturas).map(v=>({...v,condicao:data.viaturas.find(x=>x.id===v.id)?.condicao||'Não conferida'}));
    const abertos=data.abertos.map(p=>({id:p.id,viaturaId:p.viaturaId,veiculo:{...p.veiculo},retirada:{em:p.retirada.em,serviceId:p.retirada.serviceId,militar:{nome:p.retirada.militar?.nome||'',graduacao:p.retirada.militar?.graduacao||''},setor:p.retirada.setor||'',finalidade:p.retirada.finalidade||'',obs:p.retirada.obs||'',confirmadaEm:p.retirada.confirmadaEm||'',por:(p.retirada.porLocal||p.retirada.por)?{nome:(p.retirada.porLocal||p.retirada.por).nome,graduacao:(p.retirada.porLocal||p.retirada.por).graduacao}:null,localizacaoInicial:!!p.retirada.localizacaoInicial},devolucao:null}));
    const cache={version:1,at:Date.now(),data:{revision:data.revision,serviceId:data.serviceId,viaturas,abertos,protocolos:(data.protocolos||[]).slice(-20).map(p=>({id:p.id})),sugestoes:data.sugestoes||{nomes:[],setores:[]},movimentos:keyRecent?.rows||[]}};
    keyCached=cache;
    try{localStorage.setItem(KEY_PANEL_CACHE,JSON.stringify(cache));keyChannel14?.postMessage({tipo:'painel'});}catch(_){}
  }
  // Nunca alterar keyData (fonte confirmada) nem sua revisão. A projeção é apenas visual.
  function keyProject13(data,queue,serviceId){
    if(!data)data={serviceId,viaturas:[],abertos:[],protocolos:[],movimentos:[]};
    const viaturas=JSON.parse(JSON.stringify(data.viaturas)),open=new Map(data.abertos.map(p=>[p.viaturaId,JSON.parse(JSON.stringify(p))])),known=new Map((data.protocolos||[]).map(p=>[p.id,p]));
    const pending=new Set(),movements=new Map((data.movimentos||[]).map(m=>[m.id,m]));
    const mark=(v,m)=>{pending.add(v.id);if(m&&!movements.has(m.id))movements.set(m.id,{...m,localPendente:true});};
    for(const {op} of queue){
      if(op.serviceId!==serviceId)continue;
      if(['cadastrar','editar'].includes(op.tipo)){
        const old=viaturas.find(v=>v.id===op.viatura.id);if(old&&op.tipo==='cadastrar')continue;
        if(viaturas.some(v=>v.id!==op.viatura.id&&v.placa===op.viatura.placa))continue;
        if(old)Object.assign(old,op.viatura);else viaturas.push({...op.viatura,ativo:true,condicao:'Não conferida'});
        mark(viaturas.find(v=>v.id===op.viatura.id));continue;
      }
      if(['inativar','reativar'].includes(op.tipo)){const v=viaturas.find(x=>x.id===op.viaturaId);if(v&&!open.has(v.id)){v.ativo=op.tipo==='reativar';mark(v);}continue;}
      if(op.tipo==='retirar'){
        const v=viaturas.find(v=>v.id===op.viaturaId);
        if(!v?.ativo||open.has(v.id)||known.has(op.opId)||movements.has(op.opId+':r'))continue;
        if(Boolean(op.localizacaoInicial)===(v.condicao==='Disponível'))continue;
        const veiculo={prefixo:v.prefixo||'',placa:v.placa,modelo:v.modelo,secao:v.secao,unidade:v.unidade},militar={nome:op.nome||op.militar?.nome||'',graduacao:op.militar?.graduacao||''};
        const p={id:op.opId,viaturaId:v.id,veiculo,retirada:{em:op.em,serviceId:op.serviceId,militar,setor:op.setor||'',obs:op.obs||'',por:op.actorLocal||null,localizacaoInicial:!!op.localizacaoInicial},devolucao:null};
        open.set(v.id,p);known.set(p.id,p);mark(v,{id:p.id+':r',protocolo:p.id,protocoloId:p.id,tipo:'Retirada',em:op.em,retiradaEm:op.em,veiculo,militar,setor:p.retirada.setor,obs:p.retirada.obs,responsavelRetirada:p.retirada.por,situacao:'Retirada',localizacaoInicial:p.retirada.localizacaoInicial});
      }else if(op.tipo==='devolver'){
        const p=[...open.values()].find(p=>p.id===op.protocoloId);if(!p)continue;
        const v=viaturas.find(v=>v.id===p.viaturaId);if(!v)continue;
        open.delete(v.id);v.condicao='Disponível';const extra={protocolo:p.id,protocoloId:p.id,veiculo:p.veiculo,militar:p.retirada.militar,setor:p.retirada.setor||'',obs:p.retirada.obs||'',retiradaEm:p.retirada.em,devolucaoEm:op.em,nomeDevolucao:op.nomeDevolucao||'',responsavelRetirada:p.retirada.por,responsavelDevolucao:op.actorLocal,situacao:'Devolvida'};const r=movements.get(p.id+':r');if(r)movements.set(r.id,{...r,...extra,localPendente:true});mark(v,{...extra,id:p.id+':d',tipo:'Devolução',em:op.em});
      }else if(op.tipo==='retificar'){
        const x=op.alteracoes||{},p=[...open.values()].find(p=>p.id===op.protocoloId);if(p){if(x.nome!==undefined)p.retirada.militar.nome=x.nome;if(x.setor!==undefined)p.retirada.setor=x.setor;if(x.obs!==undefined)p.retirada.obs=x.obs;pending.add(p.viaturaId);}
        for(const [id,m] of movements)if(m.protocoloId===op.protocoloId){movements.set(id,{...m,militar:{...m.militar,nome:x.nome??m.militar?.nome},setor:x.setor??m.setor,obs:x.obs??m.obs,nomeDevolucao:x.nomeDevolucao??m.nomeDevolucao,localPendente:true});}
      }else if(op.tipo==='conferir'){
        const v=viaturas.find(v=>v.id===op.viaturaId);
        if(!v?.ativo||open.has(v.id))continue;v.condicao=op.condicao;mark(v);
      }
    }
    const abertos=[...open.values()];
    const movimentos=[...movements.values()].sort((a,b)=>Number(!!b.localPendente)-Number(!!a.localPendente)||String(b.confirmadaEm||b.em).localeCompare(String(a.confirmadaEm||a.em))||String(b.id).localeCompare(String(a.id))).slice(0,20);
    const resumo={disponiveis:viaturas.filter(v=>v.ativo&&v.condicao==='Disponível'&&!open.has(v.id)).length,pendentes:abertos,alteracoes:viaturas.filter(v=>v.ativo&&v.condicao!=='Disponível'&&!open.has(v.id))};
    return {viaturas,abertos,movimentos,resumo,pending};
  }
  function keyView13(queue){if(!queue)try{queue=keyQueue();}catch(_){queue=[];}return keyProject13(keyData||keyCached?.data||(keyFleet?{serviceId:localServiceId,viaturas:keyFleet.rows,abertos:[],protocolos:[],movimentos:keyRecent?.rows||[]}:null),queue,localServiceId);}
  const keyPlateNorm=v=>keyNorm(v).replace(/[\s-]/g,'');
  function keyFleetCombine(confirmed,waiting){
    const map=new Map(confirmed.map(v=>[v.id,v]));for(const v of waiting)map.set(v.id,{...map.get(v.id),...v});return [...map.values()];
  }
  function keyFleetMatch(v,q){
    const n=keyNorm(q);
    return !n||keyNorm([v.placa,v.modelo,v.secao,v.unidade].join(' ')).includes(n)||
      Boolean(keyPlateNorm(n)&&keyPlateNorm(v.placa).includes(keyPlateNorm(n)));
  }
  function keyFleetSuggestions(rows,q){
    const n=keyNorm(q);if(!n)return [];
    const rank=v=>keyPlateNorm(v.placa)===keyPlateNorm(n)?0:keyNorm(v.modelo).startsWith(n)||keyPlateNorm(v.placa).startsWith(keyPlateNorm(n))?1:2;
    return rows.filter(v=>keyFleetMatch(v,n)).sort((a,b)=>rank(a)-rank(b)||a.placa.localeCompare(b.placa,'pt-BR')).slice(0,10);
  }
  function keyQueue(){
    const out=[];
    for(let n=0;n<localStorage.length;n++){
      const k=localStorage.key(n);if(!k?.startsWith(keyQueuePrefix))continue;
      const raw=localStorage.getItem(k),row=JSON.parse(raw);
      if(!row?.op?.opId||k!==keyQueuePrefix+row.op.opId||!Number.isFinite(row.due))throw Error('Fila de chaves inválida. Preserve os registros.');
      out.push({k,raw,...row});
    }
    return out.sort((a,b)=>a.due-b.due);
  }
  function keySchedule(){
    clearTimeout(keyTimer);keyTimer=null;
    if(exitSaving||closing||keyBusy||!navigator.onLine)return;
    try{const rows=keyQueue();if(rows.length)keyTimer=setTimeout(()=>{void keyFlush(false)},Math.max(1000,Math.min(...rows.map(r=>r.due-Date.now()))));}
    catch(e){keyError=e.message;keyDraw();}
  }
  async function keyRefresh(){
    if(!navigator.onLine)throw Error('Sem conexão para consultar as chaves.');
    return keyAcceptPanel14(await rpc('chaves13Consultar'));
  }
  function keyAcceptPanel14(data){
    if(!data||data.schemaChaves!==14||!Array.isArray(data.viaturas)||!Array.isArray(data.abertos)||!Array.isArray(data.protocolos)||!data.resumo||!Array.isArray(data.movimentos))throw Error('Resposta do protocolo inválida. Atualize o Apps Script da homologação.');
    if((keyData||keyCached?.data)?.revision>data.revision)throw Error('Resposta anterior à última versão local.');
    if((keyData||keyCached?.data)?.revision!==data.revision){keyHistoryCache.clear();keyHistoryResult=null;keyHistorySeq++;keyHistoryLoading=false;keyHistoryError='';keyHistoryNeedsRefresh=Boolean(keyHistorySearch.trim()||keyHistoryYear||keyHistoryMonth||keyHistoryType||keyHistorySituation14||keyInicio14||keyFim14);}
    keySaveFleet(data);keyData=data;keyRefreshedAt=Date.now();if(Array.isArray(data.movimentos))keyStoreRecent(data.movimentos);keySavePanel13(data);return data;
  }
  async function keyFlush(force=false){
    if(navigator.locks?.request)return navigator.locks.request(STORAGE_KEY+'-chaves-envio14',{ifAvailable:!force},lock=>lock?keyFlushUnlocked14(force):false);
    return keyFlushUnlocked14(force);
  }
  async function keyFlushUnlocked14(force=false){
    if(sessaoRevogada13||keyBusy||!navigator.onLine||closing||exitSaving&&!force)return false;
    keyLastAttempt14=Date.now();keyBusy=true;clearTimeout(keyTimer);keyTimer=null;
    try{
      const rows=keyQueue().filter(r=>force||r.due<=Date.now());
      if(rows.length){
        if(!ready&&!busy)await boot();
        if(!ready||busy||blocked||conflict||pendingClose)throw Error('Sincronize o serviço antes de enviar as chaves.');
        const ok=await sync();
        if(ok===false||!ready||blocked||conflict||pendingSync||!baseCloud||!sigepEqual_(sigepContent_(pack()),sigepContent_(baseCloud)))throw Error('Identificação do serviço não confirmada.');
        for(let i=0;i<rows.length;i+=30){
          const lote=rows.slice(i,i+30).filter(row=>localStorage.getItem(row.k)===row.raw);if(!lote.length)continue;
          const resposta=await rpc('chaves13Operar',lote.map(row=>row.op));
          if(!resposta||!Array.isArray(resposta.resultados)||!resposta.painel)throw Error('Lote não confirmado. Os registros foram preservados.');
          // Somente retirar da fila após validar o painel que contém as operações confirmadas.
          keyAcceptPanel14(resposta.painel);
          const ids=new Set(resposta.resultados.filter(r=>r.saved===true).map(r=>r.opId));
          for(const row of lote)if(ids.has(row.op.opId)&&localStorage.getItem(row.k)===row.raw)localStorage.removeItem(row.k);
          try{keyChannel14?.postMessage({tipo:'fila'});}catch(_){}
          if(resposta.erro||ids.size!==lote.length){keyRejected14=lote.find(row=>!ids.has(row.op.opId))?.op.opId||'';throw Error(resposta.erro||'Algumas operações não foram confirmadas.');}
        }
      }else await keyRefresh();
      keyError='';keyRejected14='';return true;
    }catch(e){
      keyError=String(e.message||e);return false;
    }
    finally{
      keyBusy=false;keyDraw();if(tab==='Checkout')keyCheckout14();
      if(!exitSaving&&!closing){
        // Uma tentativa rejeitada não é repetida a cada segundo.
        if(keyError){clearTimeout(keyTimer);if(navigator.onLine)keyTimer=setTimeout(()=>void keyFlush(false),KEY_SEND_DELAY13);}
        else keySchedule();
      }
    }
  }
  async function keyEnqueue(tipo,fields,delay=KEY_SEND_DELAY13){
    if(navigator.locks?.request)return navigator.locks.request(STORAGE_KEY+'-chaves-registro14',()=>keyEnqueueUnlocked14(tipo,fields,delay));
    return keyEnqueueUnlocked14(tipo,fields,delay);
  }
  async function keyEnqueueUnlocked14(tipo,fields,delay){
    if(exitSaving||closing||sessaoRevogada13)throw Error('Aguarde a operação atual.');
    const cache=keyLoadPanel13();if(cache&&(!keyCached||cache.data.revision>keyCached.data.revision)){keyCached=cache;if(keyData&&cache.data.revision>keyData.revision)keyData=null;}
    if(!s.resp?.trim()||!s.respMat?.trim()||!s.respGrad)throw Error('Identifique o Permanência na aba Serviço antes de registrar.');
    const queue=keyQueue();
    if(['cadastrar','editar'].includes(tipo)){const v=fields.viatura||{},placa=keyPlateNorm(v.placa);if(!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)||!String(v.modelo||'').trim()||!['4','2'].includes(String(v.rodas)))throw Error('Confira placa, modelo e categoria.');if(keyView13(queue).viaturas.some(x=>x.id!==v.id&&keyPlateNorm(x.placa)===placa))throw Error('Placa já cadastrada.');}
    if(tipo==='retirar'&&!String(fields.nome||'').trim())throw Error('Informe quem retirou.');
    if(tipo==='devolver'&&!String(fields.nomeDevolucao||'').trim())throw Error('Informe quem devolveu.');
    if(tipo==='inativar'&&keyView13(queue).abertos.some(p=>p.viaturaId===fields.viaturaId))throw Error('Registre a devolução antes de desativar.');
    if(tipo==='retificar'&&queue.some(r=>r.op.tipo==='retificar'&&r.op.protocoloId===fields.protocoloId))throw Error('Já existe retificação pendente para esse protocolo.');
    if(['retirar','devolver','conferir'].includes(tipo)){
      if((!keyData&&!keyCached)||blocked||conflict)throw Error('Aguarde a primeira consulta ao Drive ou resolva o conflito do serviço.');
      if(queue.some(r=>r.op.serviceId!==localServiceId))throw Error('Há movimentação de outro turno aguardando conferência.');
      const view=keyView13(queue),v=view.viaturas.find(v=>v.id===fields.viaturaId),p=view.abertos.find(p=>p.viaturaId===fields.viaturaId);
      if(tipo==='retirar'&&(!v?.ativo||p||Boolean(fields.localizacaoInicial)===(v.condicao==='Disponível')))throw Error('A situação da chave mudou. Confira o registro.');
      if(tipo==='conferir'&&(!v?.ativo||p||v.condicao==='Disponível'))throw Error('A situação da chave mudou. Confira o registro.');
      if(tipo==='devolver'&&!view.abertos.some(p=>p.id===fields.protocoloId))throw Error('A devolução já foi registrada ou a situação mudou.');
    }
    const op={opId:newRecordId(),tipo,v14:true,serviceId:localServiceId,actorLocal:{nome:s.resp,graduacao:s.respGrad},...fields};
    if(tipo==='retirar'||tipo==='devolver')op.em=tipo==='retirar'&&fields.em?fields.em:new Date().toISOString();
    const row={op,due:Math.max(Date.now(),queue.length?queue[queue.length-1].due+1:Date.now()+delay)};
    localStorage.setItem(keyQueuePrefix+op.opId,JSON.stringify(row));
    if(localStorage.getItem(keyQueuePrefix+op.opId)!==JSON.stringify(row))throw Error('Não foi possível confirmar a gravação local.');
    try{keyChannel14?.postMessage({tipo:'fila'});}catch(_){}keyDraw();if(delay){keySchedule();return;}
    if(!await keyFlush(false))throw Error('Operação mantida na fila: '+keyError);
  }
  function keyButton(label,fn,secondary=true){
    const b=document.createElement('button');b.type='button';b.textContent=label;if(secondary)b.className='secondary';
    b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){alert(e.message||e);}finally{b.disabled=false;}};return b;
  }
  function keyText(tag,value){const e=document.createElement(tag);e.textContent=String(value??'');return e;}
  function keyField(parent,label,value='',options=null){
    const box=document.createElement('label');box.className='field';box.append(keyText('span',label));
    const input=document.createElement(options?'select':'input');
    if(options){for(const v of options){const o=keyText('option',v);o.value=v;input.append(o);}}
    else{input.type='text';input.maxLength=1000;input.autocomplete='off';}
    input.value=value;box.append(input);parent.append(box);return input;
  }
  function keyDialog(title,setup){
    const dlg=document.createElement('dialog');dlg.style.cssText='width:min(700px,92vw);max-height:85vh;overflow:auto;border:1px solid #aebbc7;border-radius:10px;padding:20px;color:#17394d';
    dlg.append(keyText('h2',title));const form=document.createElement('div');form.className='fields';dlg.append(form);
    const action=setup(form);
    const statusEl=keyText('p','');statusEl.setAttribute('role','status');dlg.append(statusEl);
    const actions=document.createElement('div');actions.className='actions';
    const cancel=keyButton('Cancelar',()=>dlg.close());
    const ok=keyButton('Confirmar',async()=>{cancel.disabled=true;try{await action();dlg.close();}catch(e){statusEl.textContent=e.message||String(e);}finally{cancel.disabled=false;}},false);
    actions.append(cancel,ok);dlg.append(actions);document.body.append(dlg);
    dlg.addEventListener('cancel',e=>{if(ok.disabled)e.preventDefault()});
    dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();
  }
  function keyCadastro(old=null){
    keyDialog(old?'Editar viatura':'Cadastrar viatura',form=>{
      const v=old||{};
      const placa=keyField(form,'Placa',v.placa||''),modelo=keyField(form,'Modelo',v.modelo||'');
      placa.maxLength=20;modelo.maxLength=100;
      const rodas=keyField(form,'Categoria',v.rodas==='2'?'2 rodas':v.rodas==='4'?'4 rodas':'Selecione',['Selecione','4 rodas','2 rodas']);
      const extras=document.createElement('details');extras.className='field wide';extras.append(keyText('summary','Informações complementares (opcional)'));form.append(extras);
      const vinc=keyField(extras,'Vinculação',v.vinculo==='outra'?'Outra unidade':'5º BPM',['5º BPM','Outra unidade']);
      const uni=keyField(extras,'Qual unidade? (obrigatório se externa)',v.unidade==='5º BPM'?'':v.unidade||'');
      const secao=keyField(extras,'Seção / setor responsável',v.secao||''),motivo=keyField(extras,'Motivo da permanência (outra unidade)',v.motivo||'');
      const guarda=keyField(extras,'Local de guarda da chave',v.guarda||'Permanência'),obs=keyField(extras,'Observações',v.obs||'');
      const show=()=>{uni.parentElement.hidden=vinc.value!=='Outra unidade';motivo.parentElement.hidden=uni.parentElement.hidden;};
      vinc.onchange=show;show();
      form.append(keyText('small','Salvamento imediato neste navegador. O envio ao Drive ocorre automaticamente a cada 10 minutos.'));
      return async()=>{
        const externa=vinc.value==='Outra unidade';
        if(!placa.value.trim()||!modelo.value.trim()||externa&&!uni.value.trim())throw Error('Informe placa, modelo e, se externa, a unidade.');
        if(!['4 rodas','2 rodas'].includes(rodas.value))throw Error('Selecione a categoria da viatura.');
        const viatura={id:v.id||newRecordId(),prefixo:v.prefixo||'',placa:keyPlateNorm(placa.value),modelo:modelo.value.trim(),rodas:rodas.value.charAt(0),secao:secao.value.trim(),vinculo:externa?'outra':'bpm',unidade:externa?uni.value.trim():'5º BPM',motivo:motivo.value.trim(),guarda:guarda.value.trim()||'Permanência',obs:obs.value.trim()};
        if(!/^[A-Z0-9]{3,12}$/.test(viatura.placa))throw Error('Confira a placa.');
        const pendentes=keyQueue().filter(r=>['cadastrar','editar'].includes(r.op.tipo));
        if(pendentes.some(r=>r.op.viatura.id===viatura.id))throw Error('Aguarde a confirmação do cadastro anterior.');
        const all=keyView13().viaturas;
        if(all.some(x=>x.id!==viatura.id&&keyPlateNorm(x.placa)===viatura.placa))throw Error('Placa já cadastrada.');
        await keyEnqueue(old?'editar':'cadastrar',{viatura,...(old?{baseUpdatedAt:v.updatedAt||''}:{})});
        keySelectedId=viatura.id;keySearch=viatura.placa;keyRodasFiltro13=viatura.rodas;keyExpanded13.add(viatura.id);keyDraw();
      };
    });
  }
  function keyCategoria13(v){return ['4','2'].includes(String(v.rodas))?String(v.rodas):'';}
  function keyCurrentMatch(v,p,q,known=true){
    const n=keyNorm(q);if(!n)return true;
    const loc=known?(p?[keyResponsavel(p),p.retirada.setor||'','Retirada'].join(' '):v.ativo&&v.condicao==='Disponível'?'Permanência':'Localização não informada'):'';
    const hay=keyNorm([v.placa,v.modelo,loc].join(' ')),compact=hay.replace(/[^A-Z0-9]/g,'');
    return n.split(/\s+/).every(t=>hay.includes(t)||Boolean(t.replace(/[^A-Z0-9]/g,''))&&compact.includes(t.replace(/[^A-Z0-9]/g,'')));
  }
  function keySearchSuggestions13(rows,openMap,q,known){
    const n=keyNorm(q);if(!n)return [];
    const rank=v=>keyPlateNorm(v.placa)===keyPlateNorm(n)?0:keyPlateNorm(v.placa).startsWith(keyPlateNorm(n))||keyNorm(v.modelo).startsWith(n)?1:2;
    return rows.filter(v=>keyCurrentMatch(v,openMap.get(v.id),n,known)).sort((a,b)=>rank(a)-rank(b)||a.placa.localeCompare(b.placa,'pt-BR')).slice(0,6);
  }
  const keySugKey=STORAGE_KEY+'-chaves-nome-setor-v1';
  function keySugRows(){
    let saved=[];try{const x=JSON.parse(localStorage.getItem(keySugKey)||'[]');if(Array.isArray(x))saved=x.filter(r=>typeof r.nome==='string'&&typeof r.setor==='string').slice(0,500);}catch(_){}
    const view=keyView13();const catalogo=(keyData||keyCached?.data)?.sugestoes||{};const rows=[...saved,...(catalogo.nomes||[]).map(nome=>({nome,setor:''})),...(catalogo.setores||[]).map(setor=>({nome:'',setor})),...(view?.abertos||[]).map(p=>({nome:p.retirada.militar?.nome||'',setor:p.retirada.setor||''})),...(view?.movimentos||keyRecent?.rows||[]).map(r=>({nome:r.militar?.nome||'',setor:r.setor||''})),...milLocalRows('chaves').map(m=>({nome:m.nome,setor:''}))];
    return rows;
  }
  function keyRememberLocation(nome,setor){
    let old=[];try{const rows=JSON.parse(localStorage.getItem(keySugKey)||'[]');if(Array.isArray(rows))old=rows;}catch(_){}
    try{localStorage.setItem(keySugKey,JSON.stringify([{nome,setor},...old.filter(r=>keyNorm(r.nome)!==keyNorm(nome)||keyNorm(r.setor)!==keyNorm(setor))].slice(0,500)));}catch(_){}
  }
  function keyLocationSuggest(form,input,field){
    const list=document.createElement('datalist');list.id='chave-sug-'+field+'-'+newRecordId();input.setAttribute('list',list.id);form.append(list);
    const options=new Map();for(const row of keySugRows()){const v=String(row[field]||'').trim();if(v&&!options.has(keyNorm(v)))options.set(keyNorm(v),v);}
    for(const v of [...options.values()].sort((a,b)=>a.localeCompare(b,'pt-BR'))){const o=document.createElement('option');o.value=v;list.append(o);}
  }
  function keyMovimento(v,inicial=false){
    keyDevDraft14=null;keyRetiradaDraft13={id:v.id,inicial,nome:'',setor:'',obs:'',erro:'',saving:false};
    keyDraw();$('chaves13RetNome')?.focus();
  }
  function keySituacao13(v,p,known,local){
    if(!v.ativo)return 'inativa';
    if(local||!known)return 'desconhecida';
    if(p)return 'retirada';
    return v.condicao==='Disponível'?'permanencia':'desconhecida';
  }
  function keyInlineRetirada13(v,container){
    const draft=keyRetiradaDraft13;if(!draft||draft.id!==v.id)return;
    const form=document.createElement('form');form.className='k13-ret-form';
    form.append(keyText('strong','Registrar retirada'));
    const fields=document.createElement('div');fields.className='k13-ret-fields';form.append(fields);
    const nome=keyField(fields,'Nome de quem retirou',draft.nome),setor=keyField(fields,'Seção (opcional)',draft.setor);
    nome.id='chaves13RetNome';setor.id='chaves13RetSetor';
    nome.maxLength=setor.maxLength=120;nome.required=true;setor.required=false;const obs=keyField(fields,'Observações (opcional)',draft.obs||'');obs.id='chaves14Obs';obs.maxLength=1000;obs.oninput=()=>{draft.obs=obs.value;};
    nome.oninput=()=>{draft.nome=nome.value;draft.erro='';};
    setor.oninput=()=>{draft.setor=setor.value;draft.erro='';};
    keyLocationSuggest(form,nome,'nome');keyLocationSuggest(form,setor,'setor');
    if(draft.inicial)form.append(keyText('small','Localização informada agora; horário anterior não presumido.'));
    const msg=keyText('small',draft.erro);msg.setAttribute('role','status');msg.className='k13-error';form.append(msg);
    const actions=document.createElement('div');actions.className='k13-buttons';
    const cancelar=keyButton('Cancelar',()=>{keyRetiradaDraft13=null;keyDraw();});
    const registrar=keyText('button',draft.saving?'Salvando…':'Registrar retirada');registrar.type='submit';registrar.className='k13-orange';
    cancelar.disabled=draft.saving;registrar.disabled=draft.saving;
    actions.append(registrar,cancelar);form.append(actions);
    form.onsubmit=async e=>{
      e.preventDefault();if(draft.saving)return;
      draft.nome=nome.value.trim();draft.setor=setor.value.trim();
      if(!draft.nome){msg.textContent='Informe o nome.';return;}
      draft.saving=true;registrar.disabled=cancelar.disabled=true;
      try{await keyEnqueue('retirar',{viaturaId:v.id,nome:draft.nome,setor:draft.setor,obs:obs.value.trim(),localizacaoInicial:draft.inicial});keyRememberLocation(draft.nome,draft.setor);keyRetiradaDraft13=null;}
      catch(err){draft.erro=String(err.message||err);}
      finally{draft.saving=false;keyDraw();}
    };
    container.append(form);
  }
  function keyDevolver14(v,p){keyDevDraft14={id:v.id,protocoloId:p.id,nome:'',erro:''};keyRetiradaDraft13=null;keyDraw();$('chaves14DevNome')?.focus();}
  function keyInlineDevolucao14(v,p,container){
    const draft=keyDevDraft14;if(!draft||draft.id!==v.id||draft.protocoloId!==p?.id)return;
    const form=document.createElement('form');form.className='k13-ret-form';
    const nome=keyField(form,'Nome de quem devolveu',draft.nome);nome.id='chaves14DevNome';nome.required=true;nome.maxLength=120;nome.oninput=()=>draft.nome=nome.value;keyLocationSuggest(form,nome,'nome');
    const msg=keyText('small',draft.erro);msg.className='k13-error';form.append(msg);
    const actions=document.createElement('div');actions.className='k13-buttons';const ok=keyText('button','Confirmar devolução');ok.type='submit';ok.className='k13-green';actions.append(ok,keyButton('Cancelar',()=>{keyDevDraft14=null;keyDraw();}));form.append(actions);
    form.onsubmit=async e=>{e.preventDefault();if(!nome.value.trim()||draft.saving)return;draft.saving=true;ok.disabled=true;try{await keyEnqueue('devolver',{protocoloId:p.id,nomeDevolucao:nome.value.trim()});keyRememberLocation(nome.value.trim(),'');keyDevDraft14=null;}catch(err){draft.erro=String(err.message||err);}finally{draft.saving=false;keyDraw();}};
    container.append(form);
  }
  function keyStamp(value){return new Date(value).toLocaleString('pt-BR',{timeZone:'America/Campo_Grande'});}
  function keyResponsavel(p){const m=p.retirada.militar||{};return [m.graduacao,m.nome].filter(Boolean).join(' ');}
  function keyLocalizacao(p){return p.retirada.setor?'Setor: '+p.retirada.setor:p.retirada.finalidade?'Setor não informado · Finalidade anterior: '+p.retirada.finalidade:'Setor não informado';}
  function keyHistoryFilters(){return {q:keyHistorySearch.trim(),ano:keyHistoryYear,mes:keyHistoryMonth,tipo:keyHistoryType,situacao:keyHistorySituation14,inicio:keyInicio14,fim:keyFim14};}
  function keyHistoryRender(){
    const host=$('chaves13HistResultados');if(!host)return;host.replaceChildren();
    if(keyHistoryLoading)host.append(keyText('p','Consultando histórico…'));
    if(keyHistoryError)host.append(keyText('p',keyHistoryError));
    const recent=keyView13()?.movimentos||keyRecent?.rows||[];
    const f=keyHistoryFilters(),filtered=f.q||f.ano||f.mes||f.tipo||f.situacao||f.inicio||f.fim;
    if(!keyHistoryResult&&!filtered&&(!keyData||!navigator.onLine||keyError)){
      if(keyData||keyRecent||keyCached)host.append(keyText('p','Cópia local — última consulta: '+keyStamp(keyRefreshedAt||keyCached?.at||keyRecent?.at)+'. Não representa necessariamente a localização atual das chaves.'));
      else host.append(keyText('p','Aguardando primeira consulta ao Drive.'));
    }
    const matches=p=>{const hay=keyNorm([p.protocolo,p.id,p.veiculo.placa,p.veiculo.modelo,p.militar?.nome,p.nomeDevolucao,p.setor].join(' ')),compact=hay.replace(/[^A-Z0-9]/g,''),parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Campo_Grande',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(p.em)).map(x=>[x.type,x.value])),date=parts.year+'-'+parts.month+'-'+parts.day;return (!f.q||keyNorm(f.q).split(/\s+/).every(t=>hay.includes(t)||compact.includes(t.replace(/[^A-Z0-9]/g,''))))&&(!f.tipo||p.tipo===f.tipo)&&(!f.situacao||p.situacao===f.situacao)&&(!f.ano||date.slice(0,4)===f.ano)&&(!f.mes||date.slice(5,7)===f.mes)&&(!f.inicio||date>=f.inicio)&&(!f.fim||date<=f.fim);};
    const rows=keyHistoryResult?.rows||recent.filter(matches);
    for(const p of rows){
      const block=document.createElement('details');block.className='panel';block.style.padding='8px';block.append(keyText('summary',keyStamp(p.em)+' · '+p.tipo+' · '+p.veiculo.placa+' · '+(p.veiculo.modelo||'')+' · '+(p.militar?.nome||'')));
      const actor=a=>[a?.graduacao,a?.nome].filter(Boolean).join(' ')||'Não informado';
      const duration=p.devolucaoEm&&p.retiradaEm?Math.max(0,Math.floor((Date.parse(p.devolucaoEm)-Date.parse(p.retiradaEm))/60000)):null;
      for(const [k,v] of [['Protocolo',p.protocolo||p.id],['Retirada',p.militar?.nome],['Seção',p.setor],['Saída',p.retiradaEm?keyStamp(p.retiradaEm):''],['Devolvido por',p.nomeDevolucao],['Entrada',p.devolucaoEm?keyStamp(p.devolucaoEm):''],['Tempo fora',duration===null?'Em aberto ou não informado':Math.floor(duration/60)+'h '+duration%60+'min'],['Observações',p.obs],['Permanência (saída)',actor(p.responsavelRetirada)],['Permanência (entrada)',p.devolucaoEm?actor(p.responsavelDevolucao):''],['Retificação',p.retificadaEm?keyStamp(p.retificadaEm):'']])block.append(keyText('p',k+': '+(v||'—')));
      if(p.localPendente)block.append(keyText('small','Salvo localmente; aguardando Drive.'));
      else if(p.protocoloId&&p.versao&&navigator.onLine)block.append(keyButton('Retificar informações',()=>keyRetificar14(p)));
      host.append(block);
    }
    if(!rows.length&&!keyHistoryLoading&&!keyHistoryError&&(keyData||keyHistoryResult||keyRecent))host.append(keyText('p','Nenhuma movimentação encontrada.'));
    if(keyHistoryResult?.next)host.append(keyButton('Próximos 50 resultados',()=>keyHistoryFetch(keyHistoryResult.next)));
    if(keyHistoryResult?.cursor)host.append(keyButton('Primeiros resultados',()=>keyHistoryFetch(null)));
  }
  function keyRetificar14(p){keyDialog('Retificar protocolo',form=>{const nome=keyField(form,'Nome de quem retirou',p.militar?.nome||''),setor=keyField(form,'Seção',p.setor||''),obs=keyField(form,'Observações',p.obs||''),dev=p.devolucaoEm?keyField(form,'Quem devolveu',p.nomeDevolucao||''):null,motivo=keyField(form,'Motivo obrigatório');return async()=>{if(!nome.value.trim()||!motivo.value.trim()||dev&&!dev.value.trim())throw Error('Preencha os nomes e o motivo.');await keyEnqueue('retificar',{protocoloId:p.protocoloId,baseVersao:p.versao,motivo:motivo.value.trim(),alteracoes:{nome:nome.value.trim(),setor:setor.value.trim(),obs:obs.value.trim(),...(dev?{nomeDevolucao:dev.value.trim()}:{})}});};});}
  async function keyHistoryFetch(cursor=null){
    if(tab!=='Chaves de viaturas'||exitSaving||closing)return;
    const filters=keyHistoryFilters(),request={...filters,cursor},seq=++keyHistorySeq;
    const cacheKey=JSON.stringify([(keyData||keyCached?.data)?.revision,request]);
    keyHistoryError='';keyHistoryLoading=true;keyHistoryRender();
    try{
      let result=keyHistoryCache.get(cacheKey);if(!result)try{const stored=JSON.parse(localStorage.getItem(STORAGE_KEY+'-chaves-buscas14')||'[]');result=stored.find(x=>x[0]===cacheKey)?.[1];}catch(_){}
      if(!result&&!navigator.onLine)throw Error('Sem conexão. Exibindo resultados locais disponíveis.');
      if(!result)result=await rpc('chaves13Historico',request);
      if(seq!==keyHistorySeq)return;
      if(result?.changed){keyHistoryResult=null;keyHistoryCache.clear();keyHistoryError='O histórico mudou. Pesquise novamente.';return;}
      if(!Array.isArray(result?.rows)||result.rows.length>50)throw Error('Resposta do histórico inválida.');
      if(keyHistoryCache.size>=30)keyHistoryCache.delete(keyHistoryCache.keys().next().value);
      keyHistoryCache.set(JSON.stringify([result.revision,request]),result);try{localStorage.setItem(STORAGE_KEY+'-chaves-buscas14',JSON.stringify([...keyHistoryCache].slice(-10)));}catch(_){}
      keyHistoryResult={...result,cursor};
    }catch(e){if(seq===keyHistorySeq)keyHistoryError=String(e.message||e);}
    finally{if(seq===keyHistorySeq){keyHistoryLoading=false;keyHistoryRender();}}
  }
  function keyHistoryChanged(){
    clearTimeout(keyHistoryTimer);keyHistorySeq++;keyHistoryResult=null;keyHistoryError='';
    const f=keyHistoryFilters();
    keyHistoryLoading=false;keyHistoryRender();
  }
  function keyDraw(){
    const host=$('chaves13Host');if(!host)return;
    const active=document.activeElement,id=active?.id,start=active?.selectionStart;
    host.replaceChildren();
    const style=document.createElement('style');
    style.textContent=`
      #chaves13Host .k13-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
      #chaves13Host .k13-head h3{margin:0;font-size:1.04rem}
      #chaves13Host .k13-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0}
      #chaves13Host .k13-stat{padding:7px 8px;border:1px solid #dce5eb;border-radius:8px;background:#f7fafc;min-width:0}
      #chaves13Host .k13-stat strong{display:block;font-size:1.2rem;line-height:1.2}
      #chaves13Host .k13-stat small{font-size:.72rem;display:block;line-height:1.2}
      #chaves13Host .k13-tools,#chaves13Host .k13-buttons{display:flex;gap:5px;flex-wrap:wrap;align-items:center}
      #chaves13Host .k13-tools{margin:6px 0}
      #chaves13Host .k13-tools button,#chaves13Host .k13-buttons button,#chaves13Host .k13-head button{font-size:.79rem;padding:7px 9px;min-height:34px;width:auto;margin:0;white-space:normal;line-height:1.2}
      #chaves13Host .k13-search{display:flex;align-items:end;gap:8px;margin:6px 0}
      #chaves13Host .k13-search .field{flex:1;margin:0;min-width:0}
      #chaves13Host .k13-suggestions{border:1px solid #dce5eb;border-radius:7px;background:#fff;margin:3px 0 8px;padding:4px}
      #chaves13Host .k13-suggestions button{display:block;width:100%;background:#fff;color:#17394d;border:0;border-bottom:1px solid #e8eef2;border-radius:3px;text-align:left;padding:7px 9px;white-space:normal;font-size:.83rem;line-height:1.35;margin:0}
      #chaves13Host .k13-suggestions button:hover,#chaves13Host .k13-suggestions button:focus{background:#eaf1f5}
      #chaves13Host .k13-suggestions button:last-child{border-bottom:0}
      #chaves13Host .k13-list{border:1px solid #dce5eb;border-radius:9px;margin:8px 0}
      #chaves13Host .k13-group{background:#eaf1f5;color:#17394d;font-size:.81rem;font-weight:700;padding:6px 10px;margin:0}
      #chaves13Host .k13-row{padding:4px 10px;border-bottom:1px solid #e6edf1;background:white}
      #chaves13Host .k13-row:nth-child(odd){background:#fafcfd}
      #chaves13Host .k13-row:last-child{border-bottom:0}
      #chaves13Host .k13-line{display:grid;grid-template-columns:minmax(155px, .85fr) minmax(160px,1.35fr) 270px;gap:10px;align-items:center;min-height:28px}
      #chaves13Host .k13-vehicle{display:flex;gap:4px 8px;align-items:baseline;flex-wrap:wrap;min-width:0;overflow-wrap:anywhere}
      #chaves13Host .k13-vehicle strong{font-size:.86rem;letter-spacing:.015em;white-space:nowrap}
      #chaves13Host .k13-vehicle small{color:#536779;font-size:.76rem}
      #chaves13Host .k13-info{min-width:0}
      #chaves13Host .k13-status{display:inline-flex;align-items:center;gap:5px;font-size:.76rem;font-weight:650;line-height:1.25;overflow-wrap:anywhere}
      #chaves13Host .k13-status:before{content:'';display:inline-block;width:6px;height:6px;flex:0 0 6px;border-radius:50%;background:currentColor}
      #chaves13Host .k13-permanencia{color:#226844} #chaves13Host .k13-retirada{color:#a12c32} #chaves13Host .k13-desconhecida,#chaves13Host .k13-inativa{color:#536779}
      #chaves13Host .k13-line>.k13-buttons{justify-content:flex-end;gap:6px;flex-wrap:nowrap}
      #chaves13Host .k13-line>.k13-buttons button{width:132px;min-height:28px;padding:4px 6px;font-size:.73rem;line-height:1.2;border-radius:5px}
      #chaves13Host button.k13-green{background:#e8f4ec;color:#175b36;border:1px solid #a8cdb5}
      #chaves13Host button.k13-orange{background:#fceced;color:#982b31;border:1px solid #e5b5b8}
      #chaves13Host button.k13-green:hover:not(:disabled){background:#d7ebde}
      #chaves13Host button.k13-orange:hover:not(:disabled){background:#f6dadd}
      #chaves13Host button.k13-green:disabled,#chaves13Host button.k13-orange:disabled{opacity:.55;cursor:not-allowed}
      #chaves13Host .k13-note{font-size:.72rem;display:block;color:#536779;margin-top:2px;line-height:1.3;overflow-wrap:anywhere}
      #chaves13Host .k13-movement{font-size:.72rem;line-height:1.35;color:#536779;overflow-wrap:anywhere;margin-top:1px}
      #chaves13Host .k13-movement strong{color:#334f62;font-weight:650}
      #chaves13Host .k13-ret-form{margin-top:7px;background:#fff8f0;border:1px solid #ead7c5;border-radius:7px;padding:8px}
      #chaves13Host .k13-ret-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0}
      #chaves13Host .k13-ret-fields .field{margin:0;min-width:0}
      #chaves13Host .k13-ret-fields input{min-width:0;width:100%}
      #chaves13Host .k13-error{color:#9b1c1c}
      #chaves13Host .k13-more{font-size:.74rem;color:#536779;margin-top:3px}
      #chaves13Host .k13-more summary{cursor:pointer;width:max-content}
      @media(max-width:800px){#chaves13Host .k13-line{grid-template-columns:minmax(115px,.8fr) minmax(140px,1.2fr) 138px;gap:6px}#chaves13Host .k13-line>.k13-buttons{flex-wrap:wrap}}
      @media(max-width:540px){#chaves13Host .k13-line{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px 8px}#chaves13Host .k13-line>.k13-buttons{grid-column:1/-1;justify-content:flex-end;flex-wrap:wrap}#chaves13Host .k13-line>.k13-buttons button{min-height:36px;max-width:100%}#chaves13Host .k13-ret-fields{grid-template-columns:1fr}#chaves13Host .k13-stat{padding:5px}}
    `;host.append(style);
    let queue=[];try{queue=keyQueue()}catch(e){keyError=e.message;}
    const view=keyView13(queue),confirmed=view?.viaturas||keyFleet?.rows||[],open=view?.abertos||[];
    const waiting=queue.filter(r=>['cadastrar','editar'].includes(r.op.tipo)).map(r=>r.op.viatura);
    const all=confirmed;
    const openMap=new Map(open.map(p=>[p.viaturaId,p])),waitingIds=new Set(waiting.map(v=>v.id));
    const situation=v=>keySituacao13(v,openMap.get(v.id),!!view,false);
    const head=document.createElement('div');head.className='k13-head';head.append(keyText('h3','Controle de chaves'),keyButton('+ Cadastrar viatura',()=>keyCadastro(),false));host.append(head);
    const areas=document.createElement('div');areas.className='k13-tools';for(const [k,label] of [['controle','Controle de chaves'],['historico','Histórico de movimentações'],['cadastro','Cadastro de viaturas']])areas.append(keyButton(label,()=>{keyArea14=k;keyDraw();},keyArea14!==k));host.append(areas);
    const stats=document.createElement('div');stats.className='k13-stats';
    for(const [name,val,cls] of [['Total',all.length,''],['Na Permanência',all.filter(v=>situation(v)==='permanencia').length,'k13-permanencia'],['Retiradas',all.filter(v=>situation(v)==='retirada').length,'k13-retirada'],['A conferir',all.filter(v=>situation(v)==='desconhecida').length,'k13-desconhecida']]){
      const el=document.createElement('div');el.className='k13-stat '+cls;el.append(keyText('strong',val),keyText('small',name));stats.append(el);
    }host.append(stats);
    const status=keyText('small',keyBusy?'Sincronizando…':keyError?'Atenção: '+keyError:queue.length?'✓ '+queue.length+' operação(ões) salva(s) no navegador — aguardando Drive.':keyData?'✓ Atualizado pelo Drive.':keyCached?'Exibindo a última situação salva — aguarde atualização.':'Aguardando consulta ao Drive.');status.setAttribute('role','status');status.className=keyError?'k13-error':'k13-note';host.append(status);
    if(queue.length||keyError){const tools=document.createElement('div');tools.className='k13-tools';tools.append(keyButton('Sincronizar agora',()=>keyFlush(true)));host.append(tools);}
    if(keyError&&queue.length){const pending=document.createElement('details');pending.append(keyText('summary','Operações pendentes preservadas'));for(const row of queue)pending.append(keyText('p',row.op.tipo+' — '+(row.op.viatura?.placa||row.op.viaturaId||row.op.protocoloId||'')));host.append(pending);}
    if(keyArea14==='controle'||keyArea14==='cadastro'){
    const searchBox=document.createElement('div');searchBox.className='k13-search';
    const search=keyField(searchBox,'Pesquisa rápida',keySearch);search.id='chaves13Busca';search.maxLength=120;search.placeholder='Digite parte da placa, modelo, nome ou seção';search.oninput=()=>{keySearch=search.value;keySelectedId='';keyDraw();};host.append(searchBox);
    if(keySearch||keySelectedId){const clear=keyButton('Limpar',()=>{keySelectedId='';keySearch='';keyDraw();$('chaves13Busca')?.focus();});searchBox.append(clear);}
    if(keySelectedId&&!all.some(v=>v.id===keySelectedId))keySelectedId='';
    if(keySearch.trim()&&!keySelectedId){
      const suggestions=keySearchSuggestions13(all,openMap,keySearch,!!view);
      const sug=document.createElement('div');sug.className='k13-suggestions';sug.setAttribute('aria-label','Sugestões de viaturas');
      for(const v of suggestions){
        const p=openMap.get(v.id),desc=p?[keyResponsavel(p),p.retirada.setor].filter(Boolean).join(' · '):'';
        const bt=keyButton(v.placa.replace(/^([A-Z]{3})([0-9][A-Z0-9][0-9]{2})$/,'$1-$2')+' · '+v.modelo+(desc?' · '+desc:''),()=>{
          keySelectedId=v.id;keySearch=v.placa;keyRodasFiltro13=keyCategoria13(v);keySituacaoFiltro13='';keyDraw();$('chaves13Busca')?.focus();
        });sug.append(bt);
      }
      if(suggestions.length){host.append(sug);search.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();sug.querySelector('button')?.focus();}else if(e.key==='Enter'&&suggestions.length===1){e.preventDefault();sug.querySelector('button')?.click();}};}
    }
    const filtros=document.createElement('div');filtros.className='k13-tools';filtros.setAttribute('aria-label','Categoria da viatura');
    for(const [valor,rotulo] of [['4','4 rodas'],['2','2 rodas'],['','Todas']]){const count=all.filter(v=>!valor||keyCategoria13(v)===valor).length;const bt=keyButton(rotulo+' ('+count+')',()=>{keyRodasFiltro13=valor;keySelectedId='';keyDraw();},keyRodasFiltro13!==valor);bt.setAttribute('aria-pressed',String(keyRodasFiltro13===valor));filtros.append(bt);}host.append(filtros);
    const sf=document.createElement('div');sf.className='k13-tools';sf.setAttribute('aria-label','Situação da chave');
    for(const [valor,rotulo] of [['','Todas as situações'],['permanencia','Na Permanência'],['retirada','Retiradas'],['desconhecida','A conferir']]){const bt=keyButton(rotulo,()=>{keySituacaoFiltro13=valor;keySelectedId='';keyDraw();},keySituacaoFiltro13!==valor);bt.setAttribute('aria-pressed',String(keySituacaoFiltro13===valor));sf.append(bt);}if(keyArea14==='controle')host.append(sf);
    const matches=all.filter(v=>(keySearch.trim()&&!keySelectedId||!keyRodasFiltro13||keyCategoria13(v)===keyRodasFiltro13)&&(keyArea14==='cadastro'||!keySituacaoFiltro13||situation(v)===keySituacaoFiltro13)&&(keySelectedId?v.id===keySelectedId:keyCurrentMatch(v,openMap.get(v.id),keySearch,!!view))).sort((a,b)=>String(a.placa).localeCompare(String(b.placa),'pt-BR'));
    host.append(keyText('small',matches.length+' viatura(s) encontrada(s)'));
    const list=document.createElement('div');list.className='k13-list';list.setAttribute('aria-label','Lista de viaturas');host.append(list);
    for(const [group,titulo] of [['4','Viaturas de 4 rodas'],['2','Viaturas de 2 rodas'],['','Categoria a informar']]){
      if(!(keySearch.trim()&&!keySelectedId)&&keyRodasFiltro13&&keyRodasFiltro13!==group)continue;
      const rows=matches.filter(v=>keyCategoria13(v)===group);
      if(!rows.length)continue;
      list.append(Object.assign(keyText('h4',titulo+' ('+rows.length+')'),{className:'k13-group'}));
      for(const v of rows){
        const box=document.createElement('div');box.className='k13-row';
        const line=document.createElement('div');line.className='k13-line';box.append(line);
        const p=openMap.get(v.id),local=waitingIds.has(v.id),cachedOnly=!local&&!keyData,pendente=view?.pending.has(v.id),sit=situation(v);
        const vehicle=document.createElement('div');vehicle.className='k13-vehicle';vehicle.append(keyText('strong',v.placa.replace(/^([A-Z]{3})([0-9][A-Z0-9][0-9]{2})$/,'$1-$2')),keyText('small',v.modelo));line.append(vehicle);
        const info=document.createElement('div'),label=sit==='permanencia'?'Na Permanência':sit==='retirada'?'Retirada':sit==='inativa'?'Inativa':'Localização não informada';info.className='k13-info';
        info.append(Object.assign(keyText('span',label),{className:'k13-status k13-'+sit}));
        if(p){
          const details=document.createElement('div');details.className='k13-movement';
          details.append(keyText('strong',keyResponsavel(p)),document.createTextNode([p.retirada.setor,keyStamp(p.retirada.em)].filter(Boolean).map(x=>' · '+x).join('')));
          if(p.retirada.obs)details.append(Object.assign(keyText('span','Obs.: '+p.retirada.obs),{className:'k13-note'}));
          info.append(details);
        }
        if(pendente||local)info.append(Object.assign(keyText('small','✓ Salvo no navegador'),{className:'k13-note'}));else if(cachedOnly)info.append(Object.assign(keyText('small','Última situação em cache'),{className:'k13-note'}));line.append(info);
        const actions=document.createElement('div');actions.className='k13-buttons';line.append(actions);
        const blockedAction=Boolean(keyRejected14&&pendente)||(!keyData&&!keyCached&&!local)||blocked||conflict;
        if(keyArea14==='controle'&&v.ativo){
          if(sit!=='permanencia'){const bt=keyButton(p?'Registrar devolução':'Chave na Permanência',()=>p?keyDevolver14(v,p):keyEnqueue('conferir',{viaturaId:v.id,condicao:'Disponível',obs:''}),false);bt.className='k13-green';bt.disabled=blockedAction;actions.append(bt);}
          if(sit!=='retirada'){const bt=keyButton('Registrar retirada',()=>keyMovimento(v,sit!=='permanencia'),false);bt.className='k13-orange';bt.disabled=blockedAction;actions.append(bt);}
        }
        if(keyArea14==='cadastro'&&!pendente){
          const more=document.createElement('details');more.className='k13-more';more.append(keyText('summary','Mais opções'));
          const extra=document.createElement('div');extra.className='k13-buttons';extra.append(keyButton('Editar',()=>keyCadastro(v)));
          if(v.ativo&&!p)extra.append(keyButton(v.vinculo==='outra'?'Finalizar permanência':'Inativar',async()=>{if(confirm('Inativar este cadastro preservando o histórico?'))await keyEnqueue('inativar',{viaturaId:v.id});}));
          if(!v.ativo)extra.append(keyButton('Reativar',()=>keyEnqueue('reativar',{viaturaId:v.id})));
          more.append(extra);box.append(more);
        }
        if(keyArea14==='controle'&&keyRetiradaDraft13?.id===v.id&&!p&&v.ativo)keyInlineRetirada13(v,box);if(keyArea14==='controle'&&p)keyInlineDevolucao14(v,p,box);
        list.append(box);
      }
    }
    if(!matches.length){const empty=keyText('p','Nenhuma viatura encontrada.');empty.style.padding='10px';list.append(empty);}
    }
    if(keyArea14==='historico'){
    const hist=document.createElement('section');hist.append(keyText('h3','Histórico de movimentações de chaves'));host.append(hist);
    hist.append(keyText('h3','Últimas 20 movimentações de chaves'));
    const hs=keyField(hist,'Pesquisar histórico: nome, setor, placa ou modelo',keyHistorySearch);hs.id='chaves13HistBusca';hs.maxLength=120;hs.oninput=()=>{keyHistorySearch=hs.value;keyHistoryChanged();};
    const year=keyField(hist,'Ano (opcional)',keyHistoryYear);year.maxLength=4;year.inputMode='numeric';year.onchange=()=>{keyHistoryYear=year.value.trim();keyHistoryChanged();};
    const month=keyField(hist,'Mês (opcional)',keyHistoryMonth,['',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))]);month.onchange=()=>{keyHistoryMonth=month.value;keyHistoryChanged();};
    const type=keyField(hist,'Movimentação (opcional)',keyHistoryType,['','Retirada','Devolução']);type.onchange=()=>{keyHistoryType=type.value;keyHistoryChanged();};
    const situacao=keyField(hist,'Situação do protocolo',keyHistorySituation14,['','Retirada','Devolvida']);situacao.onchange=()=>{keyHistorySituation14=situacao.value;keyHistoryChanged();};const inicio=keyField(hist,'De',keyInicio14),fim=keyField(hist,'Até',keyFim14);inicio.type=fim.type='date';inicio.value=keyInicio14;fim.value=keyFim14;inicio.onchange=()=>{keyInicio14=inicio.value;keyHistoryChanged();};fim.onchange=()=>{keyFim14=fim.value;keyHistoryChanged();};
    hist.append(keyButton('Pesquisar histórico completo',()=>{clearTimeout(keyHistoryTimer);keyHistoryYear=year.value.trim();return keyHistoryFetch(null);}));
    hist.append(keyButton('Limpar filtros',()=>{keyHistorySearch=keyHistoryYear=keyHistoryMonth=keyHistoryType=keyHistorySituation14=keyInicio14=keyFim14='';keyHistoryChanged();keyDraw();}));
    const results=document.createElement('div');results.id='chaves13HistResultados';hist.append(results);keyHistoryRender();if(keyHistoryNeedsRefresh){keyHistoryNeedsRefresh=false;keyHistoryChanged();}
    }
    if(['chaves13Busca','chaves13HistBusca','chaves13RetNome','chaves13RetSetor','chaves14Obs','chaves14DevNome'].includes(id)){const next=$(id);next?.focus();if(Number.isInteger(start))next?.setSelectionRange(start,start);}
  }

  function keyReportRows(state){
    const r=state.chavesResumo;if(!r)return [];
    const out=[['Controle de chaves de viaturas','Retiradas no turno: '+r.retiradas.length+'; devoluções: '+r.devolucoes.length+'; atualmente retiradas: '+r.pendentes.length+'; na Permanência: '+r.disponiveis+'.']];
    for(const p of r.retiradas)out.push(['Retirada — '+p.veiculo.placa,keyStamp(p.retirada.em)+' · '+keyResponsavel(p)+' · '+keyLocalizacao(p)+(p.retirada.localizacaoInicial?' · Localização inicial informada':'')+(p.retirada.obs?' · '+p.retirada.obs:'')]);
    for(const p of r.devolucoes)out.push(['Devolução — '+p.veiculo.placa,keyStamp(p.devolucao.em)+' · Na Permanência']);
    for(const p of r.pendentes)out.push(['Chave retirada — '+p.veiculo.placa,'Retirada em '+keyStamp(p.retirada.em)+' · '+keyResponsavel(p)+' · '+keyLocalizacao(p)]);
    for(const a of r.alteracoes)out.push(['Cadastro a conferir — '+a.placa,a.condicao+' · '+(a.obs||'')]);
    const conf=state.chavesConferencia;if(conf)out.push(['Conferência física das chaves','Na Permanência (registro): '+conf.esperadas+'. '+(conf.condicao||(conf.obs?'Com alterações':'Sem alterações'))+'. '+(conf.obs||'')]);
    return out;
  }
  const keyBaseFollowup=followupRows;
  followupRows=function(state){return [...keyBaseFollowup(state),...keyReportRows(state)];};

  const keyOriginalRender=render;
  function keyRefreshVisible(){
    if(!sessaoRevogada13&&!document.hidden&&!keyBusy&&!exitSaving&&!closing&&!pendingClose&&navigator.onLine&&Date.now()-Math.max(keyRefreshedAt,keyLastAttempt14)>=KEY_SEND_DELAY13)void keyFlush(false);
  }
  window.addEventListener('offline',()=>{keyDraw();});
  function keyCheckout14(){const host=$('conferencia');if(tab!=='Checkout'||!host)return;host.querySelector('#keyCheckout14')?.remove();const section=document.createElement('section');section.id='keyCheckout14';section.className='panel';const view=keyView13(),rows=keySummaryRows14({chavesResumo:view?.resumo});section.append(keyText('h3','Chaves fora da Permanência'),keyText('p',(!keyData&&!keyCached?'Situação ainda não consultada.':rows.length+' chave(s) fora da Permanência.')+(keyQueue().length?' Há alterações locais aguardando sincronização.':'')));if(rows.length)section.insertAdjacentHTML('beforeend',reportTable(keySummaryHeaders14,rows,keySummaryWidths14));host.append(section);}
  render=function(){keyOriginalRender();if(tab==='Chaves de viaturas')keyDraw();if(tab==='Checkout')keyCheckout14();};
  setInterval(keyRefreshVisible,KEY_SEND_DELAY13);
  document.addEventListener('visibilitychange',keyRefreshVisible);
  function keyReloadCache14(){const c=keyLoadPanel13();if(c&&(!keyCached||c.at>=keyCached.at)){keyCached=c;if(keyData&&c.data.revision>keyData.revision){keyData=null;keyHistoryCache.clear();keyHistoryResult=null;keyHistorySeq++;}}keyFleet=keyLoadFleet()||keyFleet;keyDraw();if(tab==='Checkout')keyCheckout14();keySchedule();}
  window.addEventListener('storage',e=>{if(e.key?.startsWith(keyQueuePrefix)||e.key===KEY_FLEET_CACHE||e.key===KEY_PANEL_CACHE)keyReloadCache14();});
  window.addEventListener('online',()=>{if(!pendingClose)void keyFlush(true)});

  sigepAposAssumir13=async()=>{
    try{await preencherNumero13();if(ready&&!busy&&!closing&&!blocked)await sync();}
    catch(e){status('Assunção registrada localmente; confirme o número e a sincronização: '+e.message,'err');}
  };
  newShift=closeCloud;
  $('cloudRestore').onclick=async()=>{
    if(!remoteCandidate||!remoteCandidate.snapshot||!confirm('Recuperar a versão do Drive substituirá o rascunho atual. Uma cópia de recuperação será preservada automaticamente neste navegador.'))return;
    busy=true;lock(true);try{const latest=await rpc('lerNuvem');if(!latest.snapshot||latest.revision!==remoteCandidate.revision)throw Error('O estado remoto mudou; consulte novamente.');put(STORAGE_KEY+'-recuperacao-'+Date.now(),{snapshot:pack(),meta:get(META),pending:get(PENDING)});lastRaw=localStorage.getItem(STORAGE_KEY);apply(latest.snapshot);mark(latest.snapshot,latest.revision);rememberSync(null);localStorage.removeItem(PENDING);pendingClose=null;blocked=false;ready=true;remoteCandidate=null;$('cloudRestore').hidden=true;status('Versão da nuvem recuperada.','ok');}catch(e){status(e.message,'err');}finally{busy=false;lock(false);}
  };
  async function autoSync(){
    if(sessaoRevogada13||exitSaving||keyBusy)return;
    if(!closing){void syncPreCatalog();void refreshHistCatalog(true);}
    if(blocked||closing||busy||conflict)return;
    if(!ready)await boot();
    if(!ready||blocked||closing||busy||conflict)return;
    if(pendingClose){scheduleClose13();retomarEntrega13();}else{retomarEntrega13();await sync();}
  }
  // A consulta do catálogo é independente do salvamento do turno (10 min).
  function preRefreshVisible(){
    if(!document.hidden&&!closing&&!exitSaving&&navigator.onLine&&['Início','Serviço','Pessoas','Chaves de viaturas'].includes(tab))void syncPreCatalog();
  }
  setInterval(preRefreshVisible,60000);
  document.addEventListener('visibilitychange',preRefreshVisible);
  window.addEventListener('offline',preStatus);
  setInterval(autoSync,10 * 60 * 1000);
  window.addEventListener('online',()=>{void autoSync();scheduleClose13();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pendingClose)scheduleClose13();});
  window.addEventListener('beforeunload',e=>{try{if(closing||busy||pendingClose||key(pack())!==synced){e.preventDefault();e.returnValue='';}}catch(_){} });
  document.querySelector('footer').textContent='SIGEP — 5º BPM · Versão 13.3.0 — homologação';
  autoSync();keySchedule();keyRefreshVisible();
}
const PassagemSIGEP = moduloPassagemSIGEP_();
clienteNuvemSIGEP_();

