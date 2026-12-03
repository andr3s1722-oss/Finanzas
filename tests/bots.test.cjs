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

test('stale balance: gain is balance − deposit (no double counting) and a manual balance of today fixes it',()=>{
 const kr=[{bot:'kalshi',day:'2026-11-17',saldo_inicio:null,saldo_fin:50,resultado:0.14,compras:10,ganadas:9,perdidas:1},
  {bot:'kalshi',day:'2026-11-25',saldo_inicio:null,saldo_fin:null,resultado:-30,compras:50,ganadas:48,perdidas:2},
  {bot:'kalshi',day:'2026-12-01',saldo_inicio:null,saldo_fin:null,resultado:-21.46,compras:42,ganadas:39,perdidas:3}];
 let k=B.summarize(kr,'2026-12-02',{kalshi:150}).bots[3];
 assert.deepEqual([k.saldo,k.capital,k.ganado,k.viejo],[50,150,-100,true]);                  // saldo del 17/11: se avisa que es viejo
 k=B.summarize(kr,'2026-12-02',{kalshi:150},{kalshi:{saldo:96,day:'2026-12-02'}}).bots[3];
 assert.deepEqual([k.saldo,k.capital,k.ganado,k.viejo,k.manual],[96,150,-54,false,true]);
 assert.equal(k.total,-51.32);assert.equal(k.bonos,-2.68);assert.equal(Math.round(k.rendimiento),-36);
 // una lectura del bot más nueva que el saldo manual gana
 const fresh=kr.concat([{bot:'kalshi',day:'2026-12-02',saldo_inicio:96,saldo_fin:101,resultado:5,compras:1,ganadas:1,perdidas:0}]);
 k=B.summarize(fresh,'2026-12-02',{kalshi:150},{kalshi:{saldo:96,day:'2026-12-01'}}).bots[3];
 assert.deepEqual([k.saldo,k.manual,k.ganado],[101,undefined,-49]);
 const s=B.summarize(kr,'2026-12-02',{kalshi:150},{kalshi:{saldo:96,day:'2026-12-02'}});
 assert.equal(s.total.saldo,96);assert.equal(s.total.capital,150);assert.equal(s.total.ganado,-54);
});

test('new bot with known deposit: the month follows the balance, not the reported results',()=>{
 const r=[
  {bot:'predict',day:'2026-11-30',saldo_inicio:null,saldo_fin:50,resultado:0,compras:0,ganadas:0,perdidas:0},
  {bot:'predict',day:'2026-12-02',saldo_inicio:140,saldo_fin:132.42,resultado:-33.22,compras:23,ganadas:21,perdidas:2},
  {bot:'predict',day:'2026-12-03',saldo_inicio:132.42,saldo_fin:146.36,resultado:0,compras:0,ganadas:0,perdidas:0},
  {bot:'kalshi',day:'2026-11-18',saldo_inicio:null,saldo_fin:90,resultado:-10,compras:2,ganadas:0,perdidas:2},
  {bot:'kalshi',day:'2026-11-19',saldo_inicio:90,saldo_fin:80,resultado:-10,compras:2,ganadas:0,perdidas:2},
  {bot:'kalshi',day:'2026-12-01',saldo_inicio:80,saldo_fin:60,resultado:-20,compras:2,ganadas:0,perdidas:2}];
 const s=B.summarize(r,'2026-12-03',{predict:146.5,kalshi:150}),p=s.bots[1],k=s.bots[3];
 assert.deepEqual([p.ganado,p.total,p.mes,p.ajusteMes],[-0.14,-33.22,-0.14,33.08]);   // casi en balance, no −33
 assert.deepEqual([k.ganado,k.mes,k.ajusteMes],[-90,-20,undefined]);                  // bot con historia: queda lo reportado
 assert.equal(s.total.mes,r2(-0.14-20));
});
function r2(x){return Math.round(x*100)/100;}
