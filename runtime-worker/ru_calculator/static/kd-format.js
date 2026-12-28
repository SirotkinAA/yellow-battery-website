// Client-side writers share one geometry. The AC1015 templates and the font
// are generated offline, loaded only when the engineer requests documents.
import packed from './kd-assets.js';

const unpack=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
let assets;
export async function resources(){
  if(assets)return assets;
  if(!globalThis.DecompressionStream)throw Error('Для формирования КД обновите браузер.');
  const stream=new Blob([unpack(packed)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data=await new Response(stream).json();
  data.font=unpack(data.font);
  assets=data;
  return data;
}

const codepage=new Map();
const decoder=new TextDecoder('windows-1251');
for(let i=0;i<256;i++)codepage.set(decoder.decode(Uint8Array.of(i)),i);
function ansi(text){
  return Uint8Array.from(text,c=>{
    if(!codepage.has(c))throw Error('Символ «'+c+'» не поддерживается в DWG. Проверьте названия оборудования.');
    return codepage.get(c);
  });
}
function clean(s){
  return s.replace(/[−–—]/g,'-').replace(/×/g,'x').replace(/²/g,'2').replace(/→/g,'>')
    .replace(/[\u0000-\u001f\u007f\u00a0\u202f]/g,' ').replace(/Ø/g,'D').replace(/≈/g,'~');
}
export function prepare(p,data){
  const entities=p.entities.map(e=>{
    if(e[0]!=='T')return e;
    let [,x,y,value,h,width,tone,align,angle=0,mid=false]=e;
    value=clean(value);
    if(value.length>data.capacity)throw Error('Надпись длиннее поля формы КД.');
    let em=0;
    for(const c of value){
      if(!data.glyphs[c])throw Error('Не поддерживается символ «'+c+'». Проверьте название модели.');
      em+=data.glyphs[c][1]/1000;
    }
    h=Math.min(h,width/Math.max(1,em*1.41));
    const along=em*h*1.35*(align==='center'?.5:align==='right'?1:0);
    const across=mid?h/2:0,rad=angle*Math.PI/180;
    x+=across*Math.sin(rad)-along*Math.cos(rad);
    y-=across*Math.cos(rad)+along*Math.sin(rad);
    return ['T',x,y,value,h,tone,angle];
  });
  for(const e of entities)for(const x of e)if(typeof x==='number'&&!Number.isFinite(x))throw Error('Не задан размер на листе '+p.name);
  return {name:p.name,width:p.width||420,entities};
}

// Each field is a full 64-bit little-endian value or a fixed-capacity CP1251
// string inside a DWG bit stream. Preserve adjacent bits and record boundaries.
function put(buf,pos,bytes){
  const shift=pos%8;
  let i=Math.floor(pos/8);
  if(!shift){buf.set(bytes,i);return}
  const mask=255>>shift;
  for(const b of bytes){
    buf[i]=(buf[i]&~mask)|(b>>shift);
    i++;
    buf[i]=(buf[i]&mask)|(b<<(8-shift));
  }
}
function crc16(bytes,start,end){
  let c=0xc0c1;
  for(let i=start;i<end;i++){
    c^=bytes[i];
    for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xa001:c>>>1;
  }
  return c;
}
export function dwg(page,data){
  const sets=['L','C','T'].map(t=>page.entities.filter(e=>e[0]===t));
  const form=data.forms[[...sets.map(a=>a.length),page.width].join(',')];
  if(!form)throw Error('Нет подходящей формы DWG для листа '+page.name);
  const bytes=unpack(form[0]),out=new DataView(bytes.buffer);
  const raw=new Uint8Array(8),v=new DataView(raw.buffer);
  for(const [index,e] of sets.flat().entries()){
    const [start,end,...offsets]=form[1][index];
    const fields=e[0]==='T'?[e[1],e[2],e[4],e[3].padEnd(data.capacity),e[6]*Math.PI/180]:e.slice(1,1+offsets.length);
    for(const [j,value] of fields.entries()){
      if(typeof value==='number')v.setFloat64(0,value,true);
      put(bytes,start*8+offsets[j],typeof value==='number'?raw:ansi(value));
    }
    out.setUint16(end,crc16(bytes,start,end),true);
  }
  return bytes;
}

const num=n=>String(Math.round(n*1e5)/1e5);
export function dxf(page,data){
  const [head,tail,owner]=data.dxf[page.width];
  const lines=[head];
  let handle=0x1000;
  for(const [t,x,y,a,b,w,tone] of page.entities){
    if(t==='T'&&!a)continue;
    const type={L:'LINE',C:'CIRCLE',T:'TEXT'}[t];
    const layer=t==='T'?'TEXT':tone==='wire'?'LINKS':(t==='C'?b:w)>.35?'BORDER':'DIMENSIONS';
    lines.push('  0',type,'  5',(handle++).toString(16).toUpperCase(),'330',owner,'100','AcDbEntity','  8',layer,
      '100',{L:'AcDbLine',C:'AcDbCircle',T:'AcDbText'}[t],' 10',num(x),' 20',num(y),' 30','0.0');
    if(t==='L')lines.push(' 11',num(a),' 21',num(b),' 31','0.0');
    if(t==='C')lines.push(' 40',num(a));
    if(t==='T')lines.push(' 40',num(b),'  1',a,' 50',num(tone),'  7','Standard','100','AcDbText');
  }
  lines.push(tail);
  return ansi(lines.join('\n').replace('ENTITIES\n\n','ENTITIES\n').replace(/\n/g,'\r\n'));
}

// PDF 1.7 with a subset TrueType font. Glyph IDs and a ToUnicode map retain
// Cyrillic search and copy. No canvas screenshots or external font requests.
const utf=s=>new TextEncoder().encode(s);
const hex=n=>n.toString(16).padStart(4,'0');
function commands(page,data){
  const ops=['q','2.83464567 0 0 2.83464567 0 0 cm','0 G 0 g 1 J 1 j'];
  for(const [t,x,y,a,b,c,d] of page.entities){
    if(t==='T'){
      if(!a)continue;
      const ids=Array.from(a,ch=>hex(data.glyphs[ch][0])).join('');
      const matrix=d===90?'0 1 -1 0':d===180?'-1 0 0 -1':'1 0 0 1';
      ops.push('BT /Y '+num(b*1.35)+' Tf '+matrix+' '+num(x)+' '+num(y)+' Tm <'+ids+'> Tj ET');
    }else if(t==='L'){
      ops.push(num(c)+' w '+[x,y].map(num).join(' ')+' m '+[a,b].map(num).join(' ')+' l S');
    }else{
      const k=a*.55228474983;
      ops.push(num(b)+' w '+num(x+a)+' '+num(y)+' m');
      for(const row of [[x+a,y+k,x+k,y+a,x,y+a],[x-k,y+a,x-a,y+k,x-a,y],
          [x-a,y-k,x-k,y-a,x,y-a],[x+k,y-a,x+a,y-k,x+a,y]])ops.push(row.map(num).join(' ')+' c');
      ops.push('S');
    }
  }
  return utf(ops.join('\n')+'\nQ');
}

function concat(parts){
  const buf=new Uint8Array(parts.reduce((v,p)=>v+p.length,0));
  let pos=0;
  for(const p of parts){buf.set(p,pos);pos+=p.length}
  return buf;
}
export function pdf(pages,data){
  const objs=[null,null,null];
  function add(value){return objs.push(typeof value==='string'?utf(value):value)-1}
  function stream(bytes,extra=''){
    return add(concat([utf('<< /Length '+bytes.length+' '+extra+' >>\nstream\n'),bytes,utf('\nendstream')]));
  }
  const ff=stream(data.font,'/Length1 '+data.font.length);
  const fontName='YELLOQ+YellowSheetSans';
  const descriptor=add('<< /Type /FontDescriptor /FontName /'+fontName+' /Flags 32 /FontBBox [-1050 -470 1810 1260] /ItalicAngle 0 /Ascent 928 /Descent -236 /CapHeight 729 /StemV 85 /FontFile2 '+ff+' 0 R >>');
  const widths=[],pairs=[];
  for(const [ch,[id,wd]] of Object.entries(data.glyphs)){
    widths.push(id+' ['+wd+']');
    pairs.push('<'+hex(id)+'> <'+hex(ch.codePointAt(0))+'>');
  }
  const cid=add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /'+fontName+' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor '+descriptor+' 0 R /CIDToGIDMap /Identity /W ['+widths.join(' ')+'] >>');
  let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /YS-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  while(pairs.length){
    const block=pairs.splice(0,90);
    cmap+=block.length+' beginbfchar\n'+block.join('\n')+'\nendbfchar\n';
  }
  const unicode=stream(utf(cmap+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'));
  const font=add('<< /Type /Font /Subtype /Type0 /BaseFont /'+fontName+' /Encoding /Identity-H /DescendantFonts ['+cid+' 0 R] /ToUnicode '+unicode+' 0 R >>');
  const kids=pages.map(page=>{
    const content=stream(commands(page,data));
    return add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(page.width*72/25.4) + ' 841.88976] /Resources << /Font << /Y '+font+' 0 R >> >> /Contents '+content+' 0 R >>')+' 0 R';
  });
  objs[1]=utf('<< /Type /Catalog /Pages 2 0 R /Lang (ru-RU) >>');
  objs[2]=utf('<< /Type /Pages /Kids [ '+kids.join(' ')+' ] /Count '+kids.length+' >>');
  const chunks=[utf('%PDF-1.7\n%âãÏÓ\n')];
  let pos=chunks[0].length,xref='xref\n0 '+objs.length+'\n0000000000 65535 f \n';
  for(let i=1;i<objs.length;i++){
    xref+=String(pos).padStart(10,'0')+' 00000 n \n';
    const head=utf(i+' 0 obj\n'),tail=utf('\nendobj\n');
    chunks.push(head,objs[i],tail);
    pos+=head.length+objs[i].length+tail.length;
  }
  chunks.push(utf(xref+'trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n'));
  return concat(chunks);
}
