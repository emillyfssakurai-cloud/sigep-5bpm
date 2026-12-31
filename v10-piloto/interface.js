const activities=['Atendimento 190 e despacho de ocorrências às VTRs','Planilha de operações vigentes','Planilha de atendimento 190','Planilha diária de área (CPA-6)','Documento de ocorrência de vulto/e-mail CPA-6'];const $=id=>document.getElementById(id);const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const localDate=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};const time=()=>new Date().toTimeString().slice(0,5);function blank(){return {num:'',turno:'',ini:'',hi:'',fim:'',hf:'',anterior:'',anteriorGrad:'',anteriorMat:'',resp:'',respGrad:'',respMat:'',prox:'',proxGrad:'',proxMat:'',mat:'',pes:'',alt:'',observacao:'',pendencias:'',providencia:'',rot:activities.map(()=>({status:'',obs:''})),people:[],docs:[]}}let s=blank();let history=[];let activeReport=null;let tab='Início';let dirty=false;let drafts={Pessoas:null,Documentos:null};let auto=true,storedTime='',storageProblem='',lastRaw=null,conflict=false;const STORAGE_KEY='sigep-5bpm-rascunho-v1';const docKeys=['dh','ddata','dr','dn','dproto','dd','ds','dcuidados','dobs'];
let localServiceId='primeiro',localBase=null,localChannel=null,localRefreshQueued=false,historyRefreshHook=null;
function newRecordId(){return crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)}
function assignIds(){for(const k of ['people','docs'])for(const row of s[k])if(!row._sigepId)row._sigepId=newRecordId()}
function localSnapshot(){assignIds();return sigepNormalize_({version:1,archiveVersion:2,serviceId:localServiceId,state:s,drafts,tab,savedAt:storedTime||new Date().toISOString(),history})}
function adoptLocalSnapshot(x){const n=sigepNormalize_(x);localServiceId=n.serviceId;s=sigepCopy_(n.state);drafts=sigepCopy_(n.drafts);history=sigepCopy_(n.history);activeReport=null}
function renderPreservingFocus(){
  const old=document.activeElement,inside=old&&$('app')?.contains(old),id=inside?old.id:'',aria=inside?old.getAttribute('aria-label'):null;
  const row=inside?old.closest('[data-sigep-id]'):null,cell=row?old.closest('td'):null;
  const cellIndex=cell?cell.cellIndex:-1,fieldIndex=cell?[...cell.querySelectorAll('input,select,textarea,button')].indexOf(old):-1;
  let selection=null;try{if(inside&&typeof old.selectionStart==='number')selection=[old.selectionStart,old.selectionEnd]}catch(_){}
  render();
  let target=id?$(id):null;
  if(!target&&row){const next=[...$('app').querySelectorAll('[data-sigep-id]')].find(e=>e.dataset.sigepId===row.dataset.sigepId);target=next?.cells[cellIndex]?.querySelectorAll('input,select,textarea,button')[fieldIndex]}
  if(!target&&aria&&!row)target=[...$('app').querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===aria);
  if(target){try{target.focus({preventScroll:true});if(selection)target.setSelectionRange(...selection)}catch(_){}}
}
function queueLocalRender(historyChanged=false){if(tab==='Histórico'&&$('histResults')){if(historyChanged&&historyRefreshHook)historyRefreshHook().catch(()=>{});refreshSaveStatus();return;}if(localRefreshQueued)return;localRefreshQueued=true;queueMicrotask(()=>{localRefreshQueued=false;renderPreservingFocus()})}
function protectLocalVersions(a,b){localStorage.setItem(STORAGE_KEY+'-recuperacao-'+newRecordId(),JSON.stringify({savedAt:new Date().toISOString(),local:a,outra:b}))}
function notifyLocal(){try{localChannel?.postMessage({type:'atualizado'})}catch(_){}}

function loadLocal(){try{const raw=localStorage.getItem(STORAGE_KEY);lastRaw=raw;if(!raw)return;const d=JSON.parse(raw);if(d.version!==1||!d.state||!Array.isArray(d.state.people)||!Array.isArray(d.state.docs)||!Array.isArray(d.state.rot)||![activities.length,activities.length+1].includes(d.state.rot.length))throw Error('Formato de rascunho inválido');if(d.history!==undefined&&(!Array.isArray(d.history)||d.history.some(entry=>!entry||!entry.id||!entry.closedAt||!entry.state||!Array.isArray(entry.state.people)||!Array.isArray(entry.state.docs)||!Array.isArray(entry.state.rot))))throw Error('Histórico inválido');history=d.history||[];localServiceId=sigepEpoch_(d);s={...blank(),...d.state,rot:d.state.rot.slice(0,activities.length)};s.turno=serviceShifts.has(s.turno)?s.turno:inferShift(s);s.people=s.people.map(p=>{const q={...p,destino:mergeDestination(p.destino,p.autorizacao)};delete q.autorizacao;return q});drafts={Pessoas:Array.isArray(d.drafts?.Pessoas)?d.drafts.Pessoas.slice(0,50).map(p=>{const q={...p,pa:mergeDestination(p.pa,p.paut)};delete q.paut;return q}):null,Documentos:d.drafts?.Documentos||null};auto=true;storedTime=d.savedAt||'';tab='Início';dirty=false;const n=sigepNormalize_({version:1,archiveVersion:2,serviceId:localServiceId,state:s,drafts,history});adoptLocalSnapshot(n);localBase=n}catch(e){storageProblem='Não foi possível recuperar o rascunho local. Não sobrescreva antes de conferir.';conflict=true}}
function duplicateCount(state=s){
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  const keys=[...state.docs.filter(d=>norm(d.protocolo)).map(d=>'d:'+norm(d.protocolo)),...state.people.filter(p=>norm(p.doc||p.nome)&&p.entrada).map(p=>'p:'+norm(p.doc||p.nome)+'|'+norm(p.entrada))];
  const seen=new Set(),repeated=new Set();for(const k of keys){if(seen.has(k))repeated.add(k);seen.add(k)}return repeated.size;
}
function refreshDuplicateNotice(){const el=$('duplicateNotice');if(el){const count=duplicateCount();el.hidden=!count;el.textContent=count?'Atenção: '+count+' possível(is) duplicidade(s) de pessoas ou documentos. Confira os registros. Nenhum foi removido.':''}}
function refreshSaveStatus(){refreshDuplicateNotice();const el=$('saveState');if(el){el.textContent=storageProblem||(storedTime?'Salvo automaticamente neste navegador em '+new Date(storedTime).toLocaleString('pt-BR'):'Salvamento automático local ativo.');el.style.color=storageProblem?'#9c343b':'#19753b'}}
function persist(){
  if(!auto||conflict){refreshSaveStatus();return false}
  try{
    const ours=localSnapshot(),base=localBase||ours;
    let target=ours,raw=localStorage.getItem(STORAGE_KEY),remote=null;
    if(raw!==lastRaw){
      if(raw===null){protectLocalVersions(ours,base);conflict=true;throw Error('O armazenamento local foi removido.')}
      remote=sigepNormalize_(JSON.parse(raw));
      const m=sigepMerge_(base,ours,remote);
      if(m.epochConflict){protectLocalVersions(ours,remote);conflict=true;throw Error('O serviço foi encerrado em outra aba. Preserve as alterações do turno anterior.')}
      if(m.conflicts.length)protectLocalVersions(ours,remote);
      target=m.snapshot;lastRaw=raw;localBase=remote;storedTime=remote.savedAt||storedTime;
    }
    const changed=!sigepEqual_(sigepContent_(target),sigepContent_(localBase||base));
    if(changed){
      if(localStorage.getItem(STORAGE_KEY)!==lastRaw){protectLocalVersions(ours,target);throw Error('Outra aba salvou durante a gravação. Tente novamente.')}
      const now=new Date().toISOString(),next=JSON.stringify({...target,tab,savedAt:now});
      localStorage.setItem(STORAGE_KEY,next);
      if(localStorage.getItem(STORAGE_KEY)!==next){protectLocalVersions(ours,target);throw Error('Não foi possível confirmar a gravação local.')}
      lastRaw=next;storedTime=now;target.savedAt=now;localBase=sigepCopy_(target);notifyLocal();
    }
    if(!sigepEqual_(sigepContent_(ours),sigepContent_(target))){adoptLocalSnapshot(target);queueLocalRender(!sigepEqual_(ours.history,target.history)||ours.serviceId!==target.serviceId)}
    dirty=false;storageProblem='';refreshSaveStatus();return true;
  }catch(e){storageProblem='Falha no salvamento local: '+String(e.message||e)+'. Preserve os dados nesta tela.';dirty=true;refreshSaveStatus();return false}
}
function captureDraft(){if(tab==='Pessoas'&&$('personForms')){const tail=(drafts.Pessoas||[]).slice(1);const current=Object.fromEntries(personKeys.map(k=>[k,$(k+'-0').value]));drafts.Pessoas=personHasDraft(0)||tail.length?[current,...tail]:null}else if(tab==='Documentos'&&$('dn')){drafts.Documentos=['dr','dn','dproto','dd','dobs'].some(k=>$(k)?.value.trim())||$('ds').value!=='Recebido'?Object.fromEntries(docKeys.map(k=>[k,$(k).value])):null}}
function advancePersonDraft(){const tail=(drafts.Pessoas||[]).slice(1);drafts.Pessoas=tail.length?tail:null}
function restoreDraft(){if(tab==='Pessoas'&&drafts.Pessoas?.length){const d=drafts.Pessoas[0];for(const k of personKeys)if(!['pe','pedata'].includes(k)&&$(k+'-0')&&typeof d[k]==='string')$(k+'-0').value=k==='pg'?d[k].trim():d[k];if(d.cadg==='Realizada')$('cadg-0').value='';syncCadgFields(0);syncPersonFields(0)}else if(tab==='Documentos'&&drafts.Documentos){for(const k of docKeys)if(!['dh','ddata','dcuidados'].includes(k)&&$(k)&&typeof drafts.Documentos[k]==='string')$(k).value=drafts.Documentos[k]}}
function save(){dirty=true;const ok=persist();if(!ok)$('feedback').textContent='Confira o aviso de falha no salvamento local. Exporte antes de fechar.';else $('feedback').textContent='';return ok}
function discardDraft(){if(!['Pessoas','Documentos'].includes(tab))return;if(!confirm('Descartar os campos ainda não registrados desta seção?'))return;if(tab==='Pessoas')advancePersonDraft();else drafts[tab]=null;save();render()}
function draftPending(){return Boolean(drafts.Pessoas||drafts.Documentos)}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
function receiveLocalUpdate(){if(conflict||!auto)return;try{captureDraft();persist()}catch(e){storageProblem='Não foi possível atualizar esta aba: '+e.message;dirty=true;refreshSaveStatus()}}
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY&&e.newValue!==lastRaw)receiveLocalUpdate()});
try{if(typeof BroadcastChannel==='function'){localChannel=new BroadcastChannel(STORAGE_KEY+'-atualizacoes');localChannel.onmessage=receiveLocalUpdate}}catch(_){} 
// Período calculado no fuso de Campo Grande, independentemente do relógio local do navegador.
function sigepPeriodo_(instant=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Campo_Grande',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(p=>[p.type,p.value]));
  const date=parts.year+'-'+parts.month+'-'+parts.day,h=Number(parts.hour);
  const ini=h<8?sigepDataSomar_(date,-1):date;
  return sigepPeriodoTurno_(ini,h>=8&&h<20?'1':'2');
}
function sigepDataSomar_(date,days){
  const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw Error('Data inválida.');
  d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
function sigepFimTurno13_(ini,hi,turno){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(ini)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hi)||!['1','2','24'].includes(turno))throw Error('Período inválido.');
  sigepDataSomar_(ini,0);
  // Aritmética de calendário e horário local, independente do fuso do navegador.
  const inicio=Date.parse(ini+'T'+hi+':00Z');
  const fim=new Date(inicio+(turno==='24'?24:12)*3600000).toISOString();
  return {fim:fim.slice(0,10),hf:fim.slice(11,16)};
}
function sigepPeriodoTurno_(ini,turno){
  const hi=turno==='2'?'20:00':'08:00';
  return {ini,turno,hi,...sigepFimTurno13_(ini,hi,turno)};
}
function sigepProximoPeriodo_(state){
  // A sugestão depende da escala encerrada, nunca da hora de abertura do navegador.
  try{
    if(!['1','2','24'].includes(state.turno))return null;
    return sigepPeriodoTurno_(state.fim,state.turno==='1'?'2':'1');
  }catch(_){return null;}
}
function sigepPeriodoVazio_(state){
  return ['ini','hi','fim','hf','turno','num','resp','respMat','respGrad','anterior','anteriorMat','anteriorGrad','prox','proxMat','proxGrad','assumidoEm','mat','pes','alt','observacao','pendencias','providencia'].every(k=>!String(state[k]??'').trim())&&
    !state.people.length&&!state.docs.length&&!state.rot.some(r=>r.status||r.obs);
}


function sigepAgora_(instante=new Date()){
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Campo_Grande',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const p=Object.fromEntries(f.formatToParts(instante).map(x=>[x.type,x.value]));
 return {data:p.year+'-'+p.month+'-'+p.day,hora:p.hour+':'+p.minute};
}
function sigepDataHora_(d,h){return [d?dateBR(d):'',h?horaBR(h):''].filter(Boolean).join(' ');}
function sigepPessoaAberta_(p){return !p.saida||Boolean(p.cracha&&!['Sim','NA'].includes(p.devolucao))||cadgNeedsReview(p);}
function sigepDocAberto_(d){return d.situacao!=='Entregue';}
function sigepIngressos_(a){return a.people.filter(p=>!p.herdado);}
function sigepRecebidos_(a){return a.docs.filter(d=>!d.herdado);}
function sigepAbertosProximo_(state,origem){
 const carry=row=>({...JSON.parse(JSON.stringify(row)),herdado:true,origemTurno:row.origemTurno||origem});
 return {people:state.people.filter(sigepPessoaAberta_).map(carry),docs:state.docs.filter(sigepDocAberto_).map(carry)};
}
function sigepRegistrarSaida_(index){
 const p=s.people[index];if(!p||p.saida)return;
 captureDraft();const now=sigepAgora_();
 p.saida=now.hora;p.saidaData=now.data;p.saidaHerdada=false;p.saidaRegistradaEm=new Date().toISOString();
 p.saidaResponsavel=militaryIdentity(s.respGrad,s.resp,s.respMat);save();render();
}
function sigepEntregarDoc_(index){
 const d=s.docs[index];if(!d||!sigepDocAberto_(d))return;
 const recebido=prompt('Nome ou identificação de quem recebeu o documento:');if(!recebido?.trim())return;
 const obs=prompt('Observações da entrega (opcional):','');if(obs===null)return;
 captureDraft();const now=sigepAgora_();
 d.situacao='Entregue';d.entregaData=now.data;d.entregaHora=now.hora;
 d.entregueA=recebido.trim().slice(0,200);d.entregaObs=obs.trim().slice(0,2000);
 d.entregaResponsavel=militaryIdentity(s.respGrad,s.resp,s.respMat);
 d.entregaRegistradaEm=new Date().toISOString();save();render();
}
function sigepObservacoesDoc_(){return [
 ['','Selecione ou escreva livremente'],
 ['expediente','Documento recebido e mantido sob a guarda da Permanência, aguardando o expediente administrativo para encaminhamento ao setor responsável.'],
 ['retirada','Documento mantido sob a guarda da Permanência, aguardando retirada pelo destinatário.'],
 ['orientacoes','Documento recebido, aguardando orientações do setor responsável quanto às providências a serem adotadas.'],
 ['repasse','Documento pendente de entrega. Repassar ao próximo Permanência.'],
 ['sem','Sem observações.']
];}
function sigepModeloDoc_(value){const t=sigepObservacoesDoc_().find(x=>x[0]===value)?.[1];if(t&&$('dobs')){$('dobs').value=t;captureDraft();save();}}

const serviceShifts=new Map([
  ['1',{label:'1º turno',start:'08:00',end:'20:00',overnight:false}],
  ['2',{label:'2º turno',start:'20:00',end:'08:00',overnight:true}],
  ['24',{label:'24 horas',start:'08:00',end:'08:00',overnight:true}]
]);
function followingDate(date){
  if(!date)return '';
  const next=new Date(date+'T00:00:00Z');
  next.setUTCDate(next.getUTCDate()+1);
  return next.toISOString().slice(0,10);
}
function inferShift(a){
  if(!a.ini||!a.fim)return '';
  for(const [id,shift] of serviceShifts){
    if(a.hi===shift.start&&a.hf===shift.end&&a.fim===(shift.overnight?followingDate(a.ini):a.ini))return id;
  }
  return '';
}
function shiftLabel(a){
  return serviceShifts.get(a.turno)?.label||'';
}
function shiftRange(a){
  return [horaBR(a.hi),horaBR(a.hf)].filter(Boolean).join(' às ');
}
function shiftFields(){
  const options=[['','Selecione o turno'],...Array.from(serviceShifts,([id,shift])=>[id,shift.label])];
  return field('Data de início do turno','ini','date')
    +'<div class="field"><label for="f-turno">Turno de serviço</label><select id="f-turno" onchange="selecionarTurnoSIGEP(this.value)">'+options.map(([id,label])=>'<option value="'+id+'"'+(id===s.turno?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></div>'
    +field('Hora inicial','hi','time')+field('Data final','fim','date')+field('Hora final','hf','time');
}
const sigepCamposPeriodo13=['ini','hi','fim','hf','turno'];
// Somente o serviço ainda não assumido e sem data manual recebe a data atual de MS.
function sigepDataAssuncaoAuto13(state,hoje=sigepAgora_().data){
  if(state.assumidoEm||state.ini===hoje||state.ini&&!state.periodoPrevisto13)return false;
  const ano=String(state.ini||'').slice(0,4);
  state.ini=hoje;
  if(ano&&ano!==hoje.slice(0,4))state.num='';
  if(serviceShifts.has(state.turno)&&state.hi)Object.assign(state,sigepFimTurno13_(hoje,state.hi,state.turno));
  state.periodoPrevisto13=true;
  return true;
}
function set(k,v){
  const anoAnterior=String(s.ini||'').slice(0,4);
  s[k]=v;
  if(k==='ini'||k==='hi'){
    if(serviceShifts.has(s.turno)){
      try{
        Object.assign(s,sigepFimTurno13_(s.ini,s.hi,s.turno));
        for(const chave of ['fim','hf']){const campo=$('f-'+chave);if(campo)campo.value=s[chave];}
      }catch(_){
        // Não manter um término incompatível enquanto a data/hora inicial está incompleta.
        s.fim='';s.hf='';
        for(const chave of ['fim','hf']){const campo=$('f-'+chave);if(campo)campo.value='';}
      }
    }
    if(k==='ini'&&v&&anoAnterior&&anoAnterior!==v.slice(0,4)){s.num='';const numero=$('f-num');if(numero)numero.value='';}
  }
  if(sigepCamposPeriodo13.includes(k)&&!s.assumidoEm){s.periodoManual13=true;s.periodoPrevisto13=false;}
  save();
}
function selecionarTurnoSIGEP(turno){
  if(!serviceShifts.has(turno)){s.turno='';save();render();return;}
  sigepDataAssuncaoAuto13(s);
  const ini=s.ini||sigepAgora_().data;
  Object.assign(s,sigepPeriodoTurno_(ini,turno),{periodoManual13:true});
  save();render();
}
function sigepPeriodoAssuncao13(state){
  // Confirmar exclusivamente o período preenchido; não comparar com o relógio.
  return Object.fromEntries(sigepCamposPeriodo13.map(k=>[k,state[k]||'']));
}
let sigepAposAssumir13=()=>{};
function assumirServicoSIGEP(){
  if(s.assumidoEm)return;
  if(sigepDataAssuncaoAuto13(s)){save();render();}
  if(!s.resp?.trim()||!s.respMat?.trim()||!s.respGrad)return alert('Confira a identificação do responsável.');
  const periodo=sigepPeriodoAssuncao13(s);
  if(!periodo.ini||!periodo.fim||!periodo.hi||!periodo.hf||!serviceShifts.has(periodo.turno))return alert('Selecione o turno e confira as datas e horários.');
  if(periodo.ini+'T'+periodo.hi>=periodo.fim+'T'+periodo.hf)return alert('O horário final deve ser posterior ao inicial.');
  if(!confirm('Assumir serviço — '+shiftLabel(periodo)+'?\n'+periodo.ini+' '+periodo.hi+' até '+periodo.fim+' '+periodo.hf+'\nA assunção será considerada na data e hora inicial do turno informado, independentemente do horário do clique.'))return;
  // ini e hi representam a assunção oficial; assumidoEm é apenas a marca interna de confirmação, usada para evitar conflitos entre sessões.
  Object.assign(s,periodo,{assumidoEm:new Date().toISOString(),periodoPrevisto13:false});
  if(save()){render();void sigepAposAssumir13();}
}function sr(i,k,v){s.rot[i][k]=v;save()}function sp(i,k,v){captureDraft();const p=s.people[i];if(k==='saida'){if(!confirm('Confirmar correção manual da saída?'))return render();const old={hora:p.saida||'',data:p.saidaData||''};let data=p.saidaData||sigepAgora_().data;if(v){const d=prompt('Data da saída (AAAA-MM-DD):',data);if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d))return render();data=d;}p.correcoes=[...(p.correcoes||[]),{campo:'saida',anterior:old,novo:{hora:v,data:v?data:''},em:new Date().toISOString(),responsavel:militaryIdentity(s.respGrad,s.resp,s.respMat)}];p.saidaData=v?data:'';p.saidaHerdada=false;p.saidaRegistradaEm=new Date().toISOString();}p[k]=v;save();render()}function sd(i,k,v){s.docs[i][k]=v;save();refreshDocStats()}function go(t){if(t!==tab)milRememberVisible();if(tab==='Pessoas'&&t!=='Pessoas')salvarPreCadastroDoFormulario();captureDraft();if(auto)persist();tab=t;if(t==='Serviço'&&sigepDataAssuncaoAuto13(s))save();render();window.scrollTo(0,0)}const nav=['Início','Serviço','Rotina','Pessoas','Documentos','Chaves de viaturas','Alterações','Checkout','Finalizar','Histórico'];function field(label,k,type='text',full=false){return `<div class="field ${full?'wide':''}"><label for="f-${k}">${label}</label>${type==='textarea'?`<textarea id="f-${k}" oninput="set('${k}',this.value)">${esc(s[k])}</textarea>`:`<input autocomplete="off" id="f-${k}" type="${type}" value="${esc(s[k])}" oninput="set('${k}',this.value)">`}</div>`}function entry(label,id,type='text',val=''){return `<div class="field"><label for="${id}">${label}</label><input autocomplete="off" id="${id}" type="${type}" value="${esc(val)}"></div>`}function select(label,id,options){return `<div class="field"><label for="${id}">${label}</label><select id="${id}">${options.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></div>`}const rankChoices=['Subten PM','1º Sgt PM','2º Sgt PM','3º Sgt PM','Cb PM','Sd PM','Al Sd PM','Al Cb PM','Al Sgt PM'];
const visitorRankChoices=['Cel PM','Ten Cel PM','Maj PM','Cap PM','1º Ten PM','2º Ten PM','Asp Of PM','Al Of PM',...rankChoices];
function rankOptions(current='',militaryVisitor=false){const v=String(current??'').trim(),ranks=militaryVisitor?visitorRankChoices:rankChoices;const choices=[['',militaryVisitor?'Selecione o posto / graduação':'Selecione a graduação'],...ranks.map(r=>[r,r])];if(v&&!ranks.includes(v))choices.push([v,v+' (registro anterior)']);return choices}
function rankField(label,k){const current=String(s[k]??'').trim();return `<div class="field"><label for="f-${k}">${esc(label)}</label><select id="f-${k}" onchange="set('${k}',this.value)">${rankOptions(current).map(([v,l])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`}
function panel(title,content){return `<section class="panel"><h2>${title}</h2>${content}</section>`}function pending(a=s){return a.rot.filter(r=>r.status==='P').length+a.docs.filter(sigepDocAberto_).length+a.people.filter(p=>!p.saida||(p.cracha&&p.devolucao!=='Sim'&&p.devolucao!=='NA')).length+a.people.filter(p=>cadgNeedsReview(p)).length}function militaryName(rank,name){return [rank,name].map(v=>String(v??'').trim()).filter(Boolean).join(' ')}function militaryIdentity(rank,name,mat){const id=String(mat??'').trim();return militaryName(rank,name)+(id?' — Matr. '+id:'')}function signatureName(a){return [a.resp,a.respGrad].map(v=>String(v??'').trim().toLocaleUpperCase('pt-BR')).filter(Boolean).join(' - ')}function signatureMat(a){return 'Matrícula: '+String(a.respMat??'').trim()}function personName(p){return militaryName(p.cat==='PM'?p.grad:'',p.nome)}function validate(){let a=[];for(let [k,l] of Object.entries({num:'Número',ini:'Data inicial',hi:'Hora inicial',fim:'Data final',hf:'Hora final',anterior:'Nome do militar anterior',anteriorGrad:'Posto/graduação do militar anterior',resp:'Nome do responsável',respMat:'Matrícula do responsável',respGrad:'Posto/graduação do responsável',prox:'Nome do substituto',proxGrad:'Posto/graduação do substituto',mat:'Alterações de material',pes:'Alterações de pessoal',alt:'Outras alterações'}))if(!s[k]?.trim())a.push(l);if(s.num.trim()&&!/^\d+(?:\s*[/_-]\s*\d{4})?$/.test(s.num.trim())&&!/^TESTE-\d+\/\d{4}$/.test(s.num.trim()))a.push('Número da Parte Diária inválido');if(!serviceShifts.has(s.turno))a.push('Turno de serviço');if(draftPending())a.push('Cadastros ainda não registrados: '+[drafts.Pessoas?'Pessoas':'',drafts.Documentos?'Documentos':''].filter(Boolean).join(' e ')+'. Rascunhos não incluídos na Parte Diária.');if(s.ini&&s.hi&&s.fim&&s.hf&&s.ini+'T'+s.hi>=s.fim+'T'+s.hf)a.push('Período final deve ser posterior ao inicial');s.rot.forEach((r,i)=>{if(!r.status||r.status==='P'&&!r.obs.trim())a.push('Rotina: '+activities[i])});return a}

const routineInstruction="O Permanência deverá realizar as atividades abaixo durante o serviço, garantindo a atualização das planilhas de controle, o atendimento e o encaminhamento das demandas, bem como o registro de eventuais alterações e pendências no campo de observações.";

let gerarPdfAvulso13=()=>preview();
let sigepBaixarCartilha13=()=>alert('Conecte o sistema ao Drive para consultar a Cartilha.');
let preCadastroBuscarLocal=null,preCadastroRegistrar=null,preCadastroAtualizarStatus=null,preCadastroMilitares13=null,preCadastroExato13=null,preCadastroSituacao13=null;
let milModalAtualizar13=null;
let preCadastroAtivo=false;
// Gravar somente depois que o policial termina a identificação, nunca a cada letra.
// O registro de ingresso e a checagem CADG continuam independentes.
function campoIdentificacaoPreCadastro(el){
  return Boolean(el&&(/^(pn|pd|pc|pg)-0$/.test(el.id||'')||$('preCadastroNomeWrap')?.contains(el)));
}
function salvarPreCadastroDoFormulario(){
  if(tab!=='Pessoas'||!preCadastroRegistrar||!$('pn-0'))return;
  if(storageProblem||conflict){sigepCadastroAviso13($('preCadastroStatus'),'erro','Cadastro não confirmado: confira o salvamento local.');return;}
  const read=k=>String($(k+'-0')?.value||'').trim();
  const item={nome:read('pn'),doc:read('pd'),cat:read('pc'),grad:read('pc')==='PM'?read('pg'):''};
  if(!item.nome||!item.doc||!item.cat||(item.cat==='PM'&&!item.grad))return;
  captureDraft();if(!persist()){sigepCadastroAviso13($('preCadastroStatus'),'erro','Cadastro não confirmado: falha no salvamento local.');return;}
  preCadastroRegistrar(item,true);
}
function finalizarIdentificacaoPreCadastro(event){
  if(tab!=='Pessoas'||!campoIdentificacaoPreCadastro(event.target)||campoIdentificacaoPreCadastro(event.relatedTarget))return;
  // Se o navegador não informar o próximo elemento, aguardar a saída real do grupo.
  if(!event.relatedTarget){
    const original=$('pn-0');
    queueMicrotask(()=>{if($('pn-0')===original&&!campoIdentificacaoPreCadastro(document.activeElement))salvarPreCadastroDoFormulario();});
    return;
  }
  salvarPreCadastroDoFormulario();
}

// Autocompletar exclusivo da identificação dos militares do serviço.
// Cache local de identificação; novos militares também entram na fila do catálogo compartilhado.
const MIL_LOCAL_PREFIX=STORAGE_KEY+'-militar-local-v2-';
const MIL_ROLES=['resp','anterior','prox'];
let militarAtivo='';
function milNorm(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ');}
function milGroup(k){return String(k||'').replace(/(?:Mat|Grad)$/,'');}
function milItem(p){
 const nome=String(p?.nome||'').trim().replace(/\s+/g,' '),mat=String(p?.mat||'').trim(),grad=String(p?.grad||'').trim();
 if(nome.length<2||nome.length>150||!/\p{L}/u.test(nome)||/[\u0000-\u001f]/.test(nome)||!mat||mat.length>80||/[\u0000-\u001f]/.test(mat))return null;
 if(grad&&!visitorRankChoices.includes(grad))return null;
 return {nome,mat,grad};
}
function milCacheKey(mat,grupo='permanencia'){return MIL_LOCAL_PREFIX+grupo+'-'+encodeURIComponent(milNorm(mat));}
function milLocalRows(grupo='permanencia'){
  const rows=[];
  try{
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);if(!k?.startsWith(MIL_LOCAL_PREFIX+grupo+'-'))continue;
      let p;try{p=milItem(JSON.parse(localStorage.getItem(k)||'null'))}catch(_){}
      if(p&&k===milCacheKey(p.mat,grupo))rows.push(p);
    }
  }catch(_){}
  const map=new Map(rows.map(x=>[milNorm(x.mat),x]));
  // A identificação confirmada no catálogo prevalece sobre a cópia antiga local.
  if(preCadastroMilitares13)for(const x of preCadastroMilitares13(grupo))map.set(milNorm(x.mat),x);
  // Chaves também consulta a Permanência; a consulta inversa é proibida.
  if(grupo==='chaves')for(const x of milLocalRows('permanencia'))map.set(milNorm(x.mat),x);
  return [...map.values()];
}
function milLocalSearch(q,grupo='permanencia'){
  q=milNorm(q);if(q.length<3)return [];
  const score=p=>[milNorm(p.nome),milNorm(p.mat)].includes(q)?0:[milNorm(p.nome),milNorm(p.mat)].some(v=>v.startsWith(q))?1:2;
  return milLocalRows(grupo).filter(p=>milNorm(p.nome).includes(q)||milNorm(p.mat).includes(q))
    .sort((a,b)=>score(a)-score(b)||a.nome.localeCompare(b.nome,'pt-BR')).slice(0,8);
}
function milLocalRemember(p,grupo='permanencia'){
  const item=milItem(p);if(!item||!item.grad)return false;
  // Reutilizar o cadastro da Permanência, sem duplicá-lo no catálogo de chaves.
  if(grupo==='chaves'){
    const cadastrado=milLocalRows('permanencia').find(x=>milNorm(x.mat)===milNorm(item.mat));
    if(cadastrado)return milNorm(cadastrado.nome)===milNorm(item.nome);
  }
  try{
    const key=milCacheKey(item.mat,grupo),raw=localStorage.getItem(key),old=raw?milItem(JSON.parse(raw)):null;
    const known=milLocalRows(grupo).find(x=>milNorm(x.mat)===milNorm(item.mat));
    if((old&&milNorm(old.nome)!==milNorm(item.nome))||(known&&milNorm(known.nome)!==milNorm(item.nome)))return false;
    if(preCadastroRegistrar&&preCadastroRegistrar({nome:item.nome,doc:item.mat,cat:'PM',grad:item.grad,grupo},true)!==true)return false;
    if(!raw&&milLocalRows(grupo).length>=1000)return Boolean(preCadastroRegistrar);
    const next=JSON.stringify(item);
    if(raw!==next)localStorage.setItem(key,next);
    return localStorage.getItem(key)===next;
  }catch(_){return false;}
}
function milAviso13(el,nome,mat,grad,grupo='permanencia'){
  if(!el)return;
  const p=milItem({nome,mat,grad});
  if(!p||!p.grad){sigepCadastroAviso13(el);return;}
  const origem=grupo==='chaves'&&milLocalRows('permanencia').some(x=>milNorm(x.mat)===milNorm(p.mat))?'permanencia':grupo;
  const status=preCadastroSituacao13?.({nome:p.nome,doc:p.mat,cat:'PM',grupo:origem});
  if(status)sigepCadastroAviso13(el,status.estado,status.detalhe);
  else sigepCadastroAviso13(el);
}
function milAtualizarAvisos13(){
  for(const g of MIL_ROLES)milAviso13($('milAviso-'+g),s[g],s[g+'Mat'],s[g+'Grad']);
  if(militarAtivo&&document.activeElement===$('f-'+militarAtivo))milSugerir(militarAtivo);
  if(milModalAtualizar13)milModalAtualizar13();
}
function milCampo(label,k){
  const id='f-'+k;
  return '<div class="field" style="position:relative" onfocusout="milSair(event,\''+k+'\')"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" autocomplete="off" type="text" value="'+esc(s[k])+'" aria-controls="milSug-'+k+'" aria-expanded="false" onfocus="milSugerir(\''+k+'\')" oninput="milEditar(\''+k+'\',this.value,event)" oncompositionend="milEditar(\''+k+'\',this.value,event)" onkeydown="milTecla(event,\''+k+'\')"><div id="milSug-'+k+'" hidden style="position:absolute;top:100%;left:0;right:0;z-index:30;max-height:260px;overflow:auto;background:#fff;border:1px solid #cbd5df;border-radius:6px;box-shadow:0 6px 14px #0002;padding:5px" aria-live="polite"></div>'+(k===milGroup(k)?'<small id="milAviso-'+k+'" role="status" aria-live="polite" hidden></small>':'')+'</div>';
}
// Correspondência exata: não escolher automaticamente entre homônimos.
function milExactName(name){
  const q=milNorm(name);if(q.length<3)return null;
  const rows=milLocalRows().filter(p=>milNorm(p.nome)===q);
  return rows.length===1?rows[0]:null;
}
function milEditar(k,value,event){
  const g=milGroup(k);if(!MIL_ROLES.includes(g))return;
  const isName=k===g,matKey=g+'Mat',previous=isName?milExactName(s[g]):null;
  s[k]=value;
  if(isName&&!event?.isComposing&&previous&&milNorm(s[matKey])===milNorm(previous.mat)&&milNorm(previous.nome)!==milNorm(value)){
    s[matKey]='';const el=$('f-'+matKey);if(el)el.value='';
  }
  save();
  milAviso13($('milAviso-'+g),s[g],s[matKey],s[g+'Grad']);
  milSugerir(k,event);
}

function milOcultar(k){
  const host=$('milSug-'+k),input=$('f-'+k);
  if(host){host.hidden=true;host.replaceChildren();}
  if(input)input.setAttribute('aria-expanded','false');
  if(militarAtivo===k)militarAtivo='';
}
function milSair(e,k){if(!e.currentTarget.contains(e.relatedTarget))milOcultar(k);}
function milSugerir(k,event){
  if(event?.isComposing)return;
  const input=$('f-'+k),host=$('milSug-'+k);if(!input||!host)return;
  if(militarAtivo&&militarAtivo!==k)milOcultar(militarAtivo);
  militarAtivo=k;host.replaceChildren();
  const rows=milLocalSearch(input.value);
  host.hidden=!rows.length;input.setAttribute('aria-expanded',String(!!rows.length));
  for(const p of rows){
    const b=sigepCadastroSugestao13(p.nome,['Matrícula: '+p.mat,p.grad],()=>milSelecionar(k,p));
    b.dataset.militarGrupo=milGroup(k);
    b.onkeydown=e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=e.key==='ArrowDown'?b.nextElementSibling:b.previousElementSibling;if(next?.tagName==='BUTTON')next.focus();else if(e.key==='ArrowUp')input.focus();}
      else if(e.key==='Escape'){e.preventDefault();input.focus();milOcultar(k);}
    };host.append(b);
  }
}
function milTecla(e,k){
  if(e.isComposing)return;
  const first=$('milSug-'+k)?.querySelector('button');
  if(e.key==='ArrowDown'&&first){e.preventDefault();first.focus();}
  else if(e.key==='Enter'&&first){e.preventDefault();first.click();}
  else if(e.key==='Escape')milOcultar(k);
}
function milSelecionar(k,p){
  const g=milGroup(k);if(!MIL_ROLES.includes(g)||!$('f-'+g)||!milItem(p))return;
  const other=k===g?g+'Mat':g,old=String(s[other]||'').trim(),next=k===g?p.mat:p.nome;
  if(old&&milNorm(old)!==milNorm(next)&&!confirm('Substituir a identificação do militar pelo cadastro selecionado?'))return;
  milOcultar(k);
  s[g]=p.nome;s[g+'Mat']=p.mat; // Posto/graduação permanece manual.
  if(save())milRememberRole(g);
  render();$('f-'+k)?.focus();milOcultar(k);milAtualizarAvisos13();
}
function milFieldGroup(el){
  if(!el)return '';
  const match=String(el.id||'').match(/^f-(resp|anterior|prox)(?:Mat|Grad)?$/);
  return match?match[1]:(el.closest?.('[data-militar-grupo]')?.dataset.militarGrupo||'');
}
function milRememberRole(g){
  if(!MIL_ROLES.includes(g)||!$('f-'+g)||storageProblem||conflict)return false;
  const ok=milLocalRemember({nome:s[g],mat:s[g+'Mat'],grad:s[g+'Grad']});
  milAviso13($('milAviso-'+g),s[g],s[g+'Mat'],s[g+'Grad']);return ok;
}
function milFinish(e){
  const g=milFieldGroup(e.target);if(!g||milFieldGroup(e.relatedTarget)===g)return;
  if(!e.relatedTarget){
    const original=$('f-'+g);queueMicrotask(()=>{if($('f-'+g)===original&&milFieldGroup(document.activeElement)!==g)milRememberRole(g);});return;
  }
  milRememberRole(g);
}
function milRememberVisible(){for(const g of MIL_ROLES)milRememberRole(g);}

// Padrão visual único para cadastros de pessoas e viaturas.
let entradaCadastroAviso13=null;
function entradaCadastroAtualizar13(){
  if(preCadastroAtualizarStatus){preCadastroAtualizarStatus();return;}
  const aviso=entradaCadastroAviso13,el=$('preCadastroStatus');
  if(!el||$('pn-0')?.value.trim()||$('pd-0')?.value.trim())return;
  if(!aviso||aviso.serviceId!==localServiceId){sigepCadastroAviso13(el);return;}
  const confirmado=aviso.saved&&s.people.some(p=>p._sigepId===aviso.id);
  sigepCadastroAviso13(el,confirmado?'ok':'erro',confirmado?'salvo neste navegador.':'Entrada ainda não confirmada no armazenamento local.');
}
function sigepCadastroAviso13(el,estado='',detalhe=''){
  if(!el)return;
  el.replaceChildren();
  el.hidden=!estado;
  el.style.cssText='display:'+(estado?'flex':'none')+';align-items:flex-start;gap:5px;margin:5px 0 0;font-size:12px;line-height:1.4;color:'+(estado==='ok'?'#19753b':estado==='erro'?'#9c343b':'#64748b');
  if(!estado)return;
  if(estado==='ok'){
    const icon=document.createElement('span');icon.textContent='✓';icon.setAttribute('aria-hidden','true');icon.style.fontWeight='700';el.append(icon);
    const msg=document.createElement('span');msg.textContent='Cadastro com sucesso'+(detalhe?' — '+detalhe:'');el.append(msg);
  }else el.textContent=detalhe;
}
function sigepCadastroSugestao13(titulo,linhas,onSelect){
  const b=document.createElement('button');b.type='button';b.className='secondary';
  b.style.cssText='display:block;width:100%;text-align:left;white-space:normal;margin:3px 0;padding:8px 10px;font-weight:400';
  const nome=document.createElement('span');nome.style.cssText='display:block;font-weight:600';nome.textContent=titulo;b.append(nome);
  for(const linha of linhas.filter(Boolean)){const d=document.createElement('span');d.style.cssText='display:block;font-size:12px;font-weight:400';d.textContent=linha;b.append(d);}
  b.onclick=onSelect;return b;
}
function campoNomePreCadastro(i){
  const id='pn-'+i;
  return '<div class="field" id="preCadastroNomeWrap" style="position:relative" onfocusout="sairPreCadastro(event)"><label for="'+id+'">Nome completo</label><input id="'+id+'" autocomplete="off" type="text" aria-controls="preCadastroResultados" aria-expanded="false" onfocus="sugerirPreCadastro(event)" oninput="sugerirPreCadastro(event)" oncompositionend="sugerirPreCadastro(event)" onkeydown="teclaPreCadastro(event)"><div id="preCadastroResultados" hidden style="position:absolute;top:100%;left:0;right:0;z-index:30;max-height:260px;overflow:auto;background:#fff;border:1px solid #cbd5df;border-radius:6px;box-shadow:0 6px 14px #0002;padding:5px" aria-live="polite"></div><small id="preCadastroStatus" role="status" aria-live="polite" hidden></small></div>';
}
function ocultarPreCadastro(){
  preCadastroAtivo=false;
  const host=$('preCadastroResultados'),input=$('pn-0');
  if(host){host.hidden=true;host.replaceChildren();}
  if(input)input.setAttribute('aria-expanded','false');
}
function sairPreCadastro(event){
  if(!$('preCadastroNomeWrap')?.contains(event.relatedTarget))ocultarPreCadastro();
}
function sugerirPreCadastro(event){
  if(event?.isComposing)return;
  const input=$('pn-0'),host=$('preCadastroResultados');
  if(!input||!host)return;
  preCadastroAtivo=true;
  const q=input.value.trim();
  if(preCadastroAtualizarStatus)preCadastroAtualizarStatus();
  host.replaceChildren();
  if(q.length<3||!preCadastroBuscarLocal){host.hidden=true;input.setAttribute('aria-expanded','false');return;}
  const exact=preCadastroExato13?.(q,'nome'),doc=$('pd-0');
  if(exact&&doc&&(!doc.value.trim()||milNorm(doc.value)===milNorm(exact.doc))){
    doc.value=exact.doc;
    // O documento pode ser completado sem confirmar um ingresso ou alterar sua categoria.
    captureDraft();save();host.hidden=true;input.setAttribute('aria-expanded','false');return;
  }
  const data=preCadastroBuscarLocal(q);
  if(!data?.rows?.length){
    host.hidden=true;input.setAttribute('aria-expanded','false');return;
  }
  host.hidden=false;input.setAttribute('aria-expanded','true');
  for(const p of data.rows){
    const b=sigepCadastroSugestao13(p.nome,[p.doc,({V:'Visitante',PS:'Prestador de serviço',PM:'Militar'}[p.cat]||'')+(p.grad?' · '+p.grad:'')],()=>preencherPreCadastro(p));
    b.onkeydown=e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=e.key==='ArrowDown'?b.nextElementSibling:b.previousElementSibling;if(next?.tagName==='BUTTON')next.focus();else if(e.key==='ArrowUp')input.focus();}
      else if(e.key==='Escape'){e.preventDefault();input.focus();ocultarPreCadastro();}
    };
    host.append(b);
  }
  if(data.total>data.rows.length){const more=document.createElement('small');more.textContent='Digite mais letras para refinar os resultados.';host.append(more);}
}
function atualizarSugestoesPreCadastro(){
  if(tab==='Pessoas'&&preCadastroAtivo&&document.activeElement===$('pn-0'))sugerirPreCadastro();
}
function teclaPreCadastro(event){
  if(event.isComposing)return;
  const first=$('preCadastroResultados')?.querySelector('button');
  if(event.key==='ArrowDown'&&first){event.preventDefault();first.focus();}
  else if(event.key==='Enter'&&first){event.preventDefault();first.click();}
  else if(event.key==='Escape')ocultarPreCadastro();
}

function sigepBuscarDocumento13(el){
 if(!preCadastroBuscarLocal||!el)return;
 const q=el.value.trim(),host=$('preCadastroResultados');if(!host)return;
 if(preCadastroAtualizarStatus)preCadastroAtualizarStatus();
 host.replaceChildren();host.hidden=true;
 if(q.length<3)return;
 const exact=preCadastroExato13?.(q,'doc'),nome=$('pn-0');
 if(exact&&nome&&(!nome.value.trim()||milNorm(nome.value)===milNorm(exact.nome))){
  nome.value=exact.nome;captureDraft();save();return;
 }
 const data=preCadastroBuscarLocal(q);
 if(!data?.rows?.length)return;
 for(const p of data.rows){
  const b=sigepCadastroSugestao13(p.nome,[p.doc,({V:'Visitante',PS:'Prestador de serviço',PM:'Militar'}[p.cat]||'')+(p.grad?' · '+p.grad:'')],()=>preencherPreCadastro(p));host.append(b);
 }
 host.hidden=false;
}

function preencherPreCadastro(p){
  if(tab!=='Pessoas'||!$('pn-0'))return;
  const nome=$('pn-0'),doc=$('pd-0'),cat=$('pc-0'),grad=$('pg-0');
  const different=doc?.value.trim()&&milNorm(doc.value)!==milNorm(p.doc);
  const categoriaMudou=cat&&cat.value!==p.cat;
  if(different&&!confirm('Substituir apenas a identificação pelo cadastro selecionado?'))return;
  if(categoriaMudou&&$('ps-0')?.value.trim()&&!confirm('A categoria do cadastro selecionado é diferente. Alterar a categoria?'))return;
  ocultarPreCadastro();
  nome.value=p.nome;if(doc)doc.value=p.doc;if(cat)cat.value=p.cat;
  // Dados do ingresso não são apagados. Graduação e CADG exigem conferência do operador.
  if(grad&&(different||categoriaMudou))grad.value='';
  if(different){
    for(const k of ['cadg','cadgObs']){const el=$(k+'-0');if(el)el.value='';}
  }
  syncPersonFields(0);syncCadgFields(0);captureDraft();save();if(preCadastroAtualizarStatus)preCadastroAtualizarStatus();
  if(p.cat==='PM'&&!grad?.value)$('pg-0')?.focus();else $('pa-0')?.focus();
}

const personKeys=['pn','pd','pc','pg','pp','ps','pa','pb','pe','pedata','cadg','cadgObs'];
function personForm(i){const id=k=>k+'-'+i;return `<section class="person-card" data-person-index="${i}"><h3>Novo cadastro de entrada</h3><div class="fields">${campoNomePreCadastro(i)}${entry('Documento / matrícula',id('pd')).replace('<input ','<input oninput="sigepBuscarDocumento13(this)" ')}${select('Categoria',id('pc'),[['V','Visitante'],['PS','Prestador de serviço'],['PM','Militar de outra unidade']]).replace('<select ','<select onchange="syncPersonFields('+i+')" ')}<div id="rankWrap-${i}" hidden style="display:none">${select('Posto / graduação do militar',id('pg'),rankOptions(drafts.Pessoas?.[i]?.pg,true))}</div><div id="serviceWrap-${i}" hidden style="display:none">${entry('Qual a prestação de serviço?',id('ps'))}</div>${entry('Placa / prefixo',id('pp'))}${entry('Destino / autorização',id('pa'))}${entry('Crachá nº',id('pb'))}${entry('Data de entrada (automática)',id('pedata'),'date',sigepAgora_().data).replace('<input ','<input readonly ')}${entry('Horário de entrada (automático)',id('pe'),'time',sigepAgora_().hora).replace('<input ','<input readonly ').replace('</div>','<small class="muted">Horário registrado ao clicar em Registrar entrada.</small></div>')}${select('Checagem no CADG — OBRIGATÓRIO',id('cadg'),[['','Selecione'],['Sem alterações','Sem alterações'],['Com alterações','Com alterações'],['Pendente','Pendente / indisponível'],['NA','Não aplicável (justificar)']]).replace('<div class="field">','<div class="field cadg-required">').replace('<select ','<select required aria-required="true" onchange="syncCadgFields('+i+')" ')}<div class="field wide" id="cadgDetail-${i}" hidden style="display:none"><label for="${id('cadgObs')}" id="cadgDetailLabel-${i}">Qual alteração? / providências adotadas</label><textarea id="${id('cadgObs')}" autocomplete="off"></textarea></div></div></section>`}
function syncPersonFields(i){
  syncMilitaryFields(i);
  const service=$('pc-'+i).value==='PS';
  $('serviceWrap-'+i).hidden=!service;
  $('serviceWrap-'+i).style.display=service?'':'none';
  $('ps-'+i).required=service;
}
function syncMilitaryFields(i){const wrap=$('rankWrap-'+i),input=$('pg-'+i);if(!wrap||!input)return;const military=$('pc-'+i)?.value==='PM';wrap.hidden=!military;wrap.style.display=military?'':'none';input.required=military}function syncCadgFields(i){const status=$('cadg-'+i)?.value||'',wrap=$('cadgDetail-'+i),label=$('cadgDetailLabel-'+i),obs=$('cadgObs-'+i);if(!wrap||!label||!obs)return;wrap.hidden=!['Com alterações','Pendente','NA'].includes(status);wrap.style.display=wrap.hidden?'none':'';label.textContent=status==='Com alterações'?'Qual alteração? / Providências adotadas':'Justificativa da pendência ou não aplicabilidade';obs.required=!wrap.hidden;if(status==='Sem alterações')obs.value=''}
function personHasDraft(i){return ['pn','pd','pg','pp','ps','pa','pb','cadg','cadgObs'].some(k=>$(k+'-'+i)?.value.trim())||$('pc-'+i)?.value!=='V'}
function personCount(){return $('personForms')?.children.length||0}
function atualizarRelogioEntrada13(){if(!['Pessoas','Documentos'].includes(tab))return;const now=sigepAgora_();const campos=tab==='Pessoas'?[['pe-0',now.hora],['pedata-0',now.data]]:[['dh',now.hora],['ddata',now.data]];for(const [id,v] of campos){const el=$(id);if(el){el.defaultValue=v;el.value=v;}}}
setInterval(atualizarRelogioEntrada13,1000);

function dashboardIcon(name){
  const paths={
    home:'<path d="m3 10 9-7 9 7M5 9v11h5v-6h4v6h5V9"/>',
    clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 12 2 2 5-5m-6 8h6"/>',
    users:'<path d="M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m1-6a4 4 0 0 1 5 4v2"/><circle cx="9" cy="8" r="4"/><path d="M17 4a4 4 0 0 1 0 8"/>',
    file:'<path d="M6 21h12a1 1 0 0 0 1-1V8l-6-6H6a1 1 0 0 0-1 1v17a1 1 0 0 0 1 1Zm7-19v6h6M8 12h8m-8 4h8"/>',
    warning:'<path d="M10.3 4.5 2.6 18a1.5 1.5 0 0 0 1.3 2.2H20a1.5 1.5 0 0 0 1.3-2.2L13.6 4.5a1.9 1.9 0 0 0-3.3 0ZM12 9v4m0 3h.01"/>',
    arrows:'<path d="M4 10a8 8 0 0 1 14-4l2 2m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-2m0 5v-5h5"/>',
    chart:'<path d="M4 21v-5m5 5V11m5 10V7m5 14V3" stroke-width="3"/>'
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[name]+'</svg>';
}
function homeDashboard(){
  const modules=[
    ['Serviço','Parte Diária','Identificação e período do serviço','clipboard',''],
    ['Pessoas','Entrada e saída de pessoas','Cadastro, autorização e controle de acesso','users','dashboard-tile--green'],
    ['Documentos','Protocolo de documentos','Recebimento, registro e encaminhamento','file',''],
    ['Chaves de viaturas','Controle de chaves','Cadastro, retiradas, devoluções e conferência','clipboard',''],
    ['Alterações','Alterações e pendências','Material, pessoal e observações','warning','dashboard-tile--wide dashboard-tile--green'],
    ['Finalizar','Passagem de serviço','Conferência e geração da Parte Diária','arrows','dashboard-tile--wide']
  ];
  const metrics=[
    ['Visitantes',sigepIngressos_(s).filter(p=>p.cat==='V').length,'users',''],
    ['Documentos recebidos',sigepRecebidos_(s).length,'file','dashboard-metric--green'],['Saídas não registradas',s.people.filter(p=>!p.saida).length,'users',''],['Documentos pendentes',s.docs.filter(sigepDocAberto_).length,'file','dashboard-metric--green'],

  ];
  return `<div class="hero"><div class="hero-content">
    <h1>SIGEP – <span>5º BPM</span></h1>
    <p>Sistema Integrado de Gestão da Permanência</p>
    <section class="glass home-dashboard">
      <div class="dashboard-head">
        <span class="dashboard-icon dashboard-icon--home">${dashboardIcon('home')}</span>
        <div><h2>Bem-vindo ao SIGEP</h2><p>Sistema administrativo do 5º BPM · Coxim/MS</p></div>
        <button class="dashboard-routine" onclick="go('Rotina')">Rotina do serviço (Checklist)</button>
      </div>
      <div class="dashboard-tiles">
        ${modules.map(([target,label,description,icon,variant])=>`<button class="dashboard-tile ${variant}" onclick="go('${target}')">
          <span class="dashboard-icon">${dashboardIcon(icon)}</span><span><strong>${label}</strong><small>${description}</small></span><span class="dashboard-arrow" aria-hidden="true">›</span>
        </button>`).join('')}
      </div>
      <section class="dashboard-summary">
        <div class="dashboard-summary-head"><h3><span class="dashboard-icon">${dashboardIcon('chart')}</span>Resumo do turno</h3>
          ${storedTime?`<small>Último salvamento: ${esc(new Date(storedTime).toLocaleString('pt-BR'))}</small>`:''}
        </div>
        <div class="dashboard-metrics">
          ${metrics.map(([label,count,icon,variant])=>`<div class="dashboard-metric ${variant}"><span class="dashboard-icon">${dashboardIcon(icon)}</span><span>${label}<strong>${count}</strong></span></div>`).join('')}
        </div>
      </section>
      <details class="home-intro"><summary>Orientações de uso</summary><p style="margin:0 0 7px;font-size:inherit;line-height:inherit;color:inherit;font-weight:400;text-align:left">O SIGEP – Sistema Integrado de Gestão da Permanência do 5º BPM – é uma ferramenta de apoio à rotina do Permanência, desenvolvida para facilitar a organização, o acompanhamento e o registro das atividades durante o serviço.</p><p style="margin:0 0 7px;font-size:inherit;line-height:inherit;color:inherit;font-weight:400;text-align:left">Ao longo do turno, utilize o sistema para auxiliar no controle das rotinas, da entrada e saída de pessoas, do protocolo de documentos e das alterações e pendências. As informações são salvas automaticamente no navegador.</p><p style="margin:0 0 7px;font-size:inherit;line-height:inherit;color:inherit;font-weight:400;text-align:left">Ao término do serviço, basta conferir e finalizar os registros para gerar a Parte Diária nos formatos Word e PDF, para assinatura e encaminhamento.</p><p style="margin:0 0 7px;font-size:inherit;line-height:inherit;color:inherit;font-weight:400;text-align:left">Mantenha os registros atualizados ao longo do turno para facilitar a passagem de serviço e dar continuidade às atividades.</p></details>
    </section>
  </div></div>
  <div class="actions" aria-label="Manuais do SIGEP"><a href="https://drive.google.com/file/d/1mqBbB0g3Y2RFtbbVTmBrco0DqEnPEtwI/view?usp=drivesdk" target="_blank" rel="noopener noreferrer" aria-label="Manual do usuário (PDF, nova aba)" title="Abrir manual de utilização em PDF" style="display:inline-flex;align-items:center;gap:8px;background:#e5edf4;color:#183d5b;text-decoration:none;font:inherit;font-weight:600;border-radius:8px;padding:10px 14px"><svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C9 4 5 4 2 5v15c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1.5ZM12 6.5V21"/></svg>Manual do usuário</a><a href="/apoio/cartilha-copom.pdf" target="_blank" rel="noopener noreferrer" aria-label="Cartilha do COPOM (PDF, nova aba)" title="Abrir Cartilha de Orientação ao Cidadão" style="display:inline-flex;align-items:center;gap:8px;background:#e5edf4;color:#183d5b;text-decoration:none;font:inherit;font-weight:600;border-radius:8px;padding:10px 14px"><svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8M8 17h8"/></svg>Cartilha do COPOM</a><a href="/apoio/cartilha-copom.pdf?download=1" target="_blank" rel="noopener noreferrer" class="secondary" aria-label="Baixar cartilha do COPOM em PDF">Baixar PDF</a></div><p style="font-size:12px;color:#405568;margin-top:6px">Cartilha do COPOM — revisão 02, de 27/12/2026. Minuta para validação do Comando; uso interno.</p>
  `;
}
function resizeRoutineObs(el){el.style.height='auto';el.style.height=Math.max(75,el.scrollHeight+2)+'px'}
function docCounts(){return [sigepRecebidos_(s).length,s.docs.filter(d=>d.situacao==='Entregue').length,s.docs.filter(d=>d.herdado&&sigepDocAberto_(d)).length,s.docs.filter(sigepDocAberto_).length]}
function docStats(){return '<div class="stats" id="docStats" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin-bottom:14px">'+['Recebidos no turno','Entregues no turno','Pendentes anteriores','Aguardando entrega'].map((label,i)=>'<div class="stat">'+label+'<b>'+docCounts()[i]+'</b></div>').join('')+'</div>'}
function refreshDocStats(){const host=$('docStats');if(host)host.querySelectorAll('b').forEach((el,i)=>el.textContent=docCounts()[i])}
function render(){ preCadastroAtivo=false;militarAtivo=''; $('nav').innerHTML=nav.map(n=>`<button class="${tab===n?'active':''}" onclick="go('${n}')">${n}</button>`).join('');let h='';if(tab==='Início')h=homeDashboard();
if(tab==='Serviço')h=panel('Identificação da Parte Diária',`<p class="muted">A data de início é preenchida automaticamente com o dia atual em Mato Grosso do Sul, podendo ser ajustada manualmente antes da assunção. O próximo turno é sugerido conforme o serviço anterior. O 1º turno começa às 08h00, o 2º às 20h00 e o serviço de 24 horas às 08h00. Ao alterar a data ou a hora inicial, o término será recalculado automaticamente: 12 horas depois no 1º e 2º turnos ou 24 horas depois na escala de 24 horas. O término também pode ser ajustado manualmente. O relógio não altera o turno.</p><div class="fields">${field('Número da Parte Diária (sem o ano)','num')}${rankField('Posto / graduação do permanência responsável','respGrad')}${milCampo('Nome completo do permanência responsável','resp')}${milCampo('Matrícula do permanência responsável','respMat')}${shiftFields()}${rankField('Posto / graduação do militar anterior','anteriorGrad')}${milCampo('Assumi o serviço de (nome)','anterior')}${milCampo('Matrícula do militar anterior (opcional)','anteriorMat')}</div>`).replace('<h2>Identificação da Parte Diária</h2>',()=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px"><h2 style="margin:0">Identificação da Parte Diária</h2>${s.assumidoEm?'<span style="color:#19753b;font-size:13px;font-weight:600" role="status">✓ Assunção registrada — '+esc(sigepDataHora_(s.ini,s.hi))+'</span>':'<button type="button" onclick="assumirServicoSIGEP()">Assumir serviço</button>'}</div>`);
if(tab==='Rotina')h=panel('1. Rotina do serviço (Checklist)',`<p class="form-instruction">A rotina do serviço consiste em um checklist das atividades que deverão ser realizadas pelo Permanência durante o turno, permitindo acompanhar o cumprimento das tarefas, registrar observações e identificar eventuais pendências.</p><div class="scroll"><table class="routine-checklist"><thead><tr><th style="width:39%">Atividade</th><th style="width:23%">Situação</th><th style="width:38%">Observações</th></tr></thead><tbody>${s.rot.map((r,i)=>`<tr><td style="font-size:13px;font-weight:600">${activities[i]}</td><td><select aria-label="Situação da atividade ${i+1}" onchange="sr(${i},'status',this.value)">${['','C','P','NA'].map(v=>`<option ${v===r.status?'selected':''} value="${v}">${({C:'Cumprida',P:'Pendente',NA:'Não aplicável'})[v]||'Selecione'}</option>`).join('')}</select></td><td><textarea rows="3" aria-label="Observações da atividade ${i+1}" style="min-height:75px;resize:vertical" oninput="resizeRoutineObs(this);sr(${i},'obs',this.value)">${esc(r.obs)}</textarea></td></tr>`).join('')}</tbody></table></div>`);
if(tab==='Pessoas')h=panel('2. Entrada e saída de pessoas',`<p class="form-instruction">O Permanência deverá controlar e registrar a entrada e a saída de visitantes, prestadores de serviço e militares de outras unidades, conferindo a identificação, o destino e a autorização de ingresso, realizando a checagem obrigatória no CADG e garantindo o controle da entrega e da devolução dos crachás.</p><p class="muted">Conforme o modelo: V (visitante), PS (prestador de serviço), PM (militar de outra unidade). Consulta ao SIGO somente para V e PS, pelos meios institucionais autorizados. Indique a autorização de ingresso. A checagem no CADG é uma confirmação manual separada, pelos meios autorizados; não há integração nem decisão automática de ingresso.</p><div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin-bottom:14px"><div class="stat">Total de ingressos<b>${sigepIngressos_(s).length}</b></div><div class="stat">Visitantes<b>${sigepIngressos_(s).filter(p=>p.cat==='V').length}</b></div><div class="stat">Prestadores<b>${sigepIngressos_(s).filter(p=>p.cat==='PS').length}</b></div><div class="stat">Militares<b>${sigepIngressos_(s).filter(p=>p.cat==='PM').length}</b></div><div class="stat">Saídas não registradas<b>${s.people.filter(p=>!p.saida).length}</b></div><div class="stat">Saídas neste turno<b>${s.people.filter(p=>p.saida&&!p.saidaHerdada).length}</b></div></div><p class="muted">Cadastre uma pessoa por vez. O total aumenta automaticamente após registrar a entrada. Em seguida, preencha o próximo cadastro.</p>${drafts.Pessoas?.length>1?`<p class="notice">Há ${drafts.Pessoas.length} cadastros em edição recuperados da versão anterior. Registre ou descarte cada um para avançar.</p>`:''}<div id="personForms" class="person-forms">${personForm(0)}</div><p class="muted">Registre somente o resultado da checagem e, se houver alteração, a informação estritamente necessária e as providências autorizadas. Não transcreva antecedentes, dados de terceiros ou informações sigilosas do CADG.</p><div class="actions"><button onclick="addPerson()">Registrar entrada</button><button class="secondary" onclick="discardDraft()">Limpar cadastro em edição</button></div><h3>Registros do serviço (${s.people.length})</h3>${s.people.some(p=>p.herdado&&!p.saida)?`<p class="notice" role="status">${s.people.filter(p=>p.herdado&&!p.saida).length} pessoa(s) do serviço anterior ainda sem saída registrada. Registre a saída normalmente, sem cadastrar novamente.</p>`:''}<div class="scroll"><table><thead><tr><th>Nome / categoria</th><th>Destino / autorização</th><th>Crachá</th><th>Entrada</th><th>Saída</th><th>Devolução</th><th>Checagem CADG</th><th>Ação</th></tr></thead><tbody>${s.people.map((p,i)=>`<tr data-sigep-id="${esc(p._sigepId)}"><td>${esc(personName(p))} · ${esc(p.cat)}<br><small>${esc(p.doc)} ${esc(p.placa)}</small>${p.prestacao?`<br><small>${esc(p.prestacao)}</small>`:''}</td><td><input aria-label="Destino / autorização" value="${esc(p.destino)}" onchange="sp(${i},'destino',this.value)"></td><td>${esc(p.cracha)}</td><td>${esc(sigepDataHora_(p.entradaData,p.entrada))}${p.herdado?'<br><small style="color:#91600c;font-weight:600">'+(!p.saida?'Permanece do turno anterior':'Recebido de turno anterior')+'</small>':''}</td><td><input autocomplete="off" type="time" aria-label="Saída" value="${esc(p.saida)}" onchange="sp(${i},'saida',this.value)">${!p.saida?`<button onclick="sigepRegistrarSaida_(${i})">Saída agora</button>`:''}</td><td><select aria-label="Devolução" onchange="sp(${i},'devolucao',this.value)">${['','Sim','Não','NA'].map(v=>`<option ${v===p.devolucao?'selected':''}>${v}</option>`).join('')}</select></td><td>${esc(cadgLabel(p))}<br><small>${esc(p.cadgHora||'')} ${esc(p.cadgObs||'')}</small>${`<button class="secondary" onclick="confirmCadg(${i})">${cadgNeedsReview(p)?'Informar resultado':'Atualizar checagem'}</button>`}</td><td><button class="secondary" onclick="remove('people',${i})">Excluir</button></td></tr>`).join('')}</tbody></table></div>`);
if(tab==='Documentos')h=panel('3. Protocolo de documentos oficiais',`<p class="form-instruction">O Permanência deverá realizar o controle e o registro de todos os documentos oficiais recebidos durante o serviço, garantindo a correta identificação, o número do protocolo, o encaminhamento ao setor responsável e a conferência do recebimento, registrando eventuais pendências para conhecimento do seu substituto. Documentos ainda não entregues serão repassados automaticamente aos próximos serviços, mantendo o registro original até a entrega.</p>${docStats()}<div class="fields">${entry('Data de recebimento (automática)','ddata','date',sigepAgora_().data).replace('<input ','<input readonly ')}${entry('Hora automática','dh','time',sigepAgora_().hora).replace('<input ','<input readonly ').replace('</div>','<small class="muted">Horário registrado ao clicar em Adicionar documento.</small></div>')}${entry('Remetente / identificação','dr')}${entry('Documento','dn').replace('</div>','<small id="docCadastroStatus13" role="status" aria-live="polite" hidden></small></div>')}${entry('Número do protocolo','dproto')}${entry('Destinatário / setor','dd')}${select('Situação','ds',[['Recebido','Recebido — aguardando entrega'],['Pendente','Pendente']])}${entry('Aos cuidados de','dcuidados','text',String(s.resp||'').trim()).replace('<input ','<input readonly ').replace('</div>','<small class="muted">Permanência responsável pelo serviço atual.</small></div>')}${select('Texto padrão de observações','dmodelo',sigepObservacoesDoc_()).replace('<select ','<select onchange="sigepModeloDoc_(this.value)" ')}<div class="field wide"><label for="dobs">Observações e providências adotadas</label><textarea id="dobs" rows="3"></textarea></div></div><div class="actions"><button onclick="addDoc()">Adicionar documento</button><button class="secondary" onclick="discardDraft()">Limpar cadastro em edição</button></div><h3>Documentos registrados (${s.docs.length})</h3>${s.docs.some(d=>d.herdado&&sigepDocAberto_(d))?`<p class="notice" role="status">${s.docs.filter(d=>d.herdado&&sigepDocAberto_(d)).length} documento(s) de serviços anteriores aguardando entrega. Permanecerão nesta lista até o registro da entrega.</p>`:''}<div class="scroll"><table><thead><tr><th>Hora</th><th>Remetente</th><th>Tipo de documento</th><th>Nº do protocolo</th><th>Setor</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${s.docs.map((d,i)=>`<tr data-sigep-id="${esc(d._sigepId)}"><td>${esc(sigepDataHora_(d.data,d.hora))}${d.herdado?'<br><small style="color:#91600c;font-weight:600">'+(sigepDocAberto_(d)?'Pendente do turno anterior':'Recebido em turno anterior')+'</small>':''}</td><td>${esc(d.remetente)}</td><td>${esc(d.documento)}</td><td>${esc(d.protocolo||'—')}</td><td>${esc(d.destino)}<br>Aos cuidados de: ${esc(d.cuidados||'Não informado')}<br>${esc(d.previsao||'')} ${sigepDocAberto_(d)&&d.previsao?(d.previsao<sigepAgora_().data?'— Vencido':d.previsao===sigepAgora_().data?'— Entrega hoje':''):''}<br>${esc(d.obs||'')}</td><td>${esc(d.situacao)}<br>${esc(sigepDataHora_(d.entregaData,d.entregaHora))}<br>${esc(d.entregueA||'')}</td><td>${sigepDocAberto_(d)?`<button class="secondary" onclick="sigepEntregarDoc_(${i})">Registrar entrega</button>`:''}</td></tr>`).join('')}</tbody></table></div>`);
if(tab==='Alterações')h=panel('4. Alterações e conferência do serviço',`${field('Material','mat','textarea')}${field('Pessoal (alterações)','pes','textarea')}${field('Outras alterações','alt','textarea')}${field('Observação do Permanência (opcional)','observacao','textarea')}${field('Providência para o próximo turno (opcional)','providencia','textarea')}`).replace('<h2>4. Alterações e conferência do serviço</h2>',()=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px"><h2 style="margin:0">4. Alterações e conferência do serviço</h2><button class="secondary" onclick="for(let k of ['mat','pes','alt'])if(!s[k])set(k,'Sem alteração.');render()">Preencher campos vazios como sem alteração (após conferência)</button></div>`);
if(tab==='Finalizar'){h=panel('5. Passagem de serviço',`<p class="form-instruction">Ao término do serviço, o Permanência deverá repassar as alterações e pendências ao substituto. Ao clicar em Encerrar serviço, o SIGEP gerará a Parte Diária em PDF e Word neste navegador, solicitará o download do PDF, abrirá as opções de assinatura e encaminhamento e enviará os registros ao Drive automaticamente após 1 minuto. Confira o documento, realize a assinatura digital pelo Gov.br e baixe o PDF assinado. Anexe o PDF assinado no próprio SIGEP, confira o destinatário, assunto e mensagem e confirme o encaminhamento. Na homologação, o encaminhamento é apenas simulado. Leia as orientações e clique em CIENTE.</p><div class="fields">${rankField('Posto / graduação do substituto legal','proxGrad')}${milCampo('Nome do substituto legal','prox')}${milCampo('Matrícula do substituto legal (opcional)','proxMat')}</div><p>Fiz a passagem do serviço ao meu substituto legal, com as alterações e pendências registradas nesta parte diária e demais ordens em vigor.</p><div class="actions"><button class="secondary" type="button" onclick="gerarPdfAvulso13()">Gerar PDF sem encerrar</button><button class="danger" onclick="newShift()">Encerrar serviço</button></div><p class="muted">O PDF é gerado antes do arquivamento. Utilize o Gov.br para assiná-lo e a opção de e-mail para encaminhamento após a conferência do documento.</p>`)}
if(tab==='Chaves de viaturas')h=panel('Controle de chaves de viaturas','<div id="chaves13Host"><p>Consultando chaves…</p></div>');
if(tab==='Checkout')h=panel('Checkout — Conferência do serviço','<div id="conferencia"></div>');
if(tab==='Histórico')h=historyPanel();const next=nav[nav.indexOf(tab)+1];$('app').innerHTML=h+(['Pessoas','Documentos','Checkout'].includes(tab)?'<p class="notice" id="duplicateNotice" role="status" hidden></p>':'')+(next?'<div class="actions" style="justify-content:flex-end"><button type="button" onclick="go(\''+next+'\')">Próximo →</button></div>':'');restoreDraft();if(tab==='Rotina')$('app').querySelectorAll('.routine-checklist textarea').forEach(resizeRoutineObs);refreshSaveStatus();if(tab==='Pessoas')entradaCadastroAtualizar13();milAtualizarAvisos13()}
const val=id=>$(id).value.trim();function cadgLabel(p){return p.cadg==='NA'?'Não aplicável':p.cadg==='Realizada'?'Realizada — resultado não informado':p.cadg||''}
function cadgNeedsReview(p){return !p.cadg||p.cadg==='Pendente'||p.cadg==='Realizada'||(p.cadg==='Com alterações'&&!p.cadgObs?.trim())}
function cadgStamp(){return localDate().split('-').reverse().join('/')+' '+time()}
function confirmCadg(i){captureDraft();const p=s.people[i];const options=['Sem alterações','Com alterações','Pendente','NA'];const old=options.indexOf(p.cadg);const answer=prompt('Resultado da checagem manual no CADG de '+p.nome+':\n1 — Sem alterações\n2 — Com alterações\n3 — Pendente / indisponível\n4 — Não aplicável',old>=0?String(old+1):'');if(answer===null)return;const status=options[Number(answer.trim())-1];if(!status||!['1','2','3','4'].includes(answer.trim()))return alert('Selecione 1, 2, 3 ou 4.');let obs='';if(status!=='Sem alterações'){const detail=prompt(status==='Com alterações'?'Qual alteração? Informe apenas o necessário e as providências autorizadas. Não inclua dados sigilosos.':'Justifique a pendência ou não aplicabilidade.',p.cadgObs||'');if(detail===null)return;obs=detail.trim();if(!obs)return alert('Preencha a informação solicitada.')}p.cadg=status;p.cadgObs=obs;p.cadgHora=['Sem alterações','Com alterações'].includes(status)?cadgStamp():'';save();render()}
function addPerson(){let batch=[];for(let i=0;i<Math.min(1,personCount());i++){const read=k=>val(k+'-'+i);const instante=new Date(),now=sigepAgora_(instante);const entrada=now.hora,entradaData=now.data;const cadg=read('cadg'),cadgObs=cadg==='Sem alterações'?'':read('cadgObs');if(!read('pn')||!read('pa')||!entrada||!entradaData){alert('Pessoa '+(i+1)+': preencha nome, destino/autorização e entrada.');$('pn-'+i).focus();return}if(read('pc')==='PS'&&!read('ps')){alert('Informe qual a prestação de serviço.');$('ps-'+i).focus();return}if(read('pc')==='PM'&&!read('pg')){alert('Pessoa '+(i+1)+': informe o posto ou graduação do militar.');$('pg-'+i).focus();return}if(!['Sem alterações','Com alterações','Pendente','NA'].includes(cadg)){alert('Pessoa '+(i+1)+': a checagem no CADG é obrigatória. Selecione uma opção.');$('cadg-'+i).focus();return}if(cadg!=='Sem alterações'&&!cadgObs){alert('Pessoa '+(i+1)+': '+(cadg==='Com alterações'?'informe qual alteração e as providências adotadas.':'justifique a pendência ou a não aplicabilidade.'));$('cadgObs-'+i).focus();return}batch.push({nome:read('pn'),doc:read('pd'),cat:read('pc'),prestacao:read('pc')==='PS'?read('ps'):'',grad:read('pc')==='PM'?read('pg'):'',placa:read('pp'),destino:read('pa'),cracha:read('pb'),entrada,entradaData,entradaRegistradaEm:instante.toISOString(),saida:'',devolucao:'',cadg,cadgObs,cadgHora:['Sem alterações','Com alterações'].includes(cadg)?cadgStamp():''})}if(!batch.length)return;s.people.push(...batch);advancePersonDraft();const saved=save();entradaCadastroAviso13={serviceId:localServiceId,id:batch[0]._sigepId,saved};render();$('feedback').textContent=saved?'Entrada salva neste navegador. Total de ingressos: '+sigepIngressos_(s).length+'. Preencha o próximo cadastro.':'Entrada ainda não confirmada no armazenamento local. Preserve os dados.';entradaCadastroAtualizar13();if(saved&&preCadastroRegistrar&&batch[0].doc.trim())preCadastroRegistrar(batch[0])}function documentIdentity(d){return [d.documento,d.protocolo?'Protocolo nº '+d.protocolo:''].filter(Boolean).join('\n')}function addDoc(){
 const instante=new Date(),now=sigepAgora_(instante),hora=now.hora,data=now.data;
 if(!val('dn')||!hora||!data||!val('dr')||!val('dd'))return alert('Preencha recebimento, remetente, tipo de documento e setor.');
 s.docs.push({hora,data,remetente:val('dr'),documento:val('dn'),protocolo:val('dproto'),destino:val('dd'),situacao:val('ds'),cuidados:String(s.resp||'').trim(),local:'Permanência',previsao:'',obs:val('dobs'),recebidoEm:instante.toISOString(),recebidoPor:militaryIdentity(s.respGrad,s.resp,s.respMat)});
 drafts.Documentos=null;const saved=save();render();sigepCadastroAviso13($('docCadastroStatus13'),saved?'ok':'erro',saved?'salvo neste navegador.':'Documento ainda não confirmado no armazenamento local.');
}function remove(k,i){captureDraft();if(s[k][i]?.herdado)return alert('Registro recebido de turno anterior: finalize a pendência no protocolo, sem excluir o histórico.');if(confirm('Excluir este registro?')){s[k].splice(i,1);save();render()}}function newShift(){
  captureDraft();
  if(!confirm('Confirma que a Parte Diária foi conferida e salva? O serviço será guardado no histórico deste navegador e o formulário será liberado para o próximo turno.'))return;
  try{
    if(conflict||localStorage.getItem(STORAGE_KEY)!==lastRaw){conflict=true;throw Error('Conflito de rascunho')}
    const now=new Date().toISOString();
    const entry={id:crypto.randomUUID(),closedAt:now,state:JSON.parse(JSON.stringify(s))};
    const nextHistory=[...history,entry];
    const nextState=blank();
    const nextDrafts={Pessoas:null,Documentos:null};
    const raw=JSON.stringify({version:1,state:nextState,drafts:nextDrafts,tab:'Histórico',savedAt:now,history:nextHistory});
    localStorage.setItem(STORAGE_KEY,raw);
    s=nextState;drafts=nextDrafts;history=nextHistory;lastRaw=raw;
    storedTime=now;dirty=false;auto=true;storageProblem='';activeReport=null;tab='Histórico';
    render();
    $('feedback').textContent='Serviço encerrado e guardado no histórico local. O formulário está disponível para o próximo turno.';
  }catch(e){
    storageProblem=conflict
      ?'Outra aba alterou o rascunho. Confira os dados antes de reabrir o sistema.'
      :'Não foi possível guardar o serviço. O formulário foi mantido. Exporte a Parte Diária e confira o espaço disponível no navegador.';
    refreshSaveStatus();
    alert(storageProblem);
  }
}
function historyPanel(){
  const rows=history.map((entry,index)=>({entry,index})).reverse();
  return panel('Histórico de serviços encerrados',
    '<p>Consulte as partes dos turnos encerrados e gere novamente o Word ou o PDF.</p>'
    +'<p class="muted">Os serviços ficam neste navegador e perfil. Limpar os dados do site ou trocar de navegador pode remover o acesso ao histórico. Mantenha os documentos exportados no local institucional.</p>'
    +(rows.length?'<div class="scroll"><table><thead><tr><th>Parte / turno</th><th>Período</th><th>Responsável</th><th>Encerramento</th><th>Documentos</th></tr></thead><tbody>'
      +rows.map(({entry,index})=>'<tr><td>'+esc(partNumber(entry.state))+'<br>'+esc(shiftLabel(entry.state))+'</td><td>'+esc(dateBR(entry.state.ini))+' a '+esc(dateBR(entry.state.fim))+'</td><td>'+esc(militaryIdentity(entry.state.respGrad,entry.state.resp,entry.state.respMat))+'</td><td>'+esc(new Date(entry.closedAt).toLocaleString('pt-BR'))+'</td><td><div class="actions"><button onclick="exportHistoryWord('+index+')">Baixar Word</button><button class="secondary" onclick="previewHistory('+index+')">Consultar / PDF</button></div></td></tr>').join('')
      +'</tbody></table></div>':'<p>Nenhum serviço encerrado neste navegador.</p>')
    +'<div class="actions"><button onclick="go(\'Serviço\')">Preencher próximo serviço</button></div>');
}
function exportHistoryWord(index){
  const entry=history[index];
  if(entry)exportWord(JSON.parse(JSON.stringify(entry.state)));
}
function previewHistory(index){
  const entry=history[index];
  if(entry)preview(JSON.parse(JSON.stringify(entry.state)));
}
function hasDraft(){captureDraft();return tab==='Pessoas'?Boolean(drafts.Pessoas):tab==='Documentos'?Boolean(drafts.Documentos):false}
document.addEventListener('input',()=>{captureDraft();save()});
document.addEventListener('change',e=>{
  captureDraft();save();
  if(tab==='Pessoas'&&e.target?.closest?.('#personForms')&&!campoIdentificacaoPreCadastro(e.target))salvarPreCadastroDoFormulario();
});
document.addEventListener('focusin',e=>{
  if(tab==='Pessoas'&&e.target?.closest?.('#personForms')&&!campoIdentificacaoPreCadastro(e.target))salvarPreCadastroDoFormulario();
});
document.addEventListener('focusout',finalizarIdentificacaoPreCadastro);
document.addEventListener('focusout',milFinish);
function example(){if(!confirm('Substituir o rascunho por um exemplo fictício?'))return;drafts={Pessoas:null,Documentos:null};s={...blank(),num:'01',turno:'1',ini:'2026-12-28',hi:'08:00',fim:'2026-12-28',hf:'20:00',anterior:'Exemplo A',anteriorGrad:'Sd PM',anteriorMat:'000001',resp:'Exemplo B',respGrad:'Cb PM',respMat:'000000',prox:'Exemplo C',proxGrad:'3º Sgt PM',proxMat:'000002',mat:'Sem alteração.',pes:'Sem alteração.',alt:'Sem alteração.',rot:activities.map((a,i)=>({status:i===4?'NA':'C',obs:i===4?'Não aplicável ao período de teste.':''})),people:[{nome:'Visitante fictício',doc:'TESTE',cat:'V',placa:'',destino:'Administrativo / autorização fictícia',cracha:'03',entrada:'08:15',saida:'09:20',devolucao:'Sim',cadg:'Sem alterações',cadgObs:'',cadgHora:'28/12/2026 08:14 (teste)'}],docs:[{hora:'10:30',remetente:'Setor fictício',documento:'Ofício',protocolo:'TESTE/01',destino:'Administrativo',situacao:'Entregue'}]};save();render()}
// DOCX: reuse all original package parts, replace only document.xml; ZIP stored with CRC32.
const NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main',E=new TextEncoder(),D=new TextDecoder();const b64=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));const children=(el,tag)=>Array.from(el.children).filter(x=>x.namespaceURI===NS&&x.localName===tag);function txt(el){return Array.from(el.getElementsByTagNameNS(NS,'t')).map(t=>t.textContent).join('')}function write(el,value,keep=0){let ts=Array.from(el.getElementsByTagNameNS(NS,'t'));if(!ts.length){let p=el.localName==='p'?el:el.getElementsByTagNameNS(NS,'p')[0];if(!p)throw Error('Sem parágrafo no modelo');let r=p.ownerDocument.createElementNS(NS,'w:r'),t=p.ownerDocument.createElementNS(NS,'w:t');r.appendChild(t);p.appendChild(r);ts=[t]}let v=String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');ts.forEach((t,i)=>{if(i<keep)return;t.textContent=i===keep?v.split('\n')[0]:'';if(i===keep&&v.includes('\n')){let after=t;for(const line of v.split('\n').slice(1)){let br=t.ownerDocument.createElementNS(NS,'w:br'),next=t.cloneNode(false);next.textContent=line;next.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');after.after(br,next);after=next}}t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve')})}function writePersonIdentification(cell,identification){
  const paragraph=children(cell,'p')[0];
  const xml=paragraph.ownerDocument;
  const originalRun=children(paragraph,'r')[0];
  const style=originalRun?children(originalRun,'rPr')[0]:null;
  for(const run of children(paragraph,'r'))run.remove();
  const parts=[[identification.name+' ',false],[identification.category,true],[identification.service,false]];
  for(const [value,bold] of parts){
    if(!value)continue;
    const run=xml.createElementNS(NS,'w:r');
    if(style)run.appendChild(style.cloneNode(true));
    wordRunProperty(run,'b',bold?'1':'0');
    run.appendChild(xml.createElementNS(NS,'w:t'));
    paragraph.appendChild(run);
    write(run,value);
  }
}
function fillRows(table,data){const rows=children(table,'tr');if(!rows.length)throw Error('Tabela sem cabeçalho no modelo');const template=rows[rows.length-1];for(let i=0;i<data.length;i++){let r=rows[i+1];if(!r){r=template.cloneNode(true);table.appendChild(r)}Array.from(r.getElementsByTagNameNS(NS,'trHeight')).forEach(h=>h.remove());children(r,'tc').forEach((c,j)=>{const value=data[i][j]??'';if(typeof value==='object')writePersonIdentification(c,value);else write(c,value)})}for(const r of children(table,'tr').slice(data.length+1))r.remove()}function partNumber(a){
  const number=String(a.num??'').trim().replace(/\s*[/_-]\s*\d{4}$/,'').trim();
  const year=String(a.ini??'').slice(0,4);
  return year&&number?number+'/'+year:number;
}
function documentTitle(a){return 'PARTE DIÁRIA DO PERMANÊNCIA Nº '+partNumber(a)+' - '+shiftLabel(a).toLocaleUpperCase('pt-BR')}
function fileName(a){
  const number=partNumber(a).replace(/[<>:"/\\|?*\x00-\x1F]/g,'-');
  const fileDate=date=>dateBR(date).replaceAll('/','-');
  return 'Parte Diária Permanência '+number+' - '+shiftLabel(a)+' - Serviço de '+fileDate(a.ini)+' a '+fileDate(a.fim);
}
function emailReport(){
  captureDraft();
  const subject=fileName(s);
  const body='Prezados,\n\nSegue em anexo a Parte Diária nº '+partNumber(s)+', relativa ao '+shiftLabel(s)+' ('+shiftRange(s)+'), de '+dateBR(s.ini)+' a '+dateBR(s.fim)+'.\n\nRespeitosamente,\n'+signatureName(s);
  const gmail = 'https://mail.google.com/mail/?view=cm&fs=1&su='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
  window.open(gmail,'_blank','noopener,noreferrer');
}
const dateBR=x=>x?x.split('-').reverse().join('/'):'';const horaBR=x=>x?x.replace(':','h'):'';const months=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];const routineHeaders=['Atividade','Situação','Observações'];
const peopleHeaders=['Identificação / categoria','Doc./Matr. / placa ou prefixo','Destino / autorização','Checagem CADG','Crachá / devolução','Entrada / saída'];
const documentHeaders=['Hora','Remetente','Documento / protocolo','Destinatário','Situação / encaminhamento'];
const followupHeaders=['Pendências / conferências','Providência para o próximo turno'];
const keySummaryHeaders14=['Placa / modelo','Quem retirou','Seção','Data e hora da saída'];const keySummaryWidths14=[26,28,18,28];
function keySummaryRows14(a){return (a?.chavesResumo?.pendentes||[]).map(p=>[[p.veiculo?.placa,p.veiculo?.modelo].filter(Boolean).join(' / '),p.retirada?.militar?.nome||'',p.retirada?.setor||'Não informada',p.retirada?.em?new Date(p.retirada.em).toLocaleString('pt-BR',{timeZone:'America/Campo_Grande'}):'']);}
const tableWidths=[[60,13,27],[18,20,15,19,14,14],[10,19,26,20,25],[42,58]];
function mergeDestination(dest,auth){const a=String(dest??'').trim(),b=String(auth??'').trim();return a&&b&&a!==b?a+' | '+b:a||b}
function cadgResult(x){return [cadgLabel(x),x.cadgHora,x.cadgObs].filter(Boolean).join('\n')}
function badgeText(x){
  if(!x.cracha)return '';
  return x.cracha+'\n'+({Sim:'Devolvido',Não:'Não devolvido',NA:'Não aplicável'}[x.devolucao]||'A conferir');
}
function peopleRows(a){
  if(!a.people.length)return [['Sem registros de entrada ou saída','','','','','']];
  return a.people.map(p=>[
    {name:personName(p),category:'('+p.cat+')',service:p.prestacao?'\nServiço: '+p.prestacao:''},
    (p.cat==='PM'?'Matr.: ':'Doc.: ')+(p.doc||'')+'\n'+(p.cat==='PM'?'Prefixo: ':'Placa: ')+(p.placa||''),
    mergeDestination(p.destino,p.autorizacao)||'',
    cadgResult(p),badgeText(p),sigepDataHora_(p.entradaData,p.entrada)+(p.herdado?' (turno anterior)':'')+'\n'+(p.saida?sigepDataHora_(p.saidaData,p.saida):'')
  ]);
}
function documentRows(a){
  return a.docs.length?a.docs.map(x=>[sigepDataHora_(x.data,x.hora)+(x.herdado?' (turno anterior)':''),x.remetente,documentIdentity(x),[x.destino,x.cuidados,x.local,x.previsao?'Previsão: '+x.previsao:''].filter(Boolean).join('\n'),[x.situacao,x.obs,x.entregueA?'Entregue a '+x.entregueA+' em '+sigepDataHora_(x.entregaData,x.entregaHora):'',x.entregaObs].filter(Boolean).join('\n')]):[['','Sem documentos registrados','','','']];
}
function summaryTotal(a){
  const ingressos=sigepIngressos_(a),counts=['V','PS','PM'].map(cat=>ingressos.filter(p=>p.cat===cat).length+' '+cat);
  return ingressos.length+' ingressos ('+counts.join(', ')+'); '+a.people.filter(p=>!p.saida).length+' saídas não registradas; '+sigepRecebidos_(a).length+' documentos recebidos; '+a.docs.filter(d=>d.situacao==='Entregue').length+' entregues; '+a.docs.filter(sigepDocAberto_).length+' pendentes; '+a.rot.filter(r=>r.status==='C').length+'/'+activities.length+' rotinas cumpridas.';
}
function followupRows(a){
  const pending=a.pendencias.trim(),next=a.providencia.trim();
  return pending||next?[[pending,next]]:[];
}
function configureWordTable(table,headers,widths){
  const xml=table.ownerDocument;
  const grid=children(table,'tblGrid')[0];
  const tableProps=children(table,'tblPr')[0];
  const total=9638;
  const twips=widths.map(w=>Math.round(w*total/100));
  twips[twips.length-1]+=total-twips.reduce((a,b)=>a+b,0);
  children(tableProps,'tblW')[0].setAttributeNS(NS,'w:w',String(total));
  children(tableProps,'tblW')[0].setAttributeNS(NS,'w:type','dxa');
  const indent=children(tableProps,'tblInd')[0];
  if(indent)indent.setAttributeNS(NS,'w:w','0');
  const align=children(tableProps,'jc')[0];
  if(align)align.setAttributeNS(NS,'w:val','left');
  grid.replaceChildren(...twips.map(width=>{
    const col=xml.createElementNS(NS,'w:gridCol');col.setAttributeNS(NS,'w:w',String(width));return col;
  }));
  const rows=children(table,'tr');
  rows.forEach((row,index)=>{
    let cells=children(row,'tc');
    while(cells.length<headers.length){row.appendChild(cells.at(-1).cloneNode(true));cells=children(row,'tc')}
    for(const cell of cells.slice(headers.length))cell.remove();
    children(row,'tc').forEach((cell,i)=>{
      const props=children(cell,'tcPr')[0];
      const width=children(props,'tcW')[0];
      width.setAttributeNS(NS,'w:w',String(twips[i]));
      width.setAttributeNS(NS,'w:type','dxa');
      const p=children(cell,'p')[0];
      for(const extra of children(cell,'p').slice(1))extra.remove();
      setWordSpacing(p,0,0);
      const pProps=children(p,'pPr')[0];
      const justify=children(pProps,'jc')[0];
      if(justify)justify.setAttributeNS(NS,'w:val',index===0||headers===routineHeaders&&i===1||headers===peopleHeaders&&i>=4?'center':'left');
      for(const run of children(p,'r'))wordRunProperty(run,'sz','18');
      if(index===0){
        write(p,headers[i]);
        for(const run of children(p,'r'))wordRunProperty(run,'b');
        let shade=children(props,'shd')[0];
        if(!shade){shade=xml.createElementNS(NS,'w:shd');props.appendChild(shade)}
        shade.setAttributeNS(NS,'w:fill','E8E8E8');
      }
    });
    for(const height of Array.from(row.getElementsByTagNameNS(NS,'trHeight')))height.remove();
  });
}
function writeSummaryParagraph(p,title,lines,inline){const xml=p.ownerDocument;const props=children(p,'pPr')[0];for(const child of Array.from(p.children))if(child!==props)child.remove();for(const child of children(props,'spacing'))child.remove();for(const child of children(props,'ind'))child.remove();const align=children(props,'jc')[0];align.setAttributeNS(NS,'w:val','left');const spacing=xml.createElementNS(NS,'w:spacing');spacing.setAttributeNS(NS,'w:before','180');spacing.setAttributeNS(NS,'w:after','0');props.insertBefore(spacing,align);const run=(value,bold,br)=>{const r=xml.createElementNS(NS,'w:r');if(bold){const rp=xml.createElementNS(NS,'w:rPr');rp.appendChild(xml.createElementNS(NS,'w:b'));r.appendChild(rp)}if(br)r.appendChild(xml.createElementNS(NS,'w:br'));const t=xml.createElementNS(NS,'w:t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=value;r.appendChild(t);p.appendChild(r)};run(title,true,false);lines.forEach((line,i)=>run(inline&&i===0?' '+line:line,false,!inline||i>0))}
function wordRunProperty(node,tag,value){const xml=node.ownerDocument;let rp=children(node,'rPr')[0];if(!rp){rp=xml.createElementNS(NS,'w:rPr');if(node.localName==='r')node.insertBefore(rp,node.firstChild);else node.appendChild(rp)}let prop=children(rp,tag)[0];if(!prop){prop=xml.createElementNS(NS,'w:'+tag);rp.appendChild(prop)}if(value!==undefined)prop.setAttributeNS(NS,'w:val',value)}
const routineRows=a=>a.rot.map((r,i)=>[activities[i],r.status,r.obs||'']);
const routineLegend='C: cumprida; P: pendente; NA: não aplicável.';
const peopleLegend='V: visitante; PS: prestador de serviço; PM: militar de outra unidade. N/I: não informado. Consulta ao SIGO somente para V e PS.';
const section4='4. Alterações e conferência do serviço';
function assumption(a){return 'Assumi o serviço de Permanência do(a) '+militaryIdentity(a.anteriorGrad,a.anterior,a.anteriorMat)+', tomando ciência das alterações, pendências e ordens em vigor.'}
function handover(a){return 'Fiz a passagem do serviço ao meu substituto legal, '+militaryIdentity(a.proxGrad,a.prox,a.proxMat)+', transmitindo as alterações, pendências e demais ordens em vigor, conforme registrado nesta Parte Diária.'}
function closingDate(a){const [y,m,d]=a.fim.split('-');return a.fim?'Quartel do 5º BPM, Coxim – MS, '+d+' de '+months[+m-1]+' de '+y+'.':''}
function setWordSpacing(p,before,after){
  const props=children(p,'pPr')[0];
  let spacing=children(props,'spacing')[0];
  if(!spacing){spacing=p.ownerDocument.createElementNS(NS,'w:spacing');props.insertBefore(spacing,children(props,'jc')[0]||null)}
  spacing.setAttributeNS(NS,'w:before',String(before));
  spacing.setAttributeNS(NS,'w:after',String(after));
}
function makeDoc(a){
  const xml=new DOMParser().parseFromString(D.decode(b64(TPL['word/document.xml'])),'application/xml');
  const body=xml.getElementsByTagNameNS(NS,'body')[0],p=children(body,'p'),t=children(body,'tbl');
  const margins=children(children(body,'sectPr')[0],'pgMar')[0];
  for(const side of ['left','right','bottom'])margins.setAttributeNS(NS,'w:'+side,'1134');
  margins.setAttributeNS(NS,'w:top','1860');
  write(p[0],documentTitle(a));
  for(const r of children(p[0],'r'))wordRunProperty(r,'u','single');
  write(p[2],shiftLabel(a)+' - das '+horaBR(a.hi)+' de '+dateBR(a.ini)+' às '+horaBR(a.hf)+' de '+dateBR(a.fim)+'.',1);
  write(p[3],assumption(a),1);
  write(p[5],routineLegend);
  write(p[7],peopleLegend);
  t[1].after(p[7]);
  write(p[9],'3. Protocolo de documentos oficiais');
  write(p[10],section4);
  writeSummaryParagraph(p[11],'Material:',[a.mat],true);
  writeSummaryParagraph(p[12],'Pessoal:',[a.pes],true);
  writeSummaryParagraph(p[13],'Outras alterações:',[a.alt],true);
  if(a.observacao.trim())writeSummaryParagraph(p[14],'Observação do Permanência:',[a.observacao.trim()],true);
  else p[14].remove();
  writeSummaryParagraph(p[15],'Resumo:',[summaryTotal(a)],true);
  const keyRows14=keySummaryRows14(a);if(keyRows14.length){const table=t[2].cloneNode(true);configureWordTable(table,keySummaryHeaders14,keySummaryWidths14);fillRows(table,keyRows14);const heading=p[15].cloneNode(true);writeSummaryParagraph(heading,'Chaves fora da Permanência:',[],true);p[15].after(heading);heading.after(table);}
  [routineHeaders,peopleHeaders,documentHeaders].forEach((headers,i)=>configureWordTable(t[i],headers,tableWidths[i]));
  [routineRows(a),peopleRows(a),documentRows(a)].forEach((rows,i)=>fillRows(t[i],rows));
  children(children(p[17],'pPr')[0],'jc')[0].setAttributeNS(NS,'w:val','both');
  write(p[17],handover(a));
  write(p[19],closingDate(a));
  write(p[20],'_________________________________________\n'+signatureName(a)+'\n'+signatureMat(a));
  setWordSpacing(p[20],790,0);
  const dateProps=children(p[19],'pPr')[0];
  if(!children(dateProps,'keepNext').length)dateProps.insertBefore(xml.createElementNS(NS,'w:keepNext'),children(dateProps,'spacing')[0]||dateProps.firstChild);
  for(const i of [2,3,5,7,17,19,20])setWordSpacing(p[i],i===20?790:0,i===20?0:40);
  for(const i of [2,3,11,12,13,14,15,17,19,20])if(p[i].parentNode===body){
    wordRunProperty(children(p[i],'pPr')[0],'sz','20');
    for(const run of children(p[i],'r'))wordRunProperty(run,'sz','20');
  }
  for(const i of [5,7])children(children(p[i],'pPr')[0],'jc')[0].setAttributeNS(NS,'w:val','left');
  for(const i of [4,6,9,10,16])setWordSpacing(p[i],100,45);
  for(const i of [11,12,13,14,15])if(p[i].parentNode===body)setWordSpacing(p[i],0,45);
  for(const index of [1,8,18,21])p[index].remove();
  const modified=E.encode(new XMLSerializer().serializeToString(xml));
  return zip(Object.entries(TPL).map(([name,v])=>[name,name==='word/document.xml'?modified:b64(v)]));
}
const ct=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});function crc(b){let c=0xffffffff;for(let x of b)c=ct[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}function zip(entries){let chunks=[],central=[],offset=0,size=0;for(let [name,b] of entries){let n=E.encode(name),c=crc(b),h=new Uint8Array(30+n.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,c,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);h.set(n,30);chunks.push(h,b);let k=new Uint8Array(46+n.length),w=new DataView(k.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,c,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);k.set(n,46);central.push(k);size+=k.length;offset+=h.length+b.length}let end=new Uint8Array(22),q=new DataView(end.buffer);q.setUint32(0,0x06054b50,true);q.setUint16(8,entries.length,true);q.setUint16(10,entries.length,true);q.setUint32(12,size,true);q.setUint32(16,offset,true);return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})}function reportTable(headers,rows,widths){
  return '<table><colgroup>'+widths.map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup><thead><tr>'+headers.map(label=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+(cell&&typeof cell==='object'?esc(cell.name)+' <strong>'+esc(cell.category)+'</strong>'+esc(cell.service):esc(cell))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function report(a){
  return `<h1>${esc(documentTitle(a))}</h1>
  <p class="report-period"><b>Período:</b> ${esc(shiftLabel(a))} - das ${esc(horaBR(a.hi))} de ${esc(dateBR(a.ini))} às ${esc(horaBR(a.hf))} de ${esc(dateBR(a.fim))}.</p>
  <p><b>Assunção de serviço:</b> ${esc(assumption(a))}</p>
  <h3>1. Rotina do serviço</h3>${reportTable(routineHeaders,routineRows(a),tableWidths[0])}<p class="report-note">${esc(routineLegend)}</p>
  <h3>2. Entrada e saída de pessoas</h3>${reportTable(peopleHeaders,peopleRows(a),tableWidths[1])}<p class="report-note">${esc(peopleLegend)}</p>
  <h3>3. Protocolo de documentos oficiais</h3>${reportTable(documentHeaders,documentRows(a),tableWidths[2])}
  <div class="report-final"><h3>${section4}</h3>
  <p><b>Material:</b> ${esc(a.mat)}</p><p><b>Pessoal:</b> ${esc(a.pes)}</p><p><b>Outras alterações:</b> ${esc(a.alt)}</p>
  ${a.observacao.trim()?'<p><b>Observação do Permanência:</b> '+esc(a.observacao.trim())+'</p>':''}
  <p><b>Resumo:</b> ${esc(summaryTotal(a))}</p>
  ${keySummaryRows14(a).length?'<h3>Chaves fora da Permanência</h3>'+reportTable(keySummaryHeaders14,keySummaryRows14(a),keySummaryWidths14):''}
  <h3>5. Passagem de serviço</h3><p class="report-handover">${esc(handover(a))}</p>
  <div class="report-signoff"><p class="report-date">${esc(closingDate(a))}</p><p class="signature">_________________________________________<br><b>${esc(signatureName(a))}</b><br>${esc(signatureMat(a))}</p></div></div>`;
}
function pdfHeader(){return '<div class="pdf-header"><img alt="Polícia Militar, SEJUSP e Governo de Mato Grosso do Sul" src="data:image/png;base64,'+TPL['word/media/image1.png']+'"><div>5º Batalhão de Polícia Militar / Comando de Policiamento de Área - 6</div></div>'}
function pdfFooter(n){return '<div class="pdf-footer">5º BATALHÃO DE POLÍCIA MILITAR/CPA-6/PMMS'+(n?' – '+n:'')+'</div>'}
function layoutPdf(a){const root=$('reportBody');root.classList.remove('pdf-flow');root.replaceChildren();const source=document.createElement('div');source.innerHTML=report(a);const blocks=[];for(const item of Array.from(source.children)){if(item.classList.contains('report-final'))blocks.push(...Array.from(item.children));else blocks.push(item)}let page,content,count=0,oversize=false;
function nextPage(){page=document.createElement('section');page.className='pdf-page';page.innerHTML=pdfHeader()+'<div class="pdf-content"></div>'+pdfFooter(++count);root.appendChild(page);content=page.querySelector('.pdf-content')}
function fits(){return content.scrollHeight<=content.clientHeight+1}
function moveBlock(node){content.appendChild(node);if(fits())return;if(content.children.length>1){node.remove();nextPage();content.appendChild(node)}if(!fits())oversize=true}
function makeTable(src){const t=src.cloneNode(false);for(const x of Array.from(src.children))if(x.tagName!=='TBODY')t.appendChild(x.cloneNode(true));t.appendChild(document.createElement('tbody'));return t}
function addTable(src){const rows=Array.from(src.tBodies[0].rows);let t=makeTable(src);content.appendChild(t);for(const row of rows){const r=row.cloneNode(true);t.tBodies[0].appendChild(r);if(fits())continue;r.remove();if(t.tBodies[0].rows.length===0){t.remove();if(content.children.length){nextPage()}}else nextPage();t=makeTable(src);content.appendChild(t);t.tBodies[0].appendChild(r);if(!fits())oversize=true}}
nextPage();for(let i=0;i<blocks.length;i++){const node=blocks[i].cloneNode(true);if(node.tagName==='TABLE'){addTable(node);continue}if(node.tagName==='H3'&&i+1<blocks.length){const group=[node],following=blocks[i+1];let tableIndex=i+1;if(following.tagName==='P'&&following.classList.contains('report-note')&&blocks[i+2]?.tagName==='TABLE'){group.push(following.cloneNode(true));tableIndex=i+2}if(blocks[tableIndex]?.tagName==='TABLE'){const sample=makeTable(blocks[tableIndex]);const row=blocks[tableIndex].tBodies[0].rows[0];if(row)sample.tBodies[0].appendChild(row.cloneNode(true));const had=content.children.length;group.forEach(x=>content.appendChild(x));content.appendChild(sample);const ok=fits();sample.remove();if(!ok&&had){group.forEach(x=>x.remove());nextPage();group.forEach(x=>content.appendChild(x))}addTable(blocks[tableIndex]);i=tableIndex;continue}else{const had=content.children.length;content.appendChild(node);const sample=following.cloneNode(true);content.appendChild(sample);const ok=fits();sample.remove();if(!ok&&had){node.remove();nextPage();content.appendChild(node)}continue}}
moveBlock(node)}
if(oversize){root.classList.add('pdf-flow');root.innerHTML=pdfHeader()+'<div class="pdf-flow-body">'+report(a)+'</div>'+pdfFooter(null);$('printHelp').textContent='Um registro é muito extenso. A impressão utilizará o fluxo automático do navegador; confira as quebras de página e a numeração.'}else $('printHelp').textContent='Modelo A4 com cabeçalho e rodapé em todas as páginas. Se o navegador solicitar um nome para o PDF, use: '+fileName(a)+'.pdf'}
function preview(a=s){if(a===s)captureDraft();activeReport=a;$('reportDialog').showModal();layoutPdf(a)}
function printReport(){document.title=fileName(activeReport||s);window.print()}
window.addEventListener('afterprint',()=>{document.title='SIGEP — 5º BPM | Parte Diária'});
function exportWord(a=s){if(a===s)captureDraft();try{let blob=makeDoc(a),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=fileName(a)+'.docx';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){alert('Erro na exportação: '+e.message)}}loadLocal();if(!localBase&&!conflict)localBase=localSnapshot();render();
