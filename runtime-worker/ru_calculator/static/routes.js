import {leftCount,numberString} from './plan.js';
import {mountFor,shelfBase} from './diagram.js';

// User-requested cuts downstream of protection. Do not mix them with measured
// interconnects or with the battery leads upstream of the PVR.
export const upsTips=['ТМЛ','ТМ'].flatMap(type=>[6,8,10,12,16].map(bolt=>type+' М'+bolt));
export function upsCut(value){
  const m=/^(\d{0,6})(?:[,.](\d{1,3}))?$/.exec(String(value).trim());
  if(!m)return null;
  return Number(m[1])*1000+Number((m[2]||'').padEnd(3,'0'))||null;
}
export function upsLine(data,request){
  if(!request)return null;
  const shared=data.selected.strings>1&&request.shared;
  const count=shared?1:data.selected.strings;
  const pair=(shared?data.main:data.branch)?.pair;
  const holder=pair?.status==='preliminary'?pair.holder:null;
  const pvr=holder?.bolt?'М'+holder.bolt:null;
  const poles=data.inputs.topology==='midpoint'?['L+','N','L-']:['L+','L-'];
  // The number of physical strings matters even when they share one output.
  const reason=data.selected.strings!==1?'Несколько линеек':
    data.links===0||!Number.isFinite(data.section)||data.section<=0||data.sizing?.conflict?'Нет подходящего сечения перемычек':'';
  const cuts=[],groups=[];
  for(const pole of poles){
    const option=request.all??request[pole];
    const value=upsCut(option?.length);
    if(!value||!upsTips.includes(option?.tip))throw Error('Проверьте длину и наконечник кабеля '+pole+' до ИБП.');
    const tip=option.tip;
    const projectReason=reason||(value>10000?'Кабель длиннее 10 м':'');
    const section=projectReason?null:data.section;
    cuts.push({pole,value,tip,section,projectReason});
    let g=groups.find(g=>g.value===value&&g.tip===tip&&g.section===section);
    if(!g){
      g={value,tip,section,projectReason,poles:[],qty:0};
      groups.push(g);
    }
    g.poles.push(pole);
    g.qty+=count;
  }
  const sectionNote=reason?reason+'. Сечение по проекту.':
    'Одна линейка. Для кабелей до 10 м включительно предварительно принято сечение перемычек.'+
    (cuts.some(c=>!c.section)?' Свыше 10 м — по проекту.':'');
  return {shared:!!shared,count,cuts,groups,pvr,holder:holder?.id??null,sectionNote,
    origin:shared?'Общий ПВР':'ПВР линейки',qty:count*cuts.length,
    total:count*cuts.reduce((s,c)=>s+c.value,0)};
}

// Coordinates are in mm. X runs to the right, Y away from the viewer, Z upwards.
// The order is fixed by plan.js. Only the 180° orientation of each battery is optional.
export function settingsFor(battery,o) {
  const p=battery.pins;
  return {minus:p?.minus.slice()??[null,null], plus:p?.plus.slice()??[null,null],
    pitch:o.type==='rack'?o.geometry?.pitch??442:o.mount?.pitch??o.shelf[2], rise:Math.min(20,(o.shelf?.[2]??442)-battery.size[2]), allowance:50, leadAllowance:null, neutral:'auto',step:10, side:'near',
    flip:!battery.ft, between:null, manual:false};
}

export function validateRoute(battery,o,s) {
  const [l,w,h]=battery.size;
  if(battery.ft&&(s.flip||o.rotated||o.rows!==1||s.minus[1]>w/2||s.plus[1]>w/2))
    throw Error('Для FT клеммы должны оставаться спереди. Разворот запрещён.');
  const valid=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  for(const [x,y] of [s.minus,s.plus]){
    if(!valid(x,0,l)||!valid(y,0,w))throw Error('Координаты клемм должны быть внутри габарита АКБ.');
  }
  if(Math.hypot(s.plus[0]-s.minus[0],s.plus[1]-s.minus[1])<1)throw Error('Проверьте расстояние между клеммами.');
  if(!valid(s.rise,0,500)||!valid(s.allowance,0,5000)||!Number.isInteger(s.step)||!valid(s.step,1,1000))
    throw Error('Проверьте подъём, запас и шаг округления.');
  if(!valid(s.pitch,h,5000)||!['front','back','near'].includes(s.side))
    throw Error('Проверьте шаг ярусов и сторону обхода.');
  if(o.blocks.some(b=>b.length>1)&&s.pitch<h+s.rise)
    throw Error('Высота АКБ с подъёмом кабеля превышает шаг ярусов.');
  const span=(o.levels-1)*s.pitch;
  if(o.geometry&&(s.pitch!==o.geometry.pitch||h+s.rise>s.pitch-40))
    throw Error('Проверьте шаг по чертежу и зазор до профиля следующего яруса.');
  if(span+(o.shelf?h+s.rise:0)>o.dimensions[2])
    throw Error('При таком шаге ярусы выходят за габариты корпуса.');
  if(o.shelf && o.shelf[2]<h+s.rise)throw Error('Над клеммами недостаточно места для такого подъёма.');
  if(s.between!==null&&!valid(s.between,0,100000))throw Error('Проверьте расстояние между корпусами.');
  if(s.leadAllowance!=null&&!valid(s.leadAllowance,0,5000))throw Error('Проверьте запас на один вывод к ПВР.');
  if(!['auto','minus','plus'].includes(s.neutral??'auto'))throw Error('Проверьте точку подключения N.');
}

export function rotatedPin([x,y],[l,w],rotated,flip){
  if(flip){x=l-x;y=w-y}
  return rotated?[w-y,x]:[x,y];
}

export function placement(o,size,gap,pitch,c) {
  const [w,d]=o.dimensions;
  const [dx,dy]=o.rotated?[size[1],size[0]]:size;
  let x=(w-o.cols*(dx+gap)+gap)/2+c.col*(dx+gap), row=c.row;
  if(o.geometry){
    const centers=o.geometry.centers, bay=c.bay??0;
    const box=o.blocks[c.unit], n=Math.min(o.cols,box[c.tier]-c.row*o.cols);
    const left=centers.length===1?n:leftCount(box,c.tier,n,o.mirror);
    const start=centers.length===1?(o.mirror?o.cols-n:0):bay?o.cols/2:o.cols/2-left;
    const occupied=bay?n-left:left;
    x=centers[bay]+(c.col-start-occupied/2)*(dx+gap)+gap/2;
    row+=Math.floor((o.rows-Math.ceil(box[c.tier]/o.cols))/2);
  }
  const y=o.ft?gap:(d-o.rows*(dy+gap)+gap)/2+row*(dy+gap);
  return {x,y,z:c.tier*pitch,dx,dy};
}

function orient(o,c,size,s,flip){
  const box=c.box;
  const pins=[s.minus,s.plus].map(p=>rotatedPin(p,size,o.rotated,flip));
  const shift=c.unit*(o.dimensions[0]+(s.between??0));
  const absolute=pins.map(([x,y])=>[x+box.x+shift,y+box.y,box.z+size[2]]);
  return {flip,pins,absolute,angle:(o.rotated?90:0)+(flip?180:0)};
}

// A straight span above a single tier. For a change of tier or enclosure use
// a vertical leg outside the frame, never a diagonal through the battery bank.
export function route(a,b,kind,depth,s,rack=false){
  if(kind===3&&s.between===null)return {path:null,raw:null,estimate:null,via:'missing'};
  const up=[a[0],a[1],a[2]+s.rise],down=[b[0],b[1],b[2]+s.rise];
  const path=[a,up];
  let via='direct';
  if(kind>=2){
    via=s.side==='near'?(a[1]+b[1]<=depth?'front':'back'):s.side;
    const y=via==='front'?-s.rise:depth+s.rise;
    path.push([up[0],y,up[2]],[up[0],y,down[2]],[down[0],y,down[2]]);
  }
  path.push(down,b);
  let raw=0;
  for(let i=1;i<path.length;i++){
    raw+=Math.hypot(...path[i].map((v,j)=>v-path[i-1][j]));
  }
  const rounded=Math.ceil((raw+s.allowance)/s.step-1e-10)*s.step;
  // Only the two neighbouring rack cuts share tooling. Never shorten a cut,
  // change a requested rounding pitch, or change the measured path.
  const unify=rack&&kind<2&&rounded===170&&180%s.step===0;
  return {path,raw,estimate:unify?180:rounded,via,unified:unify};
}

// One choice per (row, column), shared by every tier of every rack.
// Score links when both endpoints have been assigned. A partial tier may
// skip slots, so retain every earlier decision still needed by a future link.
// Slot order, scoring and tie breaks match jumper_routes.rack_turns.
function rackTurns(o,variants,s){
  const slots=new Map(),count=[];
  const index=o.cells.map(c=>{
    const key=c.row*o.cols+c.col;
    if(!slots.has(key)){slots.set(key,slots.size);count.push(0)}
    const j=slots.get(key);
    count[j]++;
    return j;
  });
  const groups=count.map(()=>[]),last=count.map((_,k)=>k);
  for(const [i,e] of o.edges.entries()){
    const a=index[i],b=index[i+1],end=Math.max(a,b),start=Math.min(a,b);
    last[start]=Math.max(last[start],end);
    groups[end].push({i,a,b,kind:e.kind});
  }
  const compare=(a,b)=>a.cost-b.cost||a.raw-b.raw||a.flips-b.flips||
    (a.bits<b.bits?-1:a.bits>b.bits?1:0);
  let best=new Map([['',{cost:0,raw:0,flips:0,bits:''}]]);
  for(const [j,group] of groups.entries()){
    const keep=[];
    for(let k=0;k<=j;k++)if(last[k]>j)keep.push(k);
    const choices=new Map();
    for(const p of best.values())for(const f of [0,1]){
      const bits=p.bits+f;
      let cost=p.cost,raw=p.raw;
      for(const {i,a,b,kind} of group){
        const r=route(variants[i][bits[a]].absolute[0],variants[i+1][bits[b]].absolute[1],kind,o.dimensions[1],s,true);
        cost+=r.estimate??0;
        raw+=Math.round((r.raw??0)*1000);
      }
      const score={cost,raw,flips:p.flips+f*count[j],bits};
      const key=keep.map(k=>bits[k]).join('');
      if(!choices.has(key)||compare(score,choices.get(key))<0)choices.set(key,score);
    }
    best=choices;
  }
  const pattern=best.get('').bits;
  return index.map(k=>Number(pattern[k]));
}

// For each end orientation retain the cheapest prefix ending in that state.
// Ties prefer less actual route, then fewer reversals. No reordering of cells.
export function measure(o,battery,gap,s) {
  o.settings=s;
  o.ft=!!battery.ft;
  const size=battery.size;
  for(const c of o.cells)c.box=placement(o,size,gap,s.pitch,c);
  if(o.loads){
    const perBay=o.cols/o.geometry.centers.length;
    o.loads={...o.loads,row:Math.min(perBay,Math.ceil(Math.max(...o.blocks.flat())/o.geometry.centers.length))*battery.maxKg};
  }
  if(s.minus.concat(s.plus).some(n=>n===null))return o;
  validateRoute(battery,o,s);
  const states=s.flip?[false,true]:[false];
  const variants=o.cells.map(c=>states.map(f=>orient(o,c,size,s,f)));
  if(o.type==='rack'&&s.flip){
    const turns=rackTurns(o,variants,s);
    o.cells.forEach((c,i)=>Object.assign(c,variants[i][turns[i]]));
    for(const e of o.edges)Object.assign(e,route(e.from.absolute[0],e.to.absolute[1],e.kind,o.dimensions[1],s,true));
    return o;
  }
  let costs=states.map(f=>({cost:0,raw:0,flips:+f}));
  const steps=[];
  const compare=(a,b)=>a.cost-b.cost || a.raw-b.raw || a.flips-b.flips;
  // Solve from the L− end to preserve the existing tie-breaks for equal
  // lengths. Store each path in numerical order, from i (−) to i+1 (+).
  for(let i=o.edges.length-1;i>=0;i--){
    const e=o.edges[i];
    const layer=states.map((_,t)=>costs.map((p,f)=>{
      const r=route(variants[i][t].absolute[0],variants[i+1][f].absolute[1],e.kind,o.dimensions[1],s,o.type==='rack');
      // Compare equal-length paths in integer micrometres, as in the 1C API.
      return {cost:p.cost+(r.estimate??0),raw:p.raw+Math.round((r.raw??0)*1000),flips:p.flips+t,previous:f,r};
    }).sort(compare)[0]);
    steps[i]=layer;costs=layer;
  }
  let f=costs.length>1&&compare(costs[1],costs[0])<0?1:0;
  for(let i=0;i<o.cells.length;i++){
    Object.assign(o.cells[i],variants[i][f]);
    if(i<steps.length){
      const step=steps[i][f];
      Object.assign(o.edges[i],step.r);
      f=step.previous;
    }
  }
  return o;
}

// Fixed four-shelf reference. The positions of the terminals are illustrative.
// The drawing gives finished link lengths, so never add routing allowance here.
export function treePlan(o,battery,gap){
  if(o.reference?.pattern!=='bk800_tree'||o.id!=='БК800'||o.count!==1||o.levels!==4||
      o.cols!==2||o.rotated||o.blocks.length!==1||o.blocks[0].length!==4||!o.blocks[0].every(n=>n===10))
    throw Error('Нет подходящей схемы БК800');
  const cells=[],layers=[[]],ref=o.reference;
  const settings=settingsFor(battery,o);
  for(let tier=0;tier<4;tier++){
    const layer=[];
    layers[0][tier]=layer;
    for(let i=0;i<10;i++){
      const cell={unit:0,tier,row:i<5?i:9-i,col:i<5?0:1};
      cell.box=placement(o,battery.size,gap,settings.pitch,cell);
      Object.assign(cell,orient(o,cell,battery.size,settings,true));
      cells.push(cell);layer.push(cell);
    }
  }
  const {edges,links}=numberString(cells,1);
  const mm=[ref.turn_mm,ref.diagonal_mm,ref.level_mm];
  for(const edge of edges)Object.assign(edge,{estimate:mm[edge.kind],raw:null,via:'drawing'});
  return {...o,tree:true,settings,cells,edges,links,layers,tap:20,vertical:true,mirror:false};
}

// One manufacturing item across both in-tier connection types. Keep the
// original kind on each connection for the journal and manual overrides.
export function cutKind(plan,kind,value,manual){
  return plan.type==='rack'&&kind<2&&!manual&&value===180?null:kind;
}

export function summarize(plan,overrides=[]){
  const strings=plan.count/plan.blocks.length;
  const groups=new Map();
  let total=0,unknown=0,measured=0;
  for(const [index,e] of plan.edges.entries()){
    const manual=overrides[e.kind]??null;
    const value=manual??e.estimate??null;
    if(manual!==null)measured+=strings;
    if(value===null)unknown+=strings;
    else total+=value*strings;
    const kind=cutKind(plan,e.kind,value,manual!==null);
    const key=[kind,value].join('/');
    if(!groups.has(key))groups.set(key,{kind,value,manual:manual!==null,quantity:0,numbers:[]});
    const group=groups.get(key);
    group.quantity+=strings;group.numbers.push(index+1);
  }
  return {total,unknown,measured,groups:[...groups.values()].sort((a,b)=>a.kind-b.kind||a.value-b.value)};
}

// One independent string. The common endpoint represents the centre of the
// switch body for estimating cable only. It is not a common electrical post.
// Keep this path in step with jumper_routes.py and render these very vertices.
export function leadRoutes(o,battery){
  const m=mountFor(o),s=o.settings,w=o.dimensions[0];
  const base=shelfBase(o,battery)+(o.offset||0)*s.pitch;
  const target=m?[m.x,m.y,m.axis]:null;
  const edge=Math.min(34,Math.max(16,w*.029))/2;
  function one(id,key,from,pole){
    const pin=from.absolute?.[pole];
    const missingGap=from.unit>0&&s.between==null;
    const allowance=o.tree?null:s.leadAllowance??null;
    const row={id,from,pole,allowance,missingGap,path:null,raw:null,via:null,
      length:o.tree?o.reference.leads_mm[key]:null, drawing:!!o.tree};
    if(!pin||!target||missingGap)return row;
    const [x,y,z]=pin,top=z+base+s.rise;
    const left=from.unit*(w+(s.between??0));
    const right=x-left>w/2;
    const post=left+(right?w-edge:edge);
    const path=[[x,y,z+base],[x,y,top],[x,edge,top],[post,edge,top],
      [post,edge,m.axis],[m.x,edge,m.axis],target];
    const raw=path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(...p.map((v,k)=>v-path[i][k])),0);
    const estimate=Math.ceil((raw+(allowance??0))/s.step-1e-10)*s.step;
    return {...row,via:right?'right':'left',path,raw,length:row.length??estimate};
  }
  const leads=[one('L+','plus',o.cells[0],1)];
  if(o.tap){
    const minus=one('N','neutral',o.cells[o.tap-1],0),plus=one('N','neutral',o.cells[o.tap],1);
    // BK800 uses the second shelf for the preliminary take-off. Keep the
    // drawing lengths independent of this choice, including the 20 -> 21 link.
    const useMinus=o.tree||s.neutral==='minus'||(s.neutral!=='plus'&&minus.raw!=null&&
      (plus.raw==null||minus.raw<=plus.raw));
    leads.push(useMinus?minus:plus);
  }
  leads.push(one('L−','minus',o.cells.at(-1),0));
  return leads;
}
