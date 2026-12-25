// plan.js determines the string order. The sketch uses terminal positions from routes.js.
const sum = list => list.reduce((a,b)=>a+b,0);
export const kinds = ['В ряду','Между рядами','Между ярусами','Между корпусами'];
export const colors = ['#047464','#2362c5','#8442ad','#ad4d10'];

export function widths(item) {
  const minimum = Math.ceil(Math.max(...item.blocks.flat()) / item.rows);
  const maximum = Math.min(item.cols,Math.max(...item.blocks.flat()));
  return Array.from({length:maximum-minimum+1},(_,i)=>maximum-i);
}

// Coordinates and sequence are computed once for one string. Other strings repeat
// this exact plan in independent enclosures. Never connect adjacent strings.
export function arrange(base, width, vertical, mirror, strings) {
  const cols=width || widths(base)[0];
  if (!widths(base).includes(cols)) throw Error('Раскладка выходит за пределы яруса');
  const cells=[], edges=[], layers=[];
  for(const [unit,box] of base.blocks.entries()){
    layers.push([]);
    for(const [tier,count] of box.entries()){
      const layer=Array.from({length:count},(_,i)=>({
        unit,tier,row:Math.floor(i/cols),col:mirror?cols-1-i%cols:i%cols
      }));
      const major=c=>vertical?c.col:c.row;
      const minor=c=>vertical?c.row:c.col;
      const direction=c=>{
        const position=vertical&&mirror?cols-1-c.col:major(c);
        return (position%2===0?1:-1)*(mirror&&!vertical?-1:1);
      };
      layer.sort((a,b)=>(major(a)-major(b))*(mirror&&vertical?-1:1) ||
                         (minor(a)-minor(b))*direction(a));
      if(tier%2)layer.reverse();
      for(const c of layer){
        const prev=cells.at(-1);
        c.num=cells.length+1;
        if(prev){
          const kind=prev.unit!==unit?3:prev.tier!==tier?2:prev.row!==c.row?1:0;
          edges.push({from:prev,to:c,kind});
        }
        cells.push(c);
      }
      layers[unit].push(layer);
    }
  }
  const links=[0,0,0,0];
  edges.forEach(e=>links[e.kind]+=strings);
  if(sum(links)!==(sum(base.blocks.flat())-1)*strings)throw Error('Ошибка подсчёта связей');
  return {...base,cols,layers,cells,edges,links,vertical,mirror};
}

export const address = c => 'Корпус '+(c.unit+1)+' · ярус '+(c.tier+1)+' · ряд '+(c.row+1);
export const routeName = o => (o.vertical?'По глубине':'По рядам')+' · '+(o.mirror?'справа':'слева')+' · до '+o.cols+' АКБ в ряду';

export function sketch(o,unit,tier,active) {
  const block=unit%o.blocks.length;
  const layer=o.layers[block][tier];
  const rows=Math.max(...layer.map(c=>c.row))+1;
  const cols=Math.max(...layer.map(c=>c.col))+1;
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
    const reverse=Boolean((o.vertical?c.col:c.row)%2)!==Boolean(c.tier%2);
    const dir=(positive?1:-1)*(reverse?-1:1);
    return o.vertical ? [x,y-dir*dy*.255] : [x+dir*(o.mirror?-1:1)*dx*.29,y];
  };
  const rect=(x,y,width,height,fill,stroke,r=6,weight=1)=>
    '<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+weight+'"/>';
  const label=(x,y,txt,size,color)=>'<text x="'+x+'" y="'+y+'" dominant-baseline="central" text-anchor="middle" font-size="'+size+'" fill="'+color+'" font-weight="650">'+txt+'</text>';
  const width=Math.max(330,w+48),height=Math.max(225,h+68);
  let body=rect(-8,-8,w+16,h+16,'#e6ebef','#a9b5bf',9);
  const points=[],lines=[],pins=[];
  const selected=o.edges[active];
  for(const c of layer){
    const [x,y]=center(c), picked=c===selected?.from||c===selected?.to;
    body+='<g data-cell="'+c.num+'"><title>АКБ '+c.num+' · '+address(c)+(c.pins?' · '+c.angle+'°':'')+'</title>'+
      rect(x-dx*.395,y-dy*.38,dx*.79,dy*.76,picked?'#ffe068':'#fff4bd',picked?'#98690a':'#d7bc43',7*k,picked?2:1)+
      label(x,y,c.num,Math.min(18*k,dx*.16,dy*.26),'#232c34')+'</g>';
    for (const positive of [false,true]) {
      const [u,v]=terminal(c,positive), index=positive?c.num-1:c.num-2;
      const edge=o.edges[index];
      const other=edge && (positive?edge.to:edge.from);
      const color=positive?'#c83223':'#202935';
      let pin='<circle cx="'+u+'" cy="'+v+'" r="'+radius+'" fill="'+color+'"/>'+label(u,v,positive?'+':'−',14*k,'white');
      if(!edge||edge.kind>1){
        const shade=edge?colors[edge.kind]:color;
        pin+='<circle cx="'+u+'" cy="'+v+'" r="'+(radius+3*k)+'" fill="none" stroke="'+shade+'" stroke-width="'+(2*k)+'"/>';
      }
      if(positive && c.num===o.tap){
        const tx=x+(u>x?-1:1)*dx*.19,ty=y+(v>y?1:-1)*dy*.24;
        pin='<path d="M'+u+' '+v+'L'+tx+' '+ty+'" stroke="#126481" stroke-dasharray="2 2" fill="none"/>'+pin+
          rect(tx-10*k,ty-7*k,20*k,14*k,'#126481','none',3)+label(tx,ty,'СТ',10*k,'white');
      }
      pins.push(pin);
      if(!positive||!other||edge.kind>1)continue;
      const [a,b]=terminal(other,false), isActive=index===active;
      const path='<path d="M'+u+' '+v+' L'+a+' '+b+'" stroke-linecap="round" ';
      lines.push('<g data-jumper="'+index+'"><title>№ '+(index+1)+' · АКБ '+c.num+' (+) → '+other.num+' (−) · '+kinds[edge.kind]+(edge.estimate?' · оценка '+edge.estimate+' мм':'')+'</title>'+
        path+'stroke="white" stroke-width="'+(isActive?10:7)*k+'"/>'+
        path+'stroke="'+colors[edge.kind]+'" stroke-width="'+(isActive?6:3.8)*k+'"/>'+
        path+'stroke="transparent" stroke-width="'+(18*k)+'"/></g>');
    }
    points.push('<rect data-cell="'+c.num+'" x="'+(x-dx*.24)+'" y="'+(y-dy*.22)+'" width="'+(dx*.48)+'" height="'+(dy*.44)+'" fill="transparent"><title>АКБ '+c.num+'</title></rect>');
  }
  const info=(first)=>{
    const cell=first?layer[0]:layer.at(-1);
    const near=first?o.cells[cell.num-2]:o.cells[cell.num];
    const txt=near?(near.unit!==cell.unit?'корпус '+(near.unit+1):'ярус '+(near.tier+1))+' · АКБ '+near.num:'шина '+(first?'−':'+');
    return first?txt+'  →  АКБ '+cell.num:'АКБ '+cell.num+'  →  '+txt;
  };
  return '<svg role="img" aria-label="Схема связей яруса '+(tier+1)+'" viewBox="'+[(w-width)/2,(h-height)/2,width,height].join(' ')+'" xmlns="http://www.w3.org/2000/svg">'+
    body+lines.join('')+pins.join('')+points.join('')+label(w/2,-22,info(false),13,'#48596b')+label(w/2,h+22,info(true),13,'#48596b')+'</svg>';
}
