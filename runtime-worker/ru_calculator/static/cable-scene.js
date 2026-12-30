import {device,rackStructure,drawRackProtection} from './diagram.js';

const $=id=>document.getElementById(id);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const pair=(x,y)=>[x,y];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const iso=[.53,.39], presets={iso,front:[0,0],top:[0,Math.PI/2]};
const corners=(x,y,z,l,b,h)=>[[x,y,z],[x+l,y,z],[x+l,y+b,z],[x,y+b,z],
  [x,y,z+h],[x+l,y,z+h],[x+l,y+b,z+h],[x,y+b,z+h]];

// A Z-up orthographic camera. All dimensions in the scene are millimetres.
// The cable overlay remains pickable through the structure at every angle.
export function camera(yaw,pitch){
  const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(pitch),v=Math.sin(pitch);
  return ([x,y,z])=>[x*c+y*s,(x*s-y*c)*v-z*u,(x*s-y*c)*u+z*v];
}
function bounds(points){
  const axis=k=>points.map(p=>p[k]),x=axis(0),y=axis(1);
  const x1=Math.min(...x),x2=Math.max(...x),y1=Math.min(...y),y2=Math.max(...y);
  return {x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1,h:y2-y1};
}
export function lineDistance([x,y],points){
  let nearest=Infinity;
  for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],dx=points[i][0]-a,dy=points[i][1]-b;
    const t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1);
    nearest=Math.min(nearest,Math.hypot(x-a-dx*t,y-b-dy*t));
  }
  return nearest;
}

// Two parallel strokes need separate lanes. A crossing at an angle does not.
function overlaps(a,b,c,d,gap){
  const len=distance(a,b),other=distance(c,d);
  if(len<1||other<1)return false;
  const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
  const across=p=>(p[1]-a[1])*dx-(p[0]-a[0])*dy;
  if(Math.abs(across(c)-across(d))>other*.025||Math.abs(across(c))>=gap)return false;
  const along=p=>(p[0]-a[0])*dx+(p[1]-a[1])*dy;
  const lo=along(c),hi=along(d);
  return Math.min(len,Math.max(lo,hi))-Math.max(0,Math.min(lo,hi))>1;
}

// Keep the electrical endpoints fixed. At a shared shelf, the arriving and
// departing bends can occupy exactly the same line all the way to the post.
// Resolve them independently in screen pixels, so rotation, zoom and hit tests
// use the same visible strokes without altering the millimetre paths.
export function projectCables(rows,screen,gap){
  const strokes=[],corners=[];
  const offsets=[[0,0]];
  for(let i=1;i<=3;i++)for(const [x,y] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,-1],[1,-1],[-1,1]])
    offsets.push([x*i,y*i]);
  function place(points,first,last,bends,sideways=false){
    const source=points.slice(first,last+1);
    const short=bends.length===0, spacing=short?gap*.6:gap;
    let best,score=Infinity;
    for(const [dx,dy] of offsets){
      const x=spacing*(sideways?dy:dx),y=spacing*(sideways?dx:short?-dy:dy);
      const path=source.map(([u,v])=>[u+x,v+y]);
      let conflicts=0;
      for(const index of bends)for(const p of corners)if(distance(p,path[index-first])<gap*.95)conflicts++;
      for(let i=1;i<path.length;i++){
        for(const [a,b] of strokes)if(overlaps(a,b,path[i-1],path[i],spacing*.82))conflicts++;
      }
      if(conflicts<score){score=conflicts;best=path}
      if(!score)break;
    }
    for(const index of bends)corners.push(best[index-first]);
    for(let i=1;i<best.length;i++)strokes.push([best[i-1],best[i]]);
    points.splice(first,best.length,...best);
  }
  const projected=rows.map(row=>({row,points:row.path.map(screen)}));
  for(const {row,points} of projected){
    if(row.kind>=2&&points.length===7){
      if(row.kind===4)place(points,1,5,[3,4]);
      // In front and plan views a leg collapses to a point. Shift the
      // complete run together, otherwise the riser appears to double back.
      else if(distance(points[1],points[2])<gap||distance(points[2],points[3])<gap)
        place(points,1,5,[2,3],true);
      else{
        place(points,1,2,[2]);
        place(points,3,5,[3]);
        strokes.push([points[2],points[3]]);
      }
    }
  }
  // Give in-tier jumpers their own lanes where several tiers project to one.
  for(const {row,points} of projected)if(row.kind<2&&points.length===4)place(points,1,2,[]);
  return projected;
}

export function createScene(model,onSelect){
  const canvas=$('cableScene'),ctx=canvas.getContext('2d');
  const {w,d,h,span,stride,height,base,bh,cells,o,mount,rack,destination}=model;
  const [tx,ty,tz]=destination;
  const envelope=corners(0,-160,0,span,d+160,height);
  if(model.preview){
    const [x,y,z,l,b,n]=model.preview.body;
    envelope.push(...corners(x+model.shift,y-110,z,l+110,b+110,n));
  }else if(!mount)envelope.push(...corners(tx-160,ty-80,tz-180,320,160,360));
  const buttons=[...$('cableViews').children];
  const setMode=mode=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.camera===mode)));
  let yaw,pitch,zoom,panX,panY,ghost=true,fit=false,offset=0;
  let visible=[],selected=null,segments=[],frame,disposed=false;
  const draw=()=>{
    if(!frame&&!disposed)frame=requestAnimationFrame(()=>{frame=null;render()});
  };
  function reset(view='iso'){
    [yaw,pitch]=presets[view];zoom=1;panX=panY=0;fit=false;setMode(view);draw();
  }
  function scaleBy(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){
    const was=zoom;
    zoom=clamp(zoom*factor,.45,14);
    panX+=(x-canvas.clientWidth/2-panX)*(1-zoom/was);
    panY+=(y-canvas.clientHeight/2-panY)*(1-zoom/was);
    draw();
  }
  function orbit(dx,dy){
    yaw+=dx*.009;pitch=clamp(pitch+dy*.008,0,Math.PI/2);setMode('');draw();
  }
  buttons.forEach(btn=>btn.onclick=()=>reset(btn.dataset.camera));
  $('cablePlus').onclick=()=>scaleBy(1.25);
  $('cableMinus').onclick=()=>scaleBy(.8);
  $('cableReset').onclick=()=>reset();
  $('cableFit').onclick=()=>{fit=!fit;zoom=1;panX=panY=0;draw()};
  $('ghost').setAttribute('aria-pressed','true');
  $('ghost').onclick=()=>{
    ghost=!ghost;$('ghost').setAttribute('aria-pressed',String(ghost));draw();
  };
  canvas.onkeydown=e=>{
    const action={ArrowLeft:()=>orbit(-12,0),ArrowRight:()=>orbit(12,0),ArrowUp:()=>orbit(0,12),
      ArrowDown:()=>orbit(0,-12),'+':()=>scaleBy(1.25),'=':()=>scaleBy(1.25),'-':()=>scaleBy(.8),Home:()=>reset()};
    if(Object.hasOwn(action,e.key)){e.preventDefault();action[e.key]()}
  };
  canvas.onwheel=e=>{
    e.preventDefault();scaleBy(Math.exp(clamp(-e.deltaY*.002,-.5,.5)),e.offsetX,e.offsetY);
  };
  const pointers=new Map();
  let start,dragged=false;
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    start=pair(e.offsetX,e.offsetY);
    pointers.set(e.pointerId,start);
    dragged=pointers.size>1;
  };
  canvas.onpointermove=e=>{
    const p=pair(e.offsetX,e.offsetY),a=pointers.get(e.pointerId);
    if(!a){
      canvas.classList.toggle('overCable',segments.some(s=>lineDistance(p,s.points)<7));return;
    }
    if(!dragged&&distance(start,p)<4)return;
    dragged=true;
    const dx=p[0]-a[0],dy=p[1]-a[1];
    if(pointers.size>1){
      const other=[...pointers.values()].find(b=>b!==a);
      scaleBy(distance(p,other)/Math.max(1,distance(a,other)),(p[0]+other[0])/2,(p[1]+other[1])/2);
      panX+=dx/2;panY+=dy/2;
    }else if(e.shiftKey){panX+=dx;panY+=dy;draw()}
    else orbit(-dx,dy);
    pointers.set(e.pointerId,p);
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.onpointerup=e=>{
    if(!pointers.delete(e.pointerId)||dragged)return;
    let best=null,limit=e.pointerType==='touch'?14:8;
    for(const segment of segments){
      const dist=lineDistance([e.offsetX,e.offsetY],segment.points);
      if(dist<=limit){limit=dist;best=segment.row}
    }
    onSelect(best===selected?null:best);
  };

  function render(){
    const W=canvas.clientWidth,H=canvas.clientHeight;
    if(!W||!H)return;
    const ratio=Math.min(2.5,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(W*ratio)||canvas.height!==Math.round(H*ratio)){
      canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,W,H);
    ctx.lineJoin='round';ctx.lineCap='round';
    const project=camera(yaw,pitch);
    const target=fit&&selected?selected.path:envelope;
    const box=bounds(target.map(project)),small=W<500;
    const spaceX=fit?(small?144:300):(small?65:136);
    const spaceY=fit?(small?142:172):(small?90:108);
    const scale=zoom*Math.min(Math.max(80,W-spaceX)/Math.max(310,box.w),Math.max(80,H-spaceY)/Math.max(310,box.h));
    function screen(point){
      const [x,y]=project(point);
      return [(x-box.x)*scale+W*.5+panX,(y-box.y)*scale+H*.5+panY+6];
    }
    function line(points,color,width=1,fill=''){
      ctx.beginPath();
      for(const [x,y] of points)ctx.lineTo(x,y);
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
      if(width){ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
    }
    function dot([x,y],r,fill,edge='#fff',weight=1){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
      if(weight){ctx.strokeStyle=edge;ctx.lineWidth=weight;ctx.stroke()}
    }
    const front=Math.cos(yaw)>=0,right=Math.sin(yaw)>=0;
    function solid(x,y,z,l,b,n,face,side,lid,edge='#415164',weight=.65){
      const pts=corners(x,y,z,l,b,n).map(screen);
      const quad=(ids,fill)=>line(ids.map(i=>pts[i]),edge,weight,fill);
      if(pitch<Math.PI/2){
        quad(front?[0,1,5,4]:[2,3,7,6],face);
        quad(right?[1,2,6,5]:[3,0,4,7],side);
      }
      if(pitch>0)quad([4,5,6,7],lid);
    }
    function text(label,[x,y],size,color,align='center'){
      ctx.textAlign=align;ctx.textBaseline='middle';
      ctx.font='600 '+size+'px -apple-system,BlinkMacSystemFont,Arial,sans-serif';
      ctx.fillStyle=color;ctx.fillText(label,x,y);
    }
    const steel=['#586877','#384858','#96a5b3'];
    const post=clamp(w*.029,16,34);
    const frameAt=(x,y)=>solid(x,y,0,post,post,h,...steel);
    const picked=new Set([selected?.from.num,selected?.to?.num]);
    const depth=b=>project([b.x+b.dx/2,b.y+b.dy/2,b.z])[2];
    const byDepth=(a,b)=>depth(a)-depth(b);
    const units=o.blocks.map((_,i)=>({x:i*stride,y:0,z:0,dx:w,dy:d,i})).sort(byDepth);
    for(const {x,i} of units){
      const fy=front?0:d-post,by=front?d-post:0;
      const sx=right?x+w-post:x,behind=right?x:x+w-post;
      ctx.globalAlpha=ghost ? 0.37 : .88;
      const steelwork=part=>rackStructure(o,part,(a,...params)=>solid(a+x,...params),(...points)=>{
        const path=points.map(([a,b,c])=>screen([a+x,b,c]));
        line(path,'#425768',Math.max(1.6,scale*32));
        line(path,'#96a6b0',Math.max(.8,scale*20));
      });
      if(rack)steelwork(front?'rear':'front');
      else {frameAt(x,by);frameAt(x+w-post,by)}
      if(!rack){
        solid(x,0,0,w,d,Math.max(16,Math.min(base-22,100)),...steel);
        ctx.globalAlpha=ghost ? 0.09 : .4;
        solid(behind,0,0,post,d,h,...steel);
        solid(x,by,0,w,post,h,...steel);
      }
      for(let j=0;j<o.levels;j++){
        const z=base+j*o.settings.pitch;
        ctx.globalAlpha=ghost ? 0.27 : .84;
        if(!rack)solid(x,0,z-17,w,d,17,...steel);
        else steelwork(j);
        const layer=o.layers[i][j-(o.offset||0)]||[];
        const outerRow=front?0:Math.ceil(layer.length/o.cols)-1;
        for(const cell of layer.map(c=>cells[c.num-1]).sort(byDepth)){
          const {x,y,z,dx,dy,num}=cell, active=picked.has(num);
          ctx.globalAlpha=active ? 0.98 : ghost?(selected ? 0.32 : .56):.99;
          const lid=Math.min(bh*.1,19);
          solid(x,y,z,dx,dy,bh-lid,active?'#ffcd17':'#ffe071',active?'#dc9f06':'#d6ac3b','#fff7b2',
            active?'#935b00':'#9f852d',active?1.05:.65);
          solid(x,y,z+bh-lid,dx,dy,lid,'#304250','#1e2c36','#52616d');
          const exposed=cell.row===outerRow;
          if((active||(!selected&&(!ghost||exposed)))&&Math.cos(pitch)*bh*scale>24&&Math.abs(Math.cos(yaw))*dx*scale>32){
            text(num,screen([x+dx/2,front?y:y+dy,z+bh*.43]),clamp(55*scale,10,19),'#423715');
          }
          if(cell.pins)cell.pins.forEach((pin,index)=>dot(screen(pin),clamp(11*scale,1.3,6),index?'#d34433':'#18232b','#e2e8ec',.7));
        }
      }
      if(!rack){
        ctx.globalAlpha=ghost ? 0.17 : .69;
        solid(sx,0,0,post,d,h,...steel);
        solid(x,0,h-34,w,d,34,...steel);
        if(mount?.post)solid(x+w/2-18,0,o.id==='БК900'?438:120,36,32,h-(o.id==='БК900'?438:120),...steel);
      }
      ctx.globalAlpha=ghost ? 0.55 : .97;
      if(rack)steelwork(front?'front':'rear');
      else {frameAt(x,fy);frameAt(x+w-post,fy)}
      if(units.length>1){
        ctx.globalAlpha=1;
        text('№ '+(i+offset+1),screen([x+w/2,d/2,height+50]),11,'#465661');
      }
    }
    ctx.globalAlpha=1;
    if(mount){
      ctx.globalAlpha=selected&&selected.kind!==4 ? 0.5 : 1;
      device(mount,solid,false);
      ctx.globalAlpha=1;
    }else if(rack){
      ctx.globalAlpha=ghost ? .82 : 1;
      drawRackProtection(model.preview,(x,...args)=>solid(x+model.shift,...args));
      ctx.globalAlpha=1;
    }
    segments=projectCables(visible,screen,small?8:10);
    segments.sort((a,b)=>Number(a.row===selected)-Number(b.row===selected));
    for(const {row,points} of segments){
      const active=selected===row;
      ctx.globalAlpha=selected&&!active?(row===selected.node ? 0.55 : .18):1;
      const width=active?5:clamp(13*scale,2.1,3.8);
      if(row.schematic)ctx.setLineDash(active?[9,6]:[6,4]);
      line(points,'#ffffffed',width+(active?3.5:1.9));
      line(points,row.color,width);
      ctx.setLineDash([]);
      for(const p of row.kind===4?[points[0]]:[points[0],points.at(-1)])
        dot(p,active?6:width*.78,row.color,'#fff',active?2:1);
    }
    ctx.globalAlpha=1;
    function tag(p,label,color,sign,ys){
      const width=label.length*7+18;
      const y=clamp(p[1]+ys,small?56:69,H-44);
      const margin=y>H-194?(small?47:66):6;
      const x=clamp(p[0]+sign*(small?43:79),width/2+6,W-width/2-margin);
      line([p,[x,y]],'#fff',3);line([p,[x,y]],color,1.3);
      dot(p,5.5,color,'white',2);
      ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x-width/2,y-11,width,22,6);ctx.fill();
      text(label,[x,y+1],12,'#fff');
    }
    if(selected){
      const points=selected.path.map(screen),a=points[0],b=points.at(-1),sign=a[0]>b[0]?1:-1;
      const lead=selected.kind===4,up=a[1]>b[1]?1:-1;
      tag(a,(selected.node?'N · ':'')+selected.from.num+(selected.pole?' (+)':' (−)'),selected.color,sign,up*24);
      tag(b,lead?(selected.schematic?'К ПВР':'Центр ПВР'):selected.to.num+' (+)',selected.color,-sign,-up*24);
    }else if(visible.some(r=>r.kind===4)){
      tag(screen(destination),mount?'Центр ПВР':rack?'ПВР':'К ПВР','#33495b',1,-7);
    }
    // Orientation marker, independent of pan and zoom.
    if(!small){
      const origin=[43,H-46];
      for(const [label,p,color] of [['X',[1,0,0],'#b84336'],['Y',[0,1,0],'#117463'],['Z',[0,0,1],'#2d63b1']]){
        const [u,v]=project(p);
        if(Math.hypot(u,v)<.2)continue;
        line([origin,[origin[0]+u*23,origin[1]+v*23]],color,1.6);
        text(label,[origin[0]+u*32,origin[1]+v*32],10,color);
      }
      dot(origin,3,'#4e5864');
    }
  }
  reset();
  const observer=new ResizeObserver(draw);observer.observe(canvas);
  return {
    show(rows,row,unitOffset){
      if(row!==selected){zoom=1;panX=panY=0}
      if(!row)fit=false;
      visible=rows;selected=row;offset=unitOffset;draw();
    },
    destroy(){
      disposed=true;observer.disconnect();cancelAnimationFrame(frame);
      pointers.clear();
      canvas.onkeydown=canvas.onwheel=canvas.onpointerdown=canvas.onpointermove=
        canvas.onpointercancel=canvas.onpointerup=canvas.onlostpointercapture=null;
    }
  };
}
