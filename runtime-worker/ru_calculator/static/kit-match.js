// Identity of recorded rows only. Protection, shelf, file names and order
// quantities belong to the application, not to the interconnect itself.
const dash = /[‐‑‒–—−]/g;
export function normal(s) {
  return String(s ?? '').normalize('NFC').trim().toUpperCase().replace(/Ё/g,'Е')
    .replace(dash,'-').replace(/\s+/g,' ').replace(/(\d),(?=\d)/g,'$1.')
    .replace(/^НКИ\s*6(?:\.0)?-/,'НКИ 6-').replace(/^НШВИ\(2\)-/,'НШВИ(2) ')
    .replace(/^НШВИ 6\.0$/,'НШВИ 6').replace(/^БЕЗ НАКОНЕЧНИКОВ$/,'БЕЗ НАКОНЕЧНИКА');
}
const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
const keyOf = row => JSON.stringify([row.length_mm,row.mm2,normal(row.end_a),normal(row.end_b),normal(row.mark)]);
const keySort = (a,b) => a[0]<b[0]?-1:a[0]>b[0]?1:0;
const fingerprint = map => JSON.stringify([...map].sort(keySort));

export function composition(rows, wire='ПуГВ') {
  const links=new Map(), units=new Map(), lengths=new Map(), sizes=new Map(), labels=new Map();
  let qty=0, total=0, missing=0, partial=false;
  for (const r of rows) {
    const group=r.shared_a||r.shared_b;
    if (group) {
      if (!links.has(group)) links.set(group,[]);
      links.get(group).push([keyOf(r),r.qty,r.shared_a?'А':'Б']);
    }
  }
  // Source cell addresses have no meaning outside one sheet. Preserve the
  // complete set of conductors sharing a contact, including which end joins it.
  for (const [k,v] of links) links.set(k, JSON.stringify(v.sort()));
  for (const r of rows) {
    const joint=links.get(r.shared_a||r.shared_b)||'';
    const key=JSON.stringify([normal(wire),keyOf(r),joint,r.shared_a?'А':r.shared_b?'Б':'']);
    const n=r.qty;
    if (!r.length_mm) missing+=n;
    if (!r.mm2 || !normal(r.end_a) || !normal(r.end_b) || !wire) partial=true;
    if(r.length_mm) {
      total+=n*r.length_mm;
      add(lengths,r.length_mm,n);
      if(r.mm2)add(sizes,r.length_mm+'/'+r.mm2,n);
    }
    qty+=n;
    add(units,key,n);
    if(!labels.has(key))labels.set(key,{...r,wire});
  }
  return {qty,total,missing,partial,units,lengths,sizes,labels,
    key:fingerprint(units),geometry:fingerprint(lengths)};
}

export function overlap(a,b) {
  let n=0;
  for(const [key,qty] of a)n+=Math.min(qty,b.get(key)||0);
  return n;
}
export function compare(a,b) {
  const rows=[];
  for(const key of new Set([...a.units.keys(),...b.units.keys()])){
    const before=a.units.get(key)||0,after=b.units.get(key)||0;
    rows.push({line:b.labels.get(key)||a.labels.get(key),before,after,delta:after-before});
  }
  rows.sort((a,b)=>(a.line.length_mm??Infinity)-(b.line.length_mm??Infinity)||
    (a.line.mm2||0)-(b.line.mm2||0)||a.delta-b.delta);
  const same=overlap(a.units,b.units);
  return {rows,same,added:b.qty-same,removed:a.qty-same,
    equal:!!a.qty&&!a.missing&&!b.missing&&!a.partial&&!b.partial&&a.key===b.key,
    geometry:!!a.qty&&!a.missing&&!b.missing&&a.geometry===b.geometry};
}
function requireValue(test) {
  if(!test)throw new Error('Проверьте формат и состав файла каталога.');
}
function label(s,n=140) {
  requireValue(typeof s==='string' && s.length<=n && !/[\u0000-\u001f]/.test(s));
  return s.trim();
}
function optional(s){return s==null?null:label(s)}
function number(n,max){requireValue(Number.isFinite(n)&&n>0&&n<=max);return n}
export function parseCatalog(raw) {
  requireValue(raw?.format==='yellow.ru.kits.v1'&&Array.isArray(raw.kits)&&raw.kits.length&&raw.kits.length<=5000);
  const ids=new Set(), sourcesSeen=new Set(), files=new Map(), names=new Map(), exact=new Map(), geo=new Map();
  const kits=raw.kits.map(v=>{
    const code=label(v.code,32);
    requireValue(/^[А-ЯA-Z0-9_-]+$/u.test(code)&&!ids.has(code));ids.add(code);
    requireValue(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500);
    requireValue(Array.isArray(v.sources)&&v.sources.length>0&&v.sources.length<=200);
    const rows=v.rows.map(r=>{
      requireValue(Number.isInteger(r.qty)&&!(r.shared_a&&r.shared_b));
      return {length_mm:number(r.length_mm,1000000),mm2:number(r.mm2,10000),qty:number(r.qty,100000),
        end_a:label(r.end_a),end_b:label(r.end_b),mark:optional(r.mark),
        shared_a:optional(r.shared_a),shared_b:optional(r.shared_b)};
    });
    const sources=v.sources.map(s=>({id:label(s.id),name:label(s.name,250),file:label(s.file),
      folder:label(s.folder),scope:label(s.scope),check:label(s.check),date:label(s.date),
      power:optional(s.power),switch:optional(s.switch),fuses:optional(s.fuses)}));
    const box=label(v.box),wire=optional(v.wire),queue=label(v.queue);
    const stat=composition(rows,wire);
    const kit={code,box,wire,queue,sources,rows,stat,sections:[...new Set(rows.map(r=>r.mm2))],
      search:normal([code,box,wire,queue,...sources.flatMap(s=>[s.name,s.id,s.power]),
        ...rows.flatMap(r=>[r.end_a,r.end_b,r.mark])].join(' '))};
    const link=(index,key)=>{
      if(!index.has(key))index.set(key,new Set());
      index.get(key).add(kit);
    };
    for(const s of sources){
      requireValue(s.id&&s.name&&s.file&&!sourcesSeen.has(s.id));sourcesSeen.add(s.id);
      link(names,s.name.toLowerCase());
      if(files.has(s.file))requireValue(files.get(s.file)===stat.key);
      files.set(s.file,stat.key);
    }
    link(exact,stat.key);link(geo,stat.geometry);
    return kit;
  });
  let count=0;
  for(const kit of kits) {
    const related=new Set();
    for(const s of kit.sources)for(const alt of names.get(s.name.toLowerCase()))
      if(kit.stat.key!==alt.stat.key)related.add(alt);
    kit.conflicts=[...related];
    kit.repeats=[...exact.get(kit.stat.key)].filter(x=>x!==kit);
    kit.similar=[...geo.get(kit.stat.geometry)].filter(x=>x.stat.key!==kit.stat.key);
    kit.copies=kit.sources.length-new Set(kit.sources.map(s=>s.file)).size;
    count+=kit.sources.length;
  }
  const clashes=[...names.values()].filter(group=>new Set([...group].map(k=>k.stat.key)).size>1).length;
  return {kits,count,unique:files.size,recorded:exact.size,clashes,asOf:label(raw.asOf,24)};
}

export function rank(kit,base,context) {
  const other=kit.stat;
  if(!base.qty)return 0;
  if(!base.missing&&!base.partial&&!other.partial&&base.key===other.key)return 100;
  const n=Math.max(base.qty,other.qty);
  const common=overlap(base.units,other.units);
  const lengths=overlap(base.lengths,other.lengths);
  const sameSize=overlap(base.sizes,other.sizes);
  const sameBox=kit.box===context?.box;
  const sameSection=kit.sections.includes(context?.section);
  // Rank only. Equal nominal capacity and unit count do not prove compatibility.
  const comparable=base.geometry===other.geometry&&!base.missing;
  const totalRatio=base.missing?0:Math.min(base.total,other.total)/Math.max(base.total,other.total);
  return (comparable?36:0)+(common*16+sameSize*9+lengths*12)/n+
    (sameBox?9:0)+(sameSection?4:0)+7*Math.min(base.qty,other.qty)/n+6*totalRatio;
}

// Compare one string, never multiply an article by the order quantity.
// Missing terminations and measured lengths remain unknown.
export function fromPlan(plan,overrides,section,bolt){
  const rows=new Map(),end=section&&bolt?'ТМЛ '+section+'-'+bolt:'';
  for(const e of plan?.edges||[]){
    const length_mm=overrides[e.kind]??e.estimate??null;
    const r={length_mm,qty:1,mm2:section||null,end_a:end,end_b:end,mark:null,shared_a:null,shared_b:null};
    const key=keyOf(r);
    if(rows.has(key))rows.get(key).qty++;
    else rows.set(key,r);
  }
  return [...rows.values()];
}
