// Geração local: sem enviar dados do serviço a um conversor externo.
function gerarPartePdfLocal13(a){
  const PDF=globalThis.jspdf?.jsPDF;
  if(!PDF)throw Error('Gerador local de PDF não carregado.');
  const doc=new PDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
  if(typeof doc.autoTable!=='function')throw Error('Módulo de tabelas não carregado.');
  const m=20,top=37,bottom=274,width=170;
  const clean=x=>String(x??'').normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,' ');
  let y=top;
  const page=()=>{doc.addPage();y=top;};
  const text=(v,{bold=false,size=10,center=false,after=2}={})=>{
    doc.setFont('times',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(0);
    const rows=doc.splitTextToSize(clean(v),width),line=size*0.352778*1.2;
    for(const row of rows){if(y+line>bottom)page();doc.text(row,center?105:m,y,{align:center?'center':'left'});y+=line;}y+=after;
  };
  const heading=x=>{if(y+15>bottom)page();text(x,{bold:true,size:11,after:1});};
  const cell=x=>clean(x&&typeof x==='object'?[x.name,x.category,x.service].filter(Boolean).join(' '):x);
  const table=(heads,rows,weights)=>{
    if(y+12>bottom)page();
    doc.autoTable({startY:y,margin:{left:m,right:m,top,bottom:23},tableWidth:width,head:[heads.map(clean)],body:rows.map(r=>r.map(cell)),theme:'grid',showHead:'everyPage',rowPageBreak:'auto',styles:{font:'times',fontSize:9,cellPadding:1.4,overflow:'linebreak',lineWidth:0.15,lineColor:100,textColor:0,valign:'top'},headStyles:{fillColor:[232,232,232],textColor:0,fontStyle:'bold',halign:'center'},columnStyles:Object.fromEntries(weights.map((n,j)=>[j,{cellWidth:width*n/100}]))});
    y=doc.lastAutoTable.finalY+4;
  };
  text(documentTitle(a),{bold:true,size:12,center:true,after:4});
  text('Período: '+shiftLabel(a)+' - das '+horaBR(a.hi)+' de '+dateBR(a.ini)+' às '+horaBR(a.hf)+' de '+dateBR(a.fim)+'.');
  text('Assunção de serviço: '+assumption(a));
  heading('1. Rotina do serviço');table(routineHeaders,routineRows(a),tableWidths[0]);text(routineLegend,{size:9});
  heading('2. Entrada e saída de pessoas');table(peopleHeaders,peopleRows(a),tableWidths[1]);text(peopleLegend,{size:9});
  heading('3. Protocolo de documentos oficiais');table(documentHeaders,documentRows(a),tableWidths[2]);
  heading(section4);text('Material: '+clean(a.mat));text('Pessoal: '+clean(a.pes));text('Outras alterações: '+clean(a.alt));
  if(a.observacao?.trim())text('Observação do Permanência: '+a.observacao);
  text('Resumo: '+summaryTotal(a));const keyRows14=keySummaryRows14(a);if(keyRows14.length){heading('Chaves fora da Permanência');table(keySummaryHeaders14,keyRows14,keySummaryWidths14);}
  heading('5. Passagem de serviço');text(handover(a));if(y+37>bottom)page();
  text(closingDate(a),{center:true});y+=12;text('_________________________________________\n'+signatureName(a)+'\n'+signatureMat(a),{center:true});
  const logo='data:image/png;base64,'+TPL['word/media/image1.png'],prop=doc.getImageProperties(logo),lw=Math.min(150,prop.width/prop.height*17),lh=lw*prop.height/prop.width,count=doc.getNumberOfPages();
  for(let n=1;n<=count;n++){doc.setPage(n);doc.addImage(logo,'PNG',(210-lw)/2,8,lw,lh);doc.setFont('times','normal');doc.setFontSize(9);doc.setTextColor(0);doc.text('5º Batalhão de Polícia Militar / Comando de Policiamento de Área - 6',105,29,{align:'center'});doc.text('5º BATALHÃO DE POLÍCIA MILITAR/CPA-6/PMMS – '+n+'/'+count,105,286,{align:'center'});}
  const bytes=doc.output('arraybuffer');if(bytes.byteLength>8*1024*1024)throw Error('PDF acima de 8 MB. Utilize a visualização para salvar uma cópia.');
  return new Blob([bytes],{type:'application/pdf'});
}
