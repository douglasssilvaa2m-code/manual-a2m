// Node + Playwright. Sem rede externa, credenciais ou dados reais.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const width of [390,1366]){
  const page=await browser.newPage({timezoneId:'America/Sao_Paulo',viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url()==='https://manual.test/'?r.fulfill({path:'index.html',contentType:'text/html'}):r.abort());
  await page.addInitScript(()=>{
   const RealDate=Date;window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-21T01:30:00Z']))}static now(){return RealDate.parse('2026-12-21T01:30:00Z')}}
   const intervals=[];
   window.setInterval=(fn,ms)=>{if(ms===60000)intervals.push(fn);return 1};
   window.tick=()=>intervals.forEach(fn=>fn());
   window.queries=0;
   window.supabase={createClient:()=>({
    auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){},signOut:async()=>({}),
     signInWithPassword:async({email})=>({data:{user:{email,app_metadata:{a2m_username:email.split('@')[0]}}}})},
    rpc:async()=>({data:null}),
    from(table){
     let q=new Proxy({}, {get(_,k){
      if(k==='then')return resolve=>{
       if(table==='a2m_csat_monthly'){
        window.queries++;
        return resolve(window.fail?{error:Error('offline')}:{data:[{username:'amanda.soares',period:'2026-12-01',total:200,n1:31,n2:0,n3:0,n4:9,n5:160,answered:0,resolved:0,critical:31}]});
       }
       resolve({data:[]});
      };
      return ()=>q;
     }});
     return q;
    }
   })};
  });
  await page.goto('https://manual.test/');
  assert.equal(await page.evaluate(()=>state.calcDate),'2026-12-20');
  for(const user of ['douglas.silva','amanda.soares','jessica.franco','visitante']){
   await page.evaluate(name=>{
    document.querySelector('#loginUser').value=name;
    document.querySelector('#loginPass').value='simulado';
    document.querySelector('#loginForm').requestSubmit();
   },user);
   await page.waitForFunction(()=>state.authenticated&&document.querySelector('#mainContent').textContent.trim(),null,{timeout:3000});
   for(const view of ['home','individual','normas','juridico','scripts','feriados','prazos','supervisao','acessos']){
    const current=await page.evaluate(v=>{
     state.view=v;renderApp();
     const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
     return [state.view,ids.filter((id,i)=>ids.indexOf(id)!==i),!!document.querySelector('#mainContent').textContent.trim()];
    },view);
    const deny=view==='individual'&&user==='visitante'||view==='supervisao'&&!['douglas.silva','jessica.franco'].includes(user)||view==='acessos'&&user!=='douglas.silva';
    assert.deepEqual(current,[deny?'home':view,[],true]);
    if(user==='amanda.soares'&&view==='individual'){
     await page.waitForFunction(()=>csatState.loaded);
     const before=await page.evaluate(()=>{window.fail=true;const n=queries;tick();return n});
     await page.waitForFunction(n=>queries>n&&!csatState.loading,before,{timeout:1800});
     const panel=await page.locator('#individualCSAT').innerText();
     assert.match(panel,/84,50%/);assert.match(panel,/última consulta/);
     await page.evaluate(()=>{window.fail=false});
    }
   }
   await page.evaluate(()=>performLogout(false));
   assert(await page.evaluate(()=>!state.authenticated&&!prodState.rows.length&&!csatState.rows.length&&!goalState.snapshot));
  }
  assert.deepEqual(errors,[]);console.log('OK',width);await page.close();
 }
 }finally{await browser.close()}
})();
