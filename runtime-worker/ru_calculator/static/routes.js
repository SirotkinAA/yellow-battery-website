import {numberString} from './plan.js';
// Coordinates are in mm. X runs to the right, Y away from the viewer, Z upwards.
// The order is fixed by plan.js. Only the 180° orientation of each battery is optional.
export function settingsFor(battery,o) {
  const p=battery.pins;
  return {minus:p?.minus.slice()??[null,null], plus:p?.plus.slice()??[null,null],
    pitch:o.type==='rack'?442:o.shelf[2], rise:Math.min(20,(o.shelf?.[2]??442)-battery.size[2]), allowance:50, step:10, side:'near',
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
  if(span+(o.shelf?h+s.rise:0)>o.dimensions[2])
    throw Error('При таком шаге ярусы выходят за габариты корпуса.');
  if(o.shelf && o.shelf[2]<h+s.rise)throw Error('Над клеммами недостаточно места для такого подъёма.');
  if(s.between!==null&&!valid(s.between,0,100000))throw Error('Проверьте расстояние между корпусами.');
}

export function rotatedPin([x,y],[l,w],rotated,flip){
  if(flip){x=l-x;y=w-y}
  return rotated?[w-y,x]:[x,y];
}

export function placement(o,size,gap,pitch,c) {
  const [w,d]=o.dimensions;
  const [dx,dy]=o.rotated?[size[1],size[0]]:size;
  const x=(w-o.cols*(dx+gap)+gap)/2+c.col*(dx+gap);
  const y=o.ft?gap:(d-o.rows*(dy+gap)+gap)/2+c.row*(dy+gap);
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
export function route(a,b,kind,depth,s){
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
  const estimate=Math.ceil((raw+s.allowance)/s.step-1e-10)*s.step;
  return {path,raw,estimate,via};
}

// For each end orientation retain the cheapest prefix ending in that state.
// Ties prefer less actual route, then fewer reversals. No reordering of cells.
export function measure(o,battery,gap,s) {
  o.settings=s;
  o.ft=!!battery.ft;
  const size=battery.size;
  for(const c of o.cells)c.box=placement(o,size,gap,s.pitch,c);
  if(s.minus.concat(s.plus).some(n=>n===null))return o;
  validateRoute(battery,o,s);
  const states=s.flip?[false,true]:[false];
  const variants=o.cells.map(c=>states.map(f=>orient(o,c,size,s,f)));
  let costs=states.map(f=>({cost:0,raw:0,flips:+f}));
  const steps=[];
  const compare=(a,b)=>a.cost-b.cost || a.raw-b.raw || a.flips-b.flips;
  // Solve from the L− end to preserve the existing tie-breaks for equal
  // lengths. Store each path in numerical order, from i (−) to i+1 (+).
  for(let i=o.edges.length-1;i>=0;i--){
    const e=o.edges[i];
    const layer=states.map((_,t)=>costs.map((p,f)=>{
      const r=route(variants[i][t].absolute[0],variants[i+1][f].absolute[1],e.kind,o.dimensions[1],s);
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
    const key=[e.kind,value].join('/');
    if(!groups.has(key))groups.set(key,{kind:e.kind,value,manual:manual!==null,quantity:0,numbers:[]});
    const group=groups.get(key);
    group.quantity+=strings;group.numbers.push(index+1);
  }
  return {total,unknown,measured,groups:[...groups.values()].sort((a,b)=>a.kind-b.kind||a.value-b.value)};
}
