// Identifica alterações editoriais, sem comparar CSS ou lógica de autenticação.
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const fs=require('node:fs');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const read=rev=>git('show',rev+':index.html');
const clean=v=>{
 if(typeof v==='string')return v.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
 if(Array.isArray(v))return v.map(clean);
 if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().filter(k=>!['icon','className','style','color','categories','hasVars','id','sectionId','scriptId','topicId','ctaSection'].includes(k)).map(k=>[k,clean(v[k])]));
 return v;
};
function constant(source,name){
 const single=source.match(new RegExp('^const '+name+'\\s*=[ \t]*[^\n]+;[ \t]*$','m'));
 if(single)return clean(vm.runInNewContext(single[0]+'\n'+name,Object.create(null),{timeout:1000}));
 const m=source.match(new RegExp('^const '+name+'\\s*=\\s*([\\s\\S]*?)^[\\]\\}];','m'));
 if(m)return clean(vm.runInNewContext(m[0]+'\n'+name,Object.create(null),{timeout:1000}));
 throw Error('Constante editorial não encontrada: '+name);
}
function staticText(source,name){
 const a=source.indexOf('function '+name+'(');
 if(a<0)throw Error('Seção não encontrada: '+name);
 const b=source.indexOf('\nfunction ',a+10);
 const section=source.slice(a,b<0?undefined:b);
 return [...section.matchAll(/>([^<>{}\x60]+)</g)].map(m=>clean(m[1])).filter(t=>/[\p{L}\p{N}]/u.test(t)&&!t.includes('$')&&!/^[\s\d]+$/.test(t));
}
const groups={
 normas:['SECTIONS','CATEGORIES'],
 juridico:['LEGAL_TOPICS','LEGAL_SUMMARY_TABLE','LEGAL_GUIDELINES','LEGAL_GOLDEN_RULE'],
 scripts:['SCRIPTS'],
 prazos:['KPI_HEADSUPS'],
 feriados:['HOLIDAYS'],
 home:['QUICK_SCENARIOS']
};
function signatures(source){
 const result={};
 for(const [area,names] of Object.entries(groups))result[area]=names.map(n=>constant(source,n));
 for(const [area,fn] of Object.entries({normas:'renderNormasView',juridico:'renderJuridicoView',scripts:'renderScriptsView',prazos:'renderPrazosView',feriados:'renderFeriadosView',home:'renderHomeView'})) result[area].push(staticText(source,fn));
 return result;
}
async function main(){
 const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 const head=event.after||process.env.GITHUB_SHA;
 let before=event.before;
 if(!before||/^0+$/.test(before))throw Error('Não há revisão anterior para comparar.');
 const commits=git('rev-list','--reverse',before+'..'+head,'--','index.html').split('\n').filter(Boolean);
 const token=process.env.A2M_NOTICE_TOKEN;
 if(!token){throw Error('Configure o secret A2M_NOTICE_TOKEN antes de ativar a integração.');}
 const source=read(head);
 const url=source.match(/^const SUPABASE_URL = '([^']+)';/m)?.[1];
 const key=source.match(/^const SUPABASE_PUBLISHABLE_KEY = '([^']+)';/m)?.[1];
 if(!url||!key||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url))throw Error('Configuração pública do Supabase inválida.');
 for(const commit of commits){
  const parent=git('rev-parse',commit+'^');
  const old=signatures(read(parent)),next=signatures(read(commit));
  for(const area of Object.keys(groups)){
   if(JSON.stringify(old[area])===JSON.stringify(next[area]))continue;
   const res=await fetch(url+'/rest/v1/rpc/a2m_notice_manual_publish',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_token:token,p_revision:commit,p_area:area})});
   if(!res.ok)throw Error('Falha ao registrar atualização editorial: HTTP '+res.status+' ('+area+')');
   console.log('Atualização registrada:',area,commit.slice(0,8));
  }
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={signatures};
