// Oblique schematic. Only the battery count, envelope and grid come from sizing.
// The steelwork, terminal details and perspective are illustrative.
export function diagram(system, item, unit, view, level) {
  const box = item.blocks[unit % item.blocks.length];
  const [w,d,h] = item.dimensions;
  const [length,width,bh] = system.battery.size;
  const [bw,bd] = item.rotated ? [width,length] : [length,width];
  const rack = item.type === 'rack', iso = view === 'iso', top = view === 'top';
  const gap = system.inputs.gap;
  const pitch = rack ? 442 : item.shelf[2];
  const base = rack ? h - (item.levels-1)*pitch - 8 : (h-item.levels*pitch)*.52;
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
  function cell(a,b,c,num) {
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
    const pin = Math.min(bw*.14, bd*.18, 30);
    for(const f of [.12,.88]){
      const pos = a+bw*f-pin/2;
      solid(pos,b+bd*.16,t,pin,pin,9,f<.5?'#bc2619':'#080a0b','#232428',f<.5?'#ff4924':'#0b0c0d');
      solid(pos+pin*.27,b+bd*.16+pin*.27,t+9,pin*.46,pin*.46,4,'#aaa','#888','#ededed');
    }
    if(top){
      solid(a+3,b+bd*.42,t,bw-6,bd*.55,4,'','','#ffdb23','#bc9a00');
      const [u,v]=project(a+bw/2,b+bd*.68,t);
      svg+=`<text x="${u}" y="${v}" font-size="${Math.min(14,bw*.45*scale,bd*.38*scale)}" text-anchor="middle" dominant-baseline="central" font-weight="600">${num}</text>`;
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
      solid(0,0,0,w,d,Math.max(12,base-38));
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
    for(const {row,col,num} of cells){
      const b=(d-item.rows*(bd+gap)+gap)/2+row*(bd+gap);
      const a=(w-item.cols*(bw+gap)+gap)/2+col*(bw+gap);
      cell(a,b,elevation,num);
    }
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
