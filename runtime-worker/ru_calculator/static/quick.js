import {arrange, widths} from './plan.js';
import {settingsFor, measure} from './routes.js';
import {diagram} from './diagram.js';

// Use the same scan as "Сравнить решения". Never pick a battery with no
// compatible enclosure just because its electrical result ranks first.
export function quickInputs({load,unit,minutes,series,pf}){
  return (unit==='unknown'?['kW','kVA']:[unit]).map(u=>({
    load:+load,unit:u,minutes:+minutes,series:+series,strings:0,
    ...(u==='kVA'?{pf:+pf}:{}),efficiency:95,temperature:25,cutoff:1.75,
    topology:'two',gap:10,clearance:30,basePercent:50,factor:1,split:false,nonstandard:false
  }));
}
export function quickChoice(groups){
  const options=[];
  for(const g of groups){
    const box=g.options.filter(o=>!o.nonstandard).sort((a,b)=>a.count-b.count||a.area-b.area||a.levels-b.levels)[0];
    if(box)for(const a of g.candidates)options.push({a,box,battery:g.battery});
  }
  return options.sort((x,y)=>x.a.strings-y.a.strings||x.a.time.minutes-y.a.time.minutes||
    x.box.area-y.box.area||x.a.id.localeCompare(y.a.id,'ru'))[0];
}
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2});
const units={kW:'кВт',kVA:'кВА'};
const power=p=>fmt(p.load)+' '+units[p.unit];
const active=p=>p.unit==='kVA'?fmt(p.load*p.pf)+' кВт при PF '+fmt(p.pf):'активная мощность';
const text=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function preview({a,battery,box},p){
  const plan=measure(arrange(box,widths(box)[0],false,false,a.strings),battery,p.gap,settingsFor(battery,box));
  // Both panels may have a drawing in the DOM. Keep gradients local to the preview.
  return diagram({battery,inputs:p},plan,0,'iso',0)
    .replaceAll('id="','id="quick-').replaceAll('url(#','url(#quick-');
}
function solutionMarkup({p,choice}){
  if(!choice)return '<h2>Нет готовой комплектации</h2><p>Для '+power(p)+' на '+fmt(p.minutes)+
    ' мин не нашли подходящее размещение с заданной автономией. Проверьте число АКБ в линейке или уточните параметры ИБП.</p>';
  const {a,box,battery}=choice;
  const blocked=[a.gear,a.mainGear].some(g=>g?.status==='blocked');
  const note='<p class="qNote">'+(blocked?'<strong>Типовая защита не подходит. Потребуется отдельный подбор.</strong>':'')+
    'В расчёте '+a.strings+' × '+p.series+' АКБ. Сверьте число батарей в линейке и схему подключения с паспортом ИБП.'+
    (blocked?'':' Защиту нужно проверить отдельно.')+
    (box.geometry?.braceReview?' Число укосин требует сверки.':'')+
    '<span class="qForPrint">КПД 95 %, температура 25 °C, конец разряда 1,75 В/эл. В сводке учтены только АКБ и размещение.</span></p>';
  const count=box.count*a.strings;
  const kind=box.type==='rack'?'Стеллаж':'Шкаф';
  const dims=d=>d.map(n=>fmt(n)).join(' × ')+' мм';
  const time=fmt(a.time.minutes)+(a.time.upper_minutes?'–'+fmt(a.time.upper_minutes):'');
  const line=(name,value)=>'<div><dt>'+name+'</dt><dd>'+value+'</dd></div>';
  const summary='<section class="qForPrint"><h2>Состав оборудования</h2>'+
    '<table><thead><tr><th>Наименование</th><th>Модель</th><th>Габариты</th><th>Кол-во</th></tr></thead><tbody>'+
    '<tr><td>Аккумулятор</td><td>YELLOW '+text(a.id)+'</td><td>'+dims(battery.size)+'</td><td>'+a.total+' шт.</td></tr>'+
    '<tr><td>'+kind+'</td><td>'+text(box.id)+'</td><td>'+dims(box.dimensions)+'</td><td>'+count+' шт.</td></tr>'+
    '</tbody></table><small>Показаны габариты одного изделия. Состав предварительный, для заказа нужна проверка инженера.</small></section>';
  return '<div class="qSummary"><div class="qImage">'+preview(choice,p)+
    (count>1?'<small>Показан один из '+count+' корпусов</small>':'')+'</div><div class="qData">'+
    '<div class="qStatus">Предварительный подбор</div>'+
    '<h2>YELLOW '+text(a.id)+'</h2>'+
    '<p class="qTarget">'+power(p)+(p.unit==='kVA'?' · '+active(p):'')+' · цель '+fmt(p.minutes)+' мин</p>'+
    '<dl>'+line('Время работы','<b>'+time+' мин</b>')+
    line('Батареи',a.total+' шт. × '+fmt(a.capacity)+' А·ч')+
    line('Масса батарей',fmt(a.total*battery.kg)+' кг')+
    line(kind,text(box.id)+' × '+count)+
    '</dl></div></div>'+summary+note;
}
async function request(p,signal){
  const response=await fetch('/calc/calculate',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...p,scanTo:p.series,scanStrings:4}),signal});
  const result=await response.json();
  if(!response.ok||!Array.isArray(result.scan))throw Error('scan');
  return {p,choice:quickChoice(result.scan)};
}
export function createQuick({startEngineer,transfer}){
  const quick=$('quickForm'), output=$('quickSolution'), status=$('quickNotice'), scenarios=$('quickScenarios');
  const args=()=>Object.fromEntries(new FormData(quick));
  const buttons=[...$('calcMode').querySelectorAll('button')];
  let pending=null, current=null, attempted=false, hasEngineer=false;
  function show(entry){
    current=entry;
    output.innerHTML=solutionMarkup(entry);
    output.hidden=$('quickActions').hidden=false;
    $('quickPrint').hidden=!entry.choice;
    for(const button of scenarios.children)button.setAttribute('aria-pressed',String(button.dataset.unit===entry.p.unit));
  }
  function invalidate(){
    pending?.abort();
    pending=current=null;
    output.hidden=scenarios.hidden=$('quickActions').hidden=true;
    scenarios.replaceChildren();
    $('quickOutput').setAttribute('aria-busy','false');
    status.textContent='Нажмите «Подобрать батареи», чтобы обновить результат.';
  }
  function hint(){
    const unit=$('quickUnit').value;
    $('quickFactor').hidden=quick.elements.pf.disabled=unit==='kW';
    $('quickHint').textContent=unit==='kW'?'Если сомневаетесь в единицах, выберите «Не знаю».':
      (unit==='unknown'?'Сравним кВт и кВА. ':'')+'Коэффициент мощности для кВА — '+(quick.elements.pf.value?fmt(+quick.elements.pf.value):'из условий расчёта')+'. Его можно изменить ниже.';
  }
  async function submit(){
    invalidate();
    if(!quick.reportValidity())return;
    attempted=true;
    status.textContent='Ищем батареи и проверяем размещение…';
    $('quickOutput').setAttribute('aria-busy','true');
    const controller=pending=new AbortController();
    const timer=setTimeout(()=>controller.abort(),30000);
    try{
      const items=await Promise.all(quickInputs(args()).map(p=>request(p,controller.signal)));
      if(pending!==controller)return;
      status.textContent='';
      if(items.length>1){
        scenarios.hidden=false;
        for(const entry of items){
          const button=document.createElement('button');
          button.dataset.unit=entry.p.unit;
          button.innerHTML='<strong>'+power(entry.p)+'</strong><span>'+active(entry.p)+'</span><small>'+
            (entry.choice?entry.choice.a.total+' АКБ · '+fmt(entry.choice.a.time.minutes)+' мин':'Нет комплектации')+'</small>';
          button.onclick=()=>show(entry);
          scenarios.append(button);
        }
      }
      show(items.find(x=>x.choice)||items[0]);
    }catch{
      if(pending===controller){
        status.textContent='Не удалось завершить подбор. Повторите расчёт или откройте инженерный режим.';
        output.hidden=$('quickActions').hidden=scenarios.hidden=true;
      }
    }finally{
      clearTimeout(timer);
      if(pending===controller){
        pending=null;
        $('quickOutput').setAttribute('aria-busy','false');
      }
    }
  }
  function mode(name,apply=false){
    const simple=name==='quick';
    document.body.dataset.mode=name;
    $('quick').hidden=!simple;
    $('engineer').hidden=simple;
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.mode===name));
    if(simple){
      if(!attempted){
        if(hasEngineer){
          const inputs=$('params').elements;
          for(const k of ['load','minutes','unit','pf','series']){
            const el=inputs.namedItem(k);
            if(el.value&&el.validity.valid)quick.elements.namedItem(k).value=el.value;
          }
          hint();
        }
        submit();
      }
    }else if(apply||!hasEngineer){
      if(current)transfer(current);
      else if(attempted&&quick.checkValidity()&&$('quickUnit').value!=='unknown')transfer({p:quickInputs(args())[0]});
      else startEngineer();
      hasEngineer=true;
    }
  }
  quick.addEventListener('invalid',e=>{if(e.target.closest('details'))$('quickAssumptions').open=true},true);
  quick.oninput=()=>{hint();invalidate()};
  quick.onsubmit=e=>{e.preventDefault();submit()};
  $('quickPrint').onclick=()=>window.print();
  $('quickOpen').onclick=()=>{if(current)mode('engineer',true)};
  for(const b of buttons)b.onclick=()=>mode(b.dataset.mode);
  hint();
  const url=new URLSearchParams(location.search);
  mode(url.has('example')||url.get('mode')==='engineer'||location.hash==='#kits'?'engineer':'quick');
}
