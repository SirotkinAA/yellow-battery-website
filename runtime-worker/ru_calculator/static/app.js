import {settingsFor,validateRoute,measure,summarize,treePlan,leadRoutes,upsLine,upsTips,upsCut} from './routes.js';
import {diagram,hasDoors,mountFor,mountView,sharesBay,protectionView,rackMounts} from './diagram.js';
import {arrange, widths, kinds as linkNames, sketch, routeName, address, rackSummary} from './plan.js';
import {createKitCatalog} from './kits.js';
import {createSelection} from './selection.js';
import {createQuick} from './quick.js';

const $ = id => document.getElementById(id);
const paths = {
  account:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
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
const time = t => t.minutes==null?'Нет данных':fmt(t.minutes,2)+(t.upper_minutes?'–'+fmt(t.upper_minutes,2):'')+' мин';
const sum = list => list.reduce((a,b)=>a+b,0);
const amount = n => fmt(n)+' шт.';
const form = $('params'), field = name=>form.elements.namedItem(name);
for(let n=1;n<=12;n++)field('strings').add(new Option(String(n),n));
let data, type='rack', view='iso', tab='', unit=0, tier=0, housing=0, run=0;
let doorsOpen=true;
let lengths=[], lug='', settings=null, pinModel=null;
let plan=null, vertical=false, mirror=false, width=0, active=0, tree=false;
const base=()=>data?.options[type][housing];
const item=()=>plan;
const rackSelect=$('rackMount');
const upsCheck=$('includeUps'),separate=$('upsSeparate');
let ups=null;
const upsControls=new Map();
for(const key of ['all','L+','N','L-']){
  const row=document.createElement('div');
  row.className='upsCut';
  const pole=key==='all'?'':key.replace('-','−')+' · ';
  row.innerHTML='<label>'+pole+'Длина, м<span class="field"><input type="text" inputmode="decimal" autocomplete="off" required aria-describedby="upsSummary"></span></label>'+
    '<label>'+pole+'Наконечник ИБП<select></select></label>';
  const length=row.querySelector('input'),tip=row.querySelector('select');
  length.id='upsLength'+upsControls.size;tip.id='upsTip'+upsControls.size;
  for(const name of upsTips)tip.add(new Option(name,name));
  $('upsCuts').append(row);
  upsControls.set(key,{row,length,tip});
}
function resetUps(){
  ups=null;
  upsCheck.checked=separate.checked=false;
  $('upsOrigin').value='each';
  for(const {length,tip} of upsControls.values()){
    length.value='5';tip.value='ТМЛ М10';
  }
}
resetUps();
const upsParams=new URLSearchParams(location.search);
if(upsParams.get('example')==='bk800'&&upsParams.get('upsLine')==='1')upsCheck.checked=true;
const upsSection=c=>c.section?c.section+' мм²':'По проекту';
const upsNote=u=>u.sectionNote+' Проверьте сечение, трассу, крепёж и наконечники по проекту. Стоимость линии рассчитывается отдельно.';
const upsText=u=>u.origin+' → ИБП · '+amount(u.qty)+' · '+meters(u.total);
const upsEnd=u=>u.pvr?u.holder+' · '+u.pvr+' (проверить)':'крепёж уточнить';
function updateUps(){
  const active=upsCheck.checked,request={shared:$('upsOrigin').value==='shared'};
  $('upsFields').hidden=!active;
  $('upsOriginField').hidden=data.selected.strings<=1;
  const summary=$('upsSummary');
  let valid=true;
  for(const [key,{row,length,tip}] of upsControls){
    const used=separate.checked?key!=='all':key==='all';
    row.hidden=!active||!used||(key==='N'&&data.inputs.topology!=='midpoint');
    length.disabled=tip.disabled=row.hidden;
    const invalid=!row.hidden&&!upsCut(length.value);
    length.setCustomValidity(invalid?'Введите длину одного кабеля в метрах с точностью до 1 мм.':'');
    length.setAttribute('aria-invalid',String(invalid));
    if(invalid)valid=false;
    if(!row.hidden)request[key]={length:length.value,tip:tip.value};
  }
  ups=active&&valid?upsLine(data,request):null;
  summary.classList.toggle('error',!valid);
  if(ups){
    summary.innerHTML='<b>'+esc(upsText(ups))+'</b><small>'+esc(ups.cuts.map(c=>c.pole.replace('-','−')+' '+meters(c.value)+' / '+upsSection(c)).join(' · '))+
      '</small><small>'+esc(ups.sectionNote)+'</small><small>Длина указана до опрессовки. ПВР · '+esc(upsEnd(ups))+'. Стоимость отдельно.</small>';
  }else summary.textContent=valid?'':'Введите положительную длину в метрах, до трёх знаков после запятой.';
}
function upsReady(){
  const field=$('upsCuts').querySelector('input:invalid');
  if(field){field.reportValidity();return false}
  return true;
}
$('upsCables').oninput=e=>{
  if(!separate.checked&&e.target.closest('.upsCut')){
    const all=upsControls.get('all');
    for(const {length,tip} of upsControls.values()){
      length.value=all.length.value;tip.value=all.tip.value;
    }
  }
  updateUps();
  $('gearContent').innerHTML=gearInfo();
  selection.info();
  if(tab==='bom'||tab==='circuit')details();
  else $('notice').querySelector('span').textContent=notes();
};
for(const [id,m] of Object.entries(rackMounts))rackSelect.add(new Option(m.label,id));
const initialMount=new URLSearchParams(location.search).get('pvr');
if(Object.hasOwn(rackMounts,initialMount))rackSelect.value=initialMount;
rackSelect.onchange=()=>{
  if(plan?.type!=='rack')return;
  selection.invalidate();
  // Keep the current layout, manual lengths, and all electrical settings.
  plan.rackMount=rackSelect.value;
  if(view==='links')view='iso';
  unit=0;tier=0;
  showGear();refreshSummary();draw();details();
};
const title=()=>type==='rack'?'Стеллаж':'Шкаф';
const section=()=>data.section?data.wire+' '+data.section+' мм²':'Сечение не подобрано';
const rating=c=>c.fuse?fmt(c.fuse)+' А':c.current==null?'Нет тока':'Вне таблицы';

const v = name=>field(name).value;
const nameOf = o=>o.type==='rack'||o.custom?o.id:'YELLOW '+o.id+(o.nonstandard?' · нестандартный':'');
const cabinetExamples={
  a16:{id:'А16',levels:4,series:16,load:20},
  bk800:{id:'БК800',levels:4,series:40,load:60},
  bk900:{id:'БК900',levels:4,series:24,load:36},
  bk1300:{id:'БК1300',levels:4,series:36,load:54},
  bk1500:{id:'БК1500',levels:5,series:41,load:150}
};
const modelName=a=>a.custom?a.id:'YELLOW '+a.id;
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
  $('system').hidden=$('detail').hidden=$('print').disabled=$('export').disabled=$('makeKD').disabled=true;
  kits.refresh();
  $('gear').hidden=$('openGear').hidden=true;
  $('message').hidden=false;
  $('message').innerHTML='<h2>'+esc(message)+'</h2>'+esc(note);
  $('source').textContent='';
}
function params() {
  const raw={unit:v('unit'),split:field('split').checked,topology:v('topology'),nonstandard:field('nonstandard').checked};
  for(const [key,value] of new FormData(form)){
    if(!['unit','split','topology','nonstandard'].includes(key) && value!=='') raw[key]=Number(value);
  }
  const additions=selection.extra();
  return {...raw,...additions};
}
async function calculate(selected,example='',choice=null) {
  const id=++run;
  const raw=params();
  if(selected)raw.selected=selected;
  else if(raw.replacement&&!raw.customBattery&&data?.selected&&!data.selected.custom)
    raw.selected=data.selected.id+'/'+raw.strings;
  $('print').disabled=$('export').disabled=$('makeKD').disabled=true;
  try {
    const request=()=>fetch('/calc/calculate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(raw)});
    let response=await request();
    if([502,503,504].includes(response.status)&&id===run){
      await new Promise(resolve=>setTimeout(resolve,700));
      if(id!==run)return;
      response=await request();
    }
    const result=await response.json();
    if(run!==id)return;
    selection.collect(result.inventory);
    if(!response.ok)return busy(result.error||'Не удалось выполнить расчёт.','Проверьте параметры ИБП.');
    if(!result.selected)return busy('Нет вариантов с заданной автономией','Проверьте температуру и напряжение конца разряда. Попробуйте другое число линеек или измените нагрузку. Время за пределами исходных таблиц не учитывается.');
    result.inputs.topology=v('topology');
    result.leads=result.connections[result.inputs.topology].leads;
    data=result;
    if(!selected){
      tab=view==='links'?'routing':'';
      if(!data.options[type].length && data.options[type==='rack'?'cabinet':'rack'].length)type=type==='rack'?'cabinet':'rack';
    }
    unit=tier=housing=0;
    lug='';lengths=[];
    if(choice){
      type=choice.kind;
      housing=data.options[type].findIndex(x=>x.id===choice.box&&x.levels===choice.levels);
      if(housing<0)return busy('Комплектация изменилась','Повторите сравнение вариантов.');
      tab=choice.quick?'':'routing';view=choice.quick?'iso':'links';
      if(choice.rackDemo)tab='layout';
    }
    if(example){
      type='cabinet';
      const demo=cabinetExamples[example];
      housing=data.options.cabinet.findIndex(x=>x.id===demo.id&&x.levels===demo.levels&&(example!=='bk800'||x.reference));
      if(housing<0)return busy('Пример недоступен','Параметры выбранного корпуса или АКБ изменились.');
      const requested=new URLSearchParams(location.search).get('view');
      view=['iso','front','pvr'].includes(requested)?requested:!requested&&example==='a16'?'iso':'links';
      tab=view==='links'?'routing':'';
    }
    render(example);
    if(example||choice?.rackDemo){
      const request=new URLSearchParams(location.search);
      if(request.get('view')==='routes')openCables(request.get('cable')||'');
    }
  } catch(e) {
    if(run===id)busy('Расчёт недоступен','Проверьте соединение и повторите расчёт.');
    console.error(e);
  }
}
function render(example='') {
  const a=data.selected, b=data.battery, p=data.inputs;
  $('message').hidden=true;
  $('system').hidden=$('detail').hidden=$('print').disabled=$('export').disabled=false;
  $('metrics').innerHTML=[
    ['time','Автономия',a.time.minutes==null?'—':time(a.time).slice(0,-4),a.time.minutes==null?'нет расчёта':'мин'],
    ['battery','Аккумуляторы',a.total,'шт.'],
    ['volt','Напряжение',fmt(a.nominal),'В'],
    ['weight','Масса АКБ',b?fmt(b.kg*a.total,2):'—','кг']
  ].map(([ico,label,n,u])=>`<div class="metric"><span>${glyph(ico)}${label}</span><strong>${n} <b>${u}</b></strong></div>`).join('');
  fill('battery',data.candidates.map(c=>modelName(c)+'  /  '+c.strings+' × '+p.series),data.candidates.findIndex(c=>c.key===a.key));
  $('batteryInfo').textContent=fmt(a.capacity)+' А·ч'+(b?'   ·   '+size(b.size):'   ·   Нет габаритов для этой версии');
  $('source').textContent='Общая база YELLOW · '+data.models+' мод.    /    Комплектующие РФ · '+data.local.replace('ru-','');
  $('versions').textContent='АКБ '+data.revision+'  ·  Ядро '+data.engine+'  ·  Каталог '+data.local;
  $('printInput').textContent=inputText();
  $('wiring').innerHTML=[
    ['shield','Защита линейки',isCandidate(data.branch.pair)?'Кандидат · '+data.branch.pair.holder.id:'ПВР и вставка · '+pairLabel(data.branch.pair).toLowerCase(),rating(data.branch)],
    ['wire','Перемычки',data.links?section():'Не требуются',amount(data.links)]
  ].map(([ico,label,sub,n])=>`<button class="wire">${glyph(ico)}<span>${label}<small>${esc(sub)}</small></span><b>${n}</b>${glyph('right')}</button>`).join('');
  $('wiring').firstElementChild.classList.add(data.branch.pair.status);
  $('wiring').querySelectorAll('button').forEach((button,i)=>button.onclick=()=>{
    tab=i&&item()?'routing':'circuit';details();$('detail').scrollIntoView({behavior:'smooth',block:'start'});
  });
  setHousing(example);
}
function setHousing(example='') {
  const options=data.options[type], o=base();
  tree=example==='bk800';
  width=0;active=0;vertical=mirror=false;
  if(o){
    const defaults=settingsFor(data.battery,o);
    if(pinModel===data.selected.id && settings?.manual){
      Object.assign(defaults,{minus:settings.minus,plus:settings.plus,manual:true});
    }
    settings=defaults;
    if(example==='bk1500')settings.flip=false;
    pinModel=data.selected.id;
  }
  buttons('kind','type',type,k=>{
    if(k===type)return;
    type=k;unit=tier=housing=0;lengths=[];setHousing();
  });
  $('housingLabel').innerHTML=glyph(type)+title();
  fill('housing',o?options.map(x=>nameOf(x)+(x.type==='cabinet'?'  /  '+x.levels+' яр.':'')+'  /  '+amount(x.count)):['Нет подходящих вариантов'],housing);
  if(options.some(x=>x.nonstandard)){
    const groups=['Серийные шкафы','Нестандартные исполнения'].map(label=>{
      const g=document.createElement('optgroup');g.label=label;return g;
    });
    [...$('housing').options].forEach((el,i)=>groups[options[i].nonstandard?1:0].append(el));
    $('housing').replaceChildren(...groups.filter(g=>g.children.length));
    $('housing').value=String(housing);
  }
  $('cabinetLimit').textContent=o?.nonstandard?'Непрайсовое исполнение. Уточните конструкцию и монтаж ПВР.':data.cabinetLimit||'';
  $('cabinetLimit').hidden=type!=='cabinet'||!$('cabinetLimit').textContent;
  $('housing').disabled=!o;
  $('rackLoad').hidden=!o?.geometry;
  $('housingInfo').textContent=o?size(o.dimensions)+'   ·   '+o.levels+' яр.   ·   до '+o.capacity+' АКБ':
    (data.options[type==='rack'?'cabinet':'rack'].length?'Доступен другой тип размещения':'Проверьте габариты и ограничения');
  updatePlan(false,true);
  // Keep the original pair of neighbouring arcs on the third shelf in view.
  if(example==='bk1500'&&view==='links')focusEdge(plan.edges.length-18);
}
function draw() {
  const o=item(),mount=mountFor(o);
  $('openCables').hidden=!o||view!=='links';
  $('mountView').hidden=!mount;
  if(view==='pvr'&&!mount)view='iso';
  buttons('views','view',view,k=>{
    view=k;
    if(k==='links'&&!tab){tab='routing';details()}
    draw();
  });
  $('trace').hidden=true;
  $('viewer').classList.toggle('linked',Boolean(o&&view==='links'));
  $('doors').hidden=!hasDoors(o,view);
  $('doors').textContent=doorsOpen?'Закрыть двери':'Открыть двери';
  $('mountNote').hidden=!mount||(!mount.side&&!hasDoors(o,view)&&view!=='pvr');
  $('mountNote').textContent=mount?mountText(o)+'.':'';
  $('views').hidden=$('zoom').hidden=$('level').hidden=$('module').hidden=!o;
  if(!o){
    $('canvas').innerHTML='<p>'+esc(data.missing[type])+'</p>';
    return;
  }
  const box=o.blocks[unit%o.blocks.length];
  if(view==='pvr'){
    $('module').hidden=$('level').hidden=true;
    $('canvas').innerHTML=mountView(o);
    return;
  }
  $('module').hidden=o.count===1;
  $('level').hidden= !['top','links'].includes(view)||box.length<2;
  fill('module',Array.from({length:o.count},(_,i)=>'№ '+(i+1)+' из '+o.count+' · лин. '+(Math.floor(i/o.blocks.length)+1)),unit);
  fill('level',box.map((_,i)=>'Ярус '+(i+1+(o.offset||0))),tier);
  if(view!=='links'){
    $('canvas').innerHTML=diagram(data,o,unit,view,tier,doorsOpen);
    return;
  }
  $('canvas').innerHTML=sketch(o,unit,tier,active);
  const e=o.edges[active];
  if(!e)return;
  $('trace').hidden=false;
  $('prev').disabled=active===0;
  $('next').disabled=active===o.edges.length-1;
  $('jump').textContent='№ '+(active+1)+' · АКБ '+e.from.num+' (−) → '+e.to.num+' (+) · '+linkNames[e.kind].toLowerCase();
  const offset=unit-unit%o.blocks.length;
  $('jump').title=address({...e.from,unit:offset+e.from.unit})+' → '+address({...e.to,unit:offset+e.to.unit});
  $('jump').disabled=e.kind<2;
  const measured=lengths[e.kind];
  if(o.tap===e.from.num){
    const link=measured?mm(measured)+' (замер)':e.estimate?(o.tree?'':'≈ ')+mm(e.estimate):'без замера';
    $('jumpLength').textContent='Перемычка '+link+' · N '+(o.mount?leadLength(o.outputs.find(r=>r.id==='N')):'по проекту');
  }else{
    $('jumpLength').textContent=measured?mm(measured)+' · замер':e.estimate?
      mm(e.estimate)+(o.tree?' · по чертежу':' · оценка'):'Нужен замер';
  }
}
function topologyText(){
  const p=data.inputs;
  return p.topology==='midpoint'?'Со средней точкой · '+p.series/2+' + '+p.series/2+' АКБ · 3 вывода':'Без средней точки · 2 вывода';
}
const pairLabel = pair=>({
  blocked:'Не подходит',missing:'Нет пары',review:'Нужно согласование',preliminary:'Предварительно'
})[pair.status];
const isCandidate=pair=>pair.status==='preliminary';
const holderText=h=>h.id+' · '+h.amps+' А · '+h.poles+'P · M'+h.bolt;
const fuseText=f=>f.id+' · '+f.size+' · '+f.volts+' В DC';
function mountText(o){
  const m=mountFor(o);
  if(m.side)return 'Только ПВР 160 А · '+m.location+' · поз. 11, RBK_000. Центр ≈ '+fmt(m.axis)+' мм от пола. По КД '+size(m.drawing)+', каталог '+size(o.dimensions)+'. Сверьте исполнение и крепление'+(o.blocks.length>1?'. ПВР условно в первом шкафу':'');
  return 'ПВР '+m.location+' · ось '+fmt(m.axis)+' мм от пола · панель '+fmt(m.depth,2)+' мм от фасада. По ширине показано ориентировочно'+
    (sharesBay(o,data.battery)?'. Проверьте зазор до АКБ нижнего яруса':'')+
    (o.blocks.length>1?'. ПВР условно показан в первом шкафу линейки':'');
}
function placeText(){
  if(item()?.custom)return 'Свой шкаф · монтаж и место установки ПВР по проекту';
  if(type==='rack')return rackMounts[rackSelect.value].label;
  if(item()?.nonstandard)return 'Нестандартное исполнение. Установка ПВР и выводы по проекту';
  if(mountFor(item())?.side)return mountText(item());
  return 'Внутри шкафа АКБ на штатной монтажной панели. Ввод кабеля через цоколь. '+
    (mountFor(item())?mountText(item()):'Место крепления ПВР уточняется по КД');
}
function pairSummary(pair){
  return '<div class="pairSummary '+pair.status+'"><b>'+pairLabel(pair)+'</b>'+
    (pair.holder?'<span>Проверка '+pair.holder.id+' и '+pair.fuse.id+'</span>':'')+
    '<span>'+esc(pair.reason)+'</span></div>';
}
function switchPanel(c,label){
  const pair=c.pair,h=pair.holder,f=pair.fuse;
  const grSize=c.article?.split('-')[1]?.split('T')[0];
  const incompatible=h && grSize && !h.sizes.includes(grSize);
  return '<section class="switchPanel"><h3>'+label+' · '+fmt(c.current,2)+' А</h3>'+
    (h?'<div class="deviceGrid"><div><small>ПВР Sinvel · '+h.poles+'P</small><b>'+h.id+'</b><span>'+h.amps+' А · '+h.volts+
      ' В DC · '+h.sizes.join(' / ')+'</span><span>На монтажную плату · М'+h.bolt+'</span></div>'+
      '<div><small>Вставка Sinvel · gG</small><b>'+f.id+'</b><span>'+f.amps+' А · '+f.volts+
      ' В DC · '+f.size+'</span><span>С бойком</span></div></div>':'')+
    '<div class="pairSummary '+pair.status+'"><b>'+pairLabel(pair)+'</b><span>'+esc(pair.reason)+'</span></div>'+
    (c.article?'<p class="sub">Отдельная серия gR · '+esc(c.article)+' · '+data.voltageLimit+
      ' В DC. '+(incompatible?'Габарит '+grSize+' не подходит для '+h.id+'.':'Справочно, без подстановки в комплект gG.')+'</p>':'')+'</section>';
}
function switchCatalog(){
  const {switches,links}=data.pvr;
  const fixed=mountFor(item())?.amps;
  const rows=switches.filter(h=>!fixed||h.amps===fixed).map(h=>[h.id,h.amps+' А',h.sizes.join(' / '),'M'+h.bolt,
    links.filter(f=>h.sizes.includes(f.size)).map(f=>f.amps).join(', ')+' А']);
  return '<details class="catalog"><summary>ПВР Sinvel и рабочие номиналы вставок'+glyph('down')+'</summary>'+
    table(['ПВР 3P','Аппарат','Габарит','Винты','Вставки gG'],rows)+
    (fixed?'<p class="sub">А16 · сверить крепление с поз. 11, RBK_000. Вставка подбирается отдельно.</p>':'<p class="sub">Горизонтальный монтаж на плату. Для каждой вставки взят минимальный габарит из рабочего ряда. Номиналы ниже 40 А исключены. Исполнения 500 и 630 А требуют отдельного согласования.</p>')+'</details>';
}
function gearInfo(){
  const p=data.inputs,{strings}=data.selected,conn=data.connections[p.topology];
  const outputs=item()?.outputs;
  return '<div class="gearTitle">'+esc(topologyText())+'</div>'+
    protectionView(p.series,conn.tap,type==='rack',rackSelect.value,ups)+
    (ups?'<p class="tapNote">'+esc(upsText(ups))+'<br>'+esc(ups.groups.map(g=>g.poles.join(', ')+' · '+meters(g.value)+' · '+upsSection(g)+' · '+g.tip).join(' / '))+'</p>':'')+
    '<p>АКБ 1 у L+, АКБ '+p.series+' у L−. '+(strings===1?'Одна линейка.':'Показана одна линейка из '+strings+'.')+' Всего выводов к защите — '+conn.leads+'. По одному ПВР на линейку, всего '+amount(strings)+'</p>'+
    (conn.tap?'<p class="tapNote">N между АКБ '+conn.tap+' (−) и '+(conn.tap+1)+' (+). '+
      (item()?.tree?'Отвод N '+mm(item().reference.leads_mm.neutral)+'. Межъярусная перемычка '+mm(item().edges[conn.tap-1].estimate)+'.':'Перемычка сохранена.')+'</p>':'')+
    (conn.tap && item()?'<button class="findTap">Показать N на раскладке'+glyph('right')+'</button>':'')+
    (mountFor(item())?'<p class="tapNote">Выводы · '+outputs.map(r=>r.id+' '+leadLength(r)).join(' · ')+
      '<br>'+leadBasis(item())+'</p>':'')+
    pairSummary(data.branch.pair)+
    '<small>Условная схема. '+(type==='rack'?'Крепление и схема полюсов требуют уточнения.':
       placeText()+'. Схема полюсов по проекту.')+'</small>';
}
function showGear(){
  updateUps();
  const rack=item()?.type==='rack';
  $('rackMountField').hidden=!rack;
  if(rack)$('rackMountHint').textContent=rackHint();
  $('gear').hidden=$('openGear').hidden=false;
  if(item()){
    item().tap=data.connections[data.inputs.topology].tap;
    item().outputs=leadRoutes(item(),data.battery);
  }
  $('gearContent').innerHTML=gearInfo();
}
function rackHint(){
  const use={box:'По шкафу на линейку',end:'На внешнем торце, по панели на линейку',
    vertical:'Общая панель на первом стеллаже · ПВР '+data.selected.strings+' шт. · проверить вместимость'};
  return use[rackSelect.value]+'. Условно, крепление и длины выводов уточняются.';
}
function gearRows(){
  const {strings}=data.selected;
  const rows=[['Схема включения',topologyText(),strings+' лин.']];
  if(type==='rack'&&item())rows.push([placeText(),rackHint(),amount(rackSelect.value==='vertical'?1:strings)]);
  else rows.push(['Монтаж ПВР',placeText(),'По проекту']);
  return rows;
}
$('openGear').onclick=$('gearZoom').onclick=()=>{
  $('gearBig').innerHTML=gearInfo();
  $('gearDialog').showModal();
};
for(const id of ['gearBig','gearContent']){
  $(id).onclick=e=>{
    if(!e.target.closest('.findTap'))return;
    if($('gearDialog').open)$('gearDialog').close();
    focusEdge(item().tap-1,item().outputs.find(r=>r.id==='N').from);
    $('viewer').scrollIntoView({block:'center',behavior:'smooth'});
  };
}
$('gearClose').onclick=()=>$('gearDialog').close();
function checkTopology(){
  const odd=field('topology').value==='midpoint' && Number(v('series'))%2!==0;
  $('topologyWarning').hidden=!odd;
  field('topology').setCustomValidity(odd?'Для средней точки нужно чётное число АКБ в линейке.':'');
  return !odd;
}

function inputText(){
  const p=data.inputs;
  return [p.replacement?'Замена без данных о нагрузке':fmt(p.load,3)+(p.unit==='kW'?' кВт':' кВА при PF '+fmt(p.pf,3)),
    p.minutes==null?'Автономия неизвестна':'цель '+fmt(p.minutes,2)+' мин',
    topologyText(),'КПД '+fmt(p.efficiency,2)+'%',fmt(p.cutoff,2)+' В/эл.',p.temperature==null?'':p.temperature+' °C',
    'Uмакс. '+(p.voltage?fmt(p.voltage)+' В':'не задано'),'Iкз '+(p.fault?fmt(p.fault,2)+' кА':'не задан'),
    'коэф. кабеля '+fmt(p.factor,3),'зазоры '+fmt(p.gap)+' и '+fmt(p.clearance)+' мм',
    p.sizing?.ratedKw?'Номинал '+fmt(p.sizing.ratedKw,2)+' кВт':'',p.sizing?.orderKw?'По заказу '+fmt(p.sizing.orderKw)+' кВт':'',
    p.ups?'ИБП '+fmt(p.ups,2)+' кВА':'',p.height?'лимит '+fmt(p.height)+' мм':''].filter(Boolean).join(' · ');
}
function bwCode(){
  const o=item(),p=data.inputs,a=data.selected;
  if(a.custom||!o?.bw || o.blocks.length!==1 || !p.ups || p.series<2 || p.series>64 ||
     !Number.isInteger(a.capacity)||a.capacity<5||a.capacity>250)return '';
  for(let exp=0;exp<=9;exp++){
    const val=p.ups*1000/(10**exp);
    if(Number.isInteger(val)&&val>=10&&val<=99)
      return 'BWS1'+String(a.capacity).padStart(3,'0')+String(p.series).padStart(2,'0')+o.bw+val+exp;
  }
  return '';
}
const headers=['Наименование','Модель и параметры','Количество'];
function bom() {
  const a=data.selected,p=data.inputs,o=item();
  const rows=[['Аккумулятор',modelName(a)+' · '+fmt(a.capacity)+' А·ч · '+a.strings+' лин. × '+p.series+' шт.',amount(a.total)],
    [title(),o?nameOf(o)+' · '+o.levels+' яр. · '+size(o.dimensions):'Размещение не подобрано',o?amount(o.count):'—']];
  rows.push(...gearRows());
  const s=data.sizing;
  const method={load:'По нагрузке',nominal:'По номиналу ИБП',current:'По максимальному току',manual:'Задано вручную'};
  rows.push(['Сечение перемычек',method[s.mode]+' · '+fmt(s.current)+' А на линейку'+(s.requested?' · задано '+s.requested+' мм²':''),data.section?data.section+' мм²':'Не подтверждено']);
  if(o?.shelf)rows.push(['Вместимость ярусов','Нижний до '+o.firstLevel+' АКБ, остальные до '+o.perLevel+' АКБ'+(o.separateBay?' · отдельный отсек':''),o.capacity+' мест']);
  if(o?.geometry)o.blocks.forEach((box,i)=>rows.push([
    o.blocks.length===1?'На каждом стеллаже':'Стеллаж № '+(i+1)+' в линейке',rackSummary(o,i),amount(sum(box))
  ]));
  if(data.battery?.ft)rows.push(['Ориентация FT','В один ряд клеммами вперёд','Без разворота']);
  if(o)rows.push(['Раскладка',routeName(o),amount(a.total)]);
  rows.push(['Нумерация каждой линейки','L+ у АКБ 1 (+) · L− у АКБ '+p.series+' (−)'+
    (p.series>1?' · перемычки от (−) к (+) следующей АКБ':''),a.strings+' лин.']);
  function device(label,c,n,perString=false){
    const pair=c.pair, match=isCandidate(pair);
    rows.push(['Размыкатель · '+label,match?'Кандидат · Sinvel '+holderText(pair.holder):'Не подобран · '+pair.reason,perString?(match?amount(n):n+' поз.'):'По проекту']);
    rows.push(['Вставка · '+label,rating(c)+' · '+(match?'Кандидат · '+fuseText(pair.fuse):'Расчётный номинал, артикул не выбран'),n+' цеп.']);
  }
  device('линейка',data.branch,a.strings,true);
  if(data.main)device('общая шина',data.main,1);
  if(data.links){
    if(o){
      const summary=summarize(o,lengths);
      for(const row of summary.groups){
        const basis=o.tree?'по чертежу':row.manual?'замер':row.value?'оценка':'уточнить';
        rows.push(['Перемычки · '+(row.kind===null?'на одном ярусе':linkNames[row.kind].toLowerCase()),section()+' · '+mm(row.value)+' · '+basis+
          ' · № '+linkNumbers(row.numbers),amount(row.quantity)]);
      }
      rows.push([summary.unknown?'Частичная сумма длин':'Сумма длин перемычек','Без выводов к шине',summaryText(summary)]);
      rows.push(['Параметры трассы',settingText(),'']);
    }
    else rows.push(['Перемычки',section()+' · без раскладки',amount(data.links)]);
    rows.push(['Наконечники перемычек',lug?'ТМЛ ДКС '+lug+' · проверить клеммы':'Тип и крепёж требуют проверки',amount(2*data.links)]);

  }
  const tap=data.connections[p.topology].tap;
  rows.push(['Выводы линеек',(mountFor(o)?leadBasis(o):'L+ и L− · по проекту')+
    (tap?' · N между АКБ '+tap+' (−) и '+(tap+1)+' (+)':''),amount(data.leads)]);
  if(mountFor(o)){
    for(const r of o.outputs)rows.push(['Вывод '+r.id+' к ПВР',leadOrigin(r)+' · '+leadSide(r)+' · '+leadLength(r),amount(a.strings)]);
    if(o.outputs.every(r=>r.length!=null))rows.push(['Сумма длин выводов','Учтены все линейки, отдельно от перемычек',meters(sum(o.outputs.map(r=>r.length))*a.strings)]);
  }
  if(ups){
    for(const g of ups.groups)rows.push(['Кабель ПВР — ИБП · '+g.poles.join(', '),
      ups.origin+' · '+upsEnd(ups)+' → ИБП · '+g.tip+' · отрез '+meters(g.value)+' · '+(g.section?upsSection(g)+' по перемычкам (предв.)':'сечение по проекту'),amount(g.qty)]);
    rows.push(['Сумма длин до ИБП',amount(ups.qty)+' · отдельно от перемычек и выводов к ПВР',meters(ups.total)]);
  }else if(upsCheck.checked)rows.push(['Кабели ПВР — ИБП','Проверьте длину кабелей','Ошибка']);
  if(bwCode())rows.push(['Справочно · код комплекта BW',bwCode()+' · проверить в 1С',o.count+' компл.']);
  rows.push(...selection.summary());
  return rows;
}
function table(labels,rows,actions=false) {
  return '<div class="scroll"><table><thead><tr>'+labels.map(txt=>'<th>'+esc(txt)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((row,i)=>'<tr'+(actions&&data.candidates[i].key===data.selected.key?' class="chosen"':'')+'>'+
      row.map(txt=>'<td>'+esc(txt)+'</td>').join('')+(actions?'<td><button data-option="'+i+'">'+(data.candidates[i].key===data.selected.key?'Выбрано':'Выбрать')+'</button></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
const braceWarning='Укосины требуют сверки. В конфигураторе четыре комплекта, на чертеже показаны два.';
const rackBasis='Статическая нагрузка от АКБ с верхним допуском массы. Расчёт при равномерном опирании на выровненный стеллаж. Загрузка снизу вверх.';
const profileBasis='Для проверки каждого типа профиля берём массу целого ряда в одном пролёте. На каждую раму относим половину массы соседнего пролёта с каждой стороны.';
const rackReview='Проверить опирание АКБ и нагрузки на ярус и пролёт. Применимость коэффициента 0,95 уточняется, дополнительно он не применён.';
function rackLabel(g){
  return g.axes.length===4?'Сдвоенный X2, 4 рамы':g.axes.length===3?'Два пролёта, 3 рамы':'Один пролёт, 2 рамы';
}
function loadRows(o){
  if(!o?.geometry)return [];
  const g=o.geometry, m=o.loads;
  return [['Стеллаж',m.total,o.rackKg],
    [g.axes.length===3?'Средняя рама':'Максимум на раму',m.frame,g.frameKg],
    ['Н-профиль '+g.profile,m.row,g.profileKg[0]],
    ['С-профиль '+g.profile,m.row,g.profileKg[1]]];
}
function loadPanel(o){
  const g=o.geometry;
  if(!g)return '';
  const meters=loadRows(o).map(([label,used,limit])=>{
    const percent=used/limit*100;
    return '<div><span>'+label+'</span><b>'+fmt(used,2)+' / '+fmt(limit)+' кг</b>'+
      '<meter aria-label="'+label+'" min="0" max="'+limit+'" value="'+used+'"></meter>'+
      '<small>'+fmt(percent,1)+' %</small></div>';
  }).join('');
  return '<div class="panel rackLoads"><h3>Проверка нагрузок</h3>'+
    '<p>Максимум для одного стеллажа. На ярусе до '+fmt(o.loads.tier,2)+' кг'+
    (g.centers.length>1?', из них до '+fmt(o.loads.bayTier,2)+' кг в одном пролёте':'')+'.</p>'+
    '<div class="loadMeters">'+meters+'</div><p class="sub">'+rackBasis+' '+profileBasis+' '+rackReview+'</p>'+
    (g.braceReview?'<p class="braceAlert">'+braceWarning+'</p>':'')+'</div>';
}
// Browse the supplier's complete range without accidentally selecting an
// incompatible rack. Suitability and all constraints come from placements().
function showRackCatalog(el){
  const models=data.rackReview;
  if(!models?.length)return;
  const panel=document.createElement('details');
  panel.className='rackReview';
  panel.innerHTML='<summary>Все стеллажи серии 1974 ('+models.length+')'+glyph('down')+'</summary>'+
    '<div class="rackCompare"><div class="rackFigure"></div><div><label>Конструкция без АКБ<select aria-label="Стеллаж для сравнения"></select></label>'+
    '<div class="rackFacts" aria-live="polite"></div><button class="primary">Показать с АКБ</button></div></div>';
  el.append(panel);
  const select=panel.querySelector('select'), show=panel.querySelector('button');
  for(const [i,r] of models.entries()){
    select.add(new Option(r.id+(r.reason?' — не подходит':''),i,false,r.id===item()?.id));
  }
  function display(){
    const r=models[select.selectedIndex],g=r.geometry;
    const available=data.options.rack.findIndex(o=>o.id===r.id);
    const empty={...r,type:'rack',blocks:[[]],layers:[[]],settings:{pitch:g.pitch}};
    panel.querySelector('.rackFigure').innerHTML=diagram({battery:{size:[0,0,0]}},empty,0,'iso',0)
      .replaceAll('id="','id="frame-').replaceAll('url(#','url(#frame-');
    const status=r.reason||'Доступен для текущей раскладки.';
    panel.querySelector('.rackFacts').innerHTML='<p><b>'+rackLabel(g)+'</b> · '+size(r.dimensions)+'</p>'+
      '<p>Масса '+fmt(r.weight,2)+' кг. Рабочая нагрузка на стеллаж до '+fmt(r.rackKg)+' кг, на раму до '+fmt(g.frameKg)+' кг.</p>'+
      '<p>В пролёте на ярусе два Н-профиля по '+g.profileKg[0]+' кг и три С-профиля по '+g.profileKg[1]+' кг. Длина '+g.profile+' мм.</p>'+
      '<p class="'+(r.reason?'braceAlert':'')+'">'+esc(status)+
      (r.capacity!=null?' Мест по расчёту до проверки высоты помещения — '+r.capacity+'.':'')+
      (r.constraint?' По размерам и матрице до '+r.spatial+' АКБ. Ограничение — '+esc(r.constraint)+'.':'')+'</p>'+
      (g.braceReview?'<small>'+braceWarning+'</small>':'');
    show.hidden=available<0||r.id===item()?.id;
    show.onclick=()=>{
      type='rack';housing=available;unit=tier=0;lengths=[];view='iso';setHousing();
      $('viewer').scrollIntoView({block:'center',behavior:'smooth'});
    };
  }
  select.onchange=display;
  panel.ontoggle=()=>{if(panel.open)display()};
}
function layoutPanel(){
  const o=item(),b=data.battery;
  if(!o)return '<div class="panel">'+esc(data.missing[type])+'</div>';
  const list=[];
  for(let index=0;index<o.count;index++){
    const slices=o.blocks[index%o.blocks.length];
    const layout=o.geometry?rackSummary(o,index%o.blocks.length):(o.offset?'0 + ':'')+slices.join(' + ');
    list.push(['№ '+(index+1),Math.floor(index/o.blocks.length)+1,layout,sum(slices),
      fmt(Math.max(...slices)*b.maxKg,2)+' кг',fmt(sum(slices)*b.maxKg,2)+' кг']);
  }
  const note=o.shelf?'Полка '+size(o.shelf)+', до '+o.shelfKg+' кг на ярус. Нижний до '+o.firstLevel+' АКБ, остальные до '+o.perLevel+'. Общая грузоподъёмность шкафа не проверена.':
    rackLabel(o.geometry)+'. Расчётный просвет '+o.geometry.clear+' мм, глубина внутри рамы '+o.geometry.depth+
    ' мм. Первый ярус '+o.geometry.base+' мм, шаг '+o.geometry.pitch+' мм. Масса стеллажа '+fmt(o.weight,2)+' кг.';
  return `<div class="panel"><h3>${esc(nameOf(o))} · ${size(o.dimensions)}</h3>
    <p>${esc(routeName(o))}. На схеме корпуса нумеруются по порядку, АКБ — внутри каждой линейки.</p><p>Площадь под АКБ без узла защиты ${fmt(o.area,3)} м². Высота с запасом ${fmt(o.height)} мм. До ${o.rows} рядов по ${o.cols} АКБ на ярус. Поворот ${o.rotated?'90°':'0°'}.</p>
    <p class="sub">${note} Масса АКБ в таблице учитывает верхний допуск.</p>`+
    table(['Корпус','Линейка',o.geometry?'Распределение АКБ':'По ярусам снизу вверх','Всего АКБ','Макс. на ярусе','Масса АКБ'],list)+'</div>'+loadPanel(o);
}
function circuitPanel(){
  const p=data.inputs,a=data.selected,o=item(),b=data.battery;
  return `<div class="panel"><h3>Защита постоянного тока</h3>
    <p>${esc(topologyText())} · ${a.strings} лин. · ${placeText()}. По одному ПВР на линейку, всего ${amount(a.strings)}</p>
    <p class="sub">Мощность DC ${fmt(data.powerDC,2)} кВт · Конечное напряжение ${fmt(data.voltageEnd,2)} В · Общий ток ${fmt(data.branch.current==null?null:data.branch.current*a.strings,2)} А</p>
    <p>${p.voltage?'Максимум системы '+fmt(p.voltage)+' В.':'Напряжение при заряде не задано.'} ${p.fault?'Заданный максимум КЗ '+fmt(p.fault,2)+' кА.':'Ток КЗ не задан.'}</p>
    <div class="switchGrid">${switchPanel(data.branch,'Линейка')}${data.main?switchPanel(data.main,'Общая шина'):''}</div>
    ${ups?'<h3>'+esc(upsText(ups))+'</h3>'+table(['Полюс','Отрез','Сечение','ПВР','ИБП','Количество'],ups.cuts.map(c=>[c.pole,meters(c.value),upsSection(c),upsEnd(ups),c.tip,amount(ups.count)]))+'<p class="sub">'+esc(upsNote(ups))+'</p>':''}
    <p class="sub">Проверка по полному напряжению линейки, в том числе при наличии N. Применимость полюсов, работа на постоянном токе, селективность и время срабатывания требуют проверки. Размыкание предусмотрено после снятия нагрузки.</p>
    ${switchCatalog()}</div>
    <div class="panel"><h3>Межбатарейные перемычки · ${amount(data.links)}</h3>
    <p>${a.strings} × (${p.series} − 1) = ${data.links}. Выводы к шине отдельно, ${amount(data.leads)} ${b?'Клемма АКБ — '+esc(b.terminal)+'.':''}</p>
    ${data.links?`<p class="sub">${esc(section())}. ${o?.tree?'Длины зафиксированы по чертежу. Для настройки трассы выберите «По рядам» или «По глубине».':'Для каждого соединения длина рассчитана отдельно. При одинаковой длине перемычек одного типа введите замер в мм. Очистите поле, чтобы вернуть расчёт.'}</p>
    <div class="lengths">${o&&!o.tree?o.links.map((n,i)=>n?`<label>${linkNames[i]} · ${n} шт.<span class="field"><input type="number" step="1" min="1" max="100000" data-length="${i}" value="${lengths[i]||''}" placeholder="Авто">мм</span></label>`:'').join(''):''}
    ${data.lugs.length?`<label>ТМЛ ДКС на оба конца<select id="lug"><option value="">Не выбран</option>${data.lugs.map(x=>`<option value="${x.article}" ${lug===x.article?'selected':''}>${x.article} / M${x.bolt}</option>`).join('')}</select></label>`:''}</div><p id="totalLength"></p>
    ${o?`<p class="sub">${esc(settingText())}</p><p class="sub">Данные для одной линейки. Нажмите номер перемычки, чтобы найти её на схеме.</p>
    <div id="linkList"></div>`:''}`:''}
    ${type==='cabinet'&&o?.bw?`<p class="sub">${bwCode()?'Справочный код комплекта на один шкаф '+bwCode()+'.':'Для кода BW нужен номинал ИБП, целая ёмкость в А·ч и одна целая линейка из 2–64 АКБ в шкафу.'}</p>`:''}</div>`;
}
function sourceNote(s=settings) {
  const pins=data.battery?.pins;
  if(pins?.basis==='manual')return 'Координаты клемм заданы для своей АКБ.';
  if(s?.manual)return 'Координаты заданы вручную. Проверьте полярность.';
  if(!pins)return 'Нет привязки клемм. Введите координаты вручную.';
  return (pins.basis==='drawing'?'Оценка по размерам на чертеже.':'Координаты оценены по масштабу чертежа.')+
    (pins.polarityAssumed?' Полярность условная.':' Сверьте полярность.')+
    (pins.conflict?' Габариты в базе и на чертеже различаются.':'');
}
function linkNumbers(numbers){
  const spans=[];
  for(let i=0;i<numbers.length;i++){
    const start=numbers[i];
    while(numbers[i+1]===numbers[i]+1)i++;
    spans.push(start===numbers[i]?String(start):start+'–'+numbers[i]);
  }
  return spans.join(', ');
}
const mm=n=>n==null?'—':fmt(n,2)+' мм';
function leadText(o){
  const {minus,neutral,plus}=o.reference.leads_mm;
  return 'L+ '+mm(plus)+' · N '+mm(neutral)+' · L− '+mm(minus)+' · всего '+meters(minus+neutral+plus);
}
const leadSide=r=>r.via?(r.via==='left'?'левая':'правая')+' передняя стойка':'по проекту';
const leadLength=r=>r.length==null?'уточнить':(r.drawing?'':'≈ ')+mm(r.length);
const leadOrigin=r=>'АКБ '+r.from.num+(r.pole?' (+)':' (−)')+(r.id==='N'?' · клемму подтвердить':'');
function leadBasis(o){
  if(o.tree)return 'Длины выводов по чертежу. Путь до центра ПВР для сверки';
  return 'Оценка до центра ПВР · '+(o.settings.leadAllowance==null?'без заданного запаса':'запас на вывод '+mm(o.settings.leadAllowance))+
    ' · шаг '+mm(o.settings.step)+(o.blocks.length>1?' · ПВР условно в первом шкафу':'');
}
const meters=n=>fmt(n/1000,3)+' м';
const viaNames={drawing:'По чертежу',direct:'Над АКБ',front:'Спереди',back:'Сзади',near:'Ближайшая сторона',missing:'Зазор не задан'};
function summaryText(st){
  if(st.unknown)return st.total?meters(st.total)+' без '+st.unknown+' шт.':'Уточните трассу';
  return meters(st.total);
}
function settingText(){
  const o=item(),s=settings;
  if(!o||!s)return '';
  if(o.tree)return 'Длины с чертежа без добавочного запаса. АКБ 1 у L+ на нижнем ярусе, АКБ 40 у L− на верхнем. Сверьте клеммы HRL 12-100M, полярность и точку N.';
  const xy=p=>p.map(x=>fmt(x,2)).join(' / ');
  return ['Клеммы X / Y, мм. Минус '+xy(s.minus)+', плюс '+xy(s.plus),
    'подъём '+mm(s.rise),'запас '+mm(s.allowance),'шаг округления '+mm(s.step),
    o.edges.some(e=>e.unified&&lengths[e.kind]==null)?'отрезы 170 мм увеличены до 180 мм':'',
    'шаг ярусов '+mm(s.pitch),'обход · '+viaNames[s.side].toLowerCase(),
    s.flip?(o.type==='rack'?'единая схема поворота на всех ярусах':'поворот 180° разрешён'):'без автоповорота',
    o.blocks.length>1?'зазор корпусов '+(s.between==null?'не задан':mm(s.between)):''].filter(Boolean).join(' · ');
}
function lengthNote(){
  if(!item()||!data.links)return '';
  const summary=summarize(item(),lengths);
  if(item().tree)return settingText();
  return [item().edges.some(e=>e.unified&&lengths[e.kind]==null)?'Для сборки отрезы 170 мм увеличены до 180 мм.':'',
    !settings.flip?'Поворот запрещён. Дуги условные, прямой участок рассчитан без обхода клемм.':'',sourceNote(),summary.unknown&&settings.between===null&&item().blocks.length>1?'Укажите зазор между корпусами или замер.':'',
    'Длины предварительные, без выводов к шине. Раскрой, радиус изгиба и проходы кабеля требуют проверки.'].filter(Boolean).join(' ');
}
function refreshSummary(){
  const o=item();
  kits.refresh();selection.info();
  $('lengthSummary').hidden=!o||!data.links;
  if(!o||!data.links)return;
  const stats=summarize(o,lengths);
  $('routeTotal').textContent=(o.tree?'По чертежу · ':stats.unknown?'Учтено · ':stats.measured?'С учётом замеров · ':'Оценка комплекта · ')+summaryText(stats);
  $('routeCaution').textContent=lengthNote();
  $('wiring').querySelectorAll('small')[1].textContent=section()+' · '+summaryText(stats);
}
function refreshLength() {
  const o=item();
  refreshSummary();
  if(!$('totalLength')||!o)return;
  const stats=summarize(o,lengths);
  $('totalLength').textContent=(stats.unknown?'Частичная сумма · ':'Сумма длин перемычек · ')+summaryText(stats)+
    (stats.measured?' · по замерам '+amount(stats.measured):'')+' · без выводов к шине.';
  if(!$('linkList'))return;
  $('linkList').innerHTML=table(['№','От АКБ (−) → к АКБ (+)','Тип','Обход','Трасса',o.tree?'По чертежу':'С запасом','Принято','Основание'],o.edges.map((e,i)=>[
    i+1,e.from.num+' → '+e.to.num+(o.tap===e.from.num?' · N':''),linkNames[e.kind],viaNames[e.via]||'—',mm(e.raw),mm(e.estimate),mm(lengths[e.kind]??e.estimate),o.tree?'Чертёж БК800':lengths[e.kind]?'Замер':e.estimate?'Оценка':'Уточнить'
  ]));
  $('linkList').querySelectorAll('tbody tr').forEach((row,i)=>{
    const btn=document.createElement('button');btn.textContent=i+1;
    btn.setAttribute('aria-label','Показать перемычку '+(i+1));
    btn.onclick=()=>{focusEdge(i);$('viewer').scrollIntoView({block:'center',behavior:'smooth'})};
    const show=document.createElement('button');
    show.textContent='3D';show.className='journal3D';
    show.setAttribute('aria-label','Трасса перемычки '+(i+1)+' в 3D');
    show.onclick=()=>openCables(String(i+1));
    row.cells[0].replaceChildren(btn,show);
  });
}
function editGeometry(s){
  const [l,w]=data.battery.size;
  $('pinModel').textContent=data.selected.id+' · '+fmt(l)+' × '+fmt(w);
  for(const [id,value] of Object.entries({mx:s.minus[0],my:s.minus[1],px:s.plus[0],py:s.plus[1],
      rise:s.rise,allowance:s.allowance,leadAllowance:s.leadAllowance,neutral:s.neutral,roundStep:s.step,pitch:s.pitch,between:s.between,via:s.side})){
    $(id).value=value??'';
  }
  $('pitch').readOnly=!!item().geometry;
  $('allowFlip').checked=s.flip;$('allowFlip').disabled=!!data.battery.ft;
  $('betweenField').hidden=item().blocks.length<2;
  $('leadField').hidden=!mountFor(item());
  $('neutralField').hidden=!mountFor(item())||!item().tap;
  $('wireHint').textContent=(item().geometry?'Шаг ярусов зафиксирован по чертежу. ':item().mount?.side?'Шаг А16 по КД 280 мм. ':item().type==='cabinet'?'Для шкафа за шаг ярусов принята рабочая высота полки. Уточните шаг по чертежу. ':'')+
    (item().mount?'Выводы считаются до центра ПВР по передним стойкам. Запас задаётся отдельно. ':'')+
    (item().blocks.length>1?'Корпуса стоят в один ряд слева направо. При неизвестном зазоре межкорпусные перемычки требуют замера. ':'')+
    'Запас добавляется к каждой трассе до округления вверх. После применения ручные длины сбросятся.';
  previewPins();
}
function readGeometry(){
  const num=id=>$(id).value===''?null:$(id).valueAsNumber;
  const minus=[num('mx'),num('my')],plus=[num('px'),num('py')];
  const pins=data.battery.pins;
  const manual=!pins||[0,1].some(i=>minus[i]!==pins.minus[i]||plus[i]!==pins.plus[i]);
  return {minus,plus,manual,rise:num('rise'),allowance:num('allowance'),leadAllowance:num('leadAllowance'),neutral:$('neutral').value,step:num('roundStep'),
    pitch:num('pitch'),side:$('via').value,between:num('between'),flip:$('allowFlip').checked};
}
function previewPins(){
  const s=readGeometry();
  $('pinSource').textContent=sourceNote(s);
  $('wireError').textContent='';$('saveWire').disabled=false;
  try {validateRoute(data.battery,item(),s)}
  catch(e){$('wireError').textContent=e.message;$('saveWire').disabled=true}
  const [l,w]=data.battery.size;
  const scale=Math.min(226/l,104/w),dx=scale*l,dy=scale*w;
  const tag=(x,y,text,color)=>'<circle cx="'+x+'" cy="'+y+'" r="9" fill="'+color+'"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" fill="white" font-size="13" font-weight="700">'+text+'</text>';
  const labels=[s.minus,s.plus].map(([x,y],i)=>x!==null&&y!==null&&x>=0&&y>=0&&x<=l&&y<=w?
    tag(x*scale,dy-y*scale,i?'+':'−',i?'#b82f26':'#252d36'):'').join('');
  $('pinMap').innerHTML='<svg viewBox="-30 -17 292 160" aria-label="Клеммы на крышке АКБ" role="img"><rect width="'+dx+'" height="'+dy+'" rx="6" fill="#ffea82" stroke="#bf9d00"/>'+
    '<path d="M-15 0V'+(dy+15)+'H'+dx+'" fill="none" stroke="#65707d"/><text x="-25" y="0">Y</text><text x="'+(dx+5)+'" y="'+(dy+20)+'">X</text><text x="'+(dx/2)+'" y="'+(dy+32)+'" text-anchor="middle">Передний край</text>'+labels+'</svg>';
}
$('editRoute').onclick=()=>{editGeometry(settings);$('wiringMethod').showModal()};
$('cancelWire').onclick=()=>$('wiringMethod').close();
$('resetWire').onclick=()=>editGeometry(settingsFor(data.battery,item()));
$('swapPins').onclick=()=>{
  for(const axis of ['x','y']){
    const a=$('m'+axis),b=$('p'+axis);
    [a.value,b.value]=[b.value,a.value];
  }
  previewPins();
};
$('wiringMethod').oninput=previewPins;
$('saveWire').onclick=()=>{
  previewPins();
  if($('saveWire').disabled)return;
  settings=readGeometry();
  lengths=[];
  $('wiringMethod').close();
  view='links';
  updatePlan(false);
};
const notes=()=>checkNotes().join(' ');
function checkNotes(){
  return ['Предварительный расчёт.',...data.sizing.warnings,
    data.battery?.custom?'Сторонняя АКБ. Автономия и допустимый ток не проверены.':'',
    !item()?data.missing[type]:'Схема условная. Проверьте опоры, зазоры, нагрузку и расположение клемм.',
    ...(item()?.geometry?[rackBasis,profileBasis,rackReview,
      item().geometry.braceReview?braceWarning:'',
      item().geometry.axes.length===4?'X2. Расположение стяжек условное. Заказное обозначение и фланцы уточнить у поставщика.':'']:[]),
    lengthNote(),
    'ПВР и вставка · '+pairLabel(data.branch.pair).toLowerCase()+'. '+data.branch.pair.reason,
    ups?upsNote(ups):'',
    data.main?'Общая шина · '+pairLabel(data.main.pair).toLowerCase()+'. '+data.main.pair.reason:'',
    data.inputs.topology==='midpoint'?'Предусмотрен отвод от узла между половинами. Сверьте схему N с ИБП и возможность подключения отвода к клемме.':'',
    'До заказа проверьте токи АКБ, защиту, полюса, нагрев, клеммы и трассы.'].filter(Boolean);
}
function details() {
  const canRoute=Boolean(item());
  if(tab==='routing'&&!canRoute)tab='';
  $('tabs').querySelector('[data-tab="routing"]').hidden=!canRoute;
  $('routing').hidden=tab!=='routing';
  $('content').dataset.tab=tab;
  buttons('tabs','tab',tab,k=>{
    tab=tab===k?'':k;
    if(tab==='routing'){view='links';draw()}
    details();
  });
  for(const button of $('tabs').querySelectorAll('button')){
    button.setAttribute('aria-expanded',String(button.dataset.tab===tab));
    button.setAttribute('aria-controls',button.dataset.tab==='routing'?'routing':'content');
  }
  const el=$('content');
  el.hidden=!tab||tab==='routing';
  if(el.hidden)el.replaceChildren();
  if(tab==='bom')el.innerHTML=table(headers,bom())+partsTable();
  if(tab==='layout'){el.innerHTML=layoutPanel();showRackCatalog(el)}
  if(tab==='circuit'){
    el.innerHTML=circuitPanel();
    el.querySelectorAll('[data-length]').forEach(input=>input.oninput=()=>{
      lengths[Number(input.dataset.length)]=input.validity.valid&&input.value!==''?input.valueAsNumber:null;
      input.setAttribute('aria-invalid',String(!input.validity.valid));refreshLength();draw();
    });
    if($('lug'))$('lug').onchange=e=>{lug=e.target.value;kits.refresh()};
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
function exportRows(){
  const o=item(),p=data.inputs,tap=data.connections[p.topology].tap;
  const leads=[],jumpers=[],layout=[];
  for(let n=1;n<=data.selected.strings;n++){
    const offset=o?(n-1)*o.blocks.length:0;
    if(mountFor(o)){
      for(const r of o.outputs){
        const origin=address({...r.from,unit:r.from.unit+offset});
        leads.push([n,r.id,leadOrigin(r)+', '+origin,r.length,r.raw,r.allowance,leadSide(r),
          (r.length==null?'Уточнить длину. ':'')+leadBasis(o).replaceAll(' · ',', ')]);
      }
    }else{
      const project=(id,connection)=>leads.push([n,id,connection,null,null,null,o?.type==='rack'?placeText():'По проекту','Уточнить расположение защиты и трассу']);
      project('L+','АКБ 1 (+)');
      if(tap)project('N','Узел АКБ '+tap+' (−) / '+(tap+1)+' (+)');
      project('L−','АКБ '+p.series+' (−)');
    }
    if(!o)continue;
    for(const c of o.cells){
      const pins=[];
      if(c.bay!=null)pins.push('Пролёт '+(c.bay+1));
      if(c.num===1)pins.push('L+');
      if(c.num===p.series)pins.push('L−');
      if(tap&&(c.num===tap||c.num===tap+1))pins.push('Узел N, клемму подтвердить');
      layout.push([n,c.num,c.unit+offset+1,c.tier+1+(c.offset||0),c.row+1,c.col+1,c.angle,pins.join(', ')]);
    }
    for(const [i,e] of o.edges.entries()){
      const manual=lengths[e.kind]!=null;
      jumpers.push([n,i+1,e.from.num,e.to.num,linkNames[e.kind]+(tap===e.from.num?', узел N, отвод отдельно':''),
        lengths[e.kind]??e.estimate,e.raw,e.estimate,manual?'Замер':o.tree?'Чертёж БК800':e.estimate==null?'Уточнить':'Оценка',viaNames[e.via]||'']);
    }
  }
  return {data,loads:loadRows(o),rack:o?.geometry?o:null,items:bom(),checks:checkNotes(),leads,ups,jumpers,layout,parts:o?.parts?partRows(o):[],tree:!!o?.tree};
}
async function exportExcel(){
  if(!upsReady())return;
  const btn=$('export');
  if(btn.disabled||btn.hasAttribute('aria-busy')||$('system').hidden)return;
  btn.setAttribute('aria-busy','true');
  try{
    const snapshot=exportRows();
    const filename='YELLOW-RU-'+data.selected.id.replaceAll(' ','-')+'-'+data.selected.strings+'x'+data.inputs.series+(ups?'-UPS':'');
    const {downloadBook,specification}=await import('./excel.js');
    await downloadBook(filename,specification(snapshot));
  }catch(e){console.error(e);window.alert('Не удалось создать файл Excel. Повторите выгрузку.')}
  finally{btn.removeAttribute('aria-busy')}
}
let kdRun=0;
const kdDialog=$('kdDialog');
function clearKD(){
  $('kdFiles').hidden=$('kdNumbers').hidden=true;
  $('kdReview').textContent='';
  for(const a of [$('kdZip'),$('kdPdf')]){
    if(a.hasAttribute('href'))URL.revokeObjectURL(a.href);
    a.removeAttribute('href');
  }
}
async function buildKD(){
  const seq=++kdRun;
  clearKD();
  $('kdStatus').textContent='Готовим PDF, DWG и DXF…';
  $('kdLug').disabled=true;
  const choice=$('kdLug').value;
  try{
    const snapshot={plan:item(),data,ups,lengths:lengths.slice(),lug:choice,day:new Date().toLocaleDateString('ru-RU')};
    const {makeKD}=await import('./kd.js');
    if(seq!==kdRun||!kdDialog.open)return;
    const {doc,name,pages,zip,book}=await makeKD(snapshot);
    if(seq!==kdRun||!kdDialog.open)return;
    const list=$('kdNumbers');
    list.replaceChildren();
    for(const [label,value] of [['Перемычки',doc.qty+' шт.'],['Исполнения',doc.items.length],
        [doc.unknown?'Учтено':'Длина перемычек',meters(doc.total)],['Листы А3 и А4',pages]]){
      const el=document.createElement('div'),b=document.createElement('b');
      b.textContent=value;el.append(label,b);list.append(el);
    }
    list.hidden=false;
    $('kdStatus').textContent='Сводная ведомость и схема соединений. На каждое исполнение — сборочный чертёж А3 и спецификация А4. В ZIP также есть редактируемые DWG и DXF.';
    const review=['Проект для согласования. Длины относятся к отрезу провода. Диапазоны допусков приведены на листах СБ. До изготовления выберите конкретные допуски.'];
    if(doc.rackMount)review.push('ПВР · '+doc.rackMount.toLowerCase()+' (условно).');
    if(doc.groups.some(g=>g.value===400))review.push('Для 400 мм уточните группу допуска.');
    if(!doc.tip)review.push('Наконечники требуют уточнения.');
    if(!data.section)review.push('Не определено сечение провода.');
    if(doc.unknown)review.push('Без длины осталось '+doc.unknown+' шт. Они исключены из суммы.');
    if(doc.short)review.push('Замеры короче трассы у '+doc.short+' шт. Проверьте длины.');
    review.push(doc.leadQty?'В комплекте отдельно учтены выводы к ПВР, '+doc.leadQty+' шт. ('+meters(doc.leadTotal)+'). Сечение и оконцевание выводов согласовать.':'Выводы без размеров в состав не включены.');
    if(doc.ups)review.push(upsText(doc.ups)+'. '+doc.ups.groups.map(g=>g.poles.join(', ')+' — '+g.tip+' · '+upsSection(g)).join('. ')+'. '+doc.ups.sectionNote);
    $('kdReview').textContent=review.join(' ');
    for(const [id,blob,ext] of [['kdZip',zip,'zip'],['kdPdf',book,'pdf']]){
      $(id).href=URL.createObjectURL(blob);
      $(id).download=name+'.'+ext;
    }
    $('kdFiles').hidden=false;
  }catch(error){
    if(seq===kdRun){
      console.error(error);
      $('kdStatus').textContent='Не удалось сформировать КД. '+(error instanceof TypeError?'Проверьте соединение и откройте окно повторно.':error.message);
    }
  }finally{if(seq===kdRun)$('kdLug').disabled=false}
}
$('makeKD').onclick=()=>{
  if(!upsReady())return;
  if($('system').hidden||!item()?.edges.length||$('export').disabled)return;
  const invalid=document.querySelector('[data-length]:invalid');
  if(invalid){invalid.reportValidity();return}
  $('kdContext').textContent=[item().id,data.selected.id,data.selected.strings+' × '+data.inputs.series+' АКБ',
    item().tree?'Ёлочка':item().vertical?'По глубине':'По рядам'].join(' · ');
  $('kdLugField').hidden=!data.lugs.length;
  $('kdLug').replaceChildren(new Option('Уточнить при согласовании',''),
    ...data.lugs.map(v=>new Option('ТМЛ ДКС '+v.article+' · М'+v.bolt,v.article)));
  $('kdLug').value=lug;
  kdDialog.showModal();
  buildKD();
};
$('kdLug').onchange=()=>{
  lug=$('kdLug').value;
  if($('lug'))$('lug').value=lug;
  if(tab==='bom')details();
  kits.refresh();
  buildKD();
};
$('kdClose').onclick=()=>kdDialog.close();
kdDialog.onclose=()=>{kdRun++;clearKD()};
const partHead=['Артикул детали','Наименование','На 1 стеллаж','Всего'];
const partRows=o=>o.parts.map(p=>[p.code,p.name+(o.geometry?.braceReview&&p.code.startsWith('САУ.УК-')?' (уточнить, на чертеже 2 комплекта)':''),p.perRack,p.total]);
function partsTable(){
  const o=item();
  if(!o?.parts)return '';
  return '<section class="kit"><h3>Состав стеллажа · '+esc(o.id)+'</h3>'+
    '<small>Уже входит в комплект. Количество рассчитано на '+o.count+' шт. Для строк «комплект» указано число комплектов.</small>'+
    (o.geometry?.braceReview?'<p class="braceAlert">'+braceWarning+'</p>':'')+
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
async function openCables(id=''){
  const o=item();
  if(!o)return;
  $('cableError').hidden=true;
  try{
    const {showRoutes}=await import('./cables.js');
    if(item()!==o||$('system').hidden||$('cables').open)return;
    showRoutes({o,battery:data.battery,model:data.selected.id,section:section(),lengths,cellGap:data.inputs.gap,
      source:sourceNote(o.settings),id,string:Math.floor(unit/o.blocks.length),
      locate:(index,cell,string)=>{
        unit=string*o.blocks.length+cell.unit;
        if(o.edges.length)focusEdge(index,cell);
        else{tier=cell.tier;view='links';draw()}
        $('viewer').scrollIntoView({block:'center'});
      }});
  }catch(error){
    console.error(error);
    $('cableError').hidden=false;
    $('openCables').textContent='Повторить 3D';
  }
}
$('openCables').onclick=()=>openCables(item()?.edges[active]?String(active+1):'');
$('showCables').onclick=()=>openCables();
function updatePlan(reveal=true,fromStart=false) {
  const b=base();
  $('makeKD').disabled=!b||!data.links;
  $('makeKD').title=!b?'Выберите доступную раскладку':!data.links?'Нет межбатарейных перемычек':'Проект КД в PDF, DWG и DXF';
  plan=null;
  if(!b){kits.refresh();selection.info();showGear();$('wiring').querySelectorAll('small')[1].textContent=data.links?section():'Не требуются';draw();details();return}
  const possible=widths(b);
  width=width||possible[0];
  const options=[false,true].map(v=>measure(arrange(b,width,v,mirror,data.selected.strings),data.battery,data.inputs.gap,settings));
  if(b.reference && data.inputs.topology==='midpoint')options.push(treePlan(b,data.battery,data.inputs.gap));
  else tree=false;
  plan=options[tree?2:Number(vertical)];
  if(plan.type==='rack')plan.rackMount=rackSelect.value;
  if(plan.geometry){
    const peak=Math.max(...loadRows(plan).map(([,used,max])=>used/max));
    if(plan.blocks.length===1){
      $('housingInfo').textContent=size(plan.dimensions)+' · до '+plan.capacity+' АКБ';
      $('housingInfo').append(document.createElement('br'),rackSummary(plan,0));
    }
    $('rackLoad').textContent=rackLabel(plan.geometry)+' · расчётная загрузка до '+fmt(100*peak,1)+' %'+
      (plan.geometry.braceReview?' · уточнить укосины':'');
    $('rackLoad').classList.toggle('braceAlert',plan.geometry.braceReview);
  }
  if(sum(plan.links)!==data.links)throw Error('Несовпадение числа перемычек');
  if(fromStart){
    unit=unit-unit%plan.blocks.length+plan.cells[0].unit;
    tier=plan.cells[0].tier;
    active=0;
  }
  if(reveal){view='links';lengths=[];syncEdge();if(window.innerWidth<=720)$('viewer').scrollIntoView({block:'center',behavior:'smooth'})}
  $('widthChoice').replaceChildren(...possible.map(n=>new Option('До '+n+' шт.',n)));
  $('widthChoice').value=String(width);
  $('widthChoice').disabled=tree||possible.length===1;
  $('side').value=!tree&&mirror?'right':'left';
  $('side').disabled=tree;
  $('editRoute').hidden=tree;
  $('drawingInfo').hidden=!tree;
  $('routeHint').hidden=tree;
  $('routeHint').textContent=plan.type==='rack'
    ?'Нумерация от L+ к L−. На каждом ярусе повторяются порядок обхода и ориентация клемм.'
    :'Нумерация от L+ к L−. Для изменения размещения выберите число АКБ в ряду.';
  if(tree){
    const ref=b.reference;
    $('drawingInfo').innerHTML='<b>4 × '+mm(ref.turn_mm)+' · 32 × '+mm(ref.diagonal_mm)+' · 3 × '+mm(ref.level_mm)+'</b>'+
      '<span>Выводы отдельно · '+leadText(plan)+'</span>';
  }
  $('routeOptions').innerHTML=options.map((o,i)=>{
    if(o.tree)return '<button aria-pressed="'+(o===plan)+'" data-order="2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 4Q8 4 10 10M22 4Q16 4 14 10M2 12Q8 12 10 18M22 12Q16 12 14 18"/></svg><span>Ёлочка<b class="estimate">'+summaryText(summarize(o))+'</b><small>БК800 · по чертежу</small></span></button>';
    const shape=i?'M5 23V5a3 3 0 0 1 6 0v15a3 3 0 0 0 6 0V2':'M2 5h17a3 3 0 0 1 0 6H5a3 3 0 0 0 0 6h17';
    return '<button aria-pressed="'+(o===plan)+'" data-order="'+i+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.1"><path d="'+shape+'"/></svg><span>'+
      (i?'По глубине':'По рядам')+(data.links?'<b class="estimate" title="Расчёт без ручных замеров">≈ '+summaryText(summarize(o))+'</b>':'')+'<small>В ряду '+o.links[0]+' · между рядами '+o.links[1]+'</small></span></button>';
  }).join('');
  $('routeOptions').querySelectorAll('button').forEach(button=>button.onclick=()=>{
    const order=Number(button.dataset.order);
    if(options[order]===plan){view='links';draw();return}
    tree=order===2;vertical=order===1;
    updatePlan(true,true);
  });
  $('routeStats').innerHTML=plan.links.map((n,i)=>n?'<span class="k'+i+'">'+linkNames[i]+' <b>'+n+'</b></span>':'').join('')||'Без перемычек';
  showGear();refreshSummary();draw();details();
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
$('doors').onclick=()=>{doorsOpen=!doorsOpen;draw()};
$('canvas').onclick=e=>{
  if(e.target.closest('[data-door]'))return $('doors').click();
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
  selection.invalidate();
  if(checkTopology() && e.target.name==='topology' && data?.selected && !$('system').hidden){
    const mode=v('topology');
    data.inputs.topology=mode;
    data.leads=data.connections[mode].leads;
    $('printInput').textContent=inputText();
    if(tree)lengths=[];
    updatePlan(false);if(item()){syncEdge();draw()}
    return;
  }
  if(e.target.name==='series')field('voltage').value='';
  run++;unitChange();
  busy('Параметры изменились','Нажмите «Рассчитать», чтобы обновить комплектацию.');
};
form.onsubmit=e=>{e.preventDefault();calculate()};
form.addEventListener('invalid',e=>{
  const group=e.target.closest('details');
  if(group)group.open=true;
},true);
let applyingQuick=false;
form.onreset=()=>!applyingQuick&&setTimeout(()=>{
  resetUps();
  rackSelect.value='box';
  selection.reset();
  $('wireSettings').open=$('checks').open=false;
  if(location.search.includes('example='))history.replaceState(null,'',location.pathname);
  checkTopology();settings=null;pinModel=null;$('more').open=false;type='rack';view='iso';doorsOpen=true;unitChange();calculate();
},0);
$('battery').onchange=e=>calculate(data.candidates[Number(e.target.value)].key);
$('rackLoad').onclick=()=>{
  tab='layout';details();$('detail').scrollIntoView({behavior:'smooth',block:'start'});
};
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
$('print').onclick=()=>{if(upsReady())window.print()};
let restore;
window.onbeforeprint=()=>{
  if($('engineer').hidden||!data||$('system').hidden)return;
  restore={tab,unit,view,checks:$('checks').open};$('checks').open=true;
  tab='bom';if(!['links','pvr'].includes(view))view='iso';draw();details();
};
window.onafterprint=()=>{if(restore){({tab,unit,view}=restore);$('checks').open=restore.checks;restore=null;draw();details()}};
$('export').onclick=exportExcel;
function validateForm(){
  checkTopology();
  for(const group of form.querySelectorAll('details'))if(group.querySelector(':invalid'))group.open=true;
  return form.reportValidity();
}
const selection=createSelection({
  state:()=>({data,plan,lengths,ups,rackMount:rackSelect.value}),params,check:validateForm,
  calculate:choice=>{
    field('series').value=choice.series;
    field('strings').value=choice.strings;
    settings=null;pinModel=null;
    if(checkTopology())calculate(null,'',choice);
  },
  apply:cabinet=>{
    settings=null;pinModel=null;view='links';if(cabinet)type='cabinet';
    if(validateForm())calculate();else busy('Проверьте параметры','Уточните параметры ИБП.');
  },
  refresh:()=>{if(data?.selected&&!$('system').hidden&&tab==='bom')details()}
});
const kits=createKitCatalog(()=>{
  if($('system').hidden||!data?.selected||!plan?.edges.length)return null;
  return {plan,overrides:lengths,section:data.section,bolt:data.lugs.find(x=>x.article===lug)?.bolt,
    wire:data.wire.split(' ')[0],box:plan.id,model:data.selected.id,series:data.inputs.series,
    strings:data.selected.strings,topology:topologyText()};
},selection.session);
function start(){
  const example=new URLSearchParams(location.search).get('example');
  if(example==='x2'||example==='4-18'){
    field('strings').value=1;
    return calculate('HRL 12-100M/1','',{quick:true,rackDemo:true,kind:'rack',box:'1974-5E-PGL '+(example==='x2'?'4-11-X2':'4-18'),levels:5});
  }
  if(Object.hasOwn(cabinetExamples,example)){
    const demo=cabinetExamples[example], wide=example==='bk1500';
    field('load').value=demo.load;
    field('series').value=demo.series;
    field('strings').value=wide?2:1;
    field('topology').value=['bk800','a16'].includes(example)?'midpoint':'two';
    field('voltage').value=example==='bk800'?600:example==='a16'?240:'';
    field('basePercent').value=100;
    checkTopology();
    return calculate(wide?'HRL 12-120M/2':example==='a16'?'HRL 12-90M/1':'HRL 12-100M/1',example);
  }
  return calculate();
}
unitChange();
createQuick({startEngineer:start,transfer({p,choice}){
  resetUps();
  rackSelect.value='box';
  applyingQuick=true;
  try{form.reset()}finally{applyingQuick=false}
  selection.reset();
  for(const [name,value] of Object.entries(p)){
    const el=field(name);
    if(!el)continue;
    if(el.type==='checkbox')el.checked=value;
    else el.value=value;
  }
  if(choice)field('strings').value=choice.a.strings;
  checkTopology();unitChange();
  settings=pinModel=null;view='iso';tab='';doorsOpen=true;type='rack';
  $('wireSettings').open=$('checks').open=$('more').open=false;
  busy('Уточняем комплектацию…');
  if(location.search.includes('example='))history.replaceState(null,'',location.pathname);
  calculate(choice?.a.key,'',choice?{quick:true,kind:choice.box.type,box:choice.box.id,levels:choice.box.levels}:null);
}});
