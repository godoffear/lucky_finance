const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
const start = html.indexOf('/* Расхождение с банком:');
const end = html.indexOf('function pendRefresh()', start);
assert.ok(start > 0 && end > start);
const source = html.slice(start, end);

function fixture(bank, app = 3000) {
  const now = Date.now();
  const store = {
    'fin-mvp-bbal': {'|VND': {bal: bank, t: now}},
    'fin-mvp-bdiff': {bidv: {since: now - 90000000, d: app - bank}},
  };
  const calls = [];
  const account = {id: 'bidv', name: 'BIDV', cur: 'VND'};
  const ctx = {
    BBALKEY:'fin-mvp-bbal', BDIFFKEY:'fin-mvp-bdiff', H:{}, C:{accs:{bidv:{bal:app}}},
    lsGet:(k, fallback)=>store[k] || fallback, lsSet:(k, value)=>store[k]=value,
    pendList:()=>[], pendAcc:()=>account.id, getAcc:()=>account,
    esc:x=>String(x), fmt:(n)=>String(n)+' ₫',
    document:{getElementById:()=>null, createElement:()=>({style:{}}), body:{appendChild:()=>{}}, addEventListener:()=>{}},
    window:{innerWidth:390}, toast:()=>{}, render:()=>{},
    openOp:(type)=>{calls.push(type);ctx.F={type,acc:'other',amountS:'',cat:''};},
    renderOp:()=>{calls.push('render');}, inp:String,
  };
  vm.createContext(ctx);
  vm.runInContext(source,ctx);
  return {ctx,calls,store};
}

test('bank lower than app starts a prefilled expense without saving',()=>{
  const {ctx,calls}=fixture(2000);
  assert.equal(typeof ctx.H.bdrecord, 'function');
  ctx.H.bdrecord({dataset:{id:'bidv'}});
  assert.deepEqual(calls,['expense','render']);
  assert.equal(ctx.F.acc,'bidv');
  assert.equal(ctx.F.amountS,'1000');
  assert.equal(ctx.F.cat,'');
});

test('bank higher than app starts a prefilled income without saving',()=>{
  const {ctx,calls}=fixture(4000);
  ctx.H.bdrecord({dataset:{id:'bidv'}});
  assert.deepEqual(calls,['income','render']);
  assert.equal(ctx.F.acc,'bidv');
  assert.equal(ctx.F.amountS,'1000');
});

test('outdated warning cannot create a stale operation',()=>{
  const {ctx,calls}=fixture(2000);
  ctx.H.bdrecord({dataset:{id:'not-this-account'}});
  assert.deepEqual(calls,[]);
});

test('popover offers two actions without changing the displayed sign',()=>{
  const {ctx}=fixture(4000);
  const inserted=[];
  ctx.document.createElement=()=>({style:{},set innerHTML(value){inserted.push(value)}});
  ctx.H.bdiff({getBoundingClientRect:()=>({left:140,width:22,bottom:120})});
  assert.match(inserted[0],/data-a="bdhide"/);
  assert.match(inserted[0],/data-a="bdrecord"/);
  assert.match(inserted[0],/−1000 ₫/);
});
