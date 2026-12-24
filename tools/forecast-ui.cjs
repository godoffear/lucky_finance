const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const fmtDate=(offset)=>{const d=new Date();d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const date=fmtDate(0),month=date.slice(0,7);
const accs=[{id:'a',name:'Основной',cur:'RUB',type:'bank'},{id:'b',name:'Резервный',cur:'RUB',type:'cash',excl:true}];
const tx=[{id:'opening-a',seq:1,date:fmtDate(-40),type:'income',acc:'a',amount:25000,cat:'Другое',opening:true},{id:'opening-b',seq:2,date:fmtDate(-40),type:'income',acc:'b',amount:15000,cat:'Другое',opening:true}];
for(let i=0;i<30;i++){tx.push({id:'a'+i,seq:3+i*2,date:fmtDate(-i),type:'expense',acc:'a',amount:i<14?250:150,cat:'Продукты'},{id:'b'+i,seq:4+i*2,date:fmtDate(-i),type:'expense',acc:'b',amount:100,cat:'Продукты'})}
const baseSettings={wizardDone:true,main:'RUB',migFood:true,migCafe:true,migPickle:true,migNov:true,migSub15:true,migSub16:true,migDiff41:true,fcExcl:{a:true},must:['Жильё','Связь']};
const fixture={settings:baseSettings,accounts:accs,tx,rec:[{id:'rent',name:'Аренда',acc:'b',cat:'Аренда жилья',amount:2000,day:Number(date.slice(8)),created:month,done:{}}],seq:100};
const file=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-background-networking']});
 const errs=[];
 async function load(f, width, pal='base',theme='dark'){
  const ctx=await b.newContext({viewport:{width,height:850}});
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(String(e)));
  await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(({f,pal,theme})=>{if(!localStorage.getItem('fin-mvp-v1'))localStorage.setItem('fin-mvp-v1',JSON.stringify(f));localStorage.setItem('fin-mvp-palette',pal);localStorage.setItem('fin-mvp-theme',theme);},{f,pal,theme});
  await p.goto(file);await p.waitForSelector('[data-a=runway]');
  return {ctx,p};
 }
 const read=async p=>({hero:await p.locator('.hero .big').innerText(),run:await p.locator('[data-a=runway] .tv').innerText()});
 const detail=async p=>{await p.locator('[data-a=runway]').first().click();return p.locator('#sheetBody').innerText()};
 const sameCosts=(a,b)=>assert.equal(a.match(/Обычные расходы в день\s*([^\n]+)/)[1],b.match(/Обычные расходы в день\s*([^\n]+)/)[1]);
 for(const [pal,theme] of [['base','light'],['base','dark'],['espresso','dark'],['amoled','dark']]){
  for(const w of [320,390,430]){
   const {ctx,p}=await load(fixture,w,pal,theme);
   const first=await read(p);assert.notEqual(first.run,'—');const d1=await detail(p);assert.match(d1,/Аренда/);assert.match(d1,/Без будущих доходов/);
   // Close with the actual sheet control.
   await p.locator('.sheet-x').click();
   await p.locator('.hero [data-a=pick]').click();await p.locator('[data-a=togpick][data-id=b]').click();
   await p.locator('#sheetBody [data-a=close]').click();
   const both=await read(p);assert.notEqual(both.hero,first.hero);assert.notEqual(both.run,first.run);
   const d2=await detail(p);sameCosts(d1,d2);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.sheet').scrollWidth<=document.querySelector('.sheet').clientWidth+1),'overflow');
   if(w===390&&pal==='espresso'&&process.env.SHOTS_DIR){await p.waitForTimeout(400);await p.screenshot({path:path.join(process.env.SHOTS_DIR,'forecast.png')});}
   // Record existing payment only as paid; no new transaction. Month key from schedule.
   await p.locator('[data-a=fcpaid][data-id=rent][data-ym="'+month+'"]').click();await p.locator('[data-a=askyes]').click();
   const data=await p.evaluate(()=>JSON.parse(localStorage.getItem('fin-mvp-v1')));
   assert.equal(data.tx.length,tx.length);assert.equal(data.rec[0].done[month],'paid');assert.equal(data.settings.must.includes('Подписки'),true);
   assert.equal(await p.locator('[data-a=fcpaid][data-id=rent][data-ym="'+month+'"]').count(),0);
   await ctx.close();
  }
 }
 console.log('PASS: 12 theme/width combinations, unified selection, unchanged daily expense, already-paid no duplicate transaction, migration');
 if(process.env.PRIVATE_BACKUP){
  const j=JSON.parse(fs.readFileSync(process.env.PRIVATE_BACKUP,'utf8')),original=j.data;
  const {ctx,p}=await load(original,390,'espresso','dark');
  const a=await read(p);assert.notEqual(a.run,'—');
  const d1=await detail(p);assert.match(d1,/Без подтверждённой даты/);assert.match(d1,/Жильё и аренда/);
  await p.locator('.sheet-x').click();
  await p.locator('.hero [data-a=pick]').click();await p.locator('[data-a=pickall]').click();await p.locator('#sheetBody [data-a=close]').click();
  const all=await read(p);assert.notEqual(all.hero,a.hero);const d2=await detail(p);sameCosts(d1,d2);
  const restored=await p.evaluate(()=>JSON.parse(localStorage.getItem('fin-mvp-v1')));
  assert.equal(restored.tx.length,original.tx.length);
  assert.deepEqual(restored.tx.map(x=>[x.id,x.amount,x.type,x.date]),original.tx.map(x=>[x.id,x.amount,x.type,x.date]));
  await ctx.close();console.log('PASS: latest private backup, real account selection, fixed cost grouping, immutable operation amounts/history');
 }
 assert.deepEqual(errs,[]);await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
