import assert from 'node:assert/strict';
import {quickInputs,quickChoice} from '../../ru_calculator/static/quick.js';

const base={load:'100',minutes:'30',unit:'unknown',series:'40',pf:'0.9'};
const [kw,kva]=quickInputs(base);
assert.equal(kw.load,100);
assert.equal(kw.unit,'kW');
assert(!('pf' in kw));
assert.equal(kva.unit,'kVA');
assert.equal(kva.load*kva.pf,90);
assert.deepEqual(quickInputs({...base,unit:'kW'}),[kw]);
assert.deepEqual(quickInputs({...base,unit:'kVA'}),[kva]);
assert.equal(quickInputs({...base,unit:'kVA',pf:'.85'})[0].pf,.85);
assert.equal(quickInputs({...base,series:'32'})[0].series,32);
assert.equal(kw.strings,0);
assert(!kw.split&&!kw.nonstandard);

const a=(id,strings,minutes)=>({id,strings,time:{minutes}});
const rack={type:'rack',id:'R',count:1,levels:4,area:2};
const cabinet={type:'cabinet',id:'C',count:1,levels:5,area:1};
const noBox={options:[],candidates:[a('no-box',1,30)]};
const special={options:[{...cabinet,nonstandard:true}],candidates:[a('special',1,30)]};
const ok={options:[rack,cabinet],candidates:[a('parallel',2,30),a('large',1,46),a('match',1,36)]};
assert.equal(quickChoice([]),undefined);
assert.equal(quickChoice([special,noBox]),undefined);
const picked=quickChoice([noBox,ok,special]);
assert.equal(picked.a.id,'match');
assert.equal(picked.box.id,'C');
console.log('PASS quick units, power factor, series, ordinary enclosures and ranking');
