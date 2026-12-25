// Oblique schematic. Only the battery count, envelope and grid come from sizing.
// The steelwork, terminal details and perspective are illustrative.
export function diagram(system, item, unit, view, level) {
  const box = item.blocks[unit % item.blocks.length];
  const [w,d,h] = item.dimensions;
  const [length,width,bh] = system.battery.size;
  const [bw,bd] = item.rotated ? [width,length] : [length,width];
  const rack = item.type === 'rack', iso = view === 'iso', top = view === 'top';
  const gap = system.inputs.gap;
  const pitch = item.settings.pitch;
  const remaining = h - (item.levels-1)*pitch;
  const base = rack ? Math.max(0,remaining-8) : Math.max(0,(remaining-item.shelf[2])*.52);
  const highest = Math.max(h,base + (box.length-1)*pitch + bh);
  const x = iso ? .845 : 1, y = iso ? .535 : 0;
  const slope = iso ? .35 : 0;
  const z = top ? 0 : iso ? .94 : 1;
  const span = w*x + d*y, rise = top ? d : highest*z + (y*w+x*d)*slope;
  const scale = Math.min(382/span, 307/rise);
  const project = (a,b,c) => [(a*x+b*y-span/2)*scale, ((top ? -b+d/2 : (a*y-b*x)*slope-c*z+rise/2-w*y*slope))*scale];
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
      <path d="M0 4V${off+5} M${dist} 4V${off+5} M0 ${off}H${dist} m-3 3l6 -6 M-3 ${off+3}l6 -6" stroke="#89939d" stroke-width=".72" fill="none"/>
      <text x="${dist/2}" text-anchor="middle" y="${off+14}">${label}</text></g>`;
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
        svg+=`<g transform="translate(${u} ${v}) skewY(${Math.atan(y*slope/x)*180/Math.PI})" fill="#282921" text-anchor="middle"><text font-family="Arial,sans-serif" font-weight="700" font-size="${font}">YELLOW</text><path d="M${-font*2} ${font*.55}h${font*4}m${-font*4} ${font*.4}h${font*2.7}" stroke="#514016" stroke-width="${font*.17}"/></g>`;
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
      if(item.bk800){
        // Illustrative lower compartment for the four-shelf 40-battery arrangement.
        solid(0,0,0,w,d,38);
        solid(0,0,38,w,20,base-90,'#e6ebef','#8999a4','#f4f6f7');
        const dz=(base-100)/180;
        solid(w*.4,-16,48,w*.2,36,170*dz,'#647786','#334354');
        for(const x of [.43,.48,.53])solid(w*x,-19,62,w*.04,8,130*dz,'#e3eaef');
        solid(w*.405,-24,68,w*.19,12,23*dz,'#ffd422');
      }else solid(0,0,0,w,d,Math.max(12,base-38));
    }
  } else {
    solid(0,0,0,w,d,10,'','','#b8bfc5');
  }
  for(let i=0;i<item.levels;i++){
    if(top && i!==level) continue;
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
    const layer=item.layers[unit%item.blocks.length][i]||[];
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
      for(let j=0;j<10;j++)line([w,d*.17,85+14*j],[w,d*.83,85+14*j],'#121518',1.2);
      for(let j=0;j<8;j++)line([w,d*.17,h-85-14*j],[w,d*.83,h-85-14*j],'#121518',1.2);
      solid(w*.08,-2,h-37,w*.24,3,25,'#ffdb00');
    }
  }
  dimension([0,0,0],[w,0,0],w+' мм',15);
  if(iso||top)dimension([w,0,0],[w,d,0],d+' мм',15);
  if(!top) dimension([0,0,h],[0,0,0],h+' мм',19);
  return `<svg role="img" aria-label="Схема размещения, ${box.reduce((a,b)=>a+b,0)} АКБ в корпусе" viewBox="-243 -180 486 371" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`;
}

/** Functional diagram only. The device face is symbolic and doesn't imply a pole count. */
export function protectionView(series,tap,rack,bk800=false){
  const grey='#243340',red='#bc3224',blue='#116891';
  const text=(x,y,s,color=grey,n=12,weight=600,anchor='middle')=>
    '<text x="'+x+'" y="'+y+'" font-size="'+n+'" text-anchor="'+anchor+'" font-weight="'+weight+'" fill="'+color+'">'+s+'</text>';
  const rect=(x,y,w,h,fill,stroke='none',r=3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
  const wire=(path,color=grey,stroke=2)=>'<path d="'+path+'" stroke="'+color+'" stroke-width="'+stroke+'" fill="none" stroke-linecap="round"/>';
  const terminals=[[28,grey,'−'],...(tap?[[156,blue,'СТ']]:[]),[284,red,'+']];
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
  svg+=text(156,99,rack?'Отдельный шкаф предохранителей':bk800?'БК800 · под первой полкой':'Узел защиты · внутри шкафа АКБ',grey,13)+
    rect(24,118,264,10,'#c7cfd5')+rect(24,164,264,10,'#c7cfd5')+
    rect(44,106,72,70,'#778694','#31424e',4)+rect(46,106,68,67,'#e8edef','#9caab5',3)+
    [57,80,103].map(x=>
      rect(x-8,108,16,63,'#a4b0ba','#788899',2)+
      [113,166].map(y=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#f3f5f6" stroke="#667786"/>'+wire('M'+(x-2)+' '+y+'h4',grey,1)).join('')+
      rect(x-7,121,14,34,'#3f505e','#253744',2)+rect(x-4,125,8,24,'#c7d7e1','none',1)
    ).join('')+rect(44,117,72,7,'#435360')+rect(45,151,70,10,'#263543')+rect(48,151,64,5,'#ffcf20')+
    rect(188,109,87,64,'#58636e')+rect(190,110,83,60,'#dfe5e8','#8596a2')+
    rect(222,112,19,55,'#8e9ba2')+rect(210,119,43,43,'#d0d5d9','#909aa4')+
    rect(212,124,39,33,'#fff','#97a4ad')+rect(221,130,21,5,'#ffda00')+
    wire('M221 141h19 M221 145h14','#98a6ad',1.5)+
    text(80,191,'ПВР · 3P',grey,12)+text(232,191,'Плавкая вставка',grey,12);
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
