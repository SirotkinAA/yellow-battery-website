import {diagram} from './diagram.js';
import {arrange, widths, kinds as linkNames, sketch, routeName, address} from './plan.js';

const $ = id => document.getElementById(id);
const paths = {
  brand:'M14 2 4 14h7l-1 8 10-13h-7z',
  params:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4v4h4V4zM13 10v4h4v-4zM9 16v4h4v-4z',
  reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  arrow:'M4 12h16m-7-7 7 7-7 7', right:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 17v.1',
  print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17.5 10.5H18',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',close:'M5 5l14 14M5 19 19 5',
  rack:'M4 3v18M20 3v18M4 5h16M4 12h16M4 19h16M7 8v1m3-1v1m-3 6v1m3-1v1',
  cabinet:'M5 3h14v18H5zM12 3v18M9 11v2m6-2v2',
  time:'M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 8v5l3 2M10 1h4m4 5 2-2',
  battery:'M3 6h16v12H3zM22 10v4M7 12h3m-1.5-1.5v3M13 12h3',
  volt:'m13 2-10 12h8l-1 8L21 9h-9z',
  weight:'M9 6a3 3 0 1 1 6 0 3 3 0 1 1-6 0M6 9h12l3 12H3z',
  shield:'M12 2c3 2 6 3 9 3v6q0 7-9 11-9-4-9-11V5c3 0 6-1 9-3M8.5 12l2.5 2.5 4.5-5',
  wire:'M3 5h12a3.5 3.5 0 0 1 0 7H9a3.5 3.5 0 0 0 0 7h12M3 3v4m18 10v4',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5m0-9v.3'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="${name==='brand'?'currentColor':'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const glyph = name => '<i>'+icon(name)+'</i>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const fmt = (n,places=1) => n==null ? '—' : n.toLocaleString('ru-RU',{maximumFractionDigits:places});
const size = dims => dims.map(v=>fmt(v)).join(' × ')+' мм';
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const time = t => fmt(t.minutes,2)+(t.upper_minutes?'–'+fmt(t.upper_minutes,2):'')+' мин';
const sum = list => list.reduce((a,b)=>a+b,0);
const amount = n => fmt(n)+' шт.';
const form = $('params'), field = name=>form.elements.namedItem(name);
for(let n=1;n<=12;n++)field('strings').add(new Option(String(n),n));
let data, type='rack', view='iso', tab='bom', unit=0, tier=0, housing=0, run=0;
let lengths=[], lug='';
let plan=null, vertical=false, mirror=false, width=0, active=0;
const base=()=>data?.options[type][housing];
const item=()=>plan;
const title=()=>type==='rack'?'Стеллаж':'Шкаф';
const section=()=>data.section?data.wire+' '+data.section+' мм²':'Сечение не подобрано';
const rating=c=>c.fuse?fmt(c.fuse)+' А':'Вне таблицы';

const v = name=>field(name).value;
const nameOf = o=>o.type==='rack'?o.id:'YELLOW '+o.id;
function fill(id, list, selected=0) {
  $(id).replaceChildren(...list.map((label,i)=>new Option(label,i)));
  $(id).selectedIndex=selected;
}
function buttons(id,key,active,action) {
  const parent=$(id);
  for(const btn of parent.querySelectorAll('button')){
    btn.setAttribute('aria-pressed',String(btn.dataset[key]===active));
    btn.onclick=()=>action(btn.dataset[key]);
  }
}
function busy(message, note='') {
  $('system').hidden=$('detail').hidden=$('print').disabled=$('export').disabled=true;
  $('message').hidden=false;
  $('message').innerHTML='<h2>'+esc(message)+'</h2>'+esc(note);
  $('source').textContent='';
}
function params() {
  const raw={unit:v('unit'),split:field('split').checked};
  for(const [key,value] of new FormData(form)){
    if(!['unit','split'].includes(key) && value!=='') raw[key]=Number(value);
  }
  return raw;
}
async function calculate(selected) {
  const id=++run;
  const raw=params();
  if(selected)raw.selected=selected;
  $('print').disabled=$('export').disabled=true;
  try {
    const response=await fetch('/calc/calculate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(raw)});
    const result=await response.json();
    if(run!==id)return;
    if(!response.ok)return busy(result.error||'Не удалось выполнить расчёт.','Проверьте параметры ИБП.');
    if(!result.selected)return busy('Нет вариантов с заданной автономией','Проверьте температуру и напряжение конца разряда. Попробуйте другое число линеек или измените нагрузку. Время за пределами исходных таблиц не учитывается.');
    data=result;
    if(!selected){
      tab='bom';
      if(!data.options[type].length && data.options[type==='rack'?'cabinet':'rack'].length)type=type==='rack'?'cabinet':'rack';
    }
    unit=tier=housing=0;
    lug='';lengths=[];
    render();
  } catch(e) {
    if(run===id)busy('Расчёт недоступен','Проверьте соединение и повторите расчёт.');
    console.error(e);
  }
}
function render() {
  const a=data.selected, b=data.battery, p=data.inputs;
  $('message').hidden=true;
  $('system').hidden=$('detail').hidden=$('print').disabled=$('export').disabled=false;
  $('metrics').innerHTML=[
    ['time','Автономия',time(a.time).slice(0,-4),'мин'],
    ['battery','Аккумуляторы',a.total,'шт.'],
    ['volt','Напряжение',fmt(a.nominal),'В'],
    ['weight','Масса АКБ',b?fmt(b.kg*a.total,2):'—','кг']
  ].map(([ico,label,n,u])=>`<div class="metric"><span>${glyph(ico)}${label}</span><strong>${n} <b>${u}</b></strong></div>`).join('');
  fill('battery',data.candidates.map(c=>'YELLOW '+c.id+'  /  '+c.strings+' × '+p.series),data.candidates.findIndex(c=>c.key===a.key));
  $('batteryInfo').textContent=fmt(a.capacity)+' А·ч'+(b?'   ·   '+size(b.size):'   ·   Нет габаритов для этой версии');
  $('source').textContent='Общая база YELLOW · '+data.models+' мод.    /    Комплектующие РФ · '+data.local.replace('ru-','');
  $('versions').textContent='АКБ '+data.revision+'  ·  Ядро '+data.engine+'  ·  Каталог '+data.local;
  $('printInput').textContent=inputText();
  $('wiring').innerHTML=[
    ['shield','Защита линейки',data.branch.article||'Нужна проверка серии',rating(data.branch)],
    ['wire','Перемычки',data.links?section():'Не требуются',amount(data.links)]
  ].map(([ico,label,sub,n])=>`<button class="wire">${glyph(ico)}<span>${label}<small>${esc(sub)}</small></span><b>${n}</b>${glyph('right')}</button>`).join('');
  $('wiring').querySelectorAll('button').forEach(button=>button.onclick=()=>{
    tab='circuit';details();$('detail').scrollIntoView({behavior:'smooth',block:'start'});
  });
  setHousing();
}
function setHousing() {
  const options=data.options[type], o=base();
  width=0;active=0;vertical=mirror=false;
  buttons('kind','type',type,k=>{
    if(k===type)return;
    type=k;unit=tier=housing=0;lengths=[];setHousing();
  });
  $('housingLabel').innerHTML=glyph(type)+title();
  fill('housing',o?options.map(x=>nameOf(x)+(x.type==='cabinet'?'  /  '+x.levels+' яр.':'')+'  /  '+amount(x.count)):['Нет подходящих вариантов'],housing);
  $('housing').disabled=!o;
  $('housingInfo').textContent=o?size(o.dimensions)+'   ·   '+o.levels+' яр.   ·   до '+o.capacity+' АКБ':
    (data.options[type==='rack'?'cabinet':'rack'].length?'Доступен другой тип размещения':'Проверьте габариты и ограничения');
  updatePlan(false);
}
function draw() {
  const o=item();
  buttons('views','view',view,k=>{view=k;draw()});
  $('trace').hidden=true;
  $('viewer').classList.toggle('linked',Boolean(o&&view==='links'));
  $('views').hidden=$('zoom').hidden=$('level').hidden=$('module').hidden=!o;
  if(!o){
    $('canvas').innerHTML='<p>'+esc(data.missing[type])+'</p>';
    return;
  }
  const box=o.blocks[unit%o.blocks.length];
  $('module').hidden=o.count===1;
  $('level').hidden= !['top','links'].includes(view)||box.length<2;
  fill('module',Array.from({length:o.count},(_,i)=>'№ '+(i+1)+' из '+o.count+' · лин. '+(Math.floor(i/o.blocks.length)+1)),unit);
  fill('level',box.map((_,i)=>'Ярус '+(i+1)),tier);
  if(view!=='links'){
    $('canvas').innerHTML=diagram(data,o,unit,view,tier);
    return;
  }
  $('canvas').innerHTML=sketch(o,unit,tier,active);
  const e=o.edges[active];
  if(!e)return;
  $('trace').hidden=false;
  $('prev').disabled=active===0;
  $('next').disabled=active===o.edges.length-1;
  $('jump').textContent='№ '+(active+1)+' · АКБ '+e.from.num+' ⁺ → '+e.to.num+' ⁻ · '+linkNames[e.kind].toLowerCase();
  $('jump').title=address(e.from)+' → '+address(e.to);
  $('jump').disabled=e.kind<2;
}
function inputText(){
  const p=data.inputs;
  return [fmt(p.load,3)+(p.unit==='kW'?' кВт':' кВА при PF '+fmt(p.pf,3)), 'цель '+fmt(p.minutes,2)+' мин',
    'КПД '+fmt(p.efficiency,2)+'%',fmt(p.cutoff,2)+' В/эл.',p.temperature+' °C',
    'Uмакс. '+(p.voltage?fmt(p.voltage)+' В':'не задано'),'Iкз '+(p.fault?fmt(p.fault,2)+' кА':'не задан'),
    'коэф. кабеля '+fmt(p.factor,3),'зазоры '+fmt(p.gap)+' и '+fmt(p.clearance)+' мм',
    p.ups?'ИБП '+fmt(p.ups,2)+' кВА':'',p.height?'лимит '+fmt(p.height)+' мм':''].filter(Boolean).join(' · ');
}
function bwCode(){
  const o=item(),p=data.inputs,a=data.selected;
  if(!o?.bw || o.blocks.length!==1 || !p.ups || p.series<2 || p.series>64 ||
     !Number.isInteger(a.capacity)||a.capacity<5||a.capacity>250)return '';
  for(let exp=0;exp<=9;exp++){
    const val=p.ups*1000/(10**exp);
    if(Number.isInteger(val)&&val>=10&&val<=99)
      return 'BWS1'+String(a.capacity).padStart(3,'0')+String(p.series).padStart(2,'0')+o.bw+val+exp;
  }
  return '';
}
function wireLength(){
  const o=item();
  if(!o||!data.links||o.links.some((n,i)=>n&&!lengths[i]))return null;
  return sum(o.links.map((n,i)=>n*(lengths[i]||0)))/1000;
}
const headers=['Наименование','Модель и параметры','Количество'];
function bom() {
  const a=data.selected,p=data.inputs,o=item();
  const rows=[['Аккумулятор','YELLOW '+a.id+' · '+fmt(a.capacity)+' А·ч · '+a.strings+' лин. × '+p.series+' шт.',amount(a.total)],
    [title(),o?nameOf(o)+' · '+o.levels+' яр. · '+size(o.dimensions):'Размещение не подобрано',o?amount(o.count):'—']];
  if(o)rows.push(['Раскладка',routeName(o),amount(a.total)]);
  function device(label,c,n){
    rows.push([label,rating(c)+' · '+(c.article?'Sinvel '+c.article+' (кандидат)':c.reason),n+' цеп.']);
  }
  device('Защита линейки',data.branch,a.strings);
  if(data.main)device('Общая защита',data.main,1);
  if(data.links){
    if(o)o.links.forEach((n,i)=>{
      if(n)rows.push(['Перемычки · '+linkNames[i].toLowerCase(),section()+' · '+(lengths[i]?fmt(lengths[i])+' мм':'длина по замеру'),amount(n)]);
    });
    else rows.push(['Перемычки',section()+' · без раскладки',amount(data.links)]);
    rows.push(['Наконечники перемычек',lug?'ТМЛ ДКС '+lug+' · проверить клеммы':'Тип и крепёж требуют проверки',amount(2*data.links)]);
    if(wireLength())rows.push(['Сумма длин перемычек','По указанным замерам, без выводов',fmt(wireLength(),3)+' м']);
  }
  rows.push(['Выводы линеек','До шины · длина и оконцевание по проекту',amount(data.leads)]);
  if(bwCode())rows.push(['Справочно · код комплекта BW',bwCode()+' · проверить в 1С',o.count+' компл.']);
  return rows;
}
function table(labels,rows,actions=false) {
  return '<div class="scroll"><table><thead><tr>'+labels.map(txt=>'<th>'+esc(txt)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((row,i)=>'<tr'+(actions&&data.candidates[i].key===data.selected.key?' class="chosen"':'')+'>'+
      row.map(txt=>'<td>'+esc(txt)+'</td>').join('')+(actions?'<td><button data-option="'+i+'">'+(data.candidates[i].key===data.selected.key?'Выбрано':'Выбрать')+'</button></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
function layoutPanel(){
  const o=item(),b=data.battery;
  if(!o)return '<div class="panel">'+esc(data.missing[type])+'</div>';
  const list=[];
  for(let index=0;index<o.count;index++){
    const slices=o.blocks[index%o.blocks.length];
    list.push(['№ '+(index+1),Math.floor(index/o.blocks.length)+1,slices.join(' + '),sum(slices),
      fmt(Math.max(...slices)*b.maxKg,2)+' кг',fmt(sum(slices)*b.maxKg,2)+' кг']);
  }
  const note=o.shelf?'Полка '+size(o.shelf)+', до '+o.shelfKg+' кг на ярус. Общая грузоподъёмность шкафа не проверена.':
    'Рама до '+fmt(o.rackKg)+' кг нагрузки. Масса рамы '+o.weight+' кг. Габарит АКБ из матрицы '+size(o.profile)+'. Нагрузка на отдельный ярус требует проверки.';
  return `<div class="panel"><h3>${esc(nameOf(o))} · ${size(o.dimensions)}</h3>
    <p>${esc(routeName(o))}. На схеме корпуса нумеруются по порядку, АКБ — внутри каждой линейки.</p><p>Площадь оснований ${fmt(o.area,3)} м². Высота с запасом ${fmt(o.height)} мм. До ${o.rows} рядов по ${o.cols} АКБ на ярус. Поворот ${o.rotated?'90°':'0°'}.</p>
    <p class="sub">${note} Масса АКБ в таблице учитывает верхний допуск.</p>`+
    table(['Корпус','Линейка','По ярусам снизу вверх','Всего АКБ','Макс. на ярусе','Масса АКБ'],list)+'</div>';
}
function circuitPanel(){
  const p=data.inputs,a=data.selected,o=item(),b=data.battery;
  const rows=[data.branch,data.main].filter(Boolean).map((c,i)=>[i?'Общая шина':'Линейка',fmt(c.current,2)+' А',rating(c),c.article||c.reason]);
  return `<div class="panel"><h3>Защита постоянного тока</h3>
    <p>Мощность DC ${fmt(data.powerDC,2)} кВт · Конечное напряжение ${fmt(data.voltageEnd,2)} В · Общий ток ${fmt(data.branch.current*a.strings,2)} А</p>
    ${table(['Цепь','Ток разряда','Вставка','Кандидат по номиналу'],rows)}
    <p class="sub">${esc(data.family)} · ${data.voltageLimit} В DC · ${data.breaking} кА. ${p.voltage?'Максимум системы '+fmt(p.voltage)+' В.':'Напряжение при заряде не задано.'} ${p.fault?'Заданный максимум КЗ '+fmt(p.fault,2)+' кА.':'Ток КЗ не задан.'} Проверка по времени срабатывания и селективности не выполнена.</p></div>
    <div class="panel"><h3>Межбатарейные перемычки · ${amount(data.links)}</h3>
    <p>${a.strings} × (${p.series} − 1) = ${data.links}. Выводы к шине отдельно, ${amount(data.leads)} ${b?'Клемма АКБ — '+esc(b.terminal)+'.':''}</p>
    ${data.links?`<p class="sub">${esc(section())}. Для длины укажите замер одного изделия каждого типа в мм. Длину разделки и запас кабеля нужно определить отдельно.</p>
    <div class="lengths">${o?o.links.map((n,i)=>n?`<label>${linkNames[i]} · ${n} шт.<span class="field"><input type="number" step="1" min="1" max="100000" data-length="${i}" value="${lengths[i]||''}" placeholder="Замер">мм</span></label>`:'').join(''):''}
    ${data.lugs.length?`<label>ТМЛ ДКС на оба конца<select id="lug"><option value="">Не выбран</option>${data.lugs.map(x=>`<option value="${x.article}" ${lug===x.article?'selected':''}>${x.article} / M${x.bolt}</option>`).join('')}</select></label>`:''}</div><p id="totalLength"></p>`:''}
    ${type==='cabinet'&&o?.bw?`<p class="sub">${bwCode()?'Справочный код комплекта на один шкаф '+bwCode()+'.':'Для кода BW нужен номинал ИБП, целая ёмкость в А·ч и одна целая линейка из 2–64 АКБ в шкафу.'}</p>`:''}</div>`;
}
function refreshLength() {
  if(!$('totalLength'))return;
  const m=wireLength();
  $('totalLength').textContent=m?'Сумма длин готовых перемычек — '+fmt(m,3)+' м.':'Сумма длин появится после заполнения всех замеров.';
}
function notes(){
  return ['Предварительный расчёт.',
    !item()?data.missing[type]:'Схема условная. Проверьте опоры, зазоры, нагрузку и расположение клемм.',
    item()?.parts?'Состав указан для штатной сборки. Уточните совместимость раскладки перед заказом.':'',
    !data.inputs.fault?'Не задан ток КЗ.':'',
    !data.branch.article?data.branch.reason:'',
    data.main?.reason && data.main.reason!==data.branch.reason?'Общая цепь. '+data.main.reason:'',
    'До заказа проверьте токи АКБ, защиту, полюса, нагрев, клеммы и трассы.'].filter(Boolean).join(' ');
}
function details() {
  $('content').dataset.tab=tab;
  buttons('tabs','tab',tab,k=>{tab=k;details()});
  const el=$('content');
  if(tab==='bom')el.innerHTML=table(headers,bom())+partsTable();
  if(tab==='layout')el.innerHTML=layoutPanel();
  if(tab==='circuit'){
    el.innerHTML=circuitPanel();
    el.querySelectorAll('[data-length]').forEach(input=>input.oninput=()=>{
      lengths[Number(input.dataset.length)]=input.validity.valid?input.valueAsNumber:null;
      input.setAttribute('aria-invalid',String(!input.validity.valid));refreshLength();
    });
    if($('lug'))$('lug').onchange=e=>{lug=e.target.value};
    refreshLength();
  }
  if(tab==='compare'){
    el.innerHTML=table(['Аккумулятор','Ёмкость','Линейки','Всего АКБ','Автономия',''],data.candidates.map(c=>[c.id,fmt(c.capacity)+' А·ч',c.strings,c.total,time(c.time)]),true);
    el.querySelectorAll('[data-option]').forEach(btn=>btn.onclick=async()=>{
      await calculate(data.candidates[Number(btn.dataset.option)].key);
      $('system').scrollIntoView({behavior:'smooth',block:'start'});
    });
  }
  $('notice').innerHTML=glyph('info')+'<span>'+esc(notes())+'</span>';
}
function exportCsv() {
  const rows=[['YELLOW Россия','Предварительный расчёт',''],['Параметры',inputText(),''],
    ['Автономия',time(data.selected.time),''],['Номинальное напряжение',fmt(data.selected.nominal)+' В',''],
    ['Масса батарей',data.battery?fmt(data.battery.kg*data.selected.total,2)+' кг':'Нет данных',''],
    headers,...bom(),['Проверки',notes(),''],['Версии',data.revision+' / '+data.local,'']];
  const o=item();
  if(o?.parts)rows.push([],['Состав стеллажа',o.id,'Входит в комплект'],partHead,...partRows(o));
  if(o){
    rows.push([],['Раскладка',routeName(o),'Условная схема'],['Линейка','Перемычка','От АКБ (+)','К АКБ (−)','Тип','Длина по замеру, мм','Откуда','Куда']);
    for(let s=0;s<data.selected.strings;s++){
      for(const [i,e] of o.edges.entries()){
        const pos=c=>address({...c,unit:c.unit+s*o.blocks.length});
        rows.push([s+1,i+1,e.from.num,e.to.num,linkNames[e.kind],lengths[e.kind]||'',pos(e.from),pos(e.to)]);
      }
    }
  }
  const csv=rows.map(row=>row.map(cell=>'"'+String(cell).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  a.download='YELLOW-RU-'+data.selected.id.replaceAll(' ','-')+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const partHead=['Артикул детали','Наименование','На 1 стеллаж','Всего'];
const partRows=o=>o.parts.map(p=>[p.code,p.name,p.perRack,p.total]);
function partsTable(){
  const o=item();
  if(!o?.parts)return '';
  return '<section class="kit"><h3>Состав стеллажа · '+esc(o.id)+'</h3>'+
    '<small>Уже входит в комплект. Количество рассчитано на '+o.count+' шт. Для строк «комплект» указано число комплектов.</small>'+
    table(partHead,partRows(o))+'</section>';
}
function syncEdge(){
  const o=item();
  const layer=o.layers[unit%o.blocks.length][tier];
  active=Math.max(0,Math.min(layer[0].num-1,o.edges.length-1));
}
function focusEdge(index,goTo){
  const o=item(),edge=o.edges[index];
  if(!edge)return;
  active=index;
  const target=goTo||edge.from;
  unit=unit-unit%o.blocks.length+target.unit;
  tier=target.tier;
  view='links';draw();
}
function updatePlan(reveal=true) {
  const b=base();
  plan=null;
  $('routing').hidden=!b;
  if(!b){draw();details();return}
  const possible=widths(b);
  width=width||possible[0];
  const options=[false,true].map(v=>arrange(b,width,v,mirror,data.selected.strings));
  plan=options[Number(vertical)];
  if(sum(plan.links)!==data.links)throw Error('Несовпадение числа перемычек');
  if(reveal){view='links';lengths=[];syncEdge();if(window.innerWidth<=720)$('viewer').scrollIntoView({block:'center',behavior:'smooth'})}
  $('widthChoice').replaceChildren(...possible.map(n=>new Option('До '+n+' шт.',n)));
  $('widthChoice').value=String(width);
  $('widthChoice').disabled=possible.length===1;
  $('side').value=mirror?'right':'left';
  $('routeOptions').innerHTML=options.map((o,i)=>{
    const shape=i?'M5 23V5a3 3 0 0 1 6 0v15a3 3 0 0 0 6 0V2':'M2 5h17a3 3 0 0 1 0 6H5a3 3 0 0 0 0 6h17';
    return '<button aria-pressed="'+(o===plan)+'" data-order="'+i+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.1"><path d="'+shape+'"/></svg><span>'+
      (i?'По глубине':'По рядам')+'<small>В ряду '+o.links[0]+' · между рядами '+o.links[1]+'</small></span></button>';
  }).join('');
  $('routeOptions').querySelectorAll('button').forEach(button=>button.onclick=()=>{
    const next=button.dataset.order==='1';
    if(next===vertical){view='links';draw();return}
    vertical=next;updatePlan();
  });
  $('routeStats').innerHTML=plan.links.map((n,i)=>n?'<span class="k'+i+'">'+linkNames[i]+' <b>'+n+'</b></span>':'').join('')||'Без перемычек';
  draw();details();
}
$('widthChoice').onchange=e=>{width=Number(e.target.value);updatePlan()};
$('side').onchange=e=>{mirror=e.target.value==='right';updatePlan()};
$('showPlan').onclick=()=>{view='links';draw();$('viewer').scrollIntoView({block:'center',behavior:'smooth'})};
$('prev').onclick=()=>focusEdge(active-1);
$('next').onclick=()=>focusEdge(active+1);
$('jump').onclick=()=>{
  const edge=item().edges[active];
  focusEdge(active,edge.from.unit===unit%item().blocks.length&&edge.from.tier===tier?edge.to:edge.from);
};
$('canvas').onclick=e=>{
  const target=e.target.closest('[data-jumper],[data-cell]');
  if(!target||view!=='links')return;
  if(target.dataset.cell){
    const c=item().cells[Number(target.dataset.cell)-1];
    focusEdge(Math.min(c.num-1,item().edges.length-1),c);
  }else focusEdge(Number(target.dataset.jumper));
};

function unitChange(){
  const kva=v('unit')==='kVA';
  $('pf').hidden=field('pf').disabled=!kva;
}
form.oninput=e=>{
  if(e.target.name==='series')field('voltage').value='';
  run++;unitChange();
  busy('Параметры изменились','Нажмите «Рассчитать», чтобы обновить комплектацию.');
};
form.onsubmit=e=>{e.preventDefault();calculate()};
form.onreset=()=>setTimeout(()=>{
  $('more').open=false;type='rack';view='iso';unitChange();calculate();
},0);
$('battery').onchange=e=>calculate(data.candidates[Number(e.target.value)].key);
$('housing').onchange=e=>{housing=Number(e.target.value);unit=tier=0;lengths=[];setHousing()};
$('module').onchange=e=>{unit=Number(e.target.value);tier=0;syncEdge();draw()};
$('level').onchange=e=>{tier=Number(e.target.value);syncEdge();draw()};
$('help').onclick=()=>$('method').showModal();
$('close').onclick=()=>$('method').close();
$('zoom').onclick=()=>{
  if($('large').open)return $('large').close();
  $('large').append($('viewer'));$('large').showModal();
  $('zoom').innerHTML=icon('close');$('zoom').setAttribute('aria-label','Свернуть схему');
};
$('large').onclose=()=>{
  document.querySelector('.assembly').prepend($('viewer'));
  $('zoom').innerHTML=glyph('expand');$('zoom').setAttribute('aria-label','Развернуть схему');$('zoom').focus();
};
$('print').onclick=()=>window.print();
let restore;
window.onbeforeprint=()=>{
  if(!data||$('system').hidden)return;
  restore={tab,unit,view};tab='bom';if(view!=='links')view='iso';draw();details();
};
window.onafterprint=()=>{if(restore){({tab,unit,view}=restore);restore=null;draw();details()}};
$('export').onclick=exportCsv;
unitChange();
calculate();
