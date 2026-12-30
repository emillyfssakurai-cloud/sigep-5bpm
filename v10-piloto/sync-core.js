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
