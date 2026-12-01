const {test}=require('node:test');
const assert=require('node:assert/strict');
const B=require('../bots.js');

const rows=[
 {bot:'hip4',day:'2026-11-29',saldo_inicio:null,saldo_fin:null,resultado:10,compras:5,ganadas:5,perdidas:0},
 {bot:'hip4',day:'2026-11-30',saldo_inicio:200,saldo_fin:310,resultado:10,compras:4,ganadas:4,perdidas:0},   // depósito de 100
 {bot:'hip4',day:'2026-12-01',saldo_inicio:310,saldo_fin:315,resultado:5,compras:2,ganadas:2,perdidas:0},
 {bot:'kalshi',day:'2026-11-30',saldo_inicio:null,saldo_fin:500,resultado:-60,compras:8,ganadas:6,perdidas:2},
 {bot:'kalshi',day:'2026-12-01',saldo_inicio:'500',saldo_fin:null,resultado:'3.5',compras:1,ganadas:1,perdidas:0},  // hoy, sin saldo todavía
 {bot:'polymarket',day:'2026-12-01',saldo_inicio:null,saldo_fin:'453.66',resultado:'3.67',compras:1,ganadas:1,perdidas:0},
 {bot:'otro',day:'2026-12-01',saldo_fin:9999,resultado:999}
];

test('per bot: balance, capital put in, total and period results',()=>{
 const s=B.summarize(rows,'2026-12-01'),h=s.bots[0],k=s.bots[3],p=s.bots[2],pf=s.bots[1];
 assert.deepEqual([h.saldo,h.capital,h.total,h.mes,h.hoy,h.compras],[315,290,25,5,5,11]);   // 315 − 25 ganados = 290 puestos
 assert.deepEqual([k.saldo,k.capital,k.total,k.mes],[500,560,-56.5,3.5]);                  // capital con lo ganado hasta el día del saldo
 assert.deepEqual([p.saldo,p.capital,p.total],[453.66,449.99,3.67]);
 assert.deepEqual([pf.saldo,pf.capital,pf.dias],[null,null,0]);
 assert.equal(s.total.saldo,r(315+500+453.66));
 assert.equal(s.total.total,r(25-56.5+3.67));
 assert.equal(s.total.capital,r(290+560+449.99));
 assert.equal(s.bots.length,4);
});
function r(x){return Math.round(x*100)/100;}

test('known deposit: capital is the deposit and the rest are bonuses',()=>{
 const s=B.summarize(rows,'2026-12-01',{polymarket:'200'}),p=s.bots[2],h=s.bots[0];
 assert.deepEqual([p.capital,p.total,p.bonos,p.ganado],[200,3.67,249.99,253.66]);
 assert.equal(Math.round(p.rendimiento*10)/10,126.8);
 assert.deepEqual([h.capital,h.bonos,h.ganado],[290,0,25]);              // sin depósito anotado: como antes
 assert.equal(s.total.bonos,249.99);
 assert.equal(s.total.capital,r(290+560+200));
 assert.equal(s.total.ganado,r(25-56.5+253.66));
});

test('week starts on Monday (Colombia)',()=>{
 const s=B.summarize(rows,'2026-12-01');             // martes 1-dic: semana desde el lunes 30-nov
 assert.equal(s.bots[0].semana,15);
});

test('calendar: Monday-first grid, totals, deposits and filter',()=>{
 const m=B.month(rows,'2026-11');
 assert.equal(m.label,'noviembre 2026');
 assert.equal(m.weeks[0][0].day,'2026-10-26');
 assert.ok(m.weeks.every(w=>w.length===7));
 const d30=m.weeks.flat().find(c=>c.day==='2026-11-30').data;
 assert.equal(d30.pnl,-50);
 assert.equal(d30.bots.find(b=>b.bot==='hip4').movido,100);
 assert.equal(m.total,-40);
 assert.equal(m.positivos,1);
 const only=B.month(rows,'2026-11',['kalshi']);
 assert.equal(only.total,-60);
 assert.equal(B.month(rows,'2026-12').weeks.flat().filter(c=>c.inMonth).length,31);
});

test('month shifting and Colombia today',()=>{
 assert.equal(B.shiftMonth('2026-12',1),'2027-01');
 assert.equal(B.shiftMonth('2026-01',-1),'2025-12');
 assert.equal(B.colombiaToday(Date.UTC(2026,11,2,4,59)),'2026-12-01');   // 23:59 en Colombia
 assert.equal(B.colombiaToday(Date.UTC(2026,11,2,5,0)),'2026-12-02');
});

test('empty data does not break',()=>{
 const s=B.summarize([],'2026-12-01');
 assert.equal(s.total.saldo,0);
 assert.equal(s.total.rendimiento,null);
 assert.equal(B.month([],'2026-12').total,0);
});
