const fs=require('fs'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync(process.argv[2] || require('node:path').join(__dirname,'../index.html'),'utf8');
const script=html.slice(html.indexOf('/* ---------- Локальная статистика использования'),html.indexOf('\nfunction viewMore(){'));
assert(script.includes('var USAGE_KEY'));
let now='2026-12-24',mem={},calls=0;
const cx={localStorage:{getItem:k=>mem[k]||null,setItem:(k,v)=>{mem[k]=v;calls++;}},
today:()=>now,dayShift:i=>{let d=new Date(now+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);},
nav:{tab:'home',sub:null,acc:null},backBar:()=>'<back>',dshort:s=>s,toast:()=>{}};
vm.createContext(cx);vm.runInContext(script,cx);
const run=s=>vm.runInContext(s,cx);
const get=()=>JSON.parse(mem['fin-mvp-usage-v1']);
run('usageInit()'); assert.deepStrictEqual(get().days,{});
let writes=calls;
run('usageTrack({dataset:{a:"tab",v:"ops"}},{isTrusted:false})');assert.equal(calls,writes);
run('usageTrack({dataset:{a:"unknown",id:"secret",v:"private"}},{isTrusted:true})');assert.equal(calls,writes);
run('usageTrack({dataset:{a:"tab",v:"home"}},{isTrusted:true})');assert.equal(calls,writes);
run('usageTrack({dataset:{a:"tab",v:"ops",id:"sensitive"}},{isTrusted:true})');assert.equal(get().days['2026-12-24'].ops,1);
run('usageTrack({dataset:{a:"op",v:"expense",id:"secret",note:"nope"}},{isTrusted:true})');assert.equal(get().days['2026-12-24'].newop,1);
run('usageTrack({dataset:{a:"rcopen",v:"private"}},{isTrusted:true})');assert.equal(get().days['2026-12-24'].receipt,1);
run('usageTrack({dataset:{a:"sub",v:"usage"}},{isTrusted:true})');assert.equal(Object.keys(get().days['2026-12-24']).length,3);
assert(!JSON.stringify(get()).includes('secret')&&!JSON.stringify(get()).includes('private')&&!JSON.stringify(get()).includes('expense'));
writes=calls;const view=run('viewUsage()');assert(view.includes('Статистика использования')&&view.includes('1 из 30')&&view.includes('Очистить статистику'));assert.equal(calls,writes);
run('var u=usageRead();u.enabled=false;usageWrite(u)');writes=calls;run('usageTrack({dataset:{a:"calc"}},{isTrusted:true})');assert.equal(calls,writes);
run('usageReset()');assert.deepStrictEqual(get().days,{});assert.equal(get().enabled,false);
run('var u=usageRead();u.enabled=true;usageWrite(u);usageRecord("calc")');assert.equal(get().days[now].calc,1);
now='2027-01-22';run('usageInit()');assert.equal(get().days['2026-12-24'].calc,1);
now='2027-01-23';run('usageInit()');assert.deepStrictEqual(get().days,{});
run('usageRecord("constructor")');assert.deepStrictEqual(get().days,{});
console.log('PASS: init, trust, whitelist, privacy, report, disabled, reset, retention (30 days), prototype key guard; no finance state touched');
