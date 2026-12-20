// Node 20+. Respostas de rede e histórico sintéticos.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const monthlyRows=new Function(html.slice(html.indexOf('async function monthlyRows('),html.indexOf('async function refreshProductivity('))+';return monthlyRows')();
(async()=>{
 const db=Array.from({length:1201},(_,i)=>i);
 let calls=0;
 const query=()=>({order(){return this},range(i,j){calls++;return {data:db.slice(i,j+1)}}});
 assert.deepEqual(await monthlyRows(query,()=>true),db);assert.equal(calls,3);
 calls=0;assert.deepEqual(await monthlyRows(query,()=>calls===0),[]);
 const handlers={},scope='https://manual.test/app/',stored=new Map([['./index.html','index']]);
 const cache={put:async(k,v)=>stored.set(k.url,v.status),match:async k=>stored.get(k.url||k)};
 let status=0;
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self:{registration:{scope},location:new URL(scope),addEventListener:(k,v)=>handlers[k]=v},URL,Response,caches:{open:async()=>cache},fetch:async()=>{if(!status)throw Error();return new Response('',{status})}});
 async function run(path,mode='cors'){
  let result,task;
  handlers.fetch({request:{url:scope+path,mode,method:'GET'},respondWith:r=>result=r,waitUntil:t=>task=t});
  await task;return result;
 }
 assert.equal((await run('excel.wasm')).type,'error');
 assert.equal(await run('nova','navigate'),'index');
 status=200;assert.equal((await run('excel.wasm')).status,200);
 status=503;assert.equal(await run('excel.wasm'),200);
 status=404;assert.equal((await run('excel.wasm')).status,404);
 status=0;assert.equal(await run('excel.wasm'),200);
 console.log('OK histórico, sessão e cache');
})();
const {signatures:readAreas}=require('../scripts/notify-content.cjs');
const signatures=s=>structuredClone(readAreas(s));
const baseline=signatures(html);
assert.deepEqual(signatures(html.replace('calcDate: toIsoDate(nowDate)','calcDate: null')),baseline);
assert.notDeepEqual(signatures(html.replace("const LEGAL_GOLDEN_RULE = '","const LEGAL_GOLDEN_RULE = 'Teste ")).juridico,baseline.juridico);
