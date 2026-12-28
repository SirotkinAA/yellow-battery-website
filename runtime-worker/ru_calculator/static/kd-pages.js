// All dimensions in this scene are millimetres. TEXT insertion is its baseline.
// Only one string is drawn. All identical strings enter the issue quantities.
import {kinds} from './plan.js';

const pad=n=>String(n).padStart(2,'0');
const fmt=n=>n==null?'уточнить':String(Math.round(n*1000)/1000).replace('.',',');
const mm=n=>n==null?'уточнить':fmt(n)+' мм';
const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const via={near:'ближайшая сторона',front:'спереди',back:'сзади',direct:'над АКБ',drawing:'чертёж',missing:'уточнить'};
const addr=c=>[c.unit+1,c.bay==null?'-':c.bay+1,c.tier+1+(c.offset||0),c.row+1,c.col+1].join('/');
const angle=c=>c.angle==null?'?':c.angle+'°';

export function kdModel({plan:o,data,lengths,lug,day}){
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
    let group=groups.find(g=>g.kind===e.kind&&g.value===value&&g.source===source);
    if(!group){
      group={code:'П'+pad(groups.length+1),kind:e.kind,value,source,qty:0,numbers:[]};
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
  return doc;
}

function sheet(kind,name,title,subtitle){
  const entities=[];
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
  rect(20,5,395,287,.55);
  line(20,30,415,30,.55);
  text(27,16,'YELLOW',4.6,32,'navy');
  text(27,24,kind,2.8,31,'muted');
  line(63,5,63,30,.28);
  text(69,16,title,5.25,226,'navy');
  text(69,24,subtitle,3.2,226);
  line(303,5,303,30,.28);
  text(309,16,'ПРОЕКТ ДЛЯ СОГЛАСОВАНИЯ',3.65,100,'alert');
  text(309,24,'Не для изготовления и монтажа',3.15,100);
  return {name,title,entities,line,circle,rect,text,center,grid};
}

function stamp(p,d,number,count){
  const {line,text,center}=p;
  line(20,253,415,253,.5);
  text(27,261,d.box,3.6,195,'navy');
  text(27,269,d.model+'   /   '+d.strings+' лин. по '+d.series+' АКБ   /   '+d.pole,3,195);
  text(27,277,d.order+'   /   '+d.wire,3,195);
  text(27,285,'Схема без масштаба. Размеры в мм.   '+d.revision,2.7,195,'muted');
  line(230,253,230,292,.5);line(230,268,415,268,.4);line(230,280,415,280);
  line(372,253,372,292,.4);
  text(235,263,p.title,3.9,132,'navy');
  text(235,276,'Обозначение в комплекте    '+p.name,3.1,131);
  text(235,288,'Подпись и нормоконтроль не оформлены',2.75,132);
  center(393.5,263,'Лист '+number+' / '+count,3.4,39);
  center(393.5,276,d.day,3,39);center(393.5,288,'А3',3,35);
}

function listPage(d,part,n){
  const p=sheet('ВД','01-list-'+pad(n+1),'Сводная ведомость перемычек',
    d.box+'   /   '+d.model+'   /   '+d.order);
  const {text,grid,line}=p;
  const nums=[['ЛИНЕЕК',d.strings+' по '+d.series+' АКБ'],['ПЕРЕМЫЧЕК',d.qty+' шт.'],
    ['ИСПОЛНЕНИЙ',d.groups.length],['ИЗВЕСТНЫЕ ДЛИНЫ',fmt(d.total/1000)+' м'+(d.unknown?' / неполно':'')]];
  nums.forEach(([label,v],i)=>{
    text(28+96*i,39,label,2.75,90,'muted');text(28+96*i,49,v,5,90,'navy');
  });
  line(27,54,408,54,.25);
  text(28,62,d.wire+'   /   '+d.title,3.35,190);
  text(221,62,'Клемма АКБ   '+d.terminal,3.15,185);
  grid(27,69,[24,60,31,37,29,158,42],['Поз.','Переход','L, мм','На линейку','Всего','Номера перемычек в линейке','Основание'],
    part.map(g=>[g.code,kinds[g.kind],fmt(g.value),g.numbers.length,g.qty,ranges(g.numbers),g.source]),12,9.3,[1,5]);
  text(27,199,'Выводы к защите по одной линейке, отдельно от перемычек',3.45,375,'navy');
  text(27,207,d.leads,3.2,375);
  text(27,216,d.pole+'   /   '+d.pins,3.15,375);
  text(27,225,d.o.tree?'Длины из чертежа БК800 без добавочного запаса. Сверить базу длины.':
    'Зазор АКБ '+mm(d.gap)+'    Шаг яруса '+mm(d.s.pitch)+'    Подъём '+mm(d.s.rise)+'    Запас '+mm(d.s.allowance)+'    Округление '+mm(d.s.step),3.1,375);
  text(27,234,'Группировка по переходу, длине и основанию. Обозначения действуют только в данном комплекте.',3.1,375);
  text(27,244,d.short||d.unknown?'Уточнить длины у '+d.unknown+' шт. Замер короче трассы у '+d.short+' шт. Проверить до согласования.':
    'L служит для подбора. Базу измерения, допуски и длину отреза жилы требуется согласовать.',3.25,375,'alert');
  return p;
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

function schedule(d,part,n){
  const p=sheet('ВЭ','02-links-'+pad(n+1),'Ведомость соединений',
    'Линейка 1 из '+d.strings+'   /   одинаковая нумерация во всех линейках   /   от L+ к L-');
  p.grid(27,39,[14,21,32,49,21,49,21,28,32,25,25,25,39],
    ['№','Поз.','АКБ - / +','Откуда','Угол','Куда','Угол','Обход','Трасса','Расчёт','Принято','Узел','Основание'],
    part.map(x=>[x.num,x.code,x.from.num+' / '+x.to.num,addr(x.from),angle(x.from),addr(x.to),angle(x.to),
      x.via,x.trace==null?'-':fmt(x.trace),x.estimate==null?'-':fmt(x.estimate),fmt(x.value),x.node?'N':'-',x.source]),20,8.5);
  p.text(27,226,'Адрес   корпус / пролёт / ярус / ряд / место. Номер корпуса указан внутри линейки. Угол относится к АКБ.',3,378);
  p.text(27,235,'Минус предыдущей АКБ соединён с плюсом следующей. N обозначает узел отвода, перемычка сохраняется.',3,378);
  p.text(27,244,'В расчёте учтены запас и округление. Замер заменяет длину для всего типа переходов. Знак ! отмечает замер короче трассы.',3,378,'alert');
  return p;
}

function assembly(d,g,n){
  const p=sheet('СБ','04-link-'+pad(n+1),'Кабельная перемычка   /   '+g.code,
    kinds[g.kind]+'   /   '+g.qty+' шт.   /   '+g.source);
  const {line,rect,circle,text,center,grid}=p;
  text(29,40,'ВИД СВЕРХУ   /   УСЛОВНО',2.8,142,'muted');
  center(218,44,'L = '+mm(g.value),5.2,108,'navy');
  center(218,51,'Принятая длина связи. Базу L согласовать.',2.9,153);
  line(54,58,381,58,.28);
  for(const [x,sign] of [[54,1],[381,-1]]){
    const u=a=>x+sign*a;
    const seg=(a,b,c,e,w=.42)=>line(u(a),b,u(c),e,w);
    const box=(a,b,c,e)=>rect(Math.min(u(a),u(a+c)),b,c,e,.46);
    seg(0,55,0,101,.18);seg(0,58,6,56.9);seg(0,58,6,59.1);
    seg(-16,77,-11,72);seg(-16,89,-11,94);seg(-16,77,-16,89);
    for(const y of [72,94]){
      seg(-11,y,18,y);seg(18,y,27,y===72?75:91);
      seg(27,y===72?75:91,67,y===72?75:91);
    }
    circle(x,83,5.2,.46);seg(-10,83,10,83,.17);
    seg(27,75,27,91);seg(60,75,60,91);seg(67,75,67,91);
    box(42,73.5,27,19);
    seg(69,76.5,sign===1?160:154,76.5);
    seg(69,89.5,sign===1?160:154,89.5);
    center(x,108,sign===1?'А   /   АКБ (-)':'Б   /   АКБ (+)',3,49);
    // Side elevation of the blade and insulated termination.
    box(-16,127,35,3.5);
    seg(19,127,27,120);seg(19,130.5,27,136);box(27,120,40,16);
    box(42,118.5,27,19);
    seg(69,121.5,sign===1?160:154,121.5);seg(69,134.5,sign===1?160:154,134.5);
    seg(-5,127,-5,130.5,.18);seg(5,127,5,130.5,.18);
  }
  for(const x of [214,227])for(const y of [83,128]){
    line(x,y-6.5,x-2,y-2);line(x-2,y-2,x+2,y+2);line(x+2,y+2,x,y+6.5);
  }
  for(const [x,y,pos] of [[73,72,2],[110,73.5,3],[166,76.5,1]]){
    line(x,y,x+7,66);line(x+7,66,x+19,66);
    center(x+13,64.5,pos,3.3,9,'navy');
  }
  text(28,147,'Вид сбоку. Взаимный угол лопаток, длина зачистки и положение изоляции показаны условно.',3,375);
  grid(27,153,[20,142,40,179],['Поз.','Состав','Кол-во','Примечание'],
    [['1',d.wire,'1 отрез','Длина отреза после согласования оконцевания'],
     ['2',d.title,'2 шт.','Одинаковые наконечники с обеих сторон'],
     ['3','Изоляция мест опрессовки','2 места','Материал, цвет и длину уточнить']],3,8.4,[1,3]);
  const dims=d.tip?.dimensions_mm;
  text(27,195,dims?'Справочно по каталогу ДКС, мм. Отверстие '+fmt(dims.E)+'    Длина '+fmt(dims.J)+'    Ширина лопатки '+fmt(dims.D)+'    Трубка, диаметр внутри '+fmt(dims.A):
    'Выбор наконечников и соответствие крепежу АКБ требуют согласования.',3.1,380,'navy');
  text(27,204,'Перемычки в каждой линейке   '+ranges(g.numbers),3.1,380);
  text(27,214,'1. Проверить сечение, крепёж, зазоры, изгиб и доступность соединения по месту.',3.15,380);
  text(27,223,'2. Согласовать базу длины L, угол лопаток, цвет и маркировку. Допуски не назначены.',3.15,380);
  text(27,232,'3. Технологию опрессовки, глубину ввода жилы и контроль соединения задаёт изготовитель.',3.15,380);
  text(27,243,g.source==='Замер !'?'Внимание. Длина по замеру меньше геометрической трассы. Проверить замер.':
    'Длина связи не определяет длину раскроя. Не передавать в производство без утверждения.',3.3,380,'alert');
  return p;
}


// Schematic rather than a mounting drawing. Row zero faces the front.
// Keep each page's entity count independent of angles and missing data.
function diagram(d,layer,n){
  const first=layer[0],last=layer.at(-1),o=d.o;
  const p=sheet('СХ','03-plan-'+pad(n+1),'Схема соединений   /   ярус '+(first.tier+1+(first.offset||0)),
    'Корпус '+(first.unit+1)+' в линейке   /   АКБ '+first.num+'-'+last.num+'   /   '+d.order);
  const x0=33,y0=54,w=369,h=159;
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
  p.text(28,42,'Вход    '+a+'    >    АКБ '+first.num+' (+)'+transition(first.num-2),3.7,175,'navy');
  p.text(224,42,'Выход    АКБ '+last.num+' (-)    >    '+b+transition(last.num-1),3.7,180,'navy');
  p.rect(27,48,381,172,.35);
  p.center(217.5,227,'ФАСАД   /   ВИД СВЕРХУ',3.1,120,'muted');
  p.text(28,236,d.pole+'    /    '+d.pins,3.1,378);
  p.text(28,245,first.pins?'П01 и далее обозначают позиции в ведомости. Линии показывают порядок соединения, без привязки трассы.':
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

export function kdPages(d){
  const pages=chunks(d.groups,12).map((part,i)=>listPage(d,part,i));
  pages.push(...chunks(d.links,20).map((part,i)=>schedule(d,part,i)));
  const layers=[];
  for(const c of d.o.cells){
    const first=layers.at(-1)?.[0];
    if(!first||c.unit!==first.unit||c.tier!==first.tier||layers.at(-1).length===16)layers.push([]);
    layers.at(-1).push(c);
  }
  pages.push(...layers.map((l,i)=>diagram(d,l,i)),...d.groups.map((g,i)=>assembly(d,g,i)));
  pages.forEach((p,i)=>stamp(p,d,i+1,pages.length));
  return pages;
}

// Reproducible, empty CAD forms for the offline template compiler.
export function formSizes(){
  const o={count:1,blocks:[[1]],settings:{},id:'',cells:[],edges:[]};
  const d={o,groups:[],links:[],s:{},total:0};
  const forms=[listPage(d,[],0),schedule(d,[],0),assembly(d,{numbers:[]},0)];
  for(let n=1;n<=16;n++){
    const layer=Array.from({length:n},(_,i)=>({row:0,col:i,num:i+1}));
    o.cols=n;d.links=layer.map(()=>({code:''}));
    forms.push(diagram(d,layer,0));
  }
  return forms.map(p=>{
    stamp(p,d,1,1);
    return ['L','C','T'].map(t=>p.entities.filter(e=>e[0]===t).length);
  });
}
