const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const source=html.slice(html.indexOf('function rcSave(accId)'),html.indexOf('H.rcopen=rcOpen;'))+'\n'+html.slice(html.indexOf('function pendFromReceipt(rr)'),html.indexOf('function pendWrite(it,groups,keep)'));
function fixture(){
 const tx=[],c={S:{tx,seq:1,settings:{}},R:{date:'2026-12-20',store:'GO!',items:[{c:'Продукты',s:'Молочка',n:'Йогурт',a:32000},{c:'Продукты',s:'Молочка',n:'Молоко',a:28000},{c:'Продукты',s:'Фрукты',n:'Манго',a:19000}]},P:null,PNOTE:{},getAcc:()=>({id:'bidv'}),uid:()=>String(Math.random()),rcLearn:()=>{},closeSheet:()=>{},commit:()=>{},hap:()=>{},toast:()=>{},plural:()=>'',renderPend:()=>{}};
 vm.createContext(c);vm.runInContext(source,c);return {c,tx};
}
test('standalone receipt puts Russian product names in each grouped expense note',()=>{
 const {c,tx}=fixture();c.rcSave('bidv');assert.equal(tx.length,2);
 assert.equal(tx[0].note,'Чек · GO! · Йогурт, Молоко');assert.equal(tx[1].note,'Чек · GO! · Манго');
 assert.equal(tx[0].amount,60000);assert.equal(tx[1].amount,19000);
});
test('bank-linked receipt pre-fills per-category notes without changing sums',()=>{
 const {c}=fixture();c.pendFromReceipt({pend:'bank1',items:c.R.items,total:79000});
 assert.equal(c.P.rows[0].n,'Йогурт, Молоко');assert.equal(c.P.rows[1].n,'Манго');
 assert.equal(c.P.rows[0].a,'60000');assert.equal(c.P.rows[1].a,'19000');
});
test('manual bank note is preserved alongside scanned products',()=>{
 const {c}=fixture();c.PNOTE.bank1='Личный комментарий';c.pendFromReceipt({pend:'bank1',items:c.R.items,total:79000});
 assert.match(c.P.rows[0].n,/Личный комментарий/);assert.match(c.P.rows[0].n,/Йогурт, Молоко/);
});
