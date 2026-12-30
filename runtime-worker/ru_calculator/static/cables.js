import {colors,kinds} from './plan.js';
import {route,leadRoutes} from './routes.js';
import {mountFor,shelfBase,sharesBay,rackPreview} from './diagram.js';
import {createScene} from './cable-scene.js';

const $=id=>document.getElementById(id);
const fmt=n=>n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' мм';
const level=c=>c.tier+1+(c.offset||0);
const place=(c,offset)=>'Корпус '+(c.unit+offset+1)+' · ярус '+level(c)+(c.bay!=null?' · пролёт '+(c.bay+1):'');
const groups=['Все соединения','На одном ярусе','Между ярусами','Между корпусами','К ПВР'];


// View model for ONE independent string. The floor datum is added exactly once.
// A schematic gap, an inferred terminal or a lead may never feed back into the
// estimates, the production list, or the user's manual measurements.
export function cableModel(o,battery,lengths=[],cellGap=0,string=0){
  const [w,d,h]=o.dimensions, bh=battery.size[2], s=o.settings;
  const base=shelfBase(o,battery), z0=base+(o.offset||0)*s.pitch;
  const gap=s.between??160, stride=w+gap, span=w+stride*(o.blocks.length-1);
  // When the gap is unspecified, the solver puts the enclosures flush and
  // omits the inter-enclosure path. Shift local paths along with their pins.
  const toWorld=unit=>([x,y,z])=>[x+(s.between==null?unit*gap:0),y,z+z0];
  const cells=o.cells.map(c=>{
    const b=c.box, x=b.x+c.unit*stride, z=b.z+z0;
    const pins=c.absolute?.map(toWorld(c.unit));
    return {x,y:b.y,z,dx:b.dx,dy:b.dy,num:c.num,row:c.row,pins,center:[x+b.dx/2,b.y+b.dy/2,z+bh]};
  });
  const pin=(c,p)=>cells[c.num-1].pins?.[p]||cells[c.num-1].center;
  const rows=o.edges.map((e,i)=>{
    const {from,to,kind}=e, a=pin(from,0),b=pin(to,1);
    const path=e.path?.map(toWorld(from.unit))??route(a,b,kind,d,{...s,between:gap}).path;
    const manual=lengths[kind]??null;
    return {id:String(i+1),index:i,from,to,kind,group:Math.max(1,kind),
      label:from.num+' (−) → '+to.num+' (+)',color:colors[kind],path,
      schematic:!e.path,raw:e.raw??null,allowance:e.raw!=null?s.allowance:null,
      length:manual??e.estimate??null,manual,via:e.via,unified:e.unified&&manual==null,
      missingPins:!from.absolute||!to.absolute,missingGap:kind===3&&s.between==null};
  });
  const mount=mountFor(o), rack=o.type==='rack';
  const preview=rackPreview(o,string);
  const shift=preview&&preview.mode!=='vertical'?span-w:0;
  const destination=mount?[mount.x,mount.y,mount.axis]:preview?
    [preview.target[0]+shift,...preview.target.slice(1)]:[span+360+d*.25,d*.23,Math.min(h*.45,480)];
  const colorsByLead={'L+':'#c0362c','N':'#007895','L−':'#27354d'};
  for(const lead of leadRoutes(o,battery)){
    const {id,from,pole}=lead;
    const node=id==='N'?rows[o.tap-1]:null;
    const index=node?node.index:Math.max(0,from.num-2);
    const label=node?'Узел '+o.tap+' / '+(o.tap+1):'АКБ '+from.num+(pole?' (+)':' (−)');
    // An unmeasured symbol on a rack, a custom enclosure or an unknown gap
    // stays dashed. No lengths may be derived from its display coordinates.
    const [x,y,z]=pin(from,pole), [tx,ty,tz]=destination;
    const lane=id==='L+'?0:node?1:2;
    const side=from.unit*stride+(x-from.unit*stride<w/2?15:w-15);
    const end=mount?destination:preview?.side?[tx,ty+(lane-1)*64,tz]:
      [tx+(lane-1)*(preview?Math.min(64,preview.pitch*.24):82),preview?ty:ty-65,tz];
    const front=preview?.mode==='vertical'?ty-40:15;
    const path=lead.path??[[x,y,z],[x,y,z+s.rise],[x,front,z+s.rise],[side,front,z+s.rise],
      [side,front,tz],[end[0],front,tz],end];
    rows.push({...lead,index,kind:4,group:4,label:label+' → ПВР',color:colorsByLead[id],node,
      path,schematic:!lead.path,missingPins:!from.absolute});
  }
  return {o,bh,w,d,h,base,span,stride,cells,rows,mount,rack,preview,shift,destination,cellGap,
    shared:sharesBay(o,battery),height:Math.max(h,...cells.map(c=>c.z+bh+s.rise))};
}

function noteFor(model,r,source){
  const {o,mount,rack}=model;
  const notes=[];
  if(!r)notes.push('Совпадающие линии разнесены для наглядности.');
  if(r?.missingPins||(!r&&!model.cells[0].pins))notes.push('Клеммы не заданы. Показаны центры АКБ.');
  if(r?.missingGap||(!r&&o.blocks.length>1&&o.settings.between==null))notes.push('Зазор корпусов условный. Задайте его в «Клеммы и трасса».');
  if(!r||r.kind===4){
    notes.push(rack?model.preview.label+' · показано условно. Длины до ПВР по проекту.':
      mount?'Длина до центра ПВР через переднюю стойку. Подключение полюсов по проекту.':'Расположение ПВР в шкафу уточняется.');
    if(model.preview?.count>1)notes.push('Общая панель на первом стеллаже. Показана одна линейка.');
    if(mount?.side)notes.push('А16 · только ПВР 160 А. Сверьте исполнение с КД.');
    if(mount&&o.blocks.length>1)notes.push('ПВР условно в первом шкафу.');
    if(r?.raw!=null&&!o.tree&&r.allowance==null)notes.push('Запас на вывод не задан.');
    if(r?.node)notes.push('Для оценки N выбрана АКБ '+r.from.num+(r.pole?' (+).':' (−).')+' Подтвердите клемму.');
  }
  if(model.shared)notes.push('Проверьте зазор до нижнего яруса.');
  if(o.tree)notes.push('БК800 · длины по чертежу, трассы и полярность условны.');
  else if(r&&!r.missingPins)notes.push(source);
  if(r?.via==='front'||r?.via==='back')notes.push('Обход снаружи '+(r.via==='front'?'спереди.':'сзади.'));
  if(r?.raw!=null&&r.manual==null&&!r.drawing)notes.push('Шаг округления '+fmt(o.settings.step)+'.');
  if(r?.unified)notes.push('Отрез увеличен со 170 до 180 мм для унификации.');
  if(r?.manual!=null&&r.raw!=null&&r.manual<r.raw)notes.push('Замер короче расчётной трассы.');
  notes.push('Для проверки раскладки. Не для монтажа.');
  return notes.join(' ');
}

export function showRoutes({o,battery,model,section,lengths,source,id,string,locate,cellGap}){
  const dialog=$('cables'), filter=$('cableFilter'), list=$('cableRows');
  let sceneData=cableModel(o,battery,lengths,cellGap,string), {rows}=sceneData;
  const strings=o.count/o.blocks.length;
  let visible=rows, selected=rows.find(row=>row.id===id)||null;
  $('cableSystem').textContent=o.id+' · '+model+' · '+o.cells.length+' АКБ'+(o.tree?' · Ёлочка':'');
  $('cableString').replaceChildren(...Array.from({length:strings},(_,i)=>new Option('Линейка '+(i+1),i)));
  $('cableString').value=String(string);
  $('cableString').hidden=strings===1;
  $('cableString').onchange=()=>{
    string=Number($('cableString').value);
    if(sceneData.preview?.mode==='vertical'){
      const id=selected?.id;
      scene.destroy();
      sceneData=cableModel(o,battery,lengths,cellGap,string);
      rows=sceneData.rows;selected=rows.find(r=>r.id===id)??null;
      populate();scene=createScene(sceneData,select);
    }
    update();
  };
  filter.replaceChildren();
  groups.forEach((g,i)=>{
    const count=rows.filter(r=>!i||r.group===i).length;
    if(count)filter.add(new Option(g+' · '+count,i));
  });
  function populate(){
    visible=rows.filter(r=>!Number(filter.value)||r.group===Number(filter.value));
    $('cableCount').textContent=visible.length+' из '+rows.length;
    list.replaceChildren(...visible.map(r=>{
      const btn=document.createElement('button');
      btn.dataset.cable=r.id;
      const number=document.createElement('b'), join=document.createElement('span'), length=document.createElement('small');
      number.className='k'+r.kind;
      number.textContent=(r.kind===4?'':'№ ')+r.id;
      join.textContent=r.label;
      length.textContent=r.length==null?'Уточнить':(r.raw!=null&&r.manual==null&&!r.drawing?'≈ ':'')+fmt(r.length);
      btn.append(number,join,length);
      btn.onclick=()=>select(r===selected?null:r);
      return btn;
    }));
  }
  function scrollToRow(){
    const btn=list.children[visible.indexOf(selected)];
    if(!btn)return;
    const top=btn.offsetTop;
    if(top<list.scrollTop||top+btn.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=top-(list.clientHeight-btn.offsetHeight)/2;
  }
  function update(){
    const r=selected,i=visible.indexOf(r),lead=r?.kind===4,offset=string*o.blocks.length;
    $('cablePrev').disabled=i===0;
    $('cableNext').disabled=i===visible.length-1;
    $('cablePlan').hidden=$('cableFit').disabled=!r;
    for(const [j,btn] of [...list.children].entries()){
      btn.setAttribute('aria-pressed',String(i===j));
    }
    $('cableName').textContent=r?(lead?r.id+' · ':'№ '+r.id+' · АКБ ')+r.label:groups[Number(filter.value)];
    $('cableLocation').textContent=r?place(r.from,offset)+
      (r.to&&r.to.unit!==r.from.unit?' → '+place(r.to,offset):r.to&&r.to.tier!==r.from.tier?' → ярус '+level(r.to):r.to&&r.to.bay!==r.from.bay?' → пролёт '+(r.to.bay+1):'')+
      (lead?(r.via?' · '+(r.via==='left'?'левая':'правая')+' передняя стойка':''): ' · '+kinds[r.kind].toLowerCase()):'Вращайте модель и выберите трассу на ней или в журнале';
    const basis=r?.manual!=null?'Замер':o.tree?'По чертежу':lead?'Оценка':'Отрез';
    const values=$('cableValues');
    values.hidden=!r;
    values.replaceChildren();
    if(r)for(const [title,value] of [
      ['Кабель',lead?'По проекту':section],['Трасса',lead&&r.raw!=null?'≈ '+fmt(Math.round(r.raw)):fmt(r.raw)],['Запас',fmt(r.allowance)],
      [basis,r.length==null?'Уточнить':fmt(r.length)]]){
      const field=document.createElement('div'), label=document.createElement('dt'), content=document.createElement('dd');
      label.textContent=title;
      content.textContent=title===basis&&r.manual==null&&r.raw!=null&&!r.drawing?'≈ '+value:value;
      field.append(label,content);values.append(field);
    }
    $('cableNote').textContent=noteFor(sceneData,r,source);
    scrollToRow();
    scene.show(visible,selected,offset);
  }
  function select(row){selected=row;update()}
  filter.onchange=()=>{populate();list.scrollTop=0;select(null)};
  $('cablePrev').onclick=()=>select(visible[selected?visible.indexOf(selected)-1:visible.length-1]);
  $('cableNext').onclick=()=>select(visible[visible.indexOf(selected)+1]);
  $('closeCables').onclick=()=>dialog.close();
  $('cablePlan').onclick=()=>{
    if(!selected)return;
    const {index,from}=selected;
    dialog.close();
    locate(index,from,string);
  };
  populate();
  dialog.showModal();
  list.scrollTop=0;
  $('cables').querySelector('.cableLayout').scrollTop=0;
  let scene=createScene(sceneData,select);
  const resize=new ResizeObserver(scrollToRow);
  resize.observe(list);
  dialog.addEventListener('close',()=>{scene.destroy();resize.disconnect()},{once:true});
  update();
}
