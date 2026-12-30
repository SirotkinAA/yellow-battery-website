import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {arrange,widths} from '../../ru_calculator/static/plan.js';
import {settingsFor,measure,leadRoutes,summarize,treePlan,upsCut,upsLine} from '../../ru_calculator/static/routes.js';
import {kdModel,kdPages,formSizes,tolerances} from '../../ru_calculator/static/kd-pages.js';
import {resources,prepare,dwg,dxf} from '../../ru_calculator/static/kd-format.js';
import {makeKD} from '../../ru_calculator/static/kd.js';

const source=new URL('../../ru_calculator/racks.json',import.meta.url);
const cat=existsSync(source)?JSON.parse(readFileSync(source)):JSON.parse(readFileSync(new URL('reference.json',source))).racks;
const battery={size:[330,171,220],maxKg:30.385,terminal:'T16',pins:{minus:[33,135],plus:[297,135],basis:'scale',polarityAssumed:true}};
function setup({rack='4-18',blocks=[[8,8,8,8,8]],strings=1,mirror=false,vertical=false,midpoint=false,b=battery}={}){
  const row=cat.racks.find(t=>t.id==='1974-5E-PGL '+rack);
  const o={...row,type:'rack',rows:4,cols:4,count:blocks.length*strings,blocks,rotated:false};
  const plan=measure(arrange(o,widths(o)[0],vertical,mirror,strings),b,10,settingsFor(b,o));
  if(midpoint)plan.tap=plan.cells.length/2;
  plan.outputs=leadRoutes(plan,b);
  const data={battery:b,selected:{id:'HRL 12-100M',strings},inputs:{gap:10,series:plan.cells.length},
    section:35,wire:'ПУГВ ХКА',lugs:[{article:'2G8',bolt:8}],local:'test'};
  return {plan,data,day:'28.12.2026',lengths:[],lug:''};
}

const assets=await resources();
for(const [mm,ranges] of [[null,[]],[149,[]],[150,[[3,5]]],[399,[[3,5]]],
  [400,[[3,5],[5,10]]],[401,[[5,10]]],[1000,[[5,10]]],[1001,[[10,15]]]]){
  assert.deepEqual(tolerances(mm,35).length,ranges);
}
for(const [section,range] of [[null,null],[0,null],[35,[5,10]],[40,null],[50,[2,3]],[120,[2,3]],[150,null]])
  assert.deepEqual(tolerances(180,section).angle,range);
assert.deepEqual(formSizes().map(s=>s.join(',')).sort(),Object.keys(assets.forms).sort());
const base=setup(), doc=kdModel(base);
assert.deepEqual([doc.qty,doc.total,doc.groups.length],[39,14180,3]);
assert.deepEqual(doc.groups.map(g=>[g.value,g.qty]),[[180,25],[360,10],[1520,4]]);
assert.deepEqual(doc.groups[0].numbers,doc.links.filter(e=>e.value===180).map(e=>e.num));
assert.equal(doc.links[0].code,doc.links[3].code);
assert.notEqual(doc.links[0].kind,doc.links[3].kind);
assert.equal(kdModel({...base,lengths:[170]}).links[0].value,170);
assert.equal(doc.tip,undefined);
assert.match(doc.pins,/полярность условная/);
assert.equal(kdModel(setup({rack:'4-11-X2'})).total,16280);
assert.equal(kdModel({...base,lengths:[,,1695]}).total,14880);
assert.ok(kdModel({...base,lengths:[1]}).short>0);
assert.throws(()=>kdModel({...base,lengths:[-1]}));
assert.throws(()=>kdModel(setup({blocks:[[1]]})));
assert.throws(()=>kdModel({...base,data:{...base.data,inputs:{series:41}}}));
const split=setup({strings:2,blocks:[[8,8],[8,8]],midpoint:true});
const multi=kdModel(split);
assert.equal(multi.qty,62);
assert.equal(multi.unknown,2);
assert.equal(multi.links[15].value,null);
assert.equal(multi.links.filter(r=>r.node).length,1);
assert.match(multi.pole,/16 и 17/);
assert.equal(kdModel({...split,lengths:[,,,1300]}).total,multi.total+2600);
const missing=kdModel(setup({b:{...battery,pins:null}}));
assert.equal(missing.unknown,39);
assert.equal(missing.total,0);
assert.ok(kdPages(missing).some(p=>p.entities.some(e=>e[3]==='уточнить')));
const decoder=new TextDecoder('windows-1251');
let sheets=0;
for(let n=1;n<=16;n++){
  const input=setup({blocks:[[n,n]],mirror:n%2===0,vertical:n%3===0,midpoint:true});
  const d=kdModel(input);
  assert.equal(d.total,summarize(input.plan).total);
  assert.equal(d.groups.reduce((s,g)=>s+g.qty,0),2*n-1);
  assert(d.links.every((e,i)=>e.from.num===i+1&&e.to.num===i+2));
  for(const p of kdPages(d)){
    const prepared=prepare(p,assets);
    const out=dwg(prepared,assets);
    assert.equal(decoder.decode(out.slice(0,6)),'AC1015');
    const text=decoder.decode(dxf(prepared,assets));
    assert(text.includes('НЕ ДЛЯ ИЗГОТОВЛЕНИЯ'));
    assert(text.includes(p.name.startsWith('03-')?p.name.split('-')[2]:p.name));
    assert.equal(prepared.width,p.name.endsWith('-SPEC')?210:420);
    if(p.name.startsWith('03-')){
      assert(text.includes('Инв. № подл.')&&text.includes('Н.контр.'));
      assert(prepared.entities.some(e=>e[0]==='T'&&e[6]===90));
      assert.equal(prepared.entities.some(e=>e[0]==='T'&&e[6]===180),p.name.endsWith('-SB'));
    }
    assert(!/undefined|NaN|Infinity/.test(text));
    sheets++;
  }
}
const result=await makeKD({...base,lug:'2G8'});
const manual400=kdModel({...base,lengths:[400]});
const sheet400=kdPages(manual400).find(p=>p.name.endsWith('001-SB'));
assert(sheet400.entities.some(e=>e[0]==='T'&&e[3].includes('±3...5 или ±5...10')));
const first=kdPages(doc).find(p=>p.name.endsWith('001-SB'));
const drawing=decoder.decode(dxf(prepare(first,assets),assets));
assert(drawing.includes('±3...5 мм')&&drawing.includes('±5...10°')&&drawing.includes('0°'));
assert.equal(doc.groups.find(g=>g.value===1520).ranges.length[0][1],15);
assert.equal(result.doc.tip.bolt,8);
assert(result.doc.tip.dimensions_mm.E>0);
assert.equal(result.pages,14);
assert.equal(result.book.type,'application/pdf');
assert.equal((await result.book.slice(0,5).text()),'%PDF-');
assert.equal(result.zip.type,'application/zip');
assert.equal((await result.zip.slice(0,2).text()),'PK');
const tree=treePlan({type:'cabinet',id:'БК800',count:1,levels:4,cols:2,rows:5,blocks:[[10,10,10,10]],
  shelf:[755,928,340],dimensions:[800,1000,1970],mount:{x:400,axis:292.5,depth:289.93},
  reference:{pattern:'bk800_tree',turn_mm:200,diagonal_mm:450,level_mm:1500,
    leads_mm:{minus:2950,neutral:2050,plus:1550}}},battery,10);
tree.outputs=leadRoutes(tree,battery);
const bk=await makeKD({...base,plan:tree,lug:'2G8'});
assert.deepEqual([bk.pages,bk.doc.items.length,bk.doc.qty,bk.doc.leadQty,bk.doc.total,bk.doc.leadTotal],[14,6,39,3,19700,6550]);
assert.deepEqual(bk.doc.groups.map(g=>[g.value,g.qty]),[[200,4],[450,32],[1500,3]]);
assert(bk.doc.external.every(e=>e.ranges===null));
const args={...base.data,inputs:{...base.data.inputs,topology:'midpoint'},
  branch:{pair:{status:'blocked',holder:{bolt:8,id:'SV160-3'}}}};
const option={length:'5',tip:'ТМЛ М10'};
const feeder=upsLine(args,{all:option});
assert.equal(upsLine(args,null),null);
for(const bad of ['',0,'-1','1,0001','1x','NaN','0.000','1e3'])assert.equal(upsCut(bad),null);
assert.equal(upsCut('0,001'),1);
assert.throws(()=>upsLine(args,{all:{...option,tip:'x'}}));
assert.throws(()=>upsLine(args,{all:{...option,length:'-3'}}));
assert.deepEqual([feeder.qty,feeder.total,feeder.pvr,feeder.groups.length],[3,15000,null,1]);
assert.deepEqual(feeder.cuts.map(c=>c.section),[35,35,35]);
assert.equal(feeder.groups[0].section,35);
const splitLength={'L+':{...option,length:'10'},N:{...option,length:'10,001'},'L-':option};
const mixed=upsLine({...args,section:50},splitLength);
assert.deepEqual(mixed.cuts.map(c=>c.section),[50,null,50]);
assert.deepEqual(mixed.groups.map(g=>g.section),[50,null,50]);
for(const patch of [{section:null},{section:0},{links:0},{sizing:{conflict:true}}]){
  assert.equal(upsLine({...args,...patch},{all:option}).groups[0].section,null);
}
const added=await makeKD({...base,plan:tree,data:args,ups:feeder,lug:'2G8'});
assert.deepEqual([added.pages,added.doc.qty,added.doc.leadTotal,added.doc.total],[17,39,6550,19700]);
const cable=added.doc.items.at(-1);
assert.deepEqual([cable.design,cable.qty,cable.value,cable.lead,cable.ranges],['YB.UP.007',3,5000,'L+, N, L-',null]);
for(const p of kdPages(added.doc).slice(-2)){
  const cad=decoder.decode(dxf(prepare(p,assets),assets));
  assert(cad.includes('ПВР - ИБП')&&cad.includes('ТМЛ М10')&&cad.includes('5000'));
  assert(!cad.includes('2G8')&&!cad.includes('SV160-3'));
}
assert.throws(()=>kdModel({...base,ups:feeder}));
const two={...args,selected:{strings:2},inputs:{topology:'two'},
  branch:{pair:{status:'preliminary',holder:{bolt:8,id:'SV160-3'}}},
  main:{pair:{status:'preliminary',holder:{bolt:10,id:'SV250-3'}}}};
const individual={'L+':option,'L-':{length:'3,25',tip:'ТМ М12'}};
const both=upsLine(two,individual),common=upsLine(two,{...individual,shared:true});
assert.deepEqual([both.qty,both.groups.length,both.total,both.pvr],[4,2,16500,'М8']);
assert.deepEqual([common.qty,common.groups.length,common.total,common.pvr],[2,2,8250,'М10']);
assert.equal(upsLine(two,{all:option}).groups[0].qty,4);
for(const shared of [false,true])for(const strings of [2,3]){
  const many=upsLine({...args,selected:{strings}},{all:option,shared});
  assert.equal(many.qty,shared?3:3*strings);
  assert(many.cuts.concat(many.groups).every(c=>c.section===null));
}
assert([...both.groups,...common.groups].every(g=>g.section===null));
assert.equal(upsLine(two,{'L+':option,'L-':{...option,tip:'ТМ М10'}}).groups.length,2);
const sheetsBK=kdPages(bk.doc);
const contents=p=>p.entities.filter(e=>e[0]==='T').map(e=>e[3]).join(' ');
assert.equal(bk.doc.assemblyCount,42);
assert.equal(added.doc.assemblyCount,45);
const withUps=kdPages(added.doc);
assert.match(contents(withUps[0]),/Общее количество кабельных сборок 45 шт.*перемычки \/ 39 шт.*АКБ до ПВР \/ 3 шт.*ПВР до ИБП \/ 3 шт/);
assert.match(contents(sheetsBK[0]),/Общее количество кабельных сборок 42 шт/);
for(const p of withUps.slice(-2))assert.match(contents(p),/35 мм2/);
const mixedPages=kdPages(kdModel({...base,plan:tree,data:args,ups:upsLine(args,splitLength)}));
for(const p of mixedPages.slice(-4,-2))assert.match(contents(p),/Сечение по проекту/);
assert.match(contents(sheetsBK[1]),/20-21/);
for(const [i,item] of bk.doc.items.entries()){
  const sb=sheetsBK[2+2*i],spec=sheetsBK[3+2*i];
  assert(sb.name.endsWith('-SB')&&spec.name.endsWith('-SPEC'));
  assert.equal(spec.width,210);
  assert(contents(sb).includes(item.design+' СБ')&&contents(spec).includes(item.design+' СБ'));
  assert(!contents(sb).includes('120-8')&&!contents(spec).includes('120-8'));
  assert.equal(contents(spec).includes('2G8'),!item.lead);
}
console.log('KD PDF/DWG/DXF, coverage of 1–16 batteries per tier, '+sheets+' CAD sheets OK');
