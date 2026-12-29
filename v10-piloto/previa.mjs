import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Execute depois de build.mjs. A prévia usa apenas dados deste navegador.
function criarServidorDeTeste() {
  const chave = STORAGE_KEY + '-arquivo-ficticio';
  const nomes = ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo'];
  const datas = ['2026-11-06','2026-11-10','2026-11-19','2026-11-24','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
  function inicial() {
    const arquivo = datas.map((data,i) => ({
      id:'ficticio-'+String(i+1).padStart(3,'0'),closedAt:data+'T22:00:00.000Z',
      state:{...blank(),num:String(i+1),ini:data,fim:data,turno:'1',hi:'07:15',hf:'18:45',
        resp:nomes[i%nomes.length],respMat:'0000'+(i%nomes.length+1),respGrad:'Sd PM'}
    }));
    return {revision:0,snapshot:null,arquivo};
  }
  const normalizar = valor => String(valor||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const mes = e => (e.state.ini||e.closedAt).slice(0,7);
  const resumo = e => {
    const {num,ini,fim,turno,resp,respMat,respGrad}=e.state;
    return {id:e.id,closedAt:e.closedAt,num,ini,fim,turno,resp,respMat,respGrad};
  };
  return async (metodo,...args) => {
    const db=JSON.parse(localStorage.getItem(chave)||'null')||inicial();
    const [a,b,c]=args;
    const lista=db.arquivo.slice().sort((x,y)=>y.closedAt.localeCompare(x.closedAt)||y.id.localeCompare(x.id));
    switch(metodo) {
      case 'lerNuvem': return {schema:2,revision:db.revision,snapshot:db.snapshot};
      case 'listarRecentes': return {version:1,rows:lista.slice(0,7).map(resumo),months:[...new Set(lista.map(mes))].sort().reverse()};
      case 'lerHistorico': return lista.find(e=>mes(e)===a&&e.id===b)||null;
      case 'buscarHistorico': {
        const termos=normalizar(b).trim().split(/\s+/);
        const rows=lista.filter(e=>{
          const r=e.state;
          const texto=normalizar([r.resp,r.respGrad,r.respMat,partNumber(r),r.ini,r.fim,dateBR(r.ini),dateBR(r.fim)].join(' '));
          return (!a||mes(e)===a)&&termos.every(t=>texto.includes(t));
        });
        return {rows:rows.slice(c,c+25).map(resumo),total:rows.length,offset:c};
      }
      case 'encerrarNuvem':
      case 'salvarNuvem': {
        if(metodo==='encerrarNuvem'&&lista.some(e=>e.id===c))return {revision:db.revision};
        if(b!==db.revision)throw Error('O rascunho foi alterado em outra aba.');
        if(metodo==='encerrarNuvem')db.arquivo.push(a.history[0]);
        db.snapshot=a;db.revision++;
        localStorage.setItem(chave,JSON.stringify(db));
        return {revision:db.revision,savedAt:a.savedAt};
      }
      default: throw Error('Operação indisponível na prévia.');
    }
  };
}
const input=new URL('./dist/index.html',import.meta.url);
let html=readFileSync(input,'utf8');
if(!html.includes('const rpc = direct;'))throw Error('Cliente de referência incompatível.');
html=html.replace('const rpc = direct;',()=> 'const rpc = ('+criarServidorDeTeste.toString()+')();')
  .replaceAll('__SIGEP_PROFILE__','previa-offline-1')
  .replaceAll(/connect-src [^;]+;/g,"connect-src 'none';")
  .replace('<main>','<main><aside style="padding:10px 16px;background:#fff2c6;color:#483700">Prévia de teste · Dados fictícios salvos apenas neste navegador</aside>');
const output=process.argv[2]||fileURLToPath(new URL('./dist/Previa_SIGEP.html',import.meta.url));
writeFileSync(output,html);
