// Oblique schematic. Only the battery count, envelope and grid come from sizing.
// The steelwork, terminal details and perspective are illustrative.
export function hasDoors(item,view) {
  return item?.type==='cabinet' && !item.custom && (view==='iso'||view==='front');
}

export function hasReferenceBay(item) {
  return item?.reference?.pattern==='bk800_tree' && !item.custom && item.id==='БК800' &&
    item.levels===4 && item.settings.pitch===item.shelf[2];
}

export function diagram(system, item, unit, view, level, doorsOpen=true) {
  const box = item.blocks[unit % item.blocks.length];
  const [w,d,h] = item.dimensions;
  const [length,width,bh] = system.battery.size;
  const [bw,bd] = item.rotated ? [width,length] : [length,width];
  const rack = item.type === 'rack', iso = view === 'iso', top = view === 'top';
  const gap = system.inputs.gap;
  const pitch = item.settings.pitch;
  const remaining = h - (item.levels-1)*pitch;
  // The reference front and left elevations show the plate recessed below
  // shelf 1. Proportions are illustrative, never used for wiring or sizing.
  const bay = hasReferenceBay(item);
  const base = rack ? Math.max(0,remaining-8) : bay ? h*.23 : Math.max(0,(remaining-item.shelf[2])*.52);
  const highest = Math.max(h,base + (box.length-1)*pitch + bh);
  const x = iso ? .845 : 1, y = iso ? .535 : 0;
  const slope = iso ? .35 : 0;
  const z = top ? 0 : iso ? .94 : 1;
  const span = w*x + d*y, rise = top ? d : highest*z + (y*w+x*d)*slope;
  // Only the framing of the drawing depends on the doors. The dimensions
  // and all battery coordinates refer to the unchanged cabinet envelope.
  const doors=hasDoors(item,view), open=doors && doorsOpen;
  const leaf=w/2-9, angle=open ? 146*Math.PI/180 : 0;
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const plinth=Math.min(120,Math.max(14,base-38));
  const left=open ? (cos*x-sin*y)*leaf : 0;
  const right=open ? Math.max(span,w*x-(cos*x+sin*y)*leaf) : span;
  const overhang=open ? Math.max(0,leaf*(sin*x-cos*y)*slope-plinth*z) : 0;
  const scale = Math.min(382/(right-left), (doors?294:307)/(rise+overhang));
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
  const post=Math.min(41, w/24), beam=rack?38:19;
  const support=(a,b)=>{
    solid(a-6,b-6,0,post+12,post+12,15);
    solid(a,b,15,post,post,h-15,'url(#steel)');
    if(!top) for(let j=42;j<h-10;j+=55){
      const [cx,cy]=project(a+post/2,b,j);
      svg+=`<circle cx="${cx}" cy="${cy}" r="${Math.min(1.2,scale*5)}" fill="#10151b"/>`;
    }
  };
  if(!top){
    poly([[-15,-15,0],[w+15,-15,0],[w+15,d+15,0],[-15,d+15,0]],'#39414b','none','filter="url(#shade)" opacity=".23"');
    if(rack){
      for(const [a,b] of [[post,w-post],[w-post,post]]) line([a,d-post,base],[b,d-post,h-20],'#3b434e',Math.max(1.2,scale*15));
      support(0,d-post);support(w-post,d-post);
    }else{
      solid(0,d-15,0,w,15,h);
      solid(0,0,0,post,d,h);
      solid(0,0,0,w,d,doors?plinth:Math.max(12,base-38));
      if(bay && open){
        svg+='<g data-mount="internal"><title>БК800 · ПВР на внутренней панели. Положение условное</title>';
        const panel=d*.29, front=panel-d*.09, bottom=plinth+35;
        solid(w*.23,panel,bottom,w*.54,9,base-bottom-32,'#929da6','#55616b','#b6c1ca');
        for(const a of [.28,.33,.67,.72])for(let i=0;i<7;i++)
          line([w*a,panel,bottom+34+31*i],[w*(a+.019),panel,bottom+34+31*i],'#475663',.8);
        solid(w*.43,front,bottom+38,w*.14,panel-front,184,'#444f5a','#242f3a','#818f99');
        for(const a of [.444,.484,.524])solid(w*a,front-6,bottom+80,w*.031,6,118,'#d7e0e5');
        solid(w*.44,front-13,bottom+54,w*.12,13,19,'#ffda00');
        svg+='</g>';
      }
    }
  } else {
    solid(0,0,0,w,d,10,'','','#b8bfc5');
  }
  for(let i=0;i<item.levels;i++){
    if(top && i!==level+(item.offset||0)) continue;
    const elevation=base+i*pitch;
    if(!top){
      if(rack){
        for(let j=0;j<item.rows;j++){
          const mid=d/2+(j-(item.rows-1)/2)*(bd+gap);
          for(const direction of [-1,1])solid(0,mid+direction*bd*.36-17,elevation-beam,w,34,beam);
        }
        solid(0,0,elevation-beam-13,w,post,beam);
        solid(w-post,0,elevation-beam-13,post,d,beam);
      }else solid(0,0,elevation-beam,w,d,beam);
    }
    if(doors&&!open)continue;
    const layer=item.layers[unit%item.blocks.length][i-(item.offset||0)]||[];
    const cells=[...layer].sort((a,b)=>b.row-a.row||a.col-b.col);
    for(const battery of cells)cell(battery.box.x,battery.box.y,elevation,battery);
  }
  if(!top){
    if(rack){
      support(0,0);support(w-post,0);
      if(w>1600) support(w/2-post/2,0);
    }else{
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
  dimension([0,0,0],[w,0,0],w+' мм',15+overhang*scale);
  if(open && iso)dimension([0,0,h],[0,d,h],d+' мм',-17);
  else if(iso||top)dimension([w,0,0],[w,d,0],d+' мм',15);
  if(open)dimension([w,d,0],[w,d,h],h+' мм',19+(right-span)*scale);
  else if(!top)dimension([0,0,h],[0,0,0],h+' мм',19);
  const state=doors?(open?', двери открыты':', двери закрыты'):'';
  const device=bay&&open?', ПВР внутри показан условно':'';
  const frame=doors?Math.ceil((right-left)*scale/2)+45:243;
  return `<svg role="img" aria-label="Схема размещения, ${box.reduce((a,b)=>a+b,0)} АКБ в корпусе${state}${device}" viewBox="-${frame} -180 ${frame*2} 371" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`;
}

/** Functional diagram only. The device face is symbolic and doesn't imply a pole count. */
export function protectionView(series,tap,rack){
  const grey='#243340',red='#bc3224',blue='#116891';
  const text=(x,y,s,color=grey,n=12,weight=600,anchor='middle')=>
    '<text x="'+x+'" y="'+y+'" font-size="'+n+'" text-anchor="'+anchor+'" font-weight="'+weight+'" fill="'+color+'">'+s+'</text>';
  const rect=(x,y,w,h,fill,stroke='none',r=3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
  const wire=(path,color=grey,stroke=2)=>'<path d="'+path+'" stroke="'+color+'" stroke-width="'+stroke+'" fill="none" stroke-linecap="round"/>';
  const terminals=[[28,red,'+'],...(tap?[[156,blue,'N']]:[]),[284,grey,'−']];
  let svg='<svg role="img" aria-label="АКБ, '+(tap?'средняя точка, ':'')+(rack?'отдельный шкаф защиты, ':'')+'размыкатель и ИБП" viewBox="0 0 312 278">';
  svg+=wire('M28 26H284');
  const bank=(x,w,t)=>rect(x,8,w,36,'#ffe57b','#c9a430',5)+text(x+w/2,30,t);
  svg+=tap?bank(38,106,'АКБ 1–'+tap)+bank(168,106,'АКБ '+(tap+1)+'–'+series):bank(57,198,series===1?'АКБ 1':'АКБ 1–'+series);
  for(const [x,color,name] of terminals){
    svg+=wire('M'+x+' 26V78 M'+x+' 207V240',color)+
      '<circle cx="'+x+'" cy="26" r="4" fill="'+color+'"/>'+
      text(x+12,62,name,color,13);
  }
  // An enclosure for rack systems and a dashed functional boundary for other systems.
  if(rack){
    svg+=rect(6,76,300,134,'#9aa7b0','#77818c',6)+rect(6,73,300,133,'#e1e7eb','#8795a1',6)+
      rect(14,81,284,117,'#f8fafb','#b6c1ca',4);
    for(const x of [10,302])for(const y of [78,201])svg+='<circle cx="'+x+'" cy="'+y+'" r="1.7" fill="#758390"/>';
  }else svg+='<rect x="7" y="74" width="298" height="133" rx="8" fill="#f3f6f7" stroke="#8b9ba8" stroke-dasharray="5 4"/>';
  svg+=text(156,99,rack?'Отдельный шкаф предохранителей':'Узел защиты · внутри шкафа АКБ',grey,13)+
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
  for(const [x,color,name] of terminals)svg+=text(x+12,231,name,color,13);
  svg+=rect(7,240,298,33,grey,'none',6)+text(156,261,'ИБП · DC', 'white',14);
  return svg+'</svg>';
}
