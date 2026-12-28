import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {arrange,widths} from '../../ru_calculator/static/plan.js';
import {settingsFor,measure,leadRoutes,summarize} from '../../ru_calculator/static/routes.js';
import {kdModel,kdPages,formSizes} from '../../ru_calculator/static/kd-pages.js';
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
assert.deepEqual(formSizes().map(s=>s.join(',')).sort(),Object.keys(assets.forms).sort());
const base=setup(), doc=kdModel(base);
assert.deepEqual([doc.qty,doc.total,doc.groups.length],[39,13980,4]);
assert.equal(doc.tip,undefined);
assert.match(doc.pins,/полярность условная/);
assert.equal(kdModel(setup({rack:'4-11-X2'})).total,16080);
assert.equal(kdModel({...base,lengths:[,,1695]}).total,14680);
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
    assert(text.includes('ПРОЕКТ ДЛЯ СОГЛАСОВАНИЯ'));
    assert(text.includes(p.name));
    assert(!/undefined|NaN|Infinity/.test(text));
    sheets++;
  }
}
const result=await makeKD({...base,lug:'2G8'});
assert.equal(result.doc.tip.bolt,8);
assert(result.doc.tip.dimensions_mm.E>0);
assert.equal(result.pages,12);
assert.equal(result.book.type,'application/pdf');
assert.equal((await result.book.slice(0,5).text()),'%PDF-');
assert.equal(result.zip.type,'application/zip');
assert.equal((await result.zip.slice(0,2).text()),'PK');
console.log('KD PDF/DWG/DXF, coverage of 1–16 batteries per tier, '+sheets+' CAD sheets OK');
