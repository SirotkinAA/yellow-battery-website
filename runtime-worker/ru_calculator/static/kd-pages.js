// All dimensions in this scene are millimetres. TEXT insertion is its baseline.
// Only one string is drawn. All identical strings enter the issue quantities.
import {kinds} from './plan.js';
import {cutKind} from './routes.js';
import {rackMounts} from './diagram.js';

const pad=n=>String(n).padStart(2,'0');
const fmt=n=>n==null?'уточнить':String(Math.round(n*1000)/1000).replace('.',',');
const mm=n=>n==null?'уточнить':fmt(n)+' мм';
const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const via={near:'ближайшая сторона',front:'спереди',back:'сзади',direct:'над АКБ',drawing:'чертёж',missing:'уточнить'};
const addr=c=>[c.unit+1,c.bay==null?'-':c.bay+1,c.tier+1+(c.offset||0),c.row+1,c.col+1].join('/');
const angle=c=>c.angle==null?'?':c.angle+'°';

// Proposed magnitudes of symmetric tolerances, not acceptance limits.
// The two source intervals include 400 mm. Keep both pending clarification.
export function tolerances(length,section){
  const bands=[];
  if(Number.isFinite(length)){
    if(length>=150&&length<=400)bands.push([3,5]);
    if(length>=400&&length<=1000)bands.push([5,10]);
    if(length>1000)bands.push([10,15]);
  }
  const degrees=section>0&&section<=35?[5,10]:section>=50&&section<=120?[2,3]:null;
  return {length:bands,angle:degrees};
}
const band=r=>r?'±'+r.join('...'):'уточнить';
const lengthBand=g=>g.ranges?.length.length?g.ranges.length.map(band).join(' или ')+' мм':'уточнить';
const angleBand=g=>g.ranges?.angle?band(g.ranges.angle)+'°':'уточнить';

export function kdModel({plan:o,data,lengths,lug,day,ups=null}){
  if(!o?.edges?.length)throw Error('Для КД нужна раскладка хотя бы с одной межбатарейной перемычкой.');
  const strings=data.selected.strings,series=data.inputs.series;
  if(o.cells.length!==series||o.edges.length!==series-1||o.count!==o.blocks.length*strings)
    throw Error('Раскладка изменилась. Выполните расчёт повторно.');
  const groups=[],links=[],s=o.settings;
  let total=0,unknown=0,short=0;
  for(const [i,e] of o.edges.entries()){
    if(e.from.num!==i+1||e.to.num!==i+2)throw Error('Нарушена нумерация АКБ.');
    const manual=lengths[e.kind]!=null;
    const value=manual?lengths[e.kind]:e.estimate??null;
    if(value!=null&&(!Number.isFinite(value)||value<=0))throw Error('Проверьте длину перемычки № '+(i+1));
    const under=manual&&e.raw!=null&&value<e.raw;
    const source=manual?(under?'Замер !':'Замер'):o.tree?'Чертёж':value==null?'Уточнить':'Оценка';
    if(value===null)unknown+=strings;
    else total+=value*strings;
    if(under)short+=strings;
    const kind=cutKind(o,e.kind,value,manual);
    let group=groups.find(g=>g.kind===kind&&g.value===value&&g.source===source);
    if(!group){
      group={code:'П'+pad(groups.length+1),kind,value,source,qty:0,numbers:[]};
      groups.push(group);
    }
    group.qty+=strings;
    group.numbers.push(i+1);
    links.push({num:i+1,from:e.from,to:e.to,kind:e.kind,code:group.code,source,value,
      trace:e.raw??null,estimate:e.estimate??null,via:via[e.via]||'-',node:o.tap===i+1});
  }
  const tip=data.lugs.find(v=>v.article===lug);
  const title=tip?'ТМЛ ДКС '+tip.article+' / М'+tip.bolt:'Уточнить тип и крепёж';
  const lead=(id)=>o.outputs?.find(r=>r.id===id);
  const leads=['L+',...(o.tap?['N']:[]),'L−'].map(id=>{
    const v=lead(id);
    return id+' '+(v?.length==null?'уточнить':mm(v.length)+(v.drawing?' (чертёж)':' (оценка)'));
  });
  const neutral=lead('N');
  const tap=neutral?.from?' / отвод от АКБ '+neutral.from.num+(neutral.pole?' (+)':' (-)'):'';
  const doc={o,s,strings,series,groups,links,total,unknown,short,title,tip,day,
    model:data.selected.id,wire:data.wire+' / '+(data.section?fmt(data.section)+' мм2':'сечение уточнить'),
    box:o.id,terminal:data.battery.terminal||'уточнить',gap:data.inputs.gap,
    revision:data.local,qty:links.length*strings,leads:leads.join('     '),
    order:o.tree?'Ёлочка по чертежу БК800':(o.vertical?'По глубине':'По рядам')+' / '+(o.mirror?'справа':'слева'),
    pole:o.tap?'N между АКБ '+o.tap+' и '+(o.tap+1)+tap+' / согласовать':'Без средней точки',
    pins:o.tree?'Клеммы показаны условно':!o.cells[0].pins?'Координаты клемм не заданы':
      s.manual||data.battery.pins?.basis==='manual'?'Координаты введены вручную / проверить полярность':
      (data.battery.pins?.basis==='drawing'?'Оценка по размерам чертежа':'Оценка по масштабу чертежа')+
      (data.battery.pins?.polarityAssumed?' / полярность условная':' / проверить полярность')};
  // The old BK800 D03 was a single order. Reuse its forms, never its BOM.
  if(o.tree)groups.sort((a,b)=>a.kind-b.kind);
  const external=(o.outputs||[]).filter(e=>e.length!=null).map(e=>({
    lead:e.id.replace('−','-'),value:e.length,source:e.drawing?'Чертёж':'Оценка',qty:strings,
    origin:'АКБ '+pad(e.from.num)+(e.pole?' (+)':' (-)'),numbers:[]
  }));
  if(ups&&(ups.count!==(ups.shared?1:strings)||ups.cuts.map(c=>c.pole).join()!==(o.tap?'L+,N,L-':'L+,L-')))
    throw Error('Схема подключения к ИБП изменилась. Проверьте состав кабелей.');
  doc.ups=ups;
  const feeders=ups?ups.groups.map(g=>({
    ...g,ups:true,lead:g.poles.join(', '),source:'Задание',origin:ups.origin,numbers:[]
  })):[];
  doc.items=[...groups,...external,...feeders];
  doc.rackMount=o.type==='rack'?rackMounts[o.rackMount??'box'].label:null;
  doc.items.forEach((g,i)=>{
    g.ranges=g.lead?null:tolerances(g.value,data.section);
    g.design='YB.'+(g.ups?'UP':g.lead?'VD':'PM')+'.'+String(i+1).padStart(3,'0');
    g.code=(g.ups?'И':g.lead?'В':'П')+pad(i+1);
    for(const n of g.numbers)links[n-1].code=g.code;
  });
  doc.external=external;
  doc.leadTotal=external.reduce((n,g)=>n+g.value*g.qty,0);
  doc.leadQty=external.length*strings;
  doc.assemblyCount=doc.items.reduce((n,g)=>n+g.qty,0);
  doc.section=data.section||null;
  return doc;
}

function ranges(nums){
  const step=nums[1]-nums[0];
  if(nums.length>3&&step>1&&nums.every((n,i)=>n===nums[0]+step*i))
    return nums[0]+'-'+nums.at(-1)+', шаг '+step;
  const out=[];
  for(let i=0;i<nums.length;i++){
    const a=nums[i];
    while(nums[i+1]===nums[i]+1)i++;
    out.push(a===nums[i]?String(a):a+'-'+nums[i]);
  }
  const value=out.join(', ');
  return value.length>65?'См. ведомость соединений, позиций '+nums.length:value;
}

// Geometry follows the review drawings in interconnect_documents/bk800_review.py.
// Drawing coordinates use a lower-left origin, mm. Text is vertically centred.
function drawing(name,width=420){
  const entities=[];
  const line=(x,y,u,v,w=.25,tone='ink')=>entities.push(['L',x,y,u,v,w,tone]);
  const circle=(x,y,r,w=.5)=>entities.push(['C',x,y,r,w,'ink']);
  const poly=(pts,w=.5)=>pts.slice(1).forEach(([u,v],i)=>line(...pts[i],u,v,w));
  const box=(x,y,u,v,w=.5)=>poly([[x,y],[u,y],[u,v],[x,v],[x,y]],w);
  const text=(x,y,value,h=2.5,limit=375,align='center',rot=0)=>
    entities.push(['T',x,y,String(value??''),h,limit,'ink',align,rot,true]);
  const left=(x,y,v,h,limit)=>text(x,y,v,h,limit,'left');
  const cells=(xs,y,values,h=2.5)=>values.forEach((v,i)=>text((xs[i]+xs[i+1])/2,y,v,h,xs[i+1]-xs[i]-2));
  const flag=()=>{box(308,277,406,287);text(357,282,'ПРОЕКТ   /   НЕ ДЛЯ ИЗГОТОВЛЕНИЯ',2.75,94)};
  return {name,width,entities,line,circle,poly,box,text,left,cells,flag};
}

function cover(s,d,title,subtitle){
  s.box(20,5,415,292,.7);
  s.left(30,282,'YELLOW    /    '+d.box,3,118);
  s.left(156,282,subtitle,3,145);
  s.flag();
  s.left(30,263,title,6.6,373);
  s.line(30,253,405,253,.5);
  s.line(30,20,405,20,.5);
  s.left(30,12,'Материал для согласования   /   '+d.model+'   /   '+d.order+'   /   '+d.day,2.55,310);
  s.text(405,12,s.name,2.7,57,'right');
}

const endpoints=g=>g.ups?'ПВР - ИБП'+(g.section?' / '+g.section+' мм2':''):g.lead?'АКБ - ПВР':'АКБ - АКБ';
const itemName=g=>g.ups?'Кабель ПВР - ИБП':g.lead?'Вывод к ПВР '+g.lead:'Перемычка кабельная';
function indexPage(d,part,n,prefix){
  const s=drawing('01-INDEX-'+pad(n+1));
  cover(s,d,'Кабельные перемычки   /   '+d.box,'СВОДНАЯ ВЕДОМОСТЬ');
  s.left(30,243,d.strings+' лин. по '+d.series+' АКБ   /   '+d.pole+'   /   '+(d.ups?'Перемычки ':'')+d.wire,3.3,375);
  const xs=[30,76,122,157,184,228,272,310,356,405];
  for(let i=0;i<8;i++)s.line(30,232-i*12,405,232-i*12,[0,1,7].includes(i)?.5:.18);
  for(const x of xs)s.line(x,148,x,232);
  s.cells(xs,226,['Обозначение','Соединение','Длина*, мм','Шт.','Конец А','Конец Б','Метка','Сумма*, м','СБ / спец.'],2.85);
  const lug=d.tip?'ДКС '+d.tip.article:'уточнить';
  for(let i=0;i<6;i++){
    const g=part[i],page=prefix+2*(n*6+i)+1;
    s.cells(xs,214-i*12,g?[g.design,endpoints(g),fmt(g.value),g.qty,
      g.ups?d.ups.pvr||'уточнить':g.lead?'уточнить':lug,g.ups?g.tip:g.lead?'уточнить':lug,g.lead||g.code,g.value==null?'-':fmt(g.qty*g.value/1000),
      'стр. '+page+' / '+(page+1)]:Array(9).fill(''),2.82);
  }
  s.left(30,140,'* Отрез провода до опрессовки. Диапазоны допусков для согласования приведены на листах СБ. Для раскроя не использовать.',2.85);
  s.left(30,124,'На весь комплект',4.2);
  s.left(210,124,'Что согласовать до выпуска',4.2);
  s.line(30,117,188,117,.5);s.line(210,117,405,117,.5);
  const rows=[
    ['Общее количество кабельных сборок',d.assemblyCount+' шт.'],
    ['Межбатарейные перемычки / '+d.qty+' шт.'+(d.unknown?' (длины неполные)':''),fmt(d.total/1000)+' м'],
    ['Выводы от АКБ до ПВР / '+(d.leadQty?d.leadQty+' шт.':'не включены'),d.leadQty?fmt(d.leadTotal/1000)+' м':'по проекту'],
    ...(d.ups?[['Кабели от ПВР до ИБП / '+d.ups.qty+' шт.',fmt(d.ups.total/1000)+' м']]:[]),
    ['Сумма известных длин',fmt((d.total+d.leadTotal+(d.ups?.total||0))/1000)+' м'],
    ...(!d.ups?[['Наконечники перемычек',d.qty*2+' шт.']]:[])
  ];
  rows.forEach(([label,v],i)=>{
    s.left(30,110-i*12,label,2.95,107);s.text(188,110-i*12,v,2.95,48,'right');
    s.line(30,104-i*12,188,104-i*12,.18);
  });
  const lines=[
    'Трассы и подключение',d.pins+'.',
    d.short||d.unknown?'Без длины '+d.unknown+' шт. Замер короче трассы у '+d.short+' шт.':
      d.external.length?'Уточнить привязку выводов и крепёж ПВР.':'Выводы без размеров не включены в состав. Уточнить трассы.',
    'Перемычки. Выбрать допуск до выпуска',
    'Отрез 150-400 мм ±3...5 мм, 400-1000 мм ±5...10 мм, свыше 1000 мм ±10...15 мм.',
    'Лопатки 0°. До 35 мм2 ±5...10°, от 50 до 120 мм2 ±2...3°. На границе 400 мм уточнить группу.'
  ];
  lines.forEach((v,i)=>s.left(210,110-i*9-(i>=3?6:0),v,i%3?2.85:3.15,194));
  s.left(30,42,'Раскладка '+d.box+' / '+d.model+' / '+d.order+' / '+d.revision,2.7,371);
  s.left(30,31,'СБ А3 и спецификации А4 на '+d.items.length+' исполн. Требуются нормоконтроль и утверждение.'+
    (d.rackMount?' ПВР · '+d.rackMount+' (условно).':''),2.7,371);
  return s;
}

// D03 main inscriptions. The signature and approval fields remain blank.
function frame(s,d,g,assembly){
  const x=s.width-190,h=assembly?55:40,code=g.design+(assembly?' СБ':'');
  s.box(20,5,s.width-5,292,.7);
  s.text(s.width-22,2.5,assembly?'Формат А3':'Формат А4',1.8);
  s.text(s.width-67,2.5,'Копировал',1.8);
  s.box(8,5,20,155);s.line(13,5,13,155);
  for(const [y,dy,v] of [[5,25,'Инв. № подл.'],[30,35,'Подп. и дата'],[65,30,'Взам. инв. №'],[95,25,'Инв. № дубл.'],[120,35,'Подп. и дата']]){
    if(y>5)s.line(8,y,20,y,.5);
    s.text(10.5,y+dy/2,v,1.8,dy-1,'center',90);
  }
  if(assembly){
    s.box(20,278,90,292);
    s.text(55,285,code,3.8,65,'center',180);
  }
  s.line(x,5+h,x+185,5+h,.7);s.line(x,5,x,5+h,.5);
  const split=assembly?35:25;
  for(let i=10;i<5+h;i+=5)s.line(x,i,x+65,i,i===split?.5:.18);
  for(const i of [7,17,40,55,65])s.line(x+i,i===7?split:5,x+i,h+5,.5);
  s.cells([0,7,17,40,55,65].map(i=>x+i),split+2.5,['Изм.','Лист','№ докум.','Подп.','Дата'],1.78);
  const labels=assembly?['Разраб.','Пров.','Т.контр.','','Н.контр.','Утв.']:['Разраб.','Пров.','Н.контр.','Утв.'];
  labels.forEach((v,i)=>s.left(x+1,split-2.5-i*5,v,1.85,15.5));
  s.line(x+65,h-10,x+185,h-10,.5);s.line(x+175,h-10,x+175,h+5,.5);
  s.line(x+175,h,x+185,h);
  s.text(x+180,h+2.5,'Вер.',1.8);s.text(x+180,h-5,'ПР',2.4);
  s.text(x+120,h-2.5,code,5,106);
  s.line(x+135,5,x+135,h-10,.5);s.line(x+135,h-15,x+185,h-15,.5);s.line(x+135,20,x+185,20,.5);
  s.text(x+160,12.5,'YELLOW',3.3);
  s.text(x+100,assembly?35:21,itemName(g),3.12,66);
  s.text(x+100,assembly?26:13,assembly?'Сборочный чертеж':d.box+' / '+endpoints(g),2.6,66);
  for(const i of [140,145])s.line(x+i,assembly?25:20,x+i,h-15,.18);
  for(const i of [150,assembly?167:165])s.line(x+i,assembly?25:20,x+i,h-10,.5);
  if(assembly){
    s.line(x+65,20,x+135,20,.5);s.line(x+135,25,x+185,25,.5);s.line(x+155,20,x+155,25,.5);
    s.cells([x+135,x+150,x+167,x+185],42.5,['Лит.','Масса','Масштаб'],1.95);
    s.text(x+176,32.5,'Б/М',2.8);
    s.left(x+136,22.5,'Лист  1',1.9);s.text(x+170,22.5,'Листов   1',1.9);
  }else{
    s.cells([x+135,x+150,x+165,x+185],27.5,['Лит.','Лист','Листов'],2);
    s.text(x+158,22.5,'1',2.2);s.text(x+175,22.5,'1',2.2);
  }
}

function specification(d,g,n){
  const s=drawing(n+'-'+g.design+'-SPEC',210);
  frame(s,d,g,false);
  const xs=[20,26,32,40,110,173,183,205];
  for(const x of xs.slice(1,-1))s.line(x,45,x,292,.5);
  for(let i=0;i<29;i++)s.line(20,277-i*8,205,277-i*8,i?.18:.5);
  for(const [x,v] of [[23,'Формат'],[29,'Зона'],[36,'Поз.'],[178,'Кол.']])s.text(x,284.5,v,2.2,13,'center',90);
  s.text(75,284.5,'Обозначение',2.8);s.text(141.5,284.5,'Наименование',2.8);
  s.text(194,287.3,'Приме-',2.45);s.text(194,281.7,'чание',2.45);
  function heading(i,v,r){
    const y=281-8*i;
    s.text(141.5,y,v,2.6);
    s.line(141.5-r,y-2.2,141.5+r,y-2.2);
  }
  function row(i,title,qty='',note='',pos='',article='',format=''){
    const y=281-8*i;
    s.cells(xs,y,[format,'',pos,article,'',qty,note],2.42);
    s.left(112,y,title,2.42,59);
  }
  const p=g.lead?3:2;
  heading(2,'Документация',14);
  row(4,'Сборочный чертеж','','','',g.design+' СБ','А3');
  heading(7,'Прочие изделия',16);
  row(9,g.ups?'Наконечник А, ПВР':g.lead?'Наконечник А, АКБ':d.tip?'Наконечник ТМЛ '+d.section+'-'+d.tip.bolt:'Наконечник, тип уточнить',g.lead?1:2,'шт.',1);
  row(10,g.ups?(d.ups.pvr?d.ups.holder+' / '+d.ups.pvr+', проверить':'Сверить крепёж ПВР'):!g.lead&&d.tip?'ДКС '+d.tip.article+', проверить':'Сверить крепёж АКБ','','см. СБ');
  if(g.lead){
    row(11,g.ups?'Наконечник Б, ИБП':'Наконечник Б, ПВР',1,'шт.',2);
    row(12,g.ups?g.tip+', проверить':'Сверить крепёж ПВР','','см. СБ');
  }
  heading(15,'Материалы',11);
  row(17,g.ups?'Провод до ИБП'+(g.section?', '+g.section+' мм2':''):g.lead?'Провод вывода, уточнить':'Провод '+d.wire,'*','м',p);
  row(18,g.ups?(g.section?'По перемычкам, проверить':'Сечение по проекту'):'Подтвердить исполнение');
  row(20,'Трубка термоусаживаемая','**','м',p+1);
  row(22,g.ups?'* Отрез '+mm(g.value)+' по заданию':g.lead?'* Длину отреза уточнить.':'* Отрез '+mm(g.value)+', '+(g.ranges?.length.length===1?lengthBand(g):'см. СБ'));
  row(23,'** Тип и длину согласовать.');
  row(25,g.ups?g.origin+' / '+g.lead:g.lead?'Вывод '+g.lead+' от '+g.origin:'Позиция '+g.code+' / '+g.qty+' шт. в комплекте');
  row(26,g.ups?g.qty+' шт. в комплекте':g.lead?'Оконцевание по проекту':'Угол 0°, допуск '+angleBand(g));
  row(28,'НЕ ДЛЯ ИЗГОТОВЛЕНИЯ','','','','ПРОЕКТ   /   '+d.day);
  return s;
}

function leader(s,x,y,u,v,value){
  const span=u>x?13:-13;
  s.poly([[x,y],[u,v],[u+span,v]],.25);
  for(const r of [.25,.5,.75])s.circle(x,y,r,.35);
  s.text(u+span/2,v+3.7,value,4.2,12);
}
function arrow(s,x,y,dx,dy){
  for(const k of [-.6,-.3,0,.3,.6])s.line(x,y,x+4*dx+k*dy,y+4*dy-k*dx,.18);
}

// The two views are schematic. Only a selected catalogue tip has a hole dimension.
function endView(s,x,sign,dims){
  let y=206;
  const path=(pts,w=.5)=>s.poly(pts.map(([a,b])=>[x+sign*a,y+b]),w);
  path(Array.from({length:31},(_,i)=>{
    const a=(90+6*i)*Math.PI/180;
    return [-.75+13.75*Math.cos(a),13.75*Math.sin(a)];
  }));
  for(const d of [1,-1]){
    path([[-.75,13.75*d],[15.5,13.75*d],[26,9.3*d],[29,9.3*d]]);
    path([[29,10.6*d],[53,10.6*d],[60,10*d],[66,10*d]]);
    for(let k=30;k<=60;k+=6)path([[k,8.7*d],[k+3,8.7*d]],.18);
  }
  for(const [a,h] of [[15.5,13.75],[26,9.3],[29,10.6],[66,10]])path([[a,h],[a,-h]]);
  const r=dims?Math.min(8.7,13.75*dims.E/dims.D):4.5;
  s.circle(x,y,r);
  for(const [a,b] of [[-18,-10],[-7.6,-7.1],[-5,5],[7.1,7.6],[10,18]]){
    s.line(x,y+a,x,y+b,.18);s.line(x+a,y,x+b,y,.18);
  }
  const px=x-sign*r*.6,py=y-r*.8,u=x-sign*21,v=y-28;
  s.poly([[px,py],[u,v],[u-sign*23,v]],.25);
  arrow(s,px,py,-sign*.6,-.8);
  const cx=u-sign*11.5-5;
  s.circle(cx,v+3.8,1.65,.25);s.line(cx-1.6,v+1.4,cx+1.6,v+6,.25);
  s.left(cx+3,v+3.8,dims?fmt(dims.E)+'*':'уточн.',3.1,13);
  y=147;
  path([[-14.5,-9.3],[29,-9.3]]);
  path([[-14.5,-9.3],[-14.5,-5.8],[15.5,-5.8],[26,9.3],[29,9.3]]);
  path([[26,-9.3],[26,9.3]]);
  for(const a of [-r,r])path([[a,-9.3],[a,-5.8]],.25);
  path([[0,-13],[0,-2]],.18);
  path([[29,-10.6],[29,10.6],[53,10.6],[60,10],[66,10],[66,-10],[60,-10],[53,-10],[29,-10.6]]);
}

function assembly(d,g,n){
  const s=drawing(n+'-'+g.design+'-SB');
  frame(s,d,g,true);
  s.flag();
  const tip=g.lead?null:d.tip,dims=tip?.dimensions_mm,p=g.lead?3:2;
  s.left(101,282,d.box+'   /   '+(g.ups?itemName(g)+' / '+g.lead:g.lead?'Вывод к ПВР '+g.lead:'Межбатарейная перемычка '+g.code),3.2,198);
  const a=92.5,b=342.5;
  endView(s,a,1,dims);endView(s,b,-1,dims);
  for(const y of [206,147]){
    for(const k of [-1,1]){
      s.line(a+66,y+k*8,214,y+k*8,.5);s.line(221,y+k*8,b-66,y+k*8,.5);
    }
    for(const x of [214,221])s.poly([[x,y+8],[x,y+3],[x-1.7,y+1],[x+1.7,y-1],[x,y-3],[x,y-8]],.25);
  }
  for(const x of [a,b]){
    s.line(x,224,x,260);
    arrow(s,x,258,x===a?1:-1,0);
  }
  s.line(a,258,b,258);
  s.text(217.5,263,'L сборки',4);
  s.text(217.5,251,'Межосевой размер готовой сборки не задан. Длина отреза приведена отдельно.',2.6);
  leader(s,a+10,211,119,235,1);leader(s,a+44,211,153,235,p+1);
  leader(s,186,209,201,235,p);leader(s,b-10,211,316,235,g.lead?2:1);
  const bolt=tip?'М'+tip.bolt:'уточнить';
  s.text(a+23,177,g.ups?'А   /   ПВР   /   '+(d.ups.pvr||'уточнить'):'А   /   АКБ   /   '+bolt,2.7,72);
  s.text(b-23,177,g.ups?'Б   /   ИБП   /   '+g.tip:'Б   /   '+(g.lead?'ПВР':'АКБ')+'   /   '+bolt,2.7,72);
  s.text(217.5,122,'Вид сбоку. Взаимное положение лопаток показано условно.',2.5);
  s.left(31,107,'Данные ведомости   /   '+(g.lead??kinds[g.kind]??'На одном ярусе')+'   /   '+g.qty+' шт.',3.4,180);
  s.box(31,67,211,100);
  s.line(31,89,211,89);s.line(31,78,211,78);s.line(107,67,107,100);
  const lug=tip?'ДКС '+tip.article:'уточнить';
  [['Отрез по ведомости, мм',fmt(g.value)+'   /   '+g.source],
   ['Наконечники А / Б',g.ups?(d.ups.pvr||'уточнить')+'   /   '+g.tip:lug+'   /   '+lug],['Допуск отреза, проект',lengthBand(g)]].forEach(([label,v],i)=>{
    s.left(35,94.5-11*i,label,2.7,70);s.left(111,94.5-11*i,v,2.9,96);
  });
  s.left(31,54,'Геометрия наконечников для согласования',3.1);
  const info=g.ups?[
    g.origin+(d.ups.pvr?' / '+d.ups.holder+' / '+d.ups.pvr+'. Сверить исполнение.':'. Согласовать аппарат и крепёж.'),
    'ИБП / '+g.tip+'. Сверить клеммы и габариты наконечников.',
    g.section?'Сечение '+g.section+' мм2 по перемычкам. Проверить по проекту.':'Сечение по проекту. '+g.projectReason+'.',
    'По заданию / '+g.lead+'. Проверить трассу и длину до ИБП.'
  ]:[
    tip?d.title+'   /   клемма АКБ '+d.terminal:'Клемма АКБ '+d.terminal+'. Тип и крепёж наконечников уточнить.',
    dims?'Длина '+fmt(dims.J)+' мм, ширина лопатки '+fmt(dims.D)+' мм, толщина '+fmt(dims.F)+' мм.':'Диаметр отверстия и габариты наконечников не заданы.',
    g.lead?'Сечение и исполнение провода вывода подтвердить.':d.wire+'   /   '+(dims?'Гильзы до опрессовки. Каталог ДКС № 38.':'Проверить соответствие провода наконечникам.'),
    g.lead?g.lead+' от '+g.origin+' к ПВР. Сверить точку подключения.':'Перемычки в линейке    '+ranges(g.numbers)
  ];
  info.forEach((v,i)=>s.left(31,44-i*8,v,2.52,180));
  [
    '1. * Размеры для справок. Провод и трубки показаны упрощённо.',
    '2. Длина отреза провода до опрессовки указана в ведомости.',
    g.ranges?.length.length===2?'   Для 400 мм уточнить группу допуска.':'   Контроль длины готовой сборки согласовать отдельно.',
    g.ups?'3. Угол и допуски для линии до ИБП уточнить по проекту.':g.lead?'3. Угол и допуски для выводов уточнить по проекту.':
      '3. Угол между плоскостями лопаток 0°. Допуск по углу '+angleBand(g)+'.',
    '   Диапазоны справочные. До выпуска согласовать конкретные допуски.',
    '4. Согласовать наконечники, зоны усадки трубки,',
    g.source==='Замер !'?'   способ оконцевания. Внимание! Замер короче трассы.':'   способ оконцевания и критерии приёмки.'
  ].forEach((v,i)=>s.left(232,108-i*6.6,v,2.45,175));
  return s;
}

function sheet(d,kind,name,title,subtitle){
  const base=drawing(name);
  cover(base,d,title,kind);
  base.left(28,244,subtitle,3.2,376);
  const entities=base.entities;
  const line=(x,y,u,v,w=.24,tone='ink')=>entities.push(['L',x,297-y,u,297-v,w,tone]);
  const circle=(x,y,r,w=.3,tone='ink')=>entities.push(['C',x,297-y,r,w,tone]);
  const rect=(x,y,w,h,t=.24)=>{
    line(x,y,x+w,y,t);line(x+w,y,x+w,y+h,t);line(x+w,y+h,x,y+h,t);line(x,y+h,x,y,t);
  };
  const text=(x,y,value,h=3.1,max=380,tone='ink',align='left')=>
    entities.push(['T',x,297-y,String(value??''),h,max,tone,align]);
  const center=(x,y,value,h,max,tone)=>text(x,y,value,h,max,tone,'center');
  const grid=(x,y,widths,labels,rows,n,dy,align=[])=>{
    let u=x;
    const end=y+(n+1)*dy,total=widths.reduce((a,b)=>a+b,0);
    for(const [col,width] of widths.entries()){
      line(u,y,u,end,col?.21:.44);
      center(u+width/2,y+dy/2+1.15,labels[col],3.05,width-3,'navy');
      for(let i=0;i<n;i++){
        const val=rows[i]?.[col]??'';
        const left=align.includes(col);
        text(left?u+2:u+width/2,y+(i+1.5)*dy+1.1,val,3,width-3,col===0?'navy':'ink',left?'left':'center');
      }
      u+=width;
    }
    line(u,y,u,end,.44);
    for(let i=0;i<=n+1;i++)line(x,y+i*dy,x+total,y+i*dy,i<2||i===n+1?.44:.18);
  };
  return {name,title,entities,line,circle,rect,text,center,grid,width:420};
}

function schedule(d,part,n){
  const p=sheet(d,'ВЕДОМОСТЬ СОЕДИНЕНИЙ','05-LINKS-'+pad(n+1),'Ведомость соединений',
    'Линейка 1 из '+d.strings+'   /   одинаковая нумерация во всех линейках   /   от L+ к L-');
  p.grid(27,62,[14,21,32,49,21,49,21,28,32,25,25,25,39],
    ['№','Поз.','АКБ - / +','Откуда','Угол','Куда','Угол','Обход','Трасса','Расчёт','Принято','Узел','Основание'],
    part.map(x=>[x.num,x.code,x.from.num+' / '+x.to.num,addr(x.from),angle(x.from),addr(x.to),angle(x.to),
      x.via,x.trace==null?'-':fmt(x.trace),x.estimate==null?'-':fmt(x.estimate),fmt(x.value),x.node?'N':'-',x.source]),20,8.25);
  p.text(27,246,'Адрес   корпус / пролёт / ярус / ряд / место. Номер корпуса указан внутри линейки. Угол относится к АКБ.',3,378);
  p.text(27,255,'Минус предыдущей АКБ соединён с плюсом следующей. N обозначает узел отвода, перемычка сохраняется.',3,378);
  p.text(27,264,'В расчёте учтены запас и округление. Замер заменяет длину для всего типа переходов. Знак ! отмечает замер короче трассы.',3,378,'alert');
  return p;
}

// Schematic rather than a mounting drawing. Row zero faces the front.
// Keep each page's entity count independent of angles and missing data.
function diagram(d,layer,n){
  const first=layer[0],last=layer.at(-1),o=d.o;
  const p=sheet(d,'СХЕМА ДЛЯ СВЕРКИ','02-MAP-'+pad(n+1),'Схема соединений   /   ярус '+(first.tier+1+(first.offset||0)),
    'Корпус '+(first.unit+1)+' в линейке   /   АКБ '+first.num+'-'+last.num+'   /   Выводы    '+d.leads);
  const x0=33,y0=80,w=369,h=157;
  const cols=Math.max(...layer.map(c=>c.col))+1,rows=Math.max(...layer.map(c=>c.row))+1;
  const split=o.geometry?.centers.length===2,gridW=split?o.cols:cols;
  const dx=w/gridW,dy=h/rows,bw=Math.min(100,dx*.85),bh=Math.min(65,dy*.8);
  const k=Math.min(1,bw/47,bh/26),r=3*k;
  const boxes=layer.map(c=>{
    const x=x0+(c.col+.5)*dx,y=y0+(rows-c.row-.5)*dy;
    const pins=c.pins?c.pins.map(([u,v])=>[x+(u/c.box.dx-.5)*(bw-2*r),y-(v/c.box.dy-.5)*(bh-2*r)]):
      [[x-bw*.31,y],[x+bw*.31,y]];
    return {x,y,pins,c};
  });
  const a=first.num===1?'L+':'АКБ '+(first.num-1)+' (-)';
  const b=last.num===d.series?'L-':'АКБ '+(last.num+1)+' (+)';
  const transition=i=>d.links[i]?'    /    '+d.links[i].code:'';
  p.text(28,66,'Вход    '+a+'    >    АКБ '+first.num+' (+)'+transition(first.num-2),3.7,175,'navy');
  p.text(224,66,'Выход    АКБ '+last.num+' (-)    >    '+b+transition(last.num-1),3.7,180,'navy');
  p.rect(27,74,381,169,.35);
  p.center(217.5,251,'ФАСАД   /   ВИД СВЕРХУ',3.1,120,'muted');
  p.text(28,260,d.pole+'    /    '+d.pins,3.1,378);
  p.text(28,269,first.pins?'П01 и далее обозначают позиции в ведомости. Линии показывают порядок соединения, без привязки трассы.':
    'Координаты не заданы. Положение знаков условное. Сверить клеммы перед выпуском.',3,378,'alert');
  for(const [i,t] of boxes.entries()){
    if(!i)continue;
    const [u,v]=boxes[i-1].pins[0],[x,y]=t.pins[1];
    const g=d.links[t.c.num-2];
    const distance=Math.hypot(x-u,y-v),cut=distance?Math.min(.5,r/distance):0;
    p.line(u+(x-u)*cut,v+(y-v)*cut,x+(u-x)*cut,y+(v-y)*cut,.63,'wire');
    const betweenRows=boxes[i-1].c.row!==t.c.row;
    const gapY=(boxes[i-1].y+t.y)/2;
    const cross=betweenRows&&y!==v?u+(x-u)*(gapY-v)/(y-v):(u+x)/2;
    const side=cross>217.5?-1:1;
    const slope=betweenRows&&y!==v?Math.min(3,Math.abs((x-u)/(y-v))):0;
    const shift=betweenRows?side*k*((g.node?10:7)+2*slope):0;
    p.center(cross+shift,betweenRows?gapY+k:(v+y)/2-2.3*k,
      g.code+(g.node?' N':''),2.65*k,Math.max(7,dx*.27),'wire');
  }
  for(const {x,y,pins,c} of boxes){
    p.rect(x-bw/2,y-bh/2,bw,bh,.4);
    const away=pins[0][1]+pins[1][1]>y*2?-1:1;
    const labelY=y+away*bh*.12;
    p.center(x,labelY+1.5*k,c.num,5*k,bw*.36,'navy');
    p.center(x,labelY+7*k,angle(c)+(c.bay!=null?' / пр. '+(c.bay+1):''),2.5*k,bw*.55,'muted');
    for(const [j,[u,v]] of pins.entries()){
      p.circle(u,v,r,.45,j?'alert':'navy');
      p.center(u,v+1.2*k,j?'+':'-',3.35*k,r*1.6,j?'alert':'navy');
    }
  }
  return p;
}

// D03 uses one continuous view of the four shelves in the BK800 tree.
// Take shelf slots, numbering and the terminal selected for N from the plan.
function treeMap(d){
  const s=drawing('02-MAP-01');
  cover(s,d,'Расположение перемычек и вывод средней точки','СХЕМА ДЛЯ СВЕРКИ');
  const pin=new Map();
  for(let j=0;j<4;j++){
    const layer=d.o.layers[0][j],x=78+j*93;
    s.text(x,244,'Полка '+(j+1)+'    /    АКБ '+pad(layer[0].num)+'-'+layer.at(-1).num,3.2);
    for(const c of layer){
      const u=x+(c.col?18:-18),y=145+18*c.row;
      s.box(u-16,y,u+16,y+16,.25);
      s.text(u+(c.col?7:-7),y+11,pad(c.num),2.85);
      const points=[[u+12,y+4],[u-12,y+4]];
      pin.set(c.num,points);
      points.forEach(([a,b],idx)=>{
        s.circle(a,b,1.9,.35);s.line(a-1,b,a+1,b,.35);
        if(idx===1)s.line(a,b-1,a,b+1,.35);
      });
    }
  }
  for(const e of d.links){
    const [a,b]=pin.get(e.from.num)[0],[u,v]=pin.get(e.to.num)[1];
    if(e.kind===2)s.poly([[a,b-2],[a,b-13],[u,v-13],[u,v-2]],.7);
    else if(e.kind===0)s.poly([[a,b+2],[a,b+8],[u,v+8],[u,v+2]],.7);
    else{
      const k=b<v?1:-1;
      s.line(a-1.6,b+1.2*k,u+1.6,v-1.2*k,.5,'wire');
    }
  }
  for(const e of d.o.outputs){
    const [a,b]=pin.get(e.from.num)[e.pole];
    s.line(a,b-2,a,123,.7,'wire');
    if(e.id==='N')s.circle(a,b-13,.75,.7);
    s.text(a,118,e.id,4);
  }
  s.text(115,119,'Фасад шкафа',2.5);s.text(319,119,'Фасад шкафа',2.5);
  s.line(30,110,405,110,.5);
  s.left(30,100,'Привязка длин по чертежу',3.7);
  s.left(250,100,'Выводы к ПВР',3.7);
  const names=['поперёк полки','вдоль рядов','между полками'];
  d.groups.forEach((g,i)=>{
    const pairs=g.numbers.map(v=>pad(v)+'-'+pad(v+1)).join(', ');
    s.left(30,89-i*18,g.design+'    /    '+mm(g.value)+'    /    '+g.qty+' шт. '+names[g.kind],3,210);
    s.left(30,80-i*18,g.kind===1?'По четыре связи в каждом из восьми рядов.':
      pairs+(g.kind===2?'. Связь 20-21 сохраняется при отборе N.':'.'),2.7,210);
  });
  d.external.forEach((g,i)=>s.left(250,89-i*9,g.lead+'    '+g.origin+'    /    '+mm(g.value)+'    /    '+g.design,2.95,152));
  s.left(250,62,'Точку N и крепёж на ПВР согласовать.',2.7,152);
  s.left(250,53,'Обозначения L-, N и L+ относятся к схеме.',2.7,152);
  s.left(250,44,'Цветовая маркировка не предусмотрена.',2.7,152);
  s.left(30,30,'Вид сверху, без масштаба. Нумерация от L+ к L-. Положение клемм условно. Для монтажа требуется проверка трасс и клемм.',2.7,375);
  return s;
}

function treeReady(d){
  return d.o.tree&&d.series===40&&d.o.tap===20&&d.o.layers?.[0]?.length===4&&
    d.external.length===3&&d.groups.length===3&&d.groups.every((g,i)=>g.kind===i&&g.numbers.length===[4,32,3][i]);
}

export function kdPages(d){
  const maps=[],appendix=[];
  if(treeReady(d))maps.push(treeMap(d));
  else{
    const layers=[];
    for(const c of d.o.cells){
      const first=layers.at(-1)?.[0];
      if(!first||c.unit!==first.unit||c.tier!==first.tier||layers.at(-1).length===16)layers.push([]);
      layers.at(-1).push(c);
    }
    maps.push(...layers.map((l,i)=>diagram(d,l,i)));
    appendix.push(...chunks(d.links,20).map((part,i)=>schedule(d,part,i)));
  }
  const parts=chunks(d.items,6),prefix=parts.length+maps.length;
  const pages=parts.map((part,i)=>indexPage(d,part,i,prefix));
  pages.push(...maps);
  for(const [i,g] of d.items.entries()){
    const n='03-'+String(i+1).padStart(3,'0');
    pages.push(assembly(d,g,n),specification(d,g,n));
  }
  return pages.concat(appendix);
}

// Blank CAD forms. Quantities, item identifiers and customer data are filled in the browser.
export function formSizes(){
  const o={count:1,blocks:[[1]],settings:{},id:'',cells:[],edges:[]};
  const d={o,groups:[],links:[],s:{},items:[],total:0,external:[],leadQty:0,leadTotal:0};
  const g={numbers:[],design:'',qty:1};
  const forms=[indexPage(d,[],0,1),schedule(d,[],0),assembly(d,g,''),specification(d,g,''),specification(d,{...g,lead:'N'},'')];
  for(let n=1;n<=16;n++){
    const layer=Array.from({length:n},(_,i)=>({row:0,col:i,num:i+1}));
    o.cols=n;d.links=layer.map(()=>({code:''}));
    forms.push(diagram(d,layer,0));
  }
  const cells=Array.from({length:40},(_,i)=>({num:i+1,row:0,col:0}));
  o.layers=[chunks(cells,10)];
  o.outputs=[{id:'L+',from:cells[0],pole:1},{id:'N',from:cells[19],pole:0},{id:'L-',from:cells[39],pole:0}];
  d.links=cells.slice(1).map((to,i)=>({from:cells[i],to,kind:(i+1)%10===0?2:(i+1)%5===0?0:1}));
  d.groups=[g,g,g];d.external=[g,g,g];
  forms.push(treeMap(d));
  return forms.map(p=>[...['L','C','T'].map(t=>p.entities.filter(e=>e[0]===t).length),p.width]);
}
