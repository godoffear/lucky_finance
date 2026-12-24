const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const src=cut('function plural(n,','/* Сверка остатков */')+cut('function recItems(days){','function openRunway(){')+cut('function recUpcoming(cur,days){','function recHome(){');
const add=(d,n)=>{let x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const shift=(m,n)=>{let x=new Date(m+'-01T00:00:00Z');x.setUTCMonth(x.getUTCMonth()+n);return x.toISOString().slice(0,7)};
const due=(m,d)=>{let end=Number(add(shift(m,1)+'-01',-1).slice(8));return m+'-'+String(Math.min(end,d)).padStart(2,'0')};
const now='2026-12-24';
function create({accounts=[{id:'A',cur:'RUB'},{id:'B',cur:'USD',excl:true}],balances={A:4000,B:3000},rates={RUB:1,USD:2},tx=[],rec=[]}={}){
 const S={accounts,tx,rec,settings:{main:'RUB',must:['Аренда жилья','Жильё','Связь','Подписки'],fcExcl:{A:true}}};
 const ctx={S,C:{accs:Object.fromEntries(Object.entries(balances).map(([id,bal])=>[id,{bal}]))},RW_CACHE:null,today:()=>now,addDays:add,shiftMonth:shift,daysBetween:(a,b)=>(new Date(b+'T00:00:00Z')-new Date(a+'T00:00:00Z'))/86400000,dueDate:due,rateToMain:c=>rates[c]??null,getAcc:id=>accounts.find(a=>a.id===id),isOneOff:x=>x.oneoff===true||x.cat==='Мама',dayShift:n=>add(now,n)};
 vm.createContext(ctx);vm.runInContext(src,ctx);return ctx;
}
function expense(acc,amount,date,cat='Продукты',extra={}){return {type:'expense',acc,amount,date,cat,...extra}}
function history(){return Array.from({length:30},(_,i)=>[expense('A',100,add(now,-i)),expense('B',50,add(now,-i))]).flat()}
test('legacy fcExcl is ignored; one global selection changes funds, not living costs',()=>{
 const c=create({tx:history()});let a=c.runwayCalc().total;
 assert.equal(a.bal,4000);assert.equal(a.daily,200);assert.equal(a.days,20);
 delete c.S.accounts[1].excl;a=c.runwayCalc().total;assert.equal(a.bal,10000);assert.equal(a.daily,200);assert.equal(a.days,50);
 c.S.accounts[0].excl=true;assert.equal(c.runwayCalc().total.days,30);
 c.S.accounts[1].excl=true;assert.equal(c.runwayCalc().total,null);assert.equal(c.runwayCalc().selected,0);
});
test('transfers, opening, income, oneoffs and future entries do not inflate daily spend',()=>{
 const c=create({tx:history().concat([{type:'exchange',acc:'A',amount:1e6,date:now},{type:'income',acc:'A',amount:1e6,date:now},expense('A',1e6,now,'Покупки',{oneoff:true}),expense('A',1e6,now,'Продукты',{opening:true}),expense('A',1e6,add(now,1)),expense('A',1e6,now,'Мама')])});
 assert.equal(c.runwayCalc().total.daily,200);
});
test('housing old and new category labels grouped, partial current month not doubled',()=>{
 const tx=history().concat([expense('A',700,'2026-10-01','Аренда жилья'),expense('A',700,'2026-11-15','Жильё'),expense('A',700,'2026-12-15','Аренда жилья'),expense('A',700,'2026-12-17','Аренда жилья')]);
 const c=create({tx}),r=c.runwayCalc();
 assert.equal(r.total.daily,200);assert.equal(r.total.monthMust,700);assert.ok(Math.abs(r.total.unsch-700/30)<1e-7);
 assert.equal(r.gaps.length,1);assert.equal(r.gaps[0].estimate,700);
});
test('known bill counted on date even from unselected account, no duplicate monthly approximation',()=>{
 const tx=history().concat([expense('B',350,'2026-10-01','Аренда жилья'),expense('B',350,'2026-11-15','Жильё'),expense('B',350,'2026-12-15','Аренда жилья')]);
 const rec=[{id:'rent',acc:'B',amount:350,cat:'Аренда жилья',day:25,created:'2026-12',done:{}}];
 const c=create({tx,rec,balances:{A:900,B:3000}}),r=c.runwayCalc();
 assert.equal(r.total.monthMust,700);assert.equal(r.total.unsch,0);assert.equal(r.total.sched30,700);assert.equal(r.total.days,1);
 rec[0].done['2026-12']='paid';assert.equal(c.runwayCalc().total.days,4);assert.equal(c.recUpcoming('USD',1),0);
});
test('unconfigured or unknown rates never produce falsely complete total',()=>{
 const c=create({tx:history(),rates:{RUB:1}});assert.equal(c.runwayCalc().total,null);assert.equal(c.runwayCalc().missing[0],'USD');
 const d=create({tx:[expense('A',100,now)]});assert.equal(d.fcReady(),false);
 const e=create({tx:history(),balances:{A:0,B:3000}});assert.equal(e.runwayCalc().total.days,0);
});
test('variable weekly spend yields ordered, meaningful range',()=>{
 const tx=Array.from({length:30},(_,i)=>expense('A',i<14?200:100,add(now,-i)));
 const c=create({tx,balances:{A:10000,B:3000}}),p=c.runwayCalc().total;
 assert.ok(p.lowDays<p.highDays);assert.ok(p.lowDays<=p.days&&p.days<=p.highDays);assert.match(c.runwayText(p),/–/);
});
test('no-spend selected currency may extend aggregate but cannot erase other-currency cost',()=>{
 const c=create({tx:history().filter(t=>t.acc==='B'),accounts:[{id:'A',cur:'RUB'},{id:'B',cur:'USD',excl:true}],balances:{A:4000,B:3000}});
 assert.equal(c.runwayCalc().total.daily,100);assert.equal(c.runwayCalc().total.days,40);
});
test('all scheduled upcoming items have month identity and past-due handling',()=>{
 const rec=[{id:'r',acc:'B',amount:100,cat:'Подписки',day:20,created:'2026-11',done:{'2026-11':'paid'}}];
 const c=create({tx:history(),rec});
 const items=c.recItems(30);
 assert.equal(items.length,2);assert.equal(items[0].ym,'2026-12');assert.equal(items[1].ym,'2027-01');
 assert.equal(c.recUpcoming('USD',0),100);assert.equal(c.recUpcoming('USD',30),200);
});
