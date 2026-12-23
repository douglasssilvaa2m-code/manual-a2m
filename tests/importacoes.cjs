// Execute na raiz com Node 20+ e o caminho do SheetJS 0.20.3.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const XLSX = require(require('node:path').resolve(process.argv[2]));
const html = fs.readFileSync('index.html','utf8');
function section(start, end) {
  const i = html.indexOf(start), j = html.indexOf(end,i);
  assert(i >= 0 && j > i);
  return html.slice(i,j);
}
const api = new Function('window','fetch','AUTH_USERS','normalizeText','currentMonth',
  section('function amount(', 'async function importGoal') +
  section('const PRODUCTIVITY_NAMES', 'function prodPreviewInfo(') +
  section('function prodKey(', 'async function importProductivity') +
  'return {parseGoalRows,parseProductivity,parsePagamentos,loadImportMath,PROD_DEVELOPMENTS};'
)({XLSX},async()=>new Response(fs.readFileSync('importacoes.wasm')),
  {'douglas.silva':'Douglas','outro':'Outro','amanda.soares':'Amanda','nylramar.silva':'Nylramar','jessica.franco':'Jéssica'},
  s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),()=> '2026-12');
function workbook(rows) {
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'PRODUTIVIDADE 12.2026');
  return XLSX.read(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),{cellFormula:false,cellStyles:false});
}
(async()=>{
  const engine=await api.loadImportMath();
  assert(engine);
  const goals=[['','Faixa',null,'Total'],['Condomínio','Meta (R$)','Recuperado (R$)','Meta (R$)','Recuperado (R$)'],
    ['A','R$ 10,50',4,10.5,4],['B',null,null,20,1],['Total',10.5,4,30.5,5]];
  const eight=n=>Array(8).fill(n);
  const block=[['Meta individual por empreendimento',...api.PROD_DEVELOPMENTS],
    ['Douglas',...eight(10)],['Realizado',...eight(7)],['Não realizado/Realizado',...eight(3)],
    ['Meta individual','Total','Realizado','Não realizado'],['Douglas',80,56,24]];
  const worker={};
  let resultBook;
  worker.postMessage=book=>{resultBook=book;};
  new Function('self','fetch',fs.readFileSync('excel-worker.js','utf8'))(
    worker,async()=>new Response(fs.readFileSync('excel.wasm')));
  async function check(rows,goal,error) {
    const wb=workbook(goal?rows:rows.map(r=>[...Array(7),...r]));
    const run=e=>goal?api.parseGoalRows(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:null}),e):api.parseProductivity(wb,e);
    const file=new Blob([XLSX.write(wb,{type:'buffer',bookType:'xlsx',compression:true})]);
    await worker.onmessage({data:{file,productivity:!goal}});
    assert(resultBook,'Calamine deve reconhecer a planilha');
    const rust=()=>goal?api.parseGoalRows(resultBook.Sheets[resultBook.SheetNames[0]],engine)
      :api.parseProductivity({...resultBook,calamine:true},engine);
    if(error){
      for(const e of [null,engine])assert.throws(()=>run(e),error);
      assert.throws(rust,error);
      return;
    }
    const result=run(engine);
    assert.deepEqual(result,run(null));
    assert.deepEqual(result,rust());
    return result;
  }
  assert.equal((await check(goals,true)).payload.total.meta,30.5);
  const recoveredWithoutGoal=structuredClone(goals);
  recoveredWithoutGoal[3]=['B',null,1,20,1];
  recoveredWithoutGoal[4]=['Total',10.5,5,30.5,5];
  const imported=await check(recoveredWithoutGoal,true);
  assert.deepEqual(imported.payload.rows[1].bands[0],{label:'Faixa',meta:0,recovered:1});
  assert.equal(imported.payload.total.recovered,5);
  const allWithoutGoal=structuredClone(recoveredWithoutGoal);
  allWithoutGoal[2][1]=null;allWithoutGoal[4][1]=null;
  assert.deepEqual((await check(allWithoutGoal,true)).payload.total.bands[0],{label:'Faixa',meta:0,recovered:5});
  await check([...recoveredWithoutGoal.slice(0,-1),['Total',10.5,4,30.5,5]],true,/Total da faixa/);
  await check([...goals.slice(0,-1),['Total',11,4,30.5,5]],true,/Total da faixa/);
  await check([...goals.slice(0,-1),['Total',10.5,4,32,5]],true,/Total de meta/);
  assert.deepEqual((await check(block,false)).missing,['Outro','Amanda','Nylramar','Jéssica']);
  await check([...block,...block],false,/Operador repetido/);
  await check([...block.slice(0,-1),['Douglas',80,56,25]],false,/Saldo inconsistente/);
  assert.equal((await check([...block.slice(0,-1),['Douglas',81,56,25]],false)).warnings.length,1);
  const bad=structuredClone(block);
  bad[3][1]=4;
  await check(bad,false,/Saldo por empreendimento/);
  const extra=structuredClone(block);
  extra[1][0]=extra[5][0]='Pessoa Exemplo';
  assert((await check(extra,false)).rows.some(r=>r.username==='meta:PESSOA EXEMPLO'&&r.target===80));
  extra[1]=['Pessoa Exemplo',...eight(null)];
  extra[3]=['Não realizado/Realizado',...eight(-7)];
  extra[5]=['Pessoa Exemplo',null,56,-56];
  assert((await check(extra,false)).rows.some(r=>r.target===0&&r.recovered===56));
  const dot=structuredClone(goals);
  dot[2][1]='10.50';
  assert.equal((await check(dot,true)).payload.rows[0].bands[0].meta,10.5);
  const badCurrency=structuredClone(goals);
  badCurrency[2][1]='R$ ';
  await check(badCurrency,true,/monetário inválido/);
  const grouped=structuredClone(goals);
  grouped[2][1]='R$ 1.234,56';grouped[4][1]=1234.56;
  assert.equal((await check(grouped,true)).payload.total.bands[0].meta,1234.56);
  const partial=structuredClone(extra);
  partial[4][2]='Realizdo';
  await check([...block,...partial],false,/Resumo individual/);
  await check([...block,...extra.slice(0,4)],false,/Resumo individual/);
  await check([...block,...extra.slice(0,5)],false,/Resumo individual/);

  // Modelo unificado, construído e relido pelo mesmo SheetJS utilizado pelo Manual.
  const resumo=[['Empreendimento / credor','AMANDA.SOARESS','NYLRA.SILVA','JESSICA.FRANCO','Pessoa Exemplo','Recuperado','Meta'],
    ...api.PROD_DEVELOPMENTS.map(n=>[n,10.15,20.25,5.50,1.10,37,100.123456789]),
    ['Total por operador',81.2,162,44,8.8,296,800.987654312],
    ['META E CONFERÊNCIA 12/2026'],['Pagamentos pendentes',0]];
  const pagos=[['ID','Operador','Empreendimento / credor','Data pagamento','Valor pago']];
  api.PROD_DEVELOPMENTS.forEach((n,i)=>['AMANDA.SOARESS','NYLRA.SILVA','JESSICA.FRANCO','Pessoa Exemplo'].forEach((u,j)=>pagos.push([i*4+j+1,u,n,'23/12/2026',[10.15,20.25,5.50,1.10][j]])));
  const unified=(summary=structuredClone(resumo),payments=structuredClone(pagos))=>{
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(summary),'Resumo');
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(payments),'Pagamentos');
    return XLSX.read(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),{cellFormula:true});
  };
  for(const e of [null,engine]){
    const parsed=api.parsePagamentos(unified(),e);
    assert.equal(parsed.period,'2026-12-01');
    assert.equal(parsed.rows.length-parsed.missing.length,4);
    assert.equal(parsed.rows.filter(r=>r.target>0).length,2);
    assert.equal(parsed.rows.find(r=>r.username==='amanda.soares').target,400.493827156);
    assert.equal(parsed.rows.find(r=>r.username==='jessica.franco').target,0);
    assert.equal(parsed.rows.find(r=>r.username==='meta:PESSOA EXEMPLO').recovered,8.8);
    const bad=structuredClone(pagos);bad[2][0]=bad[1][0];
    assert.throws(()=>api.parsePagamentos(unified(resumo,bad),e),/duplicado/i);
    bad[2]=[...pagos[2]];bad[2][4]+=1;
    assert.throws(()=>api.parsePagamentos(unified(resumo,bad),e),/Detalhamento/);
  }
  console.log('OK: importação unificada XLSX em WASM e JavaScript');
  console.log('OK: 19 cenários XLSX em WASM e JavaScript');
})();
