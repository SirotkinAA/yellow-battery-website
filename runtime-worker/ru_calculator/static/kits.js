import {composition,compare,overlap,fromPlan,normal,parseCatalog,rank} from './kit-match.js';

const $=id=>document.getElementById('kit'+id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:3});
const meters=stat=>(stat.missing?'≥ ':'')+fmt(stat.total/1000)+' м';
const signed=n=>n>0?'+'+n:n<0?'−'+(-n):'·';
const count=(value,caption)=>caption+' · '+value;
const isCopy=k=>k.sources.length>1||k.repeats.length>0;
const filters=[
  ['copies','Дубли состава',isCopy],
  ['files','Копии файла',k=>k.copies>0],
  ['name','Разное под одним именем',k=>k.conflicts.length>0],
  ['lengths','Те же длины',k=>k.similar.length>0]
];
function options(el,rows){
  el.replaceChildren(...rows.map(([value,text])=>new Option(text,value)));
}
function searchKey(s){
  // Handle commonly interchanged Latin and Cyrillic letters in filenames.
  const letters={A:'А',B:'В',C:'С',E:'Е',H:'Н',K:'К',M:'М',O:'О',P:'Р',T:'Т',X:'Х'};
  return normal(s).replace(/[ABCEHKMOPTX]/g,c=>letters[c]).replace(/[_\s]+/g,' ');
}
function description(k){
  return [k.code,k.box,k.sections.join('/')+' мм²',k.stat.qty+' шт.',meters(k.stat)].join(' · ');
}
function showSources(kit){
  const files=new Set();
  return `<details><summary>Исходные ведомости · ${kit.sources.length} <span>⌄</span></summary>${kit.sources.map(s=>{
    const same=files.has(s.file);
    files.add(s.file);
    return `<div class="kitSource"><b>${esc(s.id)} · ${esc(s.name)}</b>
      <small>${esc([s.folder,s.scope,s.date,s.check,same?'Повтор файла '+s.file:''].filter(Boolean).join(' · '))}</small>
      ${esc([s.power,s.switch,s.fuses].filter(Boolean).join(' · '))}</div>`;
  }).join('')}</details>`;
}
function related(kit,kind,caption){
  if(!kit[kind].length)return '';
  const names=new Set(kit.sources.map(s=>s.name.toLowerCase()));
  const title=k=>{
    const s=k.sources.find(s=>names.has(s.name.toLowerCase()));
    return s?.name||k.sources[0].name;
  };
  return `<div class="kitLinks ${kind}">${caption} ${kit[kind].map(k=>
    `<button data-compare="${k.code}" title="${esc(title(k))}" aria-label="Сравнить с ${k.code}">${k.code} ↗</button>`).join('')}</div>`;
}
function compareTable(base,kit,onlyChanges){
  const result=compare(base||composition([]),kit.stat);
  const items=result.rows.filter(x=>!base||!onlyChanges||x.delta);
  const labels=base?['Было',kit.code,'Δ, шт.']:['Шт.'];
  const header=['Длина, мм','мм²','Концы А → Б','Метка',...labels];
  const lengths=base?overlap(base.lengths,kit.stat.lengths):0;
  let html='';
  if(base){
    const text=result.equal?'Совпадение по заполненным полям':result.geometry?'Длины и количество совпадают':
      base.missing||base.partial||kit.stat.partial?'Неполные данные':'Разные составы';
    html=`<div class="kitDelta"><b>${text}</b><span>По длине ${lengths} шт.</span>
      <span>Без изменений ${result.same}</span><strong class="plus">+${result.added}</strong><strong class="minus">−${result.removed}</strong></div>`;
  }
  if(!items.length)return html+'<p>В записанных строках отличий нет.</p>';
  const shared=(r,side)=>r['shared_'+side]?' (общий '+r['shared_'+side]+')':'';
  return html+`<div class="kitScroll"><table><thead><tr>${header.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
    <tbody>${items.map(({line:r,before,after,delta})=>{
      const a=(r.end_a||'?')+shared(r,'a'), b=(r.end_b||'?')+shared(r,'b');
      const both=a===b&&a!=='?'?a+' × 2':a+' → '+b;
      const style=!base||!delta?'':delta>0?'plus':'minus';
      return `<tr class="${style}"><td>${r.length_mm?fmt(r.length_mm):'?'}</td>
        <td>${r.mm2?fmt(r.mm2):'?'}<small>${esc(r.wire||'?')}</small></td>
        <td>${esc(both)}<small class="kitMark">${esc(r.mark||'')}</small></td><td>${esc(r.mark||'—')}</td>
        ${base?`<td>${before||'—'}</td>`:''}<td>${after||'—'}</td>
        ${base?`<td>${signed(delta)}</td>`:''}</tr>`;
    }).join('')}</tbody></table></div>`;
}

export function createKitCatalog(getPlan){
  const dialog=$('Dialog'), list=$('List'), order=$('Order'), ref=$('Base');
  let catalog=null, byCode=new Map(), calc=null, selected=null, visible=[], compareMode=false, revision=0;
  function refresh(){
    const ctx=getPlan();
    calc=ctx&&{...ctx,stat:composition(fromPlan(ctx.plan,ctx.overrides,ctx.section,ctx.bolt),ctx.wire)};
    let title='Сравнить с каталогом';
    if(catalog&&calc){
      for(const k of catalog.kits)k.score=rank(k,calc.stat,calc);
      const n=catalog.kits.filter(k=>k.score===100).length;
      const same=catalog.kits.filter(k=>!calc.stat.missing&&k.stat.geometry===calc.stat.geometry).length;
      if(n)title='Совпадают строки · '+n;
      else if(same)title='Совпадают длины · '+same;
      else title='Сравнить с каталогом · '+catalog.recorded;
    }
    $('Match').querySelector('span').textContent=title;
    if(dialog.open&&catalog)reset();
  }
  function report(error){
    $('Error').textContent=error;
    $('Error').hidden=!error;
  }
  function load(raw){
    const data=parseCatalog(JSON.parse(raw));
    for(const k of data.kits)k.search=searchKey(k.search);
    catalog=data;
    byCode=new Map(catalog.kits.map(k=>[k.code,k]));
    const all=catalog.kits;
    const boxes=[...new Set(all.map(k=>k.box))].sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));
    const sizes=[...new Set(all.flatMap(k=>k.sections))].sort((a,b)=>a-b);
    const queues=[...new Set(all.map(k=>k.queue))];
    options($('Box'),[['','Все корпуса'],...boxes.map(x=>[x,x])]);
    options($('Section'),[['','Все сечения'],...sizes.map(x=>[x,fmt(x)+' мм²'])]);
    options($('Queue'),[['','Все статусы'],...queues.map(x=>[x,count(all.filter(k=>k.queue===x).length,x)])]);
    options($('Flag'),[['','Все записи'],...filters.map(([id,text,test])=>[id,count(all.filter(test).length,text)])]);
    $('Summary').textContent=`${data.asOf} · Ведомости ${data.count} · Составы ${data.recorded} · Копии файлов ${data.count-data.unique} · Спорные имена ${data.clashes}`;
    $('Empty').hidden=true;$('Workspace').hidden=false;
    $('Load').textContent='Заменить файл';
    report('');refresh();
  }
  function reset(){
    for(const id of ['Search','Box','Section','Queue','Flag'])$(id).value='';
    $('Diff').checked=false;
    order.options[1].disabled=!calc;
    order.value=compareMode&&calc?'plan':'source';
    const items=[['','Без сравнения']];
    if(calc)items.push(['plan','Текущая раскладка · 1 линейка']);
    const sorted=[...catalog.kits].sort((a,b)=>a.code.localeCompare(b.code,'ru',{numeric:true}));
    options(ref,[...items,...sorted.map(k=>[k.code,description(k)])]);
    ref.value=compareMode&&calc?'plan':'';
    selected=null;
    filter();
  }
  function filter(){
    const query=searchKey($('Search').value).split(' ').filter(Boolean);
    const box=$('Box').value,section=Number($('Section').value),queue=$('Queue').value;
    const flag=filters.find(([id])=>id===$('Flag').value)?.[2];
    visible=catalog.kits.filter(k=>(!box||box===k.box)&&(!section||k.sections.includes(section))&&
      (!queue||k.queue===queue)&&(!flag||flag(k))&&query.every(q=>k.search.includes(q)));
    if(order.value==='plan')visible.sort((a,b)=>b.score-a.score);
    if(order.value==='code')visible.sort((a,b)=>a.code.localeCompare(b.code,'ru',{numeric:true}));
    $('Count').textContent=`${visible.length} из ${catalog.kits.length}`;
    list.innerHTML=visible.map(k=>{
      const chips=[];
      if(k.sources.length>1)chips.push('×'+k.sources.length);
      if(k.conflicts.length)chips.push('Имя');
      if(order.value==='plan'&&k.score===100)chips.push('Совпадает');
      return `<button data-select="${k.code}"><span><b>${k.code} · ${esc(k.box)}</b><em>${chips.join(' · ')}</em></span>
        <small>${k.sections.join('/')} мм² · ${k.stat.qty} шт. · ${meters(k.stat)}</small>
        <small>${esc(k.sources[0].name)}</small></button>`;
    }).join('');
    list.scrollTop=0;
    choose(visible[0]);
  }
  function choose(k){
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    selected=k;
    $('Compare').hidden=!k;$('Refs').hidden=!k;
    $('Pane').scrollTop=0;
    if(!k){
      $('Card').innerHTML='<h3>По этим условиям ничего не найдено</h3><p>Измените запрос или сбросьте фильтры.</p>';
      $('Table').replaceChildren();return;
    }
    list.querySelector('[data-select="'+k.code+'"]').setAttribute('aria-pressed','true');
    for(const option of ref.options)option.disabled=option.value===k.code;
    if(ref.value===k.code)ref.value='';
    $('Card').innerHTML=`<div class="kitHeading"><strong>${k.code} · ${esc(k.box)}</strong><span>${esc(k.queue)}</span></div>
      <div class="kitName">${esc(k.sources[0].name)}</div>
      <div class="kitTotals"><b>${k.stat.qty} шт.</b><b>${meters(k.stat)}</b>
      <span>${esc(k.wire||'Марка не задана')} · ${k.sections.join('/')} мм²</span>
      <span>Ведомости ${k.sources.length} · Копии ${k.copies}</span></div>
      ${related(k,'repeats','Те же строки')}
      ${related(k,'conflicts','То же имя, другой состав')}
      ${related(k,'similar','Те же длины и количество')}`;
    $('Refs').innerHTML=showSources(k)+`<details><summary>Как определяются дубли <span>⌄</span></summary>
      <p>Порядок строк не важен. Количество одинаковых изделий суммируется. Сверяем марку провода, сечение, длину, оба конца, общий контакт и метку. Прочерк в метке означает, что она не указана. Копии определены при разборе исходных файлов.</p>
      <p>Разные шкафы и защита могут использовать одни и те же перемычки. Перед выпуском проверьте схему, выводы, базу измерения длины, направление наконечников и цвета. Сравнение не меняет спецификацию.</p></details>`;
    showDiff();
  }
  function showDiff(){
    const k=selected,other=byCode.get(ref.value);
    const plan=ref.value==='plan'?calc:null;
    const base=plan?.stat||other?.stat;
    $('Diff').parentElement.hidden=!base;
    let note='';
    if(plan){
      const stat=plan.stat;
      note=`<div class="kitNote">${esc(plan.box+' · '+plan.model)} · ${plan.series} АКБ · ${esc(plan.topology)}
        <br>На одну линейку · ${stat.qty} шт. · ${meters(stat)}. Линеек в заказе · ${plan.strings}.
        Выводы к шине в расчёт длин не входят, в ведомости они могут быть учтены.
        ${stat.missing?'Без длины '+stat.missing+' шт. ':''}
        ${!plan.section?'Не задано сечение. ':''}${!plan.bolt?'Наконечники не выбраны. ':''}Цвета по раскладке не заданы.</div>`;
    }else if(other){
      const names=new Set(k.sources.map(s=>s.name.toLowerCase()));
      const collision=other.sources.find(s=>names.has(s.name.toLowerCase()));
      note=`<div class="kitNote">${other.code} → ${k.code} · ${esc(other.sources[0].name)}
        ${collision?' <br>Общее имя · '+esc(collision.name):''}</div>`;
    }
    $('Table').innerHTML=note+compareTable(base,k,$('Diff').checked);
  }
  function open(mode){
    compareMode=mode;
    dialog.showModal();
    refresh();
    if(catalog&&window.innerWidth>740)$('Search').focus();
  }
  document.getElementById('openKits').onclick=()=>open(false);
  $('Match').onclick=()=>open(true);
  $('Close').onclick=()=>dialog.close();
  $('Reset').onclick=reset;
  $('Search').oninput=filter;
  for(const id of ['Box','Queue','Flag','Section'])$(id).onchange=filter;
  order.onchange=()=>{if(order.value==='plan')ref.value='plan';filter()};
  list.onclick=e=>{
    const button=e.target.closest('[data-select]');
    if(button)choose(byCode.get(button.dataset.select));
  };
  $('Card').onclick=e=>{
    const button=e.target.closest('[data-compare]');
    if(button){ref.value=button.dataset.compare;showDiff()}
  };
  ref.onchange=$('Diff').onchange=showDiff;
  $('Load').onclick=$('Browse').onclick=()=>$('File').click();
  $('File').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    const id=++revision;
    e.target.value='';
    if(file.size>5*1024*1024)return report('Откройте каталог JSON объёмом до 5 МБ.');
    try{
      const data=await file.text();
      if(id===revision)load(data);
    }catch{
      if(id===revision)report('Не удалось прочитать файл. Выберите YELLOW-catalog.json из выгрузки каталога.');
    }
  };
  $('Clear').onclick=()=>{
    revision++;
    catalog=null;byCode.clear();selected=null;visible=[];
    for(const id of ['Card','Table','Refs','List','Box','Queue','Flag','Section','Base'])$(id).replaceChildren();
    $('Search').value='';
    $('Summary').textContent='Сверка составов на этом устройстве';
    $('Load').textContent='Открыть файл';
    $('Empty').hidden=false;$('Workspace').hidden=true;
    report('');refresh();
  };
  // Never send the catalogue, filter terms or selected source to the calculator.
  if(['127.0.0.1','localhost'].includes(location.hostname)){
    fetch('/calc/kits.json',{headers:{'X-Yellow-Catalog':'local'}})
      .then(r=>r.ok?r.text():null)
      .then(text=>{if(text&&!revision)load(text)})
      .catch(()=>{if(!revision)report('Локальный каталог недоступен. Выберите файл вручную.')});
  }
  return {refresh};
}
