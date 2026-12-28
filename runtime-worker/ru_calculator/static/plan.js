// plan.js determines the string order. The sketch uses terminal positions from routes.js.
const sum = list => list.reduce((a,b)=>a+b,0);
export const kinds = ['В ряду','Между рядами','Между ярусами','Между корпусами'];
export const colors = ['#047464','#2362c5','#8442ad','#ad4d10'];

export function widths(item) {
  const bays=item.geometry?.centers.length||1;
  const minimum = Math.ceil(Math.max(...item.blocks.flat()) / item.rows);
  const maximum = Math.min(item.cols,Math.ceil(Math.max(...item.blocks.flat())/bays)*bays);
  return Array.from({length:Math.floor((maximum-minimum)/bays)+1},(_,i)=>maximum-i*bays);
}

// Odd tiers alternate the extra battery across bays, including after mirroring.
export function leftCount(box,tier,n,mirror){
  const rightExtra=(sum(box.slice(0,tier))%2)^Number(mirror);
  return Math.floor((n+1-rightExtra)/2);
}

// Describe the actual positions, including any mirrored remainder.
export function rackSummary(o,unit){
  const tiers=o.blocks[unit], first=tiers[0], split=o.geometry.centers.length===2;
  const count=tiers.length;
  if(tiers.every(n=>n===first)&&(!split||first%2===0)){
    const word=count===1?'ярус':count<5?'яруса':'ярусов';
    return count+' '+word+(count===1?' на ':' по ')+first+' АКБ'+(split?', по '+first/2+' на пролёт':'');
  }
  if(!split)return 'Снизу вверх по ярусам '+tiers.join(', ')+' АКБ';
  return 'Снизу вверх по пролётам '+o.layers[unit].map(layer=>{
    const left=layer.filter(c=>c.bay===0).length;
    return left+' + '+(layer.length-left);
  }).join(' / ');
}

// Coordinates and sequence are computed once for one string. Other strings repeat
// this exact plan in independent enclosures. Never connect adjacent strings.
export function arrange(base, width, vertical, mirror, strings) {
  const cols=width || widths(base)[0];
  if (!widths(base).includes(cols)) throw Error('Раскладка выходит за пределы яруса');
  const cells=[], layers=[];
  for(const [unit,box] of base.blocks.entries()){
    layers.push([]);
    for(const [tier,count] of box.entries()){
      const layer=Array.from({length:count},(_,i)=>{
        const row=Math.floor(i/cols), n=Math.min(cols,count-row*cols);
        const split=base.geometry?.centers.length===2;
        const slot=i%cols+(split?cols/2-leftCount(box,tier,n,false):0);
        const col=mirror?cols-1-slot:slot;
        return {unit,tier,offset:base.offset||0,row,col,...(split?{bay:Number(col>=cols/2)}:{})};
      });
      const major=c=>vertical?c.col:c.row;
      const minor=c=>vertical?c.row:c.col;
      const direction=c=>{
        const position=vertical&&mirror?cols-1-c.col:major(c);
        return (position%2===0?1:-1)*(mirror&&!vertical?-1:1);
      };
      layer.sort((a,b)=>(major(a)-major(b))*(mirror&&vertical?-1:1) ||
                         (minor(a)-minor(b))*direction(a));
      // On racks every tier follows the same path through the rows.
      if(base.type!=='rack'&&tier%2)layer.reverse();
      cells.push(...layer);
      // Fill the housings in their original order, but read each tier from L+.
      layer.reverse();
      layers[unit].push(layer);
    }
  }
  const {edges,links}=numberString(cells.reverse(),strings);
  if(sum(links)!==(sum(base.blocks.flat())-1)*strings)throw Error('Ошибка подсчёта связей');
  return {...base,cols,layers,cells,edges,links,vertical,mirror};
}

// In every string the first free terminal is positive. Jumper i runs from
// the minus of battery i to the plus of battery i+1, including transitions.
export function numberString(cells,strings){
  const links=[0,0,0,0],edges=[];
  for(const [i,to] of cells.entries()){
    to.num=i+1;
    if(!i)continue;
    const from=cells[i-1];
    const kind=from.unit!==to.unit?3:from.tier!==to.tier?2:from.row!==to.row?1:0;
    edges.push({from,to,kind});
    links[kind]+=strings;
  }
  return {edges,links};
}

export const address = c => 'Корпус '+(c.unit+1)+(c.bay!=null?' · пролёт '+(c.bay+1):'')+' · ярус '+(c.tier+1+(c.offset||0))+' · ряд '+(c.row+1)+' · место '+(c.col+1);
export const routeName = o => o.tree?'Ёлочка · БК800 · от L+ снизу вверх':
  (o.vertical?'По глубине':'По рядам')+' · L+ → L− · заполнение '+(o.mirror?'справа':'слева')+' · до '+o.cols+' АКБ в ряду';

// Each leg must be distinguishable even if two neighbouring links have the
// same projection on a row. These are schematic bends, never cutting lengths.
function wirePath(o,c,other,index,u,v,a,b,dx,dy,k){
  const start='M'+u+' '+v;
  if(o.tree){
    if(c.row===other.row)return start+' C'+u+' '+(v-dy*.74)+' '+a+' '+(b-dy*.74)+' '+a+' '+b;
    return start+' Q'+(c.col===1?u:a)+' '+(c.col===1?b:v)+' '+a+' '+b;
  }
  const sign=index%2?1:-1;
  if(c.row===other.row && Math.abs(a-u)>=dx-1e-6){
    const lift=sign*Math.max(21*k,dy*.36);
    return start+' C'+u+' '+(v+lift)+' '+a+' '+(b+lift)+' '+a+' '+b;
  }
  if(c.col===other.col && Math.abs(b-v)>=dy-1e-6){
    if(Math.abs(a-u)>dx*.3){
      const gap=(v+b)/2;
      return start+' C'+u+' '+gap+' '+a+' '+gap+' '+a+' '+b;
    }
    const offset=sign*Math.max(21*k,dx*.32);
    return start+' C'+(u+offset)+' '+v+' '+(a+offset)+' '+b+' '+a+' '+b;
  }
  return start+' L'+a+' '+b;
}

export function sketch(o,unit,tier,active) {
  const block=unit%o.blocks.length;
  const layer=o.layers[block][tier];
  const rows=Math.max(...layer.map(c=>c.row))+1;
  const split=o.geometry?.centers.length===2;
  const cols=split?o.cols:Math.max(...layer.map(c=>c.col))+1;
  const dx=Math.min(175,510/cols),dy=Math.min(100,332/rows);
  const w=cols*dx, h=rows*dy;
  const k=Math.min(dx/130,dy/80,1.1), radius=8*k;
  const center=c=>[(c.col+.5)*dx,(rows-c.row-.5)*dy];
  const terminal=(c,positive)=>{
    const [x,y]=center(c);
    if(c.pins){
      const [px,py]=c.pins[positive?1:0];
      return [x+(px/c.box.dx-.5)*dx*.79,y-(py/c.box.dy-.5)*dy*.76];
    }
    // Logical view only if the model has no matching drawing.
    const reverse=Boolean((o.vertical?c.col:c.row)%2)!==Boolean(o.type!=='rack'&&c.tier%2);
    const dir=(positive?1:-1)*(reverse?-1:1);
    return o.vertical ? [x,y-dir*dy*.255] : [x+dir*(o.mirror?-1:1)*dx*.29,y];
  };
  const rect=(x,y,width,height,fill,stroke,r=6,weight=1)=>
    '<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+weight+'"/>';
  const label=(x,y,txt,size,color)=>'<text x="'+x+'" y="'+y+'" dominant-baseline="central" text-anchor="middle" font-size="'+size+'" fill="'+color+'" font-weight="650">'+txt+'</text>';
  const width=Math.max(330,w+48),height=Math.max(225,h+68);
  let body=rect(-8,-8,w+16,h+16,'#e6ebef','#a9b5bf',9);
  if(split)for(const off of o.geometry.axes.length===4?[-2,2]:[0])
    body+=rect(w/2+off-1,-6,2,h+12,'#637889','none',1);
  const lines=[],pins=[],numbers=[];
  let highlighted='';
  const selected=o.edges[active];
  for(const c of layer){
    const [x,y]=center(c), picked=c===selected?.from||c===selected?.to;
    body+='<g data-cell="'+c.num+'"><title>АКБ '+c.num+' · '+address(c)+(c.pins?' · '+c.angle+'°':'')+'</title>'+
      rect(x-dx*.395,y-dy*.38,dx*.79,dy*.76,picked?'#ffe068':'#fff4bd',picked?'#98690a':'#d7bc43',7*k,picked?2:1)+'</g>';
    const [negX,negY]=terminal(c,false),[posX,posY]=terminal(c,true);
    const away=(mid,p,q,span)=>Math.abs(p-q)<span*.12 && Math.abs(mid-p)>span*.08
      ? mid+Math.sign(mid-p)*span*.21 : mid;
    numbers.push('<g data-cell="'+c.num+'" paint-order="stroke" stroke="'+(picked?'#ffe068':'#fff4bd')+'" stroke-width="'+3*k+'">'+
      label(away(x,negX,posX,dx),away(y,negY,posY,dy),c.num,Math.min(18*k,dx*.16,dy*.26),'#232c34')+'</g>');
    for (const positive of [false,true]) {
      const [u,v]=terminal(c,positive), index=positive?c.num-2:c.num-1;
      const edge=o.edges[index];
      const other=edge && (positive?edge.from:edge.to);
      const color=positive?'#c83223':'#202935';
      let pin='<circle cx="'+u+'" cy="'+v+'" r="'+radius+'" fill="'+color+'"/>'+label(u,v,positive?'+':'−',14*k,'white');
      if(!edge||edge.kind>1){
        const shade=edge?colors[edge.kind]:color;
        pin+='<circle cx="'+u+'" cy="'+v+'" r="'+(radius+3*k)+'" fill="none" stroke="'+shade+'" stroke-width="'+(2*k)+'"/>';
      }
      const neutral=o.outputs?.find(r=>r.id==='N');
      if(o.tap && (neutral?c===neutral.from&&positive===Boolean(neutral.pole):positive&&c.num===o.tap+1)){
        const tx=o.tree?(c.col===0?-8:w+8):x+(u>x?-1:1)*dx*.19,ty=o.tree?v:y+(v>y?1:-1)*dy*.24;
        pin='<path d="M'+u+' '+v+'L'+tx+' '+ty+'" stroke="#126481" stroke-dasharray="2 2" fill="none"/>'+pin+
          rect(tx-10*k,ty-7*k,20*k,14*k,'#126481','none',3)+label(tx,ty,'N',10*k,'white');
      }
      pins.push('<g data-cell="'+c.num+'">'+pin+'</g>');
      if(positive||!other||edge.kind>1)continue;
      const [a,b]=terminal(other,true), isActive=index===active;
      const path='<path d="'+wirePath(o,c,other,o.edges.length-1-index,u,v,a,b,dx,dy,k)+'" fill="none" stroke-linecap="round" ';
      const group='<g data-jumper="'+index+'"><title>№ '+(index+1)+' · АКБ '+c.num+' (−) → '+other.num+' (+) · '+kinds[edge.kind]+(edge.estimate?(o.tree?' · по чертежу ':' · оценка ')+edge.estimate+' мм':'')+'</title>'+
        path+'stroke="white" stroke-width="'+(isActive?10:7)*k+'"/>'+
        path+'stroke="'+colors[edge.kind]+'" stroke-width="'+(isActive?6:3.8)*k+'"/>'+
        path+'stroke="transparent" stroke-width="'+(16*k)+'"/></g>';
      if(isActive)highlighted=group;else lines.push(group);
    }
  }
  const info=(first)=>{
    const cell=first?layer[0]:layer.at(-1);
    const near=first?o.cells[cell.num-2]:o.cells[cell.num];
    const txt=near?(near.unit!==cell.unit?'корпус '+(near.unit+1):'ярус '+(near.tier+1+(o.offset||0)))+' · АКБ '+near.num:(first?'L+':'L−');
    return first?txt+'  →  АКБ '+cell.num:'АКБ '+cell.num+'  →  '+txt;
  };
  // Place the incoming label beside the rear row when the rack path starts there.
  const startsAtRear=o.type==='rack'&&layer[0].row>layer.at(-1).row;
  return '<svg role="img" aria-label="Схема связей яруса '+(tier+1+(o.offset||0))+'" viewBox="'+[(w-width)/2,(h-height)/2,width,height].join(' ')+'" xmlns="http://www.w3.org/2000/svg">'+
    body+lines.join('')+highlighted+numbers.join('')+pins.join('')+label(w/2,-22,info(startsAtRear),13,'#48596b')+label(w/2,h+22,info(!startsAtRear),13,'#48596b')+'</svg>';
}
