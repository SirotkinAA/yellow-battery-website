// Cabinet mounting data and limits come from the RU catalogue. Panel depth
// and estimated body centre are different coordinates. They are never studs.
// Graphic clearances for the lower compartment, not production dimensions.
const beamTop=460, bayLimit=449;

export const rackMounts={
  box:{label:'Отдельный шкаф предохранителей',price:'Шкаф защиты для стеллажа'},
  end:{label:'Торцевая панель',price:'Торцевая панель ПВР'},
  vertical:{label:'Вертикальная панель',price:'Вертикальная панель ПВР'}
};

// Schematic hardware only. The classic series drawings illustrate the mounting
// concepts, not the dimensions, capacity or terminal locations of 1974 PGL.
// Never pass this preview to mountFor(), leadRoutes() or clearance checks.
export function rackPreview(o,index=0){
  if(o?.type!=='rack')return null;
  const [w,d,h]=o.dimensions,mode=o.rackMount??'box';
  const count=mode==='vertical'?o.count/o.blocks.length:1;
  const body=mode==='vertical'?[32,-35,115,Math.min(w*.42,465),28,h-165]:
    mode==='end'?[w,0,h-367,28,d,306]:[w+740,120,0,420,210,680];
  const [x,y,z,l,b,n]=body;
  const side=mode==='end', pitch=n/count;
  const center=slot=>side?[x+l+96,y+b/2,z+n/2]:[x+l/2,y-96,z+n-(slot+.5)*pitch];
  const target=center(mode==='vertical'?index:0);
  return {mode,body,side,count,pitch,center,target,label:rackMounts[mode].label};
}

export function drawRackProtection(preview,solid){
  const {body,mode,count,pitch,center,side}=preview;
  const [x,y,z,l,b,n]=body;
  solid(...body,'#c7d2dc','#9cacba','#e3edf3');
  // Local coordinates run along the face of the plate and out towards the handle.
  const face=(u,v,a,w,t,h,...colors)=>side?
    solid(x+l+v,y+b/2+u,a,t,w,h,colors[1],colors[0],colors[2]):
    solid(x+l/2+u,y-v-t,a,w,t,h,...colors);
  const plate=side?b:l, steel=['#526773','#3a4a59','#92a2ae'];
  for(const sign of [-1,1]){
    face(sign*(plate/2-13)-7,0,z,14,6,n,...steel);
    for(const level of [z+21,z+n-37])face(sign*(plate/2-35)-8,0,level,16,6,16,...steel);
  }
  if(mode==='box')face(-l/2+24,0,z+24,l-48,9,n-48,'#ecf1f5','#7f92a4','#d6e0e9');
  for(let i=0;i<count;i++){
    const axis=center(i)[2],k=Math.min(1,pitch/256,plate/305);
    const part=(u,v,a,w,t,h,...colors)=>face(u*k,v,axis+a*k,w*k,t,h*k,...colors);
    part(-115,10,-96,230,62,192,'#263643','#172436','#536575');
    part(-103,72,-84,155,8,168,...steel);
    for(const a of [-52,0,52])part(-94,80,a-16,135,6,32,'#dce4ed','#8396a8','#fff');
    part(62,72,-78,42,19,156,'#152331','#0d1722','#293b4a');
    part(70,91,-63,26,6,126,'#ffce17','#d59a00','#ffe592');
  }
}

// One set of members in millimetres for both SVG and the rotating cable view.
// Faces bracket the battery layers for correct occlusion. Pads, bolts and tie
// locations are illustrative. Never use them as cable endpoints.
export function rackStructure(o,part,solid,rod){
  const g=o.geometry;
  if(!g)return;
  const [w,d,h]=o.dimensions, axes=g.axes, twin=axes.length===4;
  const metal=['#677986','#40515e','#adbbc4','#334554'];
  const edge=['#455c6c','#354655','#a4b7c3','#324653'];
  const rail=['#8093a1','#536674','#c3cfd5','#455967'];
  const foot=(d-g.depth)/2;
  if(part==='front'||part==='rear'||part==='plan'){
    const rear=part==='rear', y=rear?d-foot:0;
    if(rear){
      const low=g.base+45,high=h-135;
      const brace=(a,b)=>rod([a,d-foot/2,low],[b,d-foot/2,high]);
      if(axes.length===3){
        brace(axes[0],axes[1]);brace(axes[2],axes[1]);
      }else for(let i=0;i<axes.length;i+=2){
        brace(axes[i],axes[i+1]);brace(axes[i+1],axes[i]);
      }
    }
    for(const a of axes){
      if(part==='plan'){
        for(const py of [0,d-foot])solid(a-g.frameWidth/2,py,0,g.frameWidth,foot,h,...edge);
        continue;
      }
      solid(a-33,y,0,66,foot,19,...edge);
      solid(a-g.frameWidth/2,y,19,g.frameWidth,foot,h-31,...metal);
      solid(a-26,y-0.1,19,6,1,h-32,'#a4b3bd',...edge.slice(1));
      for(let j=0;j<o.levels;j++){
        const z=g.base+j*g.pitch-78;
        solid(a-8,y-2,z,16,3,12,...edge);
      }
    }
    if(twin&&part!=='plan')for(const z of [g.base-86,h-116])
      solid(w/2-49,y-3,z,98,5,21,...edge);
    return;
  }
  const z=g.base+part*g.pitch;
  for(const a of axes)solid(a-17.5,foot,z-120,35,g.depth,80,...metal);
  for(let j=4;j>=0;j--){
    const y=d/2+(j-2)*g.railSpan/4;
    for(const [bay,center] of g.centers.entries()){
      const x=axes.length===3?w/2+(bay-1)*g.profile:center-g.profile/2;
      solid(x,y-19,z-40,g.profile,38,40,...(j===0||j===4?edge:rail));
      solid(x,y-20,z-6,g.profile,40,6,...rail);
    }
  }
}

export function mountFor(item){
  if(item?.type!=='cabinet'||item.custom)return null;
  const m=item.mount;
  if(!m)return null;
  return {...m,y:m.side?m.y:m.depth-75/2};
}

// For five tiers the lower level shares the device bay. Retain the actual
// cells and pitch, and show that level as a cutaway instead of moving cells.
export function shelfBase(item,battery){
  const available=item.dimensions[2]-(item.levels-1)*item.settings.pitch;
  if(item.type==='rack')return item.geometry?.base??Math.max(0,available-8);
  if(mountFor(item)?.side)return Math.max(0,Math.min(item.mount.base,available-battery.size[2]-item.settings.rise));
  if(!mountFor(item))return Math.max(0,(available-item.shelf[2])*.52);
  const first=beamTop-(item.levels===5?item.settings.pitch:0);
  return Math.max(0,Math.min(first,available-battery.size[2]-55));
}

export function sharesBay(item,battery){
  return Boolean(mountFor(item)&&!item.mount.side&&shelfBase(item,battery)+(item.offset||0)*item.settings.pitch<bayLimit);
}

// The panel face lies at Y=depth, measured inwards from the front. The
// horizontal switch and the grip project towards the doors, not into the wall.
export function device(m,solid,top){
  if(m.side){
    // A16, detail A. Mounting rail (12) and vertical RBK_000 (11).
    const {x,y,axis:z}=m;
    solid(x+17,18,z-53,4,2*y-36,106,'#9babb9','#738596','#c9d4db');
    solid(x-20,y-45,z-78.5,40,90,157,'#273543','#263442','#617686');
    solid(x+20,y-39,z-68,6,78,136,'#455665','#516375','#a7b3bd');
    for(const dy of [-25,0,25])solid(x+26,y+dy-9,z-53,3,18,106,'#bbc7ce','#d8e2eb','#fff');
    solid(x+29,y-35,z-9,6,70,18,'#c79f0c','#ffda00','#f7e275');
    return;
  }
  const {x,depth:y,axis:z}=m;
  solid(x-220,y,z-133,440,12,266,'#b3bfc9','#607280','#94a4b1');
  for(const a of [x-220,x+206]){
    solid(a,y+12,z-133,14,86,266,'#768a9a','#596975','#738797');
    if(!top)for(const dz of [-97,-50,0,50,97])
      solid(a+(a<x?25:-30),y-2,z+dz-4,19,2,8,'#465966');
  }
  solid(x-110,y-75,z-92,242,75,184,'#26323f','#19222b','#5b6976');
  solid(x-94,y-86,z-81,172,11,162,'#566778','#384856','#8e9ba8');
  if(!top)for(const dz of [-50,0,50]){
    solid(x-84,y-90,z+dz-16,150,4,32,'#d7e1e9','#acbac3','#f5f8fa');
    solid(x-23,y-92,z+dz-7,46,2,14,'#536371');
  }
  solid(x+80,y-110,z-75,37,35,150,'#11191e','#0f171d','#5b6976');
  solid(x+89,y-114,z-59,19,4,118,'#ffd21b','#c39800','#ffdf49');
}

export function hasDoors(item,view) {
  return item?.type==='cabinet' && !item.custom && !item.mount?.side && (view==='iso'||view==='front');
}

// Detail view without the batteries: one front elevation of the base and one
// plan of the same assembly. The plan's lower edge is the front datum.
export function mountView(item){
  const m=mountFor(item);
  if(!m)return '';
  if(m.side)return sideMountView(m);
  const [w,d]=item.dimensions;
  const k=Math.min(272/w,266/(d+500)), left=226-k*w/2;
  const foot=31+500*k, facade=foot+53+d*k;
  const mm=n=>String(n).replace('.',',')+' мм';
  const label=(x,y,t,anchor='middle',color='#374759')=>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="600" font-size="13" fill="${color}">${t}</text>`;
  const measure=(base,value,to)=>{
    const level=base-value*k, a=left-14;
    return `<path d="M${left} ${base}H${a-4}M${to} ${level}H${a-4}M${a} ${base}V${level}" stroke="#227663" fill="none" stroke-width="1" />
      <path d="M${a} ${base}l-3 -7h6z M${a} ${level}l-3 7h6z" fill="#227663"/>`+
      label(a-7,(level+base)/2+4,mm(value),'end','#106350');
  };
  function draw(top){
    const bottom=top?facade:foot;
    let svg=`<g transform="translate(${left} ${bottom}) scale(${k} ${-k})">`;
    const rect=(x,y,l,h,fill,edge='#303e48')=>{
      svg+=`<rect x="${x}" y="${y}" width="${l}" height="${h}" fill="${fill}" stroke="${edge}" stroke-width="3"/>`;
    };
    const high=top?d:500;
    rect(0,0,w,high,'#f1f4f6');
    for(const a of [0,w-32])rect(a,0,32,high,'#596975');
    if(top){
      for(const b of [0,d-22])rect(0,b,w,22,'#647786');
      if(m.post)rect(w/2-18,0,36,32,'#374653');
    }else{
      rect(0,0,w,120,'#40505d');
      rect(30,438,w-60,22,'#637583');
      if(m.post)rect(w/2-18,item.id==='БК900'?438:120,36,item.id==='БК900'?62:380,'#3b4a57');
    }
    device(m,(x,y,z,l,b,h,front,side,lid)=>rect(x,top?y:z,l,top?b:h,top?lid:front),top);
    svg+='</g>';
    return svg+measure(bottom,top?m.depth:m.axis,left+(top?m.x-220:m.x-110)*k);
  }
  const title='ПВР · '+item.id+' · ось '+mm(m.axis)+' от пола, панель '+mm(m.depth)+' от фасада';
  return `<svg role="img" aria-label="${title}" viewBox="0 0 380 ${facade+35}" xmlns="http://www.w3.org/2000/svg">`+
    label(226,20,'Спереди · нижний отсек')+draw(false)+
    label(226,foot+41,'Сверху · монтажная панель')+draw(true)+
    label(226,facade+21,'Фасад')+'</svg>';
}

export function diagram(system, item, unit, view, level, doorsOpen=true) {
  const box = item.blocks[unit % item.blocks.length];
  const [w,d,h] = item.dimensions;
  const [length,width,bh] = system.battery.size;
  const [bw,bd] = item.rotated ? [width,length] : [length,width];
  const rack = item.type === 'rack', iso = view === 'iso', top = view === 'top';
  const pitch = item.settings.pitch;
  const mount=mountFor(item);
  const preview=rack&&item.rackMount&&(item.rackMount==='vertical'?unit===0:
    unit%item.blocks.length===item.blocks.length-1)?rackPreview(item):null;
  const base=shelfBase(item,system.battery);
  const highest = Math.max(h,base + (box.length-1+(item.offset||0))*pitch + bh);
  const x = iso ? .845 : 1, y = iso ? .535 : 0;
  const slope = iso ? .35 : 0;
  const z = top ? 0 : iso ? .94 : 1;
  const span = w*x + d*y, rise = top ? d : highest*z + (y*w+x*d)*slope;
  // Only the framing of the drawing depends on the doors. The dimensions
  // and all battery coordinates refer to the unchanged cabinet envelope.
  const doors=hasDoors(item,view), open=doors && doorsOpen;
  const showMount=mount && !top && (open||mount.side) && unit%item.blocks.length===0;
  const leaf=w/2-9, angle=open ? 146*Math.PI/180 : 0;
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const plinth=Math.min(120,Math.max(14,base-38));
  const left=open ? (cos*x-sin*y)*leaf : 0;
  const right=open ? Math.max(span,w*x-(cos*x+sin*y)*leaf) :
    preview?.mode==='box'?Math.max(span,(preview.body[0]+preview.body[3])*x+
      (preview.body[1]+preview.body[4])*y):span+(preview?.side?130:0);
  const overhang=open ? Math.max(0,leaf*(sin*x-cos*y)*slope-plinth*z) : 0;
  const scale = Math.min(382/(right-left), (doors?294:top&&rack?292:307)/(rise+overhang));
  const project = (a,b,c) => [(a*x+b*y-(left+right)/2)*scale, ((top ? -b+d/2 : (a*y-b*x)*slope-c*z+(rise-overhang)/2-w*y*slope))*scale];
  let svg = '<defs><linearGradient id="face" x2="0.22" y2="1"><stop stop-color="#ffe453"/><stop offset=".35" stop-color="#ffdc13"/><stop offset="1" stop-color="#f8c000"/></linearGradient><linearGradient id="steel"><stop stop-color="#5a626b"/><stop offset=".45" stop-color="#323941"/><stop offset="1" stop-color="#1b2128"/></linearGradient><filter id="shade" x="-60%" y="-70%" width="220%" height="260%"><feGaussianBlur stdDeviation="7"/></filter></defs>';
  function poly(points, fill, stroke = 'none', extra = '') {
    svg += '<polygon points="'+points.map(p=>project(...p).join(',')).join(' ')+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".32" '+extra+'/>';
  }
  function line(a,b,color,weight=1) {
    const [u,v] = project(...a),[r,s] = project(...b);
    svg += `<line x1="${u}" y1="${v}" x2="${r}" y2="${s}" stroke="${color}" stroke-width="${weight}" stroke-linecap="round"/>`;
  }
  function solid(a,b,c,l,m,n,face='#343b43',side='#171b21',lid='#59626a',edge='#111820') {
    const A=[a,b,c],B=[a+l,b,c],C=[a+l,b+m,c],D=[a,b+m,c];
    const E=[a,b,c+n],F=[a+l,b,c+n],G=[a+l,b+m,c+n],H=[a,b+m,c+n];
    if (!top) poly([A,B,F,E],face,edge);
    if (iso) poly([B,C,G,F],side,edge);
    if (iso||top) poly([E,F,G,H],lid,edge);
  }
  function dimension(a,b,label,off,vertical=false) {
    const [u,v] = project(...a), [r,s] = project(...b);
    let angle = Math.atan2(s-v,r-u)*180/Math.PI;
    const dist = Math.hypot(s-v,r-u);
    svg+=`<g transform="translate(${u} ${v}) rotate(${angle})" fill="#54616c" font-size="12" font-weight="500">
      <path d="M0 ${Math.sign(off)*4}V${off+Math.sign(off)*5} M${dist} ${Math.sign(off)*4}V${off+Math.sign(off)*5} M0 ${off}H${dist} m-3 3l6 -6 M-3 ${off+3}l6 -6" stroke="#89939d" stroke-width=".72" fill="none"/>
      <text x="${dist/2}" text-anchor="middle" y="${off+(off<0?-5:14)}">${label}</text></g>`;
  }
  function door(side){
    // Local u runs from the hinge to the centre seam, v down from the top.
    // Use the same hinge and projection for the leaf, edges and hardware.
    const hinge=side===1 ? 6 : w-6, high=h-54, height=high-plinth-4;
    const point=(u,v,t=0)=>[hinge+side*(u*cos+t*sin),-4-u*sin+t*cos,high-v];
    const surface=open?16:0, edge=open?0:16;
    const [u,v]=project(...point(0,0,surface)),[p,q]=project(...point(1,0,surface));
    svg+='<g data-door="'+(side===1?'left':'right')+'">';
    poly([point(0,0),point(leaf,0),point(leaf,0,16),point(0,0,16)],'#7b858e','#1c252d');
    const end=open||side===1 ? leaf : 0;
    poly([point(end,0,surface),point(end,0,edge),point(end,height,edge),point(end,height,surface)],'#171e26','#0e141b');
    svg+=`<g transform="matrix(${p-u} ${q-v} 0 ${scale*z} ${u} ${v})">
      <rect width="${leaf}" height="${height}" rx="4" fill="url(#doorSkin)" stroke="#12181e" stroke-width="5"/>
      <path d="M5 ${height-5}V5H${leaf-5}" fill="none" stroke="#828c95" stroke-width="3"/>`;
    if(open){
      svg+=`<rect x="22" y="22" width="${leaf-44}" height="${height-44}" rx="4" fill="#303941" stroke="#131a21" stroke-width="5"/>
        <path d="M24 ${height-25}H${leaf-24}V24" fill="none" stroke="#606c77" stroke-width="4"/>`;
    }
    for(const f of [.09,.5,.91]){
      svg+=`<rect x="-7" y="${height*f-35}" width="19" height="70" rx="6" fill="url(#steel)" stroke="#151b20" stroke-width="3"/>`;
    }
    if(side===-1 && open){
      svg+=`<g transform="translate(${leaf-49} ${height*.5})">
        <rect x="-18" y="-38" width="36" height="76" rx="4" fill="#141b24" stroke="#66717b" stroke-width="3"/>
        <rect y="-10" width="52" height="20" rx="4" fill="#a5b0b7"/>
        <circle r="9" fill="#5c6b77" stroke="#cbd3d9" stroke-width="3"/></g>`;
    }else if(side===-1){
      svg+=`<g transform="translate(${leaf-49} ${height*.5})">
        <rect x="-19" y="-83" width="38" height="166" rx="11" fill="#161c22" stroke="#707d87" stroke-width="4"/>
        <rect x="-10" y="-70" width="20" height="99" rx="8" fill="#45515a" stroke="#0f1418" stroke-width="3"/>
        <circle cy="55" r="10" fill="#c6cfd5"/><path d="M0 49v12" stroke="#232b31" stroke-width="4"/></g>`;
    }
    svg+='</g></g>';
  }
  function cell(a,b,c,{num,pins}) {
    const cap = Math.min(24,bh*.13), t = c+bh;
    solid(a,b,c,bw,bd,bh-cap,'url(#face)','#d89d02','#ffde2a','#906711');
    solid(a-1,b-1,t-cap,bw+2,bd+2,cap,'#25282a','#121416','#393f44');
    if (!top) {
      line([a+3,b,c+5],[a+bw-3,b,c+5],'#aa7910',.6);
      line([a+5,b,c+bh-cap-10],[a+bw-5,b,c+bh-cap-10],'#ffed80',.55);
      const [u,v] = project(a+bw*.5,b,c+bh*.47);
      const font = Math.min(bw*.124,bh*.23)*scale;
      if (font>2) {
        svg+=`<g transform="translate(${u} ${v}) skewY(${Math.atan(y*slope/x)*180/Math.PI})" fill="#282921" text-anchor="middle"><text font-family="Arial,sans-serif" font-weight="700" font-size="${font}">${system.battery.custom?'АКБ':'YELLOW'}</text><path d="M${-font*2} ${font*.55}h${font*4}m${-font*4} ${font*.4}h${font*2.7}" stroke="#514016" stroke-width="${font*.17}"/></g>`;
      }
    }
    if(top){
      solid(a+3,b+3,t,bw-6,bd-6,4,'','','#ffdb23','#bc9a00');
      const [u,v]=project(a+bw/2,b+bd*.5,t);
      svg+='<text x="'+u+'" y="'+v+'" font-size="'+Math.min(14,bw*.30*scale,bd*.32*scale)+'" text-anchor="middle" dominant-baseline="central" font-weight="600">'+num+'</text>';
    }
    const pin=Math.min(bw*.12,bd*.12,20);
    for(const [idx,[u,v]] of (pins||[]).entries()){
      const pos=a+u-pin/2, py=b+v-pin/2;
      solid(pos,py,t,pin,pin,9,idx?'#bc2619':'#080a0b','#232428',idx?'#ff4924':'#181b1e');
      solid(pos+pin*.27,py+pin*.27,t+9,pin*.46,pin*.46,4,'#aaa','#888','#ededed');
    }
  }
  const post=Math.min(41,w/24), beam=19;
  function steel(part){
    svg+='<g data-rack="'+part+'" data-frames="'+(item.geometry?.axes.length||0)+'">';
    rackStructure(item,part,solid,(a,b)=>{
      line(a,b,'#394d59',Math.max(1.6,scale*32));
      line(a,b,'#92a2ac',Math.max(.7,scale*20));
    });
    svg+='</g>';
  }
  if(!top){
    poly([[-15,-15,0],[w+15,-15,0],[w+15,d+15,0],[-15,d+15,0]],'#39414b','none','filter="url(#shade)" opacity=".23"');
    if(rack){
      steel('rear');
    }else{
      solid(0,d-15,0,w,15,h);
      solid(0,0,0,post,d,h);
      solid(0,0,0,w,d,doors?plinth:Math.max(12,base-38));
    }
  } else if(!rack){
    solid(0,0,0,w,d,10,'','','#b8bfc5');
  }
  function drawMount(){
    svg+=`<g data-mount="internal" data-axis="${mount.axis}" data-depth="${mount.depth??mount.y}" data-side="${!!mount.side}"><title>ПВР · ${item.id} · ${mount.location}</title>`;
    device(mount,solid,false);
    svg+='</g>';
  }
  let pending=showMount&&!mount.side;
  for(let i=0;i<item.levels;i++){
    if(top && i!==level+(item.offset||0)) continue;
    const elevation=base+i*pitch;
    if(pending && elevation>=bayLimit){
      drawMount();
      pending=false;
    }
    if(pending)svg+='<g data-cutaway="true" opacity=".32">';
    if(rack)steel(i);
    else if(!top)solid(0,0,elevation-beam,w,d,beam);
    if(doors&&!open)continue;
    const layer=item.layers[unit%item.blocks.length][i-(item.offset||0)]||[];
    const cells=[...layer].sort((a,b)=>b.row-a.row||a.col-b.col);
    for(const battery of cells)cell(battery.box.x,battery.box.y,elevation,battery);
    if(pending)svg+='</g>';
  }
  if(pending||showMount&&mount.side)drawMount();
  if(!top){
    if(rack){
      steel('front');
    }else{
      if(open && mount?.post){
        const bottom=item.id==='БК900'?438:plinth;
        svg+='<g data-upright="centre">';
        solid(w/2-18,0,bottom,36,30,h-bottom-50,'url(#steel)');
        svg+='</g>';
      }
      solid(w-post,0,0,post,d,h,'#343a41','#252a31');
      solid(0,0,h-50,w,d,50);
      if(iso && doors && item.id==='БК800'){
        for(const a of [.13,.42,.71])for(const b of [.18,.62])for(let j=0;j<10;j++)
          line([w*a,d*b+j*21,h],[w*(a+.16),d*b+j*21,h],'#303840',Math.max(.45,scale*7));
      }
      for(let j=0;j<10;j++)line([w,d*.17,85+14*j],[w,d*.83,85+14*j],'#121518',1.2);
      for(let j=0;j<8;j++)line([w,d*.17,h-85-14*j],[w,d*.83,h-85-14*j],'#121518',1.2);
      solid(w*.08,-2,h-37,w*.24,3,25,'#ffdb00');
      if(doors){
        svg+='<defs><linearGradient id="doorSkin" x2=".7" y2="1"><stop stop-color="#535e68"/><stop offset="1" stop-color="#292f36"/></linearGradient></defs>';
        door(1);door(-1);
      }
    }
  }
  if(top&&rack)steel('plan');
  if(preview){
    svg+='<g data-rack-mount="'+preview.mode+'"><title>'+preview.label+' · условно</title>';
    drawRackProtection(preview,solid);
    svg+='</g>';
  }
  if(showMount&&mount.side){
    const [u,v]=project(mount.x+26,mount.y,mount.axis);
    svg+='<path d="M'+u+' '+v+'l32 -26h56" fill="none" stroke="#fff" stroke-width="2.7"/>'+
      '<path d="M'+u+' '+v+'l32 -26h56" fill="none" stroke="#265566" stroke-width="1"/>'+
      '<rect x="'+(u+30)+'" y="'+(v-42)+'" width="70" height="17" rx="4" fill="#204853"/>'+
      '<text x="'+(u+65)+'" y="'+(v-30)+'" fill="white" text-anchor="middle" font-size="10">ПВР 160 А</text>';
  }
  dimension([0,0,0],[w,0,0],w+' мм',15+overhang*scale);
  if(open && iso)dimension([0,0,h],[0,d,h],d+' мм',-17);
  else if(iso||top)dimension([w,0,0],[w,d,0],d+' мм',15);
  if(top&&item.geometry){
    const g=item.geometry;
    for(const a of g.centers)dimension([a-g.clear/2,d,0],[a+g.clear/2,d,0],g.clear+' мм',-13);
  }
  if(open)dimension([w,d,0],[w,d,h],h+' мм',19+(right-span)*scale);
  else if(!top)dimension([0,0,h],[0,0,0],String(h).replace('.',',')+' мм',19);
  const state=doors?(open?', двери открыты':', двери закрыты'):'';
  const deviceLabel=showMount?', ПВР внутри, '+mount.location:preview?', ПВР · '+preview.label+' (условно)':'';
  const frame=doors?Math.ceil((right-left)*scale/2)+45:243;
  return `<svg role="img" aria-label="Схема размещения, ${box.reduce((a,b)=>a+b,0)} АКБ в корпусе${state}${deviceLabel}" viewBox="-${frame} -180 ${frame*2} 371" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`;
}

/** Functional diagram only. The device face is symbolic and doesn't imply a pole count. */
export function protectionView(series,tap,rack,mode='box',ups=null){
  const grey='#243340',red='#bc3224',blue='#116891';
  const text=(x,y,s,color=grey,n=12,weight=600,anchor='middle')=>
    '<text x="'+x+'" y="'+y+'" font-size="'+n+'" text-anchor="'+anchor+'" font-weight="'+weight+'" fill="'+color+'">'+s+'</text>';
  const rect=(x,y,w,h,fill,stroke='none',r=3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
  const wire=(path,color=grey,stroke=2)=>'<path d="'+path+'" stroke="'+color+'" stroke-width="'+stroke+'" fill="none" stroke-linecap="round"/>';
  const terminals=[[28,red,'+'],...(tap?[[156,blue,'N']]:[]),[284,grey,'−']];
  const extra=ups?.shared?48:0;
  let svg='<svg role="img" aria-label="АКБ, '+(tap?'средняя точка, ':'')+(rack?rackMounts[mode].label+', ':'')+'размыкатель и ИБП" viewBox="0 0 312 '+(278+extra)+'">';
  svg+=wire('M28 26H284');
  const bank=(x,w,t)=>rect(x,8,w,36,'#ffe57b','#c9a430',5)+text(x+w/2,30,t);
  svg+=tap?bank(38,106,'АКБ 1–'+tap)+bank(168,106,'АКБ '+(tap+1)+'–'+series):bank(57,198,series===1?'АКБ 1':'АКБ 1–'+series);
  for(const [x,color,name] of terminals){
    svg+=wire('M'+x+' 26V78 M'+x+' 207V240',color)+
      '<circle cx="'+x+'" cy="26" r="4" fill="'+color+'"/>'+
      text(x+12,62,name,color,13);
  }
  // An enclosure for rack systems and a dashed functional boundary for other systems.
  if(rack&&mode!=='box'){
    svg+=rect(6,74,300,134,'#e1e9ee','#8599a7',3);
    for(const x of [13,291])svg+=rect(x,74,8,134,'#728592');
  }else if(rack){
    svg+=rect(6,76,300,134,'#9aa7b0','#77818c',6)+rect(6,73,300,133,'#e1e7eb','#8795a1',6)+
      rect(14,81,284,117,'#f8fafb','#b6c1ca',4);
    for(const x of [10,302])for(const y of [78,201])svg+='<circle cx="'+x+'" cy="'+y+'" r="1.7" fill="#758390"/>';
  }else svg+='<rect x="7" y="74" width="298" height="133" rx="8" fill="#f3f6f7" stroke="#8b9ba8" stroke-dasharray="5 4"/>';
  svg+=text(156,99,rack?rackMounts[mode].label:'Узел защиты · внутри шкафа АКБ',grey,13)+
    rect(43,107,226,71,'#ffffff','#b0bec7',5);
  // Device legend only. The project determines DC pole assignments.
  for(const x of [88,156,224]){
    svg+=wire('M'+x+' 113v8m0 16v9m0 16v10',grey,2)+
      '<circle cx="'+x+'" cy="121" r="2.6" fill="white" stroke="'+grey+'" stroke-width="1.7"/>'+
      wire('M'+x+' 137l-12 -16',grey,2.4)+
      '<circle cx="'+x+'" cy="137" r="2.3" fill="'+grey+'"/>'+
      rect(x-5,146,10,16,'#fff6ca',grey,1)+wire('M'+x+' 146v16',grey,1.3);
  }
  svg+='<path d="M82 129H218" stroke="#718496" stroke-width="1.5" stroke-dasharray="4 3"/>'+
    text(156,192,'ПВР · 3P   /   Плавкие вставки',grey,12);
  if(!rack){
    svg+=rect(7,206,298,9,'#b8c6cf','#91a3b0',1)+
      rect(53,203,86,16,'#e1e9ed','#9eb1bf',4)+text(96,214,'Ввод · цоколь',grey,10);
    for(const [x,color] of terminals){
      svg+=rect(x-5,204,10,13,'#586777','#314351',2)+wire('M'+x+' 200V222',color);
    }
  }
  if(extra){
    svg+=rect(7,231,298,27,'#fff6ca','#c7aa42',4)+text(156,249,'Общая шина и ПВР · по проекту');
    for(const [x,color] of terminals)svg+=wire('M'+x+' 258V288',color);
  }
  for(const [i,[x,color,name]] of terminals.entries()){
    const cut=ups?.cuts[i];
    if(cut){
      const label=name+'  '+String(cut.value/1000).replace('.',',')+' м';
      svg+=text(x+(name==='−'?-8:8),231+extra,label,color,11,600,name==='−'?'end':'start');
    }else svg+=text(x+12,231,name,color,13);
  }
  svg+=rect(7,240+extra,298,33,grey,'none',6)+text(156,261,'ИБП · DC', 'white',14);
  return svg+'</svg>';
}

// A16 has a removable side cover. Show the elevation from the left and a
// separate top view. The annotated envelope here is from the assembly drawing.
function sideMountView(m){
  const [w,d,h]=m.drawing;
  const k=.195, left=118, top=30, ground=top+h*k, plan=326;
  const box=(x,y,l,b,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+l+'" height="'+b+'" fill="'+fill+'" stroke="#57697b" stroke-width=".75"/>';
  const label=(x,y,t,align='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" fill="#294051" font-weight="600" font-size="13">'+t+'</text>';
  const axis=ground-m.axis*k;
  let svg=label(180,17,'А16 · вид слева без стенки')+box(left,top,d*k,h*k,'#ebf0f3');
  for(const a of [0,d-23])svg+=box(left+a*k,top,23*k,h*k,'#627587');
  for(let i=0;i<4;i++)svg+=box(left+4,ground-(m.base+i*m.pitch)*k,d*k-8,3,'#9bacb9');
  svg+=box(left,axis-53*k,d*k,106*k,'#97a9ba')+box(left+(m.y-45)*k,axis-78.5*k,90*k,157*k,'#203142')+
    box(left+(m.y-38)*k,axis-2,76*k,4,'#ffda00')+
    '<path d="M188 '+axis+'h56 M118 '+axis+'H85V'+ground+'h33" stroke="#245f65" fill="none"/>'+
    label(249,axis-2,'Поз. 11','start')+label(249,axis+14,'RBK_000','start')+
    label(79,axis+5,'≈ '+m.axis,'end')+label(79,axis+21,'мм от пола','end')+
    label(180,plan-12,'Вид сверху · передняя сторона внизу');
  const x=180-k*w/2;
  svg+=box(x,plan,w*k,d*k,'#ebf0f3')+box(x,plan,4,d*k,'#768b9b')+
    box(x,plan+(m.y-45)*k,40*k,90*k,'#203142')+
    '<path d="M'+x+' '+(plan+m.y*k)+'h-23" stroke="#245f65"/>'+
    label(x-26,plan+m.y*k+4,'ПВР','end')+label(180,plan+d*k+24,'По КД · '+m.drawing.join(' × ')+' мм');
  return '<svg role="img" aria-label="А16, боковое крепление ПВР 160 А" viewBox="0 -14 360 504" xmlns="http://www.w3.org/2000/svg">'+svg+'</svg>';
}
