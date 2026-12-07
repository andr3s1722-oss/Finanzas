/* Pantalla "Bots": saldo, capital y resultado de cada bot de trading, y un calendario con lo que dejó cada día.
   Los bots mandan una fila por día a Supabase (tabla bot_days, función report_bot_day). Aquí solo se lee, con la sesión de la nube.
   La lógica (Bots.summarize, Bots.month) es pura y se prueba sin red en tests/bots.test.cjs. */
(function(root){
'use strict';
var NAMES={hip4:'HIP-4',predict:'Predict.fun',polymarket:'Polymarket',kalshi:'Kalshi'};
var ORDER=['hip4','predict','polymarket','kalshi'];
var MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
var URL='https://qtmjogfivvwivenoiczx.supabase.co',KEY='sb_publishable_sFR-ur1OZZxIkwFjuMXsJQ_ncA77AAC';

function manual(){return typeof root.botsManual==='function'?root.botsManual():{};}
function num(x){var n=Number(x);return isFinite(n)?n:0;}
function has(x){return x!==null&&x!==undefined&&x!==''&&isFinite(Number(x));}
function r2(x){return Math.round(x*100)/100;}
/* Día de hoy en Colombia (UTC−5), como 'YYYY-MM-DD'. */
function colombiaToday(now){var d=new Date((now==null?Date.now():now)-5*3600*1000);return d.toISOString().slice(0,10);}
function addDays(day,n){var d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
/* Lunes de la semana del día. */
function monday(day){var d=new Date(day+'T12:00:00Z'),w=(d.getUTCDay()+6)%7;return addDays(day,-w);}
/* Depósitos o retiros de un día: lo que movió el saldo aparte del resultado de las compras. */
function moved(r){return has(r.saldo_inicio)&&has(r.saldo_fin)?r2(num(r.saldo_fin)-num(r.saldo_inicio)-num(r.resultado)):0;}

/* Por bot: saldo actual, capital puesto, resultado total, del mes, de la semana y de hoy.
   capitals = {bot: depositado} (tabla bot_capital). Con depósito conocido, el capital es ese y lo que sobra del saldo
   (saldo − depositado − resultado de las compras) son bonos u otros ingresos. Sin él, capital = saldo − resultado. */
function summarize(rows,today,capitals,manual){
 capitals=capitals||{};manual=manual||{};
 today=today||colombiaToday();
 var month=today.slice(0,7),week=monday(today),out={};
 ORDER.forEach(function(b){out[b]={bot:b,name:NAMES[b],saldo:null,saldoDia:null,capital:null,bonos:0,ganado:0,total:0,mes:0,semana:0,hoy:0,compras:0,ganadas:0,perdidas:0,dias:0,desde:null,ultimo:null};});
 (rows||[]).slice().sort(function(a,b){return a.day<b.day?-1:a.day>b.day?1:0;}).forEach(function(r){
  var s=out[r.bot];if(!s)return;
  var p=num(r.resultado);
  s.total+=p;s.compras+=num(r.compras);s.ganadas+=num(r.ganadas);s.perdidas+=num(r.perdidas);s.dias++;
  if(r.day.slice(0,7)===month)s.mes+=p;
  if(r.day>=week)s.semana+=p;
  if(r.day===today)s.hoy+=p;
  if(!s.desde)s.desde=r.day;
  s.ultimo=r.day;
  if(has(r.saldo_fin)){s.saldo=num(r.saldo_fin);s.saldoDia=r.day;}
 });
 var tot={bot:'total',name:'Todos',saldo:0,capital:0,bonos:0,ganado:0,total:0,mes:0,semana:0,hoy:0,compras:0,ganadas:0,perdidas:0,conSaldo:0};
 ORDER.forEach(function(b){
  var s=out[b];
  ['total','mes','semana','hoy'].forEach(function(k){s[k]=r2(s[k]);tot[k]+=s[k];});
  /* Saldo puesto a mano: vale mientras no llegue una lectura del bot de ese día o posterior. */
  var mn=manual[b];
  if(mn&&has(mn.saldo)&&mn.day&&(!s.saldoDia||mn.day>=s.saldoDia)){s.saldo=num(mn.saldo);s.saldoDia=mn.day;s.manual=true;}
  s.viejo=!s.manual&&!!s.saldoDia&&addDays(s.saldoDia,2)<today;
  /* Capital = saldo de hoy menos lo ganado hasta ese día (lo que queda es lo que se depositó y no se retiró). */
  if(s.saldo!==null){
   var ganadoHastaSaldo=r2((rows||[]).filter(function(r){return r.bot===b&&r.day<=s.saldoDia;}).reduce(function(a,r){return a+num(r.resultado);},0));
   if(has(capitals[b])){s.capital=r2(num(capitals[b]));s.ganado=r2(s.saldo-s.capital);s.bonos=r2(s.ganado-s.total);   /* con depósito conocido: lo ganado es saldo − depositado */
    /* Bot nuevo (casi sin días antes de este mes): lo que el saldo dice de más o de menos que las compras es de este mes.
       Si no, un bot que reporta −33 con el saldo en el mismo lugar mostraría −33 de ingreso. */
    var antes=(rows||[]).filter(function(r){return r.bot===b&&r.day<month+'-01';}).length;
    if(antes<=1&&Math.abs(s.bonos)>=0.005){s.ajusteMes=s.bonos;s.mes=r2(s.mes+s.bonos);tot.mes+=s.bonos;}}
   else s.capital=r2(s.saldo-ganadoHastaSaldo);
   tot.saldo+=s.saldo;tot.capital+=s.capital;tot.bonos+=s.bonos;tot.conSaldo++;
  }
  if(!(s.saldo!==null&&has(capitals[b])))s.ganado=r2(s.total+s.bonos);   /* sin depósito: lo ganado son las compras */
  s.rendimiento=s.capital>0?s.ganado/s.capital*100:null;
  tot.ganado+=s.ganado;
  tot.compras+=s.compras;tot.ganadas+=s.ganadas;tot.perdidas+=s.perdidas;
 });
 ['saldo','capital','bonos','ganado','total','mes','semana','hoy'].forEach(function(k){tot[k]=r2(tot[k]);});
 tot.rendimiento=tot.capital>0?tot.ganado/tot.capital*100:null;
 return {bots:ORDER.map(function(b){return out[b];}),total:tot};
}

/* Calendario de un mes ('YYYY-MM'): semanas de lunes a domingo; cada día con su resultado (de los bots elegidos) y el detalle por bot. */
function month(rows,ym,bots){
 bots=bots&&bots.length?bots:ORDER;
 var byDay={};
 (rows||[]).forEach(function(r){
  if(r.day.slice(0,7)!==ym||bots.indexOf(r.bot)<0)return;
  var d=byDay[r.day]||(byDay[r.day]={pnl:0,compras:0,ganadas:0,perdidas:0,movido:0,bots:[]});
  d.pnl=r2(d.pnl+num(r.resultado));d.compras+=num(r.compras);d.ganadas+=num(r.ganadas);d.perdidas+=num(r.perdidas);
  d.movido=r2(d.movido+moved(r));
  d.bots.push({bot:r.bot,name:NAMES[r.bot]||r.bot,resultado:r2(num(r.resultado)),compras:num(r.compras),ganadas:num(r.ganadas),perdidas:num(r.perdidas),
   saldo_inicio:has(r.saldo_inicio)?num(r.saldo_inicio):null,saldo_fin:has(r.saldo_fin)?num(r.saldo_fin):null,movido:moved(r)});
 });
 var first=ym+'-01',start=monday(first),weeks=[],day=start,total=0,dias=0,positivos=0;
 Object.keys(byDay).forEach(function(k){total+=byDay[k].pnl;dias++;if(byDay[k].pnl>0)positivos++;});
 do{
  var w=[];
  for(var i=0;i<7;i++){w.push({day:day,inMonth:day.slice(0,7)===ym,data:byDay[day]||null});day=addDays(day,1);}
  weeks.push(w);
 }while(day.slice(0,7)===ym);
 return {ym:ym,label:MONTHS[Number(ym.slice(5,7))-1]+' '+ym.slice(0,4),weeks:weeks,total:r2(total),dias:dias,positivos:positivos};
}
function shiftMonth(ym,n){var y=Number(ym.slice(0,4)),m=Number(ym.slice(5,7))-1+n;y+=Math.floor(m/12);m=((m%12)+12)%12;return y+'-'+(m<9?'0':'')+(m+1);}

/* ---------------------------------------------------------------- pantalla (solo en el navegador) */
var state={capitals:{},rows:null,loading:false,error:'',at:0,ym:null,filter:'all',open:null};
function e(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function usd(v,sign){var n=num(v),a=Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});return (n<0?'−':(sign&&n>0?'+':''))+'$'+a;}
function cls(v){return v>0?'g':v<0?'r':'m';}
function request(url,headers){
 if(typeof root.cloudRequest==='function')return root.cloudRequest(url,{headers:headers});
 return fetch(url,{headers:headers}).then(function(r){return r.json().then(function(d){return {ok:r.ok,status:r.status,data:d};});});
}
function load(force){
 if(state.loading||(!force&&state.rows&&Date.now()-state.at<5*60*1000))return Promise.resolve();
 if(!root.PublicSync||!root.PublicSync.getSession){state.error='Conecta la nube para ver tus bots.';draw();return Promise.resolve();}
 state.loading=true;state.error='';draw();
 return root.PublicSync.getSession().then(function(s){
  if(!s){state.error='Conecta la nube (Más → Nube y dispositivos) para ver tus bots.';return;}
  return request(URL+'/rest/v1/bot_days?select=bot,day,saldo_inicio,saldo_fin,resultado,compras,ganadas,perdidas,updated_at&order=day.asc&limit=5000',
   {apikey:KEY,Authorization:'Bearer '+s.access_token}).then(function(r){
   if(!r.ok)throw new Error(r.status===404?'falta la tabla':'error '+r.status);
   state.rows=(r.data||[]).map(function(x){x.day=String(x.day).slice(0,10);return x;});state.at=Date.now();
   return request(URL+'/rest/v1/bot_capital?select=bot,depositado',{apikey:KEY,Authorization:'Bearer '+s.access_token}).then(function(c){
    var m={};if(c.ok)(c.data||[]).forEach(function(x){m[x.bot]=x.depositado;});state.capitals=m;   /* sin la tabla: capital calculado */
   }).catch(function(){});
  });
 }).catch(function(err){state.error=String(err&&err.message||err)==='falta la tabla'?'Falta crear la tabla de bots en Supabase.':'No se pudo leer. Revisa la conexión.';})
 .then(function(){state.loading=false;draw();if(state.rows&&root.botsStore)root.botsStore(summarize(state.rows,colombiaToday(),state.capitals,manual()),state.rows);if(root.document&&root.refresh&&(root.screen==='resumen'||root.screen==='portafolio'))root.refresh();});
}
function card(s){
 var sinDatos=!s.dias;
 return '<div class="card bots-card"><div class="bots-card-h"><strong>'+e(s.name)+'</strong>'
  +'<span class="m">'+(sinDatos?'sin datos todavía':(s.saldoDia?'saldo al '+e(s.saldoDia.slice(8,10)+'/'+s.saldoDia.slice(5,7)):'sin saldo aún'))+'</span></div>'
  +'<div class="bots-grid">'
  +'<div><div class="l">Saldo</div><div class="v num">'+(s.saldo===null?'—':usd(s.saldo))+'</div></div>'
  +'<div><div class="l">Capital puesto</div><div class="v num">'+(s.capital===null?'—':usd(s.capital))+'</div></div>'
  +'<div><div class="l">Ganado / perdido</div><div class="v num '+cls(s.ganado)+'">'+usd(s.ganado,true)+(s.rendimiento!=null?' <small>('+(s.rendimiento>=0?'+':'')+s.rendimiento.toFixed(1)+'%)</small>':'')+'</div>'
  +(Math.abs(s.bonos)>=0.5?'<div class="m" style="font-size:11.5px">compras '+usd(s.total,true)+' · bonos '+usd(s.bonos,true)+'</div>':'')+'</div>'
  +'<div><div class="l">Este mes</div><div class="v num '+cls(s.mes)+'">'+usd(s.mes,true)+'</div></div>'
  +'</div>'+(s.viejo?'<div style="font-size:12px;color:var(--red);margin-top:8px">El saldo es del '+e(s.saldoDia.slice(8,10)+'/'+s.saldoDia.slice(5,7))+': el bot no ha mandado uno más nuevo. Pon el de hoy para que el patrimonio y lo ganado cuadren.</div>':'')
  +(s.dias?'<div class="dash-actions" style="margin:10px 0 0"><button onclick="Bots.saldo(\''+s.bot+'\')">'+(s.manual?'Saldo puesto por ti · cambiar':'Poner saldo de hoy')+'</button></div>':'')
  +'<div class="bots-foot m">'+s.compras+' compras · '+s.ganadas+' ganadas · '+s.perdidas+' perdidas'+(s.desde?' · desde '+e(s.desde):'')+'</div></div>';
}
function calendar(){
 var bots=state.filter==='all'?ORDER:[state.filter],m=month(state.rows||[],state.ym,bots);
 var head='<div class="bots-cal-h"><button class="hd-b" onclick="Bots.go(-1)" aria-label="Mes anterior">‹</button><div><strong>'+e(m.label)+'</strong>'
  +'<div class="num '+cls(m.total)+'">'+usd(m.total,true)+' · '+m.positivos+' de '+m.dias+' días en verde</div></div>'
  +'<button class="hd-b" onclick="Bots.go(1)" aria-label="Mes siguiente">›</button></div>';
 var chips='<div class="bots-chips">'+['all'].concat(ORDER).map(function(b){return '<button class="'+(state.filter===b?'on':'')+'" onclick="Bots.filter(\''+b+'\')">'+(b==='all'?'Todos':NAMES[b])+'</button>';}).join('')+'</div>';
 var grid='<div class="bots-cal">'+['L','M','M','J','V','S','D'].map(function(d){return '<div class="bots-dow">'+d+'</div>';}).join('')
  +m.weeks.map(function(w){return w.map(function(c){
   if(!c.inMonth)return '<div class="bots-day out"></div>';
   var d=c.data,n=Number(c.day.slice(8,10));
   return '<button class="bots-day '+(d?(d.pnl>0?'pos':d.pnl<0?'neg':'zero'):'')+(state.open===c.day?' sel':'')+'" onclick="Bots.open(\''+c.day+'\')">'
    +'<span class="n">'+n+'</span>'+(d?'<span class="p num">'+(d.pnl>0?'+':d.pnl<0?'−':'')+Math.abs(d.pnl).toFixed(Math.abs(d.pnl)>=100?0:1)+'</span>':'')+'</button>';
  }).join('');}).join('')+'</div>';
 var det='';
 if(state.open&&state.open.slice(0,7)===state.ym){
  var day=null;m.weeks.forEach(function(w){w.forEach(function(c){if(c.day===state.open)day=c.data;});});
  det='<div class="card bots-detail"><div class="bots-card-h"><strong>'+e(state.open)+'</strong>'+(day?'<span class="num '+cls(day.pnl)+'">'+usd(day.pnl,true)+'</span>':'')+'</div>'
   +(day?day.bots.map(function(b){
    return '<div class="row"><div style="flex:1"><div>'+e(b.name)+'</div><div class="m" style="font-size:12px">'+b.compras+' compras · '+b.ganadas+' ganadas · '+b.perdidas+' perdidas'
     +(b.saldo_fin!==null?' · saldo '+(b.saldo_inicio!==null?usd(b.saldo_inicio)+' → ':'')+usd(b.saldo_fin):'')
     +(Math.abs(b.movido)>=0.5?' · '+(b.movido>0?'depósito ':'retiro ')+usd(Math.abs(b.movido)):'')+'</div></div>'
     +'<div class="num '+cls(b.resultado)+'">'+usd(b.resultado,true)+'</div></div>';
   }).join(''):'<p class="m">Sin compras este día.</p>')+'</div>';
 }
 return '<div class="sec">Calendario</div>'+chips+'<div class="card">'+head+grid+'</div>'+det;
}
function draw(){
 var box=root.document&&root.document.getElementById('s-bots');if(!box)return;
 var today=colombiaToday();if(!state.ym)state.ym=today.slice(0,7);
 if(!state.rows){box.innerHTML=STYLE+'<div class="card"><p class="m">'+e(state.loading?'Cargando tus bots…':(state.error||'Sin datos todavía.'))+'</p>'
   +(state.loading?'':'<button class="btn" onclick="Bots.load(true)">Reintentar</button>')+'</div>';return;}
 var sum=summarize(state.rows,today,state.capitals,manual()),t=sum.total;
 box.innerHTML=STYLE
  +'<div class="hero"><div class="hero-l">Bots de trading · entre todos</div>'
  +'<div style="display:flex;gap:22px;flex-wrap:wrap;align-items:flex-end">'
  +'<div><div class="hero-s" style="margin:0">Dinero depositado</div><div class="hero-v num">'+usd(t.capital)+'</div></div>'
  +'<div><div class="hero-s" style="margin:0">Ganado</div><div class="hero-v num '+cls(t.ganado)+'">'+usd(t.ganado,true)+'</div></div></div>'
  +'<div class="hero-s">Saldo total '+usd(t.saldo)+(t.rendimiento!=null?' · '+(t.rendimiento>=0?'+':'')+t.rendimiento.toFixed(1)+'% sobre lo depositado':'')+'</div>'
  +'<div class="hero-row"><div class="hero-chip"><div class="l">Hoy</div><div class="v num '+cls(t.hoy)+'">'+usd(t.hoy,true)+'</div></div>'
  +'<div class="hero-chip"><div class="l">Semana</div><div class="v num '+cls(t.semana)+'">'+usd(t.semana,true)+'</div></div>'
  +'<div class="hero-chip"><div class="l">Mes</div><div class="v num '+cls(t.mes)+'">'+usd(t.mes,true)+'</div></div></div></div>'
  +(state.error?'<p class="note">'+e(state.error)+'</p>':'')
  +calendar()
  +'<div class="sec">Por bot</div>'+sum.bots.map(card).join('')
  +'<p class="note">Cada bot manda su día al cerrar (medianoche de Colombia); HIP-4, Predict.fun y Polymarket también el día en curso. Kalshi lee su saldo solo a medianoche. '
  +'Capital puesto = lo que depositaste (si lo anotaste) o, si no, el saldo menos lo ganado. Los bonos son lo que el saldo tiene de más aparte de las compras.</p>'
  +'<div class="dash-actions"><button onclick="Bots.load(true)">'+(state.loading?'Actualizando…':'Actualizar')+'</button></div>';
}
var STYLE='<style>.bots-card{margin-bottom:10px}.bots-card-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:10px}'
 +'.bots-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}.bots-grid .l{font-size:11px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em}'
 +'.bots-grid .v{font-size:17px;font-weight:700}.bots-grid small{font-size:11px;font-weight:600}.bots-foot{font-size:12px;margin-top:10px}'
 +'.bots-chips{display:flex;gap:6px;overflow-x:auto;margin:0 0 8px}.bots-chips button{border:1px solid var(--line);background:var(--card);color:var(--tx2);border-radius:999px;padding:6px 12px;font-size:12.5px;white-space:nowrap}'
 +'.bots-chips button.on{background:var(--tx);color:var(--bg);border-color:var(--tx)}'
 +'.bots-cal-h{display:flex;align-items:center;justify-content:space-between;text-align:center;margin-bottom:10px}.bots-cal-h .num{font-size:12.5px}'
 +'.bots-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.bots-dow{font-size:10.5px;color:var(--tx3);text-align:center;padding:2px 0}'
 +'.bots-day{min-height:46px;border:1px solid var(--line);border-radius:10px;background:var(--card2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:2px;color:var(--tx)}'
 +'.bots-day.out{border:0;background:none}.bots-day .n{font-size:11px;color:var(--tx3)}.bots-day .p{font-size:11px;font-weight:700}'
 +'.bots-day.pos{background:color-mix(in srgb,var(--grn) 16%,var(--card))}.bots-day.pos .p{color:var(--grn)}'
 +'.bots-day.neg{background:color-mix(in srgb,var(--red) 16%,var(--card))}.bots-day.neg .p{color:var(--red)}'
 +'.bots-day.sel{outline:2px solid var(--tx)}.bots-detail{margin-top:10px}</style>';

/* Tarjeta compacta para el Resumen: solo con datos ya cargados; si no hay sesión o falla, no muestra nada. Pide los datos una vez cada 5 min. */
/* Pide los datos si faltan o están viejos (máximo una vez cada 5 min); así el saldo se mantiene al día cada vez que abres la app. */
function touch(){
 if(state.loading)return;
 var viejo=state.rows&&Date.now()-state.at>5*60*1000;
 if((!state.rows||viejo)&&Date.now()-(state.tried||0)>5*60*1000){state.tried=Date.now();setTimeout(function(){load(!!viejo);},0);}
}
function home(){
 touch();
 if(!state.rows)return '';
 var t=summarize(state.rows,colombiaToday(),state.capitals,manual()).total;
 return '<div class="sec">Bots</div><button class="card" style="display:block;width:100%;text-align:left;margin-bottom:14px" onclick="go(\'bots\')">'
  +'<div class="l" style="font-size:11px;color:var(--tx3);text-transform:uppercase;letter-spacing:.06em">Bots de trading · saldo total</div>'
  +'<div class="num" style="font-size:26px;font-weight:700;margin:2px 0 8px">'+usd(t.saldo)+'</div>'
  +'<div style="display:flex;gap:18px;flex-wrap:wrap;font-size:13px">'
  +'<div><span class="m">Ganado</span> <b class="num '+cls(t.ganado)+'">'+usd(t.ganado,true)+'</b></div>'
  +'<div><span class="m">Hoy</span> <b class="num '+cls(t.hoy)+'">'+usd(t.hoy,true)+'</b></div>'
  +'<div><span class="m">Mes</span> <b class="num '+cls(t.mes)+'">'+usd(t.mes,true)+'</b></div></div></button>';
}

function after(){
 root.save();root.closeSheet();
 if(state.rows&&root.botsStore)root.botsStore(summarize(state.rows,colombiaToday(),state.capitals,manual()),state.rows);
 draw();if(root.refresh&&root.screen!=='bots')root.refresh();
}
var api={NAMES:NAMES,ORDER:ORDER,summarize:summarize,month:month,shiftMonth:shiftMonth,colombiaToday:colombiaToday,moved:moved,
 saldo:function(bot){
  var cur=(manual()[bot]||{}).saldo;
  root.sheet('Saldo de hoy · '+NAMES[bot],
   '<div class="amt"><span class="cur">$</span><input id="f-bsaldo" inputmode="decimal" placeholder="0" value="'+(has(cur)?cur:'')+'" oninput="fitAmt(this)"></div>'
   +'<div class="note">Escribe cuánto tiene el bot hoy, en dólares. Se usa hasta que el bot mande un saldo más nuevo.</div>',
   (has(cur)?'<button class="btn dg" onclick="Bots.quitarSaldo(\''+bot+'\')">Quitar</button>':'')+'<button class="btn" onclick="Bots.guardarSaldo(\''+bot+'\')">Guardar</button>');
  var i=root.document.getElementById('f-bsaldo');if(i&&root.fitAmt)root.fitAmt(i);
 },
 guardarSaldo:function(bot){
  var v=root.parseMonto(root.document.getElementById('f-bsaldo').value);
  if(isNaN(v)||v<0)return root.toast('Saldo inválido');
  var m=root.D.settings.botsManual=root.D.settings.botsManual||{};m[bot]={saldo:r2(v),day:colombiaToday()};
  after();
 },
 quitarSaldo:function(bot){if(root.D.settings.botsManual)delete root.D.settings.botsManual[bot];after();},
 render:function(){draw();load(false);},home:home,touch:touch,load:load,
 go:function(n){state.ym=shiftMonth(state.ym||colombiaToday().slice(0,7),n);state.open=null;draw();},
 filter:function(b){state.filter=b;draw();},
 open:function(day){state.open=state.open===day?null:day;draw();},
 /* Para el menú "Más": total ganado o "—" si todavía no hay datos cargados. */
 short:function(){if(!state.rows)return '';var t=summarize(state.rows,null,state.capitals,manual()).total;return usd(t.ganado,true);}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Bots=api;
})(typeof window!=='undefined'?window:this);
