import {arrange, widths} from './plan.js';
import {settingsFor,measure,summarize} from './routes.js';
import {rackMounts} from './diagram.js';

const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:d});
const rub=n=>n==null?'Нет цены':fmt(n)+' ₽';
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const unitMoney=n=>Math.round((n+Number.EPSILON)*100)/100;
const sections=[6,10,16,25,35,50,70,95,120];
const boxKey=o=>o.type==='rack'?o.id:o.id+' / '+o.levels+' яр.';
const batKey=a=>a.custom?'Своя АКБ · '+a.id:a.id;
const cableKey=s=>'ПУГВ '+s+' мм²';
const lugKey=s=>'Наконечник '+s+' мм²';
const alternate=amps=>'Защита по проекту · '+amps+' А';
const lineGear=c=>c?{status:c.pair.status,holder:c.pair.holder?.id,fuse:c.pair.fuse?.id,amps:c.fuse}:null;
const missing='Требуется подбор защиты';
const qValue=(m,key)=>m.prices.get(key)??null;

export function quote(a,o,summary,m){
  const n=a.strings,count=a.total-n,gear=a.gear,main=a.mainGear;
  const rows=new Map(),add=(k,q)=>rows.set(k,(rows.get(k)||0)+q);
  add(batKey(a),a.total);
  add(boxKey(o),o.count);
  if(o.type==='rack'){
    const mode=o.rackMount??m.rackMount??'box';
    add(rackMounts[mode].price,mode==='vertical'?1:n);
  }
  let uncertain=false;
  for(const [g,qty] of [[gear,n],[main,1]]){
    if(!g)continue;
    if(g.status==='blocked'||!g.holder||!g.fuse){
      if(g.amps)add(alternate(g.amps),qty);else add(missing,qty);
      uncertain=true;
    }else{
      add(g.holder,qty);
      if(m.poles)add(g.fuse,qty*m.poles);else add('Укажите число вставок на ПВР',qty);
      if(g.status!=='preliminary')uncertain=true;
    }
  }
  let material=null,jumpers=count?null:0;
  const pricesMissing=[];
  let subtotal=0;
  for(const [key,q] of rows){
    const value=qValue(m,key);
    if(value==null)pricesMissing.push(key);else subtotal+=q*value;

  }
  if(count){
    if(!a.section||!summary||summary.unknown){
      const label=!a.section?'Сечение провода':'Длины перемычек';
      pricesMissing.push(label);
    }else{
      const k=cableKey(a.section),l=lugKey(a.section);
      const cable=qValue(m,k),lug=qValue(m,l);
      if(cable==null)pricesMissing.push(k);
      if(lug==null)pricesMissing.push(l);
      if(!m.factor)pricesMissing.push('Коэффициент РРЦ');
      if(cable!=null&&lug!=null){
        material=cable*summary.total/1000+lug*count*2;
        if(m.factor)jumpers=unitMoney(material*m.factor);
      }
    }
  }
  return {jumpers,price:pricesMissing.length?null:unitMoney(subtotal+jumpers),
    uncertain,pricesMissing};
}

export function variants(groups,gap,m){
  const result=[];
  for(const g of groups){
    for(const o of g.options){
      const width=widths(o)[0];
      const plan=measure(arrange(o,width,false,false,1),g.battery,gap,settingsFor(g.battery,o));
      const {unknown,total}=summarize(plan);
      for(const a of g.candidates){
        if(!a.section&&g.series>1)continue;
        const n=a.strings,boxes=o.count*n;
        const cable={total:total*n,unknown:unknown*n};
        const q=quote(a,{...o,count:boxes},cable,m);
        const batteryKg=a.total*g.battery.kg, mass=o.weight??m.weight?.get(boxKey(o));
        result.push({key:a.key,id:a.id,series:g.series,strings:n,total:a.total,minutes:a.time.minutes,
          box:o.id,nonstandard:!!o.nonstandard,kind:o.type,levels:o.levels,boxes,area:o.area*n,batteryKg,section:a.section,
          weight:mass==null?null:mass*boxes+batteryKg,length:unknown?null:cable.total,
          price:q.price,uncertain:q.uncertain,
          protection:[a.gear,a.mainGear].filter(Boolean).map(x=>(x.amps||'—')+' А').join(' / ')});
      }
    }
  }
  return result;
}

export function rank(rows,criterion,kind,byModel){
  const sorted=rows.filter(x=>(!kind||x.kind===kind)&&x[criterion]!=null)
    .sort((a,b)=>a[criterion]-b[criterion]||a.total-b.total||a.area-b.area||a.boxes-b.boxes||
           a.strings-b.strings||a.id.localeCompare(b.id,'ru'));
  if(!byModel)return sorted;
  const seen=new Set();
  return sorted.filter(x=>!seen.has(x.id)&&seen.add(x.id));
}

function numeric(v){
  if(v==null||String(v).trim()==='')return null;
  const n=Number(String(v).trim().replace(',','.'));
  if(!Number.isFinite(n)||n>1e10||n<=0)throw Error('Цены, коэффициенты и масса должны быть положительными.');
  return n;
}
export function imported(text,keys){
  const rows=new Map();
  for(const [i,line] of text.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
    if(!line.trim())continue;
    const cols=line.split(';').map(x=>x.trim().replace(/^"|"$/g,''));
    if(!i&&cols[0]==='Позиция')continue;
    const [key,price,weight]=cols;
    if(!keys.has(key)||cols.length<2||cols.length>3||rows.has(key))throw Error('Неизвестная или повторная позиция в строке '+(i+1)+'. Используйте шаблон.');
    rows.set(key,{price:numeric(price),weight:numeric(weight)});
  }
  if(!rows.size)throw Error('Нет заполненных строк.');
  return rows;
}
function csv(filename,rows){
  const body=rows.map(r=>r.map(x=>String(x??'').replace(/^[=+@-]/,"'$&").replaceAll(';',',').replace(/[\r\n]/g,' ')).join(';')).join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
  link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}

export function createSelection({state,params,calculate,apply,refresh,check}){
  let custom={},market=null,manual=new Map(),draft,shown=[],goods=new Map(),catalog=null;
  let coefficient=null,fx=null,poles=null,scan=[],page=0,result=[],scanId=0;
  const current=()=>state();
  const val=id=>$(id).value;
  const read=id=>val(id)===''?undefined:Number(val(id));
  const spec=id=>$(id).checked;
  const open=id=>$(id).showModal();
  document.querySelectorAll('[data-dismiss]').forEach(x=>x.onclick=()=>x.closest('dialog').close());
  for(const x of sections)$('sectionValue').add(new Option(x+' мм²',x));
  $('sectionValue').value='35';
  for(let i=1;i<=12;i++)$('rangeStrings').add(new Option(i,i));
  $('rangeStrings').value='4';
  function mode(){
    const m=val('sizingMode');
    $('ampBox').hidden=m!=='current';$('sectionBox').hidden=m!=='manual';
    $('ampValue').disabled=m!=='current';$('ampValue').required=m==='current';
    $('replaceBox').hidden=!['current','manual'].includes(m);
    if($('replaceBox').hidden)$('replacement').checked=false;
    $('ratedValue').required=m==='nominal';
    $('sizingHint').textContent=m==='nominal'?'Автономия считается по нагрузке. Ток и сечение — с учётом номинала.':
      m==='current'?'Укажите максимальный ток на одну линейку. Сверим его с мощностью.':
      m==='manual'?'Сечение ниже табличного минимума исключается из спецификации.':'Для заказа проверьте номинал ИБП.';
  }
  $('sizingMode').oninput=()=>{mode();customLabel()};
  $('replacement').oninput=customLabel;
  mode();
  function extra(){
    const mode=val('sizingMode');
    return {...custom,replacement:spec('replacement')||undefined,sizing:{mode,ratedKw:read('ratedValue'),orderKw:read('orderValue'),
      amps:mode==='current'?read('ampValue'):undefined,section:mode==='manual'?read('sectionValue'):undefined}};
  }
  function inputs(root,fields){
    $(root).innerHTML=fields.map(([id,label,kind])=>'<label>'+label+
      '<span class="field"><input id="'+id+'" '+(kind==='name'?'type="text" maxlength="48" pattern="[а-яА-ЯёЁa-zA-Z0-9][а-яА-ЯёЁa-zA-Z0-9 ._×\\-]{0,47}"':
      'type="number" step="'+(kind==='integer'?'1':'any')+'" min="'+(kind==='pin'?'0':kind==='integer'?'1':'.01')+'" max="'+(kind==='integer'?'24':'10000')+'"')+
      (['pin','optional'].includes(kind)?'':' required')+'></span></label>').join('');
  }
  inputs('batFields',[['bName','Модель','name'],['bAh','Ёмкость, А·ч'],['bCells','Элементов по 2 В','integer'],['bX','Ширина X, мм'],['bY','Глубина Y, мм'],['bZ','Высота, мм'],['bKg','Макс. масса, кг']]);
  inputs('batPins',[['bMX','Минус X, мм','pin'],['bMY','Минус Y, мм','pin'],['bPX','Плюс X, мм','pin'],['bPY','Плюс Y, мм','pin']]);
  inputs('boxFields',[['cName','Модель','name'],['cLevels','Ярусы','integer'],['cKg','Масса шкафа, кг','optional'],['cX','Ширина, мм'],['cY','Глубина, мм'],['cZ','Высота, мм'],['sX','Ширина полки, мм'],['sY','Глубина полки, мм'],['sZ','Шаг полок, мм'],['sKg','Нагрузка на полку, кг']]);
  $('bCells').value='6';$('cLevels').max='20';
  function toggleCustom(){
    for(const [key,section] of [['ownBattery','customBatteryFields'],['ownBox','customBoxFields']]){
      $(section).hidden=$(section).disabled=!spec(key);
    }
  }
  $('ownBattery').onchange=$('ownBox').onchange=toggleCustom;
  $('equipment').onclick=()=>{
    $('ownBattery').checked=!!custom.customBattery;$('ownBox').checked=!!custom.customCabinet;
    $('customError').textContent='';toggleCustom();open('customBox');
  };
  const dims=prefix=>['X','Y','Z'].map(k=>read(prefix+k));
  function customLabel(){
    $('equipment').classList.toggle('configured',!!(custom.customBattery||custom.customCabinet));
    const fixed=!!custom.customBattery||spec('replacement');
    $('optimize').disabled=fixed;
    $('optimize').title=fixed?'Для сравнения нужна нагрузка и разрядные таблицы':'';
    const series=document.querySelector('[name=strings]');
    series.options[0].disabled=fixed;
    if(fixed&&series.value==='0')series.value='1';
    document.querySelector('[name=load]').disabled=spec('replacement');
    document.querySelector('[name=minutes]').disabled=fixed;
    document.querySelector('[name=temperature]').disabled=fixed;
  }
  $('customForm').onsubmit=e=>{
    e.preventDefault();
    const next={};
    const fail=msg=>$('customError').textContent=msg;
    if(spec('ownBattery')){
      const b=next.customBattery={name:val('bName').trim(),cells:read('bCells'),capacity:read('bAh'),size:dims('b'),kg:read('bKg'),ft:spec('isFT')};
      const pins=['bMX','bMY','bPX','bPY'].map(read);
      if(pins.some(x=>x!=null)){
        if(pins.some(x=>x==null)||pins.some((x,i)=>x>b.size[i%2])||Math.hypot(pins[0]-pins[2],pins[1]-pins[3])<1)
          return fail('Укажите две разные клеммы в пределах габаритов АКБ.');
        if(b.ft&&Math.max(pins[1],pins[3])>b.size[1]/2)return fail('У FT клеммы должны находиться у передней стороны.');
        b.minus=pins.slice(0,2);b.plus=pins.slice(2);
      }
      if(Math.min(...b.size)<10)return fail('Размер АКБ должен быть не меньше 10 мм.');
    }
    if(spec('ownBox')){
      const c=next.customCabinet={name:val('cName').trim(),levels:read('cLevels'),dimensions:dims('c'),shelf:dims('s'),shelfKg:read('sKg'),kg:read('cKg')};
      if(Math.min(...c.dimensions,...c.shelf)<10||c.shelf.some((x,i)=>x>c.dimensions[i])||c.levels*c.shelf[2]>c.dimensions[2])return fail('Проверьте габариты полки и высоту всех ярусов.');
    }
    custom=next;customLabel();$('customBox').close();invalidate();
    apply(!!custom.customCabinet);
  };
  function collect(c){
    if(c)catalog=c;
    if(!catalog)return;
    const b=custom.customBattery,h=custom.customCabinet;
    goods=new Map([
      ['АКБ',[...(b?['Своя АКБ · '+b.name]:[]),...catalog.batteries]],
      ['Шкафы',[...(h?['Свой шкаф · '+h.name+' / '+h.levels+' яр.']:[]),...catalog.cabinets.map(([k,l])=>k+' / '+l+' яр.')]],
      ['Стеллажи',catalog.racks],
      ['Кабель, ₽/м',sections.map(cableKey)],['Наконечники, ₽/шт.',sections.map(lugKey)],
      ['ПВР и вставки',catalog.gear],['Защита по проекту',[...Object.values(rackMounts).map(x=>x.price),...[40,50,63,80,100,125,160,200,250,315,355,400,500,630].map(alternate)]]
    ]);
  }
  const allKeys=()=>new Set([...goods.values()].flat());
  function book(entries=merged(),factor=coefficient,rate=fx,links=poles){
    const m={prices:new Map(),weight:new Map(),factor,poles:links,rackMount:current().rackMount??'box'};
    for(const r of market?.prices||[]){
      const exchange=r.currency==='RUB'?1:r.currency==='USD'?rate:null;
      if(exchange&&r.amount_minor>0)m.prices.set(r.model_id,unitMoney(r.amount_minor*exchange/100));
    }
    for(const [k,r] of entries)for(const [key,map] of [['price',m.prices],['weight',m.weight]])
      if(r[key]!=null)map.set(k,r[key]);
    return m;
  }
  function quoteNow(){
    const {data,plan,lengths}=current();
    if(!plan||!data?.selected)return null;
    return quote({...data.selected,section:data.section,gear:lineGear(data.branch),mainGear:lineGear(data.main)},plan,summarize(plan,lengths),book());
  }
  function info(){
    const {data,plan}=current();
    const el=$('selectionInfo');
    if(!data?.selected||$('system').hidden){el.hidden=true;return}
    const s=data.sizing,q=quoteNow(),b=data.battery;
    el.hidden=false;
    const props=[];
    if(plan?.shelf)props.push('Нижний ярус до '+plan.firstLevel+' АКБ, остальные до '+plan.perLevel+(plan.separateBay?' · отдельный отсек ПВР':''));
    if(b?.ft)props.push('FT · клеммы вперёд');
    if(b?.custom)props.push('Своя АКБ · автономия и предельный ток не проверены');
    if(s.requested&&s.conflict)props.push('Задано '+s.requested+' мм². '+(s.minimum?'Минимум по таблице '+s.minimum+' мм².':'Вне рабочего ряда.'));
    el.innerHTML='<div class="facts"><span>Ток линейки <b>'+(s.current==null?'не задан':fmt(s.current)+' А')+'</b></span>'+
      '<span>Сечение <b>'+(data.section?data.section+' мм²':'Нужна проверка')+'</b></span>'+
      (q?.jumpers!=null&&data.links?'<span>РРЦ перемычек <b>'+rub(q.jumpers)+'</b></span>':'')+
      (q?.price!=null?'<span>'+(current().ups?'Без кабелей до ИБП':'Комплект')+' <b>'+rub(q.price)+'</b></span>':'')+'</div>'+
      '<small class="engNote">'+esc([...props,...s.warnings].join(' · '))+'</small>';
  }
  function summary(){
    const q=quoteNow();if(!q)return [];
    return [['РРЦ перемычек','Отдельно от выводов',rub(q.jumpers)],
      ['Оценка комплекта','АКБ, корпуса, защита и перемычки'+(current().ups?' · без кабелей до ИБП':''),q.price==null?'Нет данных · '+q.pricesMissing.join(', '):rub(q.price)]];
  }

  let watched=null,watchRevision='',watchBusy=false,importedRows=new Map(),sourceLabel='';
  const merged=()=>new Map([...importedRows,...manual]);
  function source(){
    const dates=[...new Set((market?.prices||[]).map(r=>r.price_date))].sort();
    const last=dates.length?'Прайс АКБ · '+dates[0]+(dates.length>1?' – '+dates.at(-1):'')+'. Проверяем обновления в кабинете каждую минуту.':'Цены для этого расчёта вводятся вручную или из CSV.';
    $('accessNote').textContent=watched?'CSV · автообновление':dates.length?'Прайс АКБ · '+dates.at(-1):'Цены для этой вкладки';
    $('accessNote').hidden=!watched&&!dates.length;
    $('marketSource').textContent=[last,sourceLabel,'Ручные цены имеют приоритет.'].filter(Boolean).join(' ');
    $('fxLabel').hidden=!market?.prices?.some(r=>r.currency==='USD');
    $('watchPrices').textContent=watched?'Отключить файл':'Следить за CSV';
  }
  function saveGrid(){
    for(const input of $('priceGrid').querySelectorAll('input[data-dirty]')){
      const key=shown[Number(input.dataset.index)],field=input.dataset.value;
      if(!input.validity.valid)throw Error('Проверьте поля ввода.');
      const v=numeric(input.value);
      const obj={...draft.get(key)};
      if(v==null)delete obj[field];else obj[field]=v;
      if(Object.keys(obj).length)draft.set(key,obj);else draft.delete(key);
    }
  }
  function grid(){
    const type=val('goodsType');
    const m=book(new Map([...importedRows,...draft]),coefficient,read('fxRate'),poles);
    shown=goods.get(type)||[];
    const isBox=k=>goods.get('Шкафы').includes(k);
    const field=(k,i,f)=>{
      const def=(f==='price'?m.prices:m.weight).get(k);
      return '<input type="number" step="any" min="0.001" max="10000000000" aria-label="'+esc(k)+(f==='price'?' · цена':' · масса')+'" value="'+(draft.get(k)?.[f]??'')+'" placeholder="'+(def!=null?fmt(def):'—')+'" data-index="'+i+'" data-value="'+f+'">';
    };
    $('priceGrid').innerHTML='<table><thead><tr><th>Позиция</th><th>Цена, ₽</th><th>Масса, кг</th></tr></thead><tbody>'+
      shown.map((k,i)=>'<tr><td>'+esc(k)+'</td><td>'+field(k,i,'price')+'</td><td>'+(isBox(k)?field(k,i,'weight'):'—')+'</td></tr>').join('')+'</tbody></table>';
    $('priceGrid').scrollTop=0;
  }
  $('priceGrid').oninput=e=>{e.target.dataset.dirty='1'};
  const priceError=e=>$('marketMessage').textContent=e.message;
  $('goodsType').onchange=()=>{try{saveGrid();grid()}catch(e){priceError(e)}};
  $('fxRate').onchange=$('goodsType').onchange;
  const draftStart=()=>{
    draft=new Map(manual);
    $('multiple').value=coefficient??'';$('fxRate').value=fx??'';$('poles').value=poles??'';
  };
  function openMarket(group){
    collect();draftStart();
    const {plan,data}=current();
    const q=quoteNow();
    if(q&&plan&&data?.selected&&!$('system').hidden){
      const ids=[batKey(data.selected),boxKey(plan),...q.pricesMissing];
      if(data.section)ids.push(cableKey(data.section),lugKey(data.section));
      if(plan.type==='rack')ids.push(rackMounts[plan.rackMount??'box'].price);
      for(const c of [data.branch,data.main].filter(Boolean)){
        if(c.pair.status!=='blocked'&&c.pair.holder)ids.push(c.pair.holder.id,c.pair.fuse.id);
        else ids.push(alternate(c.fuse));
      }
      const keys=allKeys();
      goods=new Map([['Текущий состав',[...new Set(ids.filter(k=>keys.has(k)))]],...goods]);
    }
    $('goodsType').replaceChildren(...[...goods.keys()].map(k=>new Option(k,k)));
    if(group&&goods.has(group))$('goodsType').value=group;
    $('marketMessage').textContent=q?.pricesMissing.length?'Нужно заполнить · '+q.pricesMissing.join(', '):'';
    grid();source();open('marketBox');
  }
  $('market').onclick=$('editPrices').onclick=()=>openMarket();
  $('marketTemplate').onclick=()=>csv('YELLOW-RU-prices.csv',[['Позиция','Цена в рублях','Масса шкафа в кг'],...[...allKeys()].map(k=>[k,'',''])]);
  function changedPrices(){
    invalidate();source();info();
    if(!$('system').hidden)refresh();
  }
  $('saveMarket').onclick=()=>{
    try{
      saveGrid();
      if(!$('multiple').reportValidity()||!$('fxRate').reportValidity())return;
      const next=[numeric(val('multiple')),numeric(val('fxRate')),numeric(val('poles'))];
      [coefficient,fx,poles]=next;
      manual=draft;$('marketBox').close();changedPrices();
    }catch(e){priceError(e)}
  };
  $('clearMarket').onclick=()=>{
    manual=new Map();importedRows=new Map();watched=null;sourceLabel='';coefficient=fx=poles=null;
    draftStart();grid();changedPrices();$('marketMessage').textContent='Локальные цены очищены.';
  };
  $('marketImport').onclick=()=>$('sheetFile').click();
  async function loadFile(f,handle=null){
    if(f.size>150000)throw Error('CSV превышает 150 КБ.');
    const text=await f.text();
    const rows=imported(text,allKeys());
    if(handle&&handle!==watched)return;
    if(!handle)watched=null;
    if($('marketBox').open)saveGrid();
    importedRows=rows;watchRevision=f.lastModified+'-'+f.size;
    sourceLabel='CSV · '+rows.size+' строк · '+new Date(f.lastModified).toLocaleString('ru-RU')+(handle?' · проверка каждую минуту.':'.');
    changedPrices();
    if($('marketBox').open){grid();$('marketMessage').textContent='Цены обновлены. '+sourceLabel}
  }
  $('sheetFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{await loadFile(f)}catch(err){priceError(err)}
  };
  $('watchPrices').hidden=typeof window.showOpenFilePicker!=='function';
  $('watchPrices').onclick=async()=>{
    if(watched){watched=null;sourceLabel='CSV · автопроверка отключена.';source();return}
    try{
      const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Прайс CSV',accept:{'text/csv':['.csv']}}]});
      watched=handle;await loadFile(await handle.getFile(),handle);
    }catch(e){if(e.name!=='AbortError'){watched=null;priceError(e);source()}}
  };
  async function poll(){
    if(!watched||watchBusy||document.hidden)return;
    watchBusy=true;
    const h=watched;
    try{
      const f=await h.getFile();
      if(h===watched&&watchRevision!==f.lastModified+'-'+f.size)await loadFile(f,h);
    }catch{
      if(h===watched){
        sourceLabel='Ошибка обновления CSV. Проверьте файл. Используются последние доступные цены.';
        source();$('accessNote').textContent='CSV · ошибка обновления';
      }
    }finally{watchBusy=false}
  }
  setInterval(poll,60000);
  document.addEventListener('visibilitychange',poll);
  function session(value,logout=false){
    if(logout){
      manual.clear();importedRows.clear();watched=null;sourceLabel='';coefficient=fx=poles=null;
      draftStart();
    }
    if(!logout&&JSON.stringify(market)===JSON.stringify(value))return;
    if(logout||(market?.prices&&!value?.prices)){
      if($('marketBox').open)$('marketBox').close();
      $('priceGrid').replaceChildren();$('marketMessage').textContent='';
    }
    market=value;changedPrices();
    if($('marketBox').open){try{saveGrid();grid()}catch(e){priceError(e)}}
  }
  function invalidate(){
    scanId++;scan=[];result=[];
    $('rangeFooter').hidden=true;$('searchRange').disabled=false;
    for(const name of ['bestChoices','comparison','rangeProgress'])$(name).replaceChildren();
  }
  const metrics={area:['Мин. площадь','м²',3],weight:['Мин. масса с корпусами','кг',2],batteryKg:['Мин. масса АКБ','кг',2],price:['Мин. стоимость','₽',2]};
  const metric=(r,k)=>fmt(r[k],metrics[k][2])+' '+metrics[k][1];
  function choose(row){
    if(!row)return;
    $('compareBox').close();
    calculate(row);
  }
  function filter(){
    page=0;
    const by=val('criterion'),kind=val('rangeKind');
    result=rank(scan,by,kind,spec('perModel'));
    const filtered=scan.filter(x=>!kind||x.kind===kind);
    const ready=filtered.filter(x=>x[by]!=null).length;
    $('rangeProgress').textContent=filtered.length?'Проверено '+fmt(filtered.length,0)+' вариантов. По критерию можно сравнить '+fmt(ready,0)+'. '+
      (by==='price'&&ready<filtered.length?'Заполните недостающие цены и число вставок. ':'')+
      (by==='weight'&&ready<filtered.length?'Для части шкафов не указана масса. ':'')+
      (result.some(r=>r.uncertain)?'Защита требует уточнения.':''):'Нет решений с подходящей автономией, размещением и сечением. Проверьте ограничения.';
    const best=[];
    for(const k of ['area','weight','price']){
      const winner=rank(filtered,k,'',false)[0];
      if(winner)best.push([k,winner]);
    }
    $('bestChoices').innerHTML=best.map(([k,r],i)=>'<button data-winner="'+i+'"><small>'+metrics[k][0]+'</small><b>'+metric(r,k)+'</b><span>'+esc(r.id)+' · '+r.strings+' × '+r.series+'<br>'+esc(r.box)+(r.nonstandard?' (нестандартный)':'')+' · '+r.levels+' яр.</span></button>').join('');
    $('bestChoices').querySelectorAll('button').forEach(btn=>btn.onclick=()=>choose(best[Number(btn.dataset.winner)][1]));
    renderPage();
  }
  const head=['АКБ','Линеек × АКБ','Автономия, мин','Корпус','Площадь, м²','Масса, кг','Цена, ₽'];
  function rowData(r){return [r.id,r.strings+' × '+r.series,fmt(r.minutes),r.box+(r.nonstandard?' (нестандартный)':'')+' / '+r.levels+' яр. × '+r.boxes,fmt(r.area,3),fmt(r.weight),fmt(r.price)]}
  function renderPage(){
    const size=10;
    $('rangeFooter').hidden=!result.length;
    $('prevRange').disabled=page===0;$('nextRange').disabled=(page+1)*size>=result.length;
    $('pageRange').textContent=(page+1)+' / '+Math.ceil(result.length/size);
    $('comparison').innerHTML=result.length?'<table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+'<th></th></tr></thead><tbody>'+
      result.slice(page*size,(page+1)*size).map((r,i)=>'<tr>'+rowData(r).map(x=>'<td>'+esc(x)+'</td>').join('')+
        '<td><button data-pick="'+(i+page*size)+'">Выбрать</button></td></tr>').join('')+'</tbody></table>':'';
    $('comparison').querySelectorAll('button').forEach(b=>b.onclick=()=>choose(result[Number(b.dataset.pick)]));
    $('comparison').scrollTop=0;
  }
  $('prevRange').onclick=()=>{page--;renderPage()};
  $('nextRange').onclick=()=>{page++;renderPage()};
  $('exportRange').onclick=async()=>{
    const btn=$('exportRange'),rows=result;
    if(!rows.length||btn.disabled)return;
    btn.disabled=true;
    try{
      const inputs=params();
      const filters=[['АКБ в линейке, от',read('rangeMin')],['АКБ в линейке, до',read('rangeMax')],
        ['Максимум линеек',read('rangeStrings')],['Размещение',$('rangeKind').selectedOptions[0].text],
        ['Критерий',$('criterion').selectedOptions[0].text],['Лучший по каждой модели',spec('perModel')?'Да':'Нет']];
      const {downloadBook,comparison}=await import('./excel.js');
      if(rows===result)await downloadBook('YELLOW-RU-variants',comparison(rows,inputs,filters));
    }catch(e){console.error(e);$('rangeProgress').textContent='Не удалось создать Excel. Повторите выгрузку.'}
    finally{btn.disabled=false}
  };
  for(const name of ['criterion','rangeKind','perModel'])$(name).onchange=()=>{if(scan.length)filter()};
  for(const name of ['rangeMin','rangeMax','rangeStrings'])$(name).oninput=invalidate;
  $('optimize').onclick=()=>{
    if(!check())return;
    const p=params();
    $('compareInput').textContent='Нагрузка '+p.load+(p.unit==='kW'?' кВт':' кВА')+' · '+p.minutes+' мин · '+(p.topology==='midpoint'?'с N, только чётные значения':'без N')+(p.voltage?' · до '+p.voltage+' В':'');
    open('compareBox');
  };
  $('compareBox').addEventListener('close',()=>{if($('searchRange').disabled)invalidate()});
  $('rangeForm').onsubmit=async e=>{
    e.preventDefault();invalidate();
    const id=scanId,lo=read('rangeMin'),hi=read('rangeMax'),p=params(),limit=read('rangeStrings');
    const mid=p.topology==='midpoint';
    const first=lo+(mid&&lo%2?1:0);
    if(first>hi){$('rangeProgress').textContent='Проверьте диапазон. Для N нужно чётное число АКБ.';return}
    const m=book(),rows=[];
    const chunks=[];
    const step=limit>6?2:4;
    for(let i=first;i<=hi;i+=step)chunks.push([i,Math.min(i+step-1,hi)]);
    let revision=null,done=0;
    $('searchRange').disabled=true;
    $('rangeProgress').textContent='Сравниваем варианты…';
    async function batch(){
      while(id===scanId&&chunks.length){
        const [series,scanTo]=chunks.shift();
        const r=await fetch('/calc/calculate',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...p,strings:0,series,scanTo,scanStrings:limit}),signal:AbortSignal.timeout(45000)});
        if(!r.ok)throw Error('Сравнение не завершено. Проверьте параметры и повторите расчёт.');
        const part=await r.json();
        if(id!==scanId)return;
        if(!part.scan||revision&&revision!==part.revision+part.local)throw Error('Данные изменились во время сравнения. Повторите подбор.');
        revision=part.revision+part.local;
        for(const group of part.scan){
          rows.push(...variants([group],p.gap,m));
        }
        done+=scanTo-series+1;
        $('rangeProgress').textContent='Проверено '+done+' из '+(hi-first+1)+' · найдено '+rows.length;
      }
    }
    try{
      await Promise.all([batch(),batch()]);
      if(id===scanId){scan=rows;filter()}
    }catch(e){if(id===scanId){invalidate();$('rangeProgress').textContent=e.message}}
    finally{if(id===scanId)$('searchRange').disabled=false}
  };
  function reset(){
    custom={};customLabel();mode();invalidate();
  }
  source();
  return {extra,info,summary,session,invalidate,collect,reset};
}
