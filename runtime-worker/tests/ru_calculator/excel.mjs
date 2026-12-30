import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import {comparison, specification, makeWorkbook} from '../../ru_calculator/static/excel.js';
import {upsLine} from '../../ru_calculator/static/routes.js';

const sample={data:{inputs:{unit:'kW',topology:'two',series:3},selected:{time:{minutes:15},strings:1,total:3,nominal:36},battery:{kg:10}},
  items:[['Аккумулятор','=1+1 & <текст>','3 шт.'],['Стеллаж','1974','1 шт.'],['Сумма длин перемычек','Без выводов','0,45 м']],
  checks:['Предварительно','Проверить трассу'],parts:[['002','Укосина',3,3]],
  jumpers:[[1,1,1,2,'В ряду',200],[1,2,2,3,'В ряду',250]],layout:[[1,1],[1,2],[1,3]],
  leads:[[1,'L+','АКБ 1',null],[1,'L−','АКБ 3',null]]};

async function read(book){
 const b=Buffer.from(await (await makeWorkbook(book)).arrayBuffer());
 assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
 const entries={};
 let p=0;
 while(b.readUInt32LE(p)===0x04034b50){
   const start=p+30+b.readUInt16LE(p+26),end=start+b.readUInt32LE(p+18);
   const name=b.toString('utf8',p+30,start);
   const bytes=b.subarray(start,end);
   const xml=b.readUInt16LE(p+8)===8?inflateRawSync(bytes):bytes;
   assert.equal(xml.length,b.readUInt32LE(p+22));
   entries[name]=xml.toString();
   p=end;
 }
 assert.equal(Object.keys(entries).length,b.readUInt16LE(b.length-12));
 assert.equal(p,b.readUInt32LE(b.length-6));
 return entries;
}
const sheets=specification(sample);
assert.deepEqual(sheets.map(s=>s.name),['Спецификация','Параметры','Перемычки','Выводы','Раскладка АКБ','Состав стеллажа']);
const files=await read(sheets);
const sheet=i=>files['xl/worksheets/sheet'+i+'.xml'];
assert.match(sheet(1),/=1\+1 &amp; &lt;текст&gt;/);
assert.doesNotMatch(sheet(1),/<f>1\+1/);
assert.match(sheet(1),/<f>'Перемычки'!G8<\/f><v>450<\/v>/);
assert.match(sheet(3),/<f>SUM\(G6:G7\)<\/f><v>450<\/v>/);
assert.match(sheet(3),/<autoFilter ref="B5:K7"/);
assert.match(sheet(3),/topLeftCell="D6"/);
assert.doesNotMatch(sheet(4),/<f>SUM/);
assert.match(sheet(6),/D6\*'Спецификация'!D13/);
assert.match(sheet(6),/>002<\/t>/);
const ups=upsLine(sample.data,{all:{length:'4,125',tip:'ТМЛ М8'}});
const extra=await read(specification({...sample,ups,items:[...sample.items,['Сумма длин до ИБП','Отдельно','8,25 м']]}));
assert(extra['xl/worksheets/sheet1.xml'].includes("<f>'ПВР-ИБП'!E8</f><v>8250</v>"));
const feeder=extra['xl/worksheets/sheet5.xml'];
assert(feeder.includes('ТМЛ М8')&&feeder.includes('<f>SUM(E6:E7)</f><v>8250</v>'));
assert.match(feeder,/По проекту/);
const cables=upsLine({...sample.data,section:50},{'L+':{length:'10',tip:'ТМ М8'},'L-':{length:'10.001',tip:'ТМ М8'}});
const mixed=(await read(specification({...sample,ups:cables})))['xl/worksheets/sheet5.xml'];
assert.match(mixed,/Сечение, мм²/);
assert.match(mixed,/r="H6"[^>]*><v>50<\/v>/);
assert.match(mixed,/r="H7"[^>]*>.*По проекту/);
assert.match(mixed,/Кабель длиннее 10 м/);
assert.equal(sheet(3),extra['xl/worksheets/sheet3.xml']);
assert.equal(sheet(4),extra['xl/worksheets/sheet4.xml']);
const empty=specification({...sample,parts:[],layout:[],jumpers:[],items:[]});
assert.deepEqual(empty.map(s=>s.name),['Спецификация','Параметры','Выводы']);
const partial=specification({...sample,jumpers:[sample.jumpers[0],[1,2,2,3,'В ряду',null]],items:[]});
assert.equal(partial[2].rows.at(-1).cells[0],'Известно, мм');
const variants=comparison([{id:'X',box:'Y',strings:1,series:3,minutes:15,price:null}],sample.data.inputs,[]);
assert.equal(variants.length,2);
assert.equal(variants[0].rows[1].cells[9],null);
const original=globalThis.CompressionStream;
try{
 globalThis.CompressionStream=undefined;
 assert.deepEqual(await read(sheets),files);
}finally{globalThis.CompressionStream=original}
console.log('PASS Excel workbook, references, totals, partial lengths, text escaping, variants and fallback ZIP');
