import {colors,kinds} from './plan.js';
import {route} from './routes.js';
import {mountFor,shelfBase,sharesBay} from './diagram.js';
import {createScene} from './cable-scene.js';

const $=id=>document.getElementById(id);
const fmt=n=>n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' мм';
const level=c=>c.tier+1+(c.offset||0);
const place=(c,offset)=>'Корпус '+(c.unit+offset+1)+' · ярус '+level(c);
const groups=['Все соединения','На одном ярусе','Между ярусами','Между корпусами','К ПВР'];
const midpoint=(a,b)=>a.map((v,i)=>(v+b[i])/2);

// View model for ONE independent string. The floor datum is added exactly once.
// A schematic gap, an inferred terminal or a lead may never feed back into the
// estimates, the production list, or the user's manual measurements.
export function cableModel(o,battery,lengths=[],cellGap=0){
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
      length:manual??e.estimate??null,manual,via:e.via,
      missingPins:!from.absolute||!to.absolute,missingGap:kind===3&&s.between==null};
  });
  const mount=mountFor(o), rack=o.type==='rack';
  // Stop the three symbolic leads separately, short of the panel. Do not
  // imply a common stud or map any lead to an unconfirmed physical pole.
  const destination=mount?[mount.x,mount.depth-112,mount.axis]:
    [span+360+d*.25,d*.23,Math.min(h*.45,480)];
  function lead(id,key,from,pole,color,lane){
    const neutral=id==='N', node=neutral?rows[o.tap-1]:null;
    // Keep N tied to the electrical node, without choosing one of its bolts.
    const a=node?midpoint(node.path[1],node.path[2]):pin(from,pole);
    const [x,y,z]=a;
    const end=[destination[0]+(lane-1)*82,destination[1]-65,destination[2]];
    const [tx,,tz]=end;
    const outside=-65-lane*48, side=from.unit*stride+(lane===0?36:w-36-48*(lane-1));
    const rise=node?z:z+s.rise;
    const path=[a,[x,y,rise],[x,outside,rise],[side,outside,rise],
      [side,outside,tz],[tx,outside,tz],end];
    const label=node?'Узел '+o.tap+' / '+(o.tap+1):'АКБ '+from.num+(pole?' (+)':' (−)');
    rows.push({id,index:node?node.index:Math.max(0,from.num-2),
      from,to:node?.to,kind:4,group:4,label:label+' → ПВР',color,path,node,
      length:o.tree?o.reference.leads_mm[key]:null,raw:null,allowance:null,
      schematic:true,missingPins:!from.absolute});
  }
  lead('L+','plus',o.cells[0],1,'#c0362c',0);
  if(o.tap)lead('N','neutral',o.cells[o.tap-1],0,'#007895',1);
  lead('L−','minus',o.cells.at(-1),0,'#27354d',2);
  return {o,bh,w,d,h,base,span,stride,cells,rows,mount,rack,destination,cellGap,
    shared:sharesBay(o,battery),height:Math.max(h,...cells.map(c=>c.z+bh+s.rise))};
}

function noteFor(model,r,source){
  const {o,mount,rack}=model;
  const notes=[];
  if(r?.missingPins||(!r&&!model.cells[0].pins))notes.push('Клеммы не заданы. Показаны центры АКБ.');
  if(r?.missingGap||(!r&&o.blocks.length>1&&o.settings.between==null))notes.push('Зазор корпусов условный. Задайте его в «Клеммы и трасса».');
  if(!r||r.kind===4){
    notes.push(rack?'Отдельный шкаф защиты показан условно.':
      mount?'Выводы показаны до зоны ПВР. Координаты клемм уточняются.':'Расположение ПВР в шкафу уточняется.');
    if(mount&&o.blocks.length>1)notes.push('ПВР условно в первом шкафу.');
    if(r?.node)notes.push('N обозначает узел. Клемма отвода не подтверждена.');
  }
  if(model.shared)notes.push('Проверьте зазор до нижнего яруса.');
  if(o.tree)notes.push('БК800 · длины по чертежу, трассы и полярность условны.');
  else if(r&&r.kind<4&&!r.missingPins)notes.push(source);
  if(r?.via==='front'||r?.via==='back')notes.push('Обход снаружи '+(r.via==='front'?'спереди.':'сзади.'));
  if(r?.raw!=null&&r.manual==null)notes.push('Шаг округления '+fmt(o.settings.step)+'.');
  if(r?.manual!=null&&r.raw!=null&&r.manual<r.raw)notes.push('Замер короче расчётной трассы.');
  notes.push('Для проверки раскладки. Не для монтажа.');
  return notes.join(' ');
}

export function showRoutes({o,battery,model,section,lengths,source,id,string,locate,cellGap}){
  const dialog=$('cables'), filter=$('cableFilter'), list=$('cableRows');
  const sceneData=cableModel(o,battery,lengths,cellGap), {rows}=sceneData;
  const strings=o.count/o.blocks.length;
  let visible=rows, selected=rows.find(row=>row.id===id)||null;
  $('cableSystem').textContent=o.id+' · '+model+' · '+o.cells.length+' АКБ'+(o.tree?' · Ёлочка':'');
  $('cableString').replaceChildren(...Array.from({length:strings},(_,i)=>new Option('Линейка '+(i+1),i)));
  $('cableString').value=String(string);
  $('cableString').hidden=strings===1;
  $('cableString').onchange=()=>{string=Number($('cableString').value);update()};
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
      length.textContent=r.length==null?'Уточнить':(r.raw!=null&&r.manual==null?'≈ ':'')+fmt(r.length);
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
      (r.to&&r.to.unit!==r.from.unit?' → '+place(r.to,offset):r.to&&r.to.tier!==r.from.tier?' → ярус '+level(r.to):'')+
      (lead?'': ' · '+kinds[r.kind].toLowerCase()):'Вращайте модель и выберите трассу на ней или в журнале';
    const basis=r?.manual!=null?'Замер':o.tree?'По чертежу':lead?'Вывод':'Отрез';
    const values=$('cableValues');
    values.hidden=!r;
    values.replaceChildren();
    if(r)for(const [title,value] of [
      ['Кабель',lead?'По проекту':section],['Трасса',fmt(r.raw)],['Запас',fmt(r.allowance)],
      [basis,r.length==null?'Уточнить':fmt(r.length)]]){
      const field=document.createElement('div'), label=document.createElement('dt'), content=document.createElement('dd');
      label.textContent=title;
      content.textContent=title===basis&&r.manual==null&&r.raw!=null?'≈ '+value:value;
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
    locate(index,selected.node?selected.to:from,string);
  };
  populate();
  dialog.showModal();
  list.scrollTop=0;
  $('cables').querySelector('.cableLayout').scrollTop=0;
  const scene=createScene(sceneData,select);
  const resize=new ResizeObserver(scrollToRow);
  resize.observe(list);
  dialog.addEventListener('close',()=>{scene.destroy();resize.disconnect()},{once:true});
  update();
}
