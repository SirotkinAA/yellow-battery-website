// Client-side Excel export. The data are a snapshot of the displayed selection.
// Only internal code constructs formulas. All labels and input text are inline strings.
import {styles,styleXml,themeXml} from './excel-style.js';

const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG='http://schemas.openxmlformats.org/package/2006/relationships';
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const xml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const col=i=>String.fromCharCode(66+i); // A is the navigation gutter, B is the first data column.
const enc=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,v)=>{
  for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
  return v;
});
function crc32(bytes){
  let c=0xffffffff;
  for(const x of bytes)c=(c>>>8)^crcTable[(c^x)&255];
  return (c^0xffffffff)>>>0;
}
function record(...fields){
  // Negative field lengths are not needed. An array denotes a 32 bit field.
  const bytes=new Uint8Array(fields.reduce((n,x)=>n+(Array.isArray(x)?4:2),0));
  const view=new DataView(bytes.buffer);
  let p=0;
  for(const x of fields){
    if(Array.isArray(x)){view.setUint32(p,x[0],true);p+=4}
    else{view.setUint16(p,x,true);p+=2}
  }
  return bytes;
}
// Internal ASCII entry names, UTF-8 strings or raw PDF/CAD bytes.
export async function pack(files,type=MIME+'sheet'){
  let offset=0,centralSize=0;
  const local=[],central=[];
  for(const [path,content] of Object.entries(files)){
    const name=enc.encode(path),raw=content instanceof Uint8Array?content:enc.encode(content);
    let bytes=raw,method=0,stream;
    if(raw.length>1024){
      try{stream=new CompressionStream('deflate-raw')}catch{/* stored */}
      if(stream){
        bytes=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(stream)).arrayBuffer());
        method=8;
      }
    }
    const meta=[20,0,method,0,33,[crc32(raw)],[bytes.length],[raw.length],name.length,0];
    const head=record([0x04034b50],...meta);
    const dir=record([0x02014b50],20,...meta,0,0,0,[0],[offset]);
    local.push(head,name,bytes);central.push(dir,name);
    offset+=head.length+name.length+bytes.length;
    centralSize+=dir.length+name.length;
  }
  const n=central.length/2;
  return new Blob([...local,...central,record([0x06054b50],0,0,n,n,[centralSize],[offset],0)],{type});
}

const formula=(f,v)=>({f,v});
const val=c=>c?.v??c;
const numeric=c=>Number.isFinite(val(c));
function cell(ref,x,style){
  const at=' r="'+ref+'" s="'+styles[style]+'"';
  if(x==null||x==='')return '<c'+at+'/>';
  if(numeric(x))return '<c'+at+'>'+(x.f?'<f>'+xml(x.f)+'</f>':'')+'<v>'+val(x)+'</v></c>';
  const safe=xml(x).replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1));
  return '<c'+at+' t="inlineStr"><is><t xml:space="preserve">'+safe+'</t></is></c>';
}
function lineCount(value,width){
  if(value==null||numeric(value))return 1;
  // Conservative word wrapping for Excel (Cyrillic and mixed numeric labels).
  const cap=Math.max(4,Math.floor((width-2)*.85));
  let lines=0;
  for(const text of String(value).split('\n')){
    let used=0;lines++;
    for(const word of text.split(/\s+/)){
      if(used&&used+word.length+1>cap){lines++;used=0}
      used+=word.length+(used?1:0);
      if(used>cap){lines+=Math.floor((used-1)/cap);used=(used-1)%cap+1}
    }
  }
  return lines;
}
function worksheet(s){
  const {name,title,widths,rows,frozen=0,keys=0,filter,formats={}}=s;
  const end=col(widths.length-1),bottom=4+rows.length;
  const freeze=frozen?'<pane '+(keys?'xSplit="'+(keys+1)+'" ':'')+'ySplit="'+frozen+'" topLeftCell="'+(keys?col(keys):'A')+(frozen+1)+'" activePane="'+(keys?'bottomRight':'bottomLeft')+'" state="frozen"/>':'';
  const columns=[2.83203125,...widths].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
  const row=(i,h,body)=>'<row r="'+i+'" ht="'+h+'" customHeight="1">'+body+'</row>';
  let body=row(2,23,widths.map((_,j)=>cell(col(j)+'2',j?'':title,'title')).join(''))+
    row(3,15,cell('B3',name,'tab'))+row(4,8,'');
  let even=true,printHeight=61;
  for(const [index,entry] of rows.entries()){
    const n=index+5, {kind='body',cells,warning=false}=entry;
    if(kind==='gap'){body+=row(n,6,'');printHeight+=6;continue}
    const band=kind==='band',head=kind==='header';
    if(head)even=true;
    const alt=even?'':'Alt';
    let line=band?cell('A'+n,'x','nav'):'',height=1;
    for(const [i,w] of widths.entries()){
      const x=cells[i];
      let style=kind;
      if(kind==='body'){
        style=numeric(x)?(formats[i]||(!Number.isInteger(val(x))?'decimal':'number'))+alt:'text'+alt;
        if(warning&&i===0)style='warn';
      }
      if(kind==='sum'&&numeric(x))style='sumNumber';
      if(!band)height=Math.max(height,lineCount(x,head?w-2:w));
      line+=cell(col(i)+n,x,style);
    }
    const points=Math.min(409,height===1?14:height*15+2);
    printHeight+=points;
    body+=row(n,points,line);
    if(kind==='body')even=!even;
  }
  return '<worksheet xmlns="'+NS+'"><sheetPr><tabColor rgb="FF'+(s.color||'697988')+'"/><pageSetUpPr fitToPage="1"/></sheetPr>'+
    '<dimension ref="A1:'+end+bottom+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+freeze+'</sheetView></sheetViews>'+
    '<sheetFormatPr defaultRowHeight="15"/><cols>'+columns+'</cols><sheetData>'+body+'</sheetData>'+
    (filter?'<autoFilter ref="B5:'+end+filter+'"/>':'')+
    '<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>'+
    '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="'+(printHeight<=820?1:0)+'"/></worksheet>';
}
export async function makeWorkbook(sheets){
  const files={'xl/styles.xml':styleXml,'xl/theme/theme1.xml':themeXml};
  const rel=(id,type,target)=>'<Relationship Id="rId'+id+'" Type="'+R+'/'+type+'" Target="'+target+'"/>';
  const rels=rows=>'<Relationships xmlns="'+PKG+'">'+rows+'</Relationships>';
  const part=(path,kind)=>'<Override PartName="/xl/'+path+'" ContentType="'+MIME+kind+'+xml"/>';
  let types=part('workbook.xml','sheet.main')+part('styles.xml','styles');
  let links='',tabs='',repeat='';
  for(const [i,s] of sheets.entries()){
    const id=i+1,name=xml(s.name),path='worksheets/sheet'+id+'.xml';
    files['xl/'+path]=worksheet(s);
    types+=part(path,'worksheet');links+=rel(id,'worksheet',path);
    tabs+='<sheet name="'+name+'" sheetId="'+id+'" r:id="rId'+id+'"/>';
    if(s.frozen)repeat+='<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">\''+name+'\'!$1:$'+s.frozen+'</definedName>';
  }
  files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'+types+'</Types>';
  files['_rels/.rels']=rels(rel(1,'officeDocument','xl/workbook.xml'));
  files['xl/_rels/workbook.xml.rels']=rels(links+rel(sheets.length+1,'styles','styles.xml')+rel(sheets.length+2,'theme','theme/theme1.xml'));
  files['xl/workbook.xml']='<workbook xmlns="'+NS+'" xmlns:r="'+R+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+tabs+'</sheets>'+
    (repeat?'<definedNames>'+repeat+'</definedNames>':'')+
    '<calcPr calcMode="autoNoTable" fullCalcOnLoad="1" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>';
  return pack(files);
}
export async function downloadBook(filename,sheets){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(await makeWorkbook(sheets));
  link.download=filename.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-')+'.xlsx';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

const row=(...cells)=>({cells});
const header=(...cells)=>({kind:'header',cells});
const group=label=>[{kind:'band',cells:[label]},{kind:'gap'}];
function list(name,title,widths,head,records,formats={},keys=0){
  return {name,title,widths,formats,frozen:5,keys,filter:records.length?records.length+5:0,
    rows:[header(...head),...records.map(cells=>({cells}))]};
}
function lengths(sheet,records,i){
  const known=records.filter(r=>numeric(r[i]));
  if(!known.length)return sheet;
  const cells=[known.length===records.length?'Всего, мм':'Известно, мм'];
  cells[i]=formula('SUM('+col(i)+'6:'+col(i)+(records.length+5)+')',known.reduce((n,r)=>n+val(r[i]),0));
  sheet.rows.push({kind:'sum',cells});
  return sheet;
}

function parameters(p,extra){
  const pair=(title,value,unit='')=>row(title,value??'Не задано',unit);
  return {name:'Параметры',title:'YELLOW. Исходные данные и проверки',color:'E7C321',
    widths:[38,78,17],rows:[
      header('Параметр','Значение','Единица'),
      pair('Нагрузка',p.replacement?'Замена без данных о нагрузке':p.load,p.unit==='kVA'?'кВА':'кВт'),
      ...(p.unit==='kVA'?[pair('Коэффициент мощности',p.pf)]:[]),
      pair('Требуемое время работы',p.minutes,'мин'),pair('Схема включения',p.topology==='midpoint'?'Со средней точкой':'Без средней точки'),
      pair('КПД ИБП',p.efficiency,'%'),pair('Конец разряда',p.cutoff,'В/эл.'),pair('Температура',p.temperature,'°C'),
      pair('Макс. напряжение заряда',p.voltage,'В'),pair('Ток КЗ',p.fault,'кА'),
      pair('Коэффициент кабеля',p.factor),pair('Зазор между АКБ',p.gap,'мм'),pair('Зазор над АКБ',p.clearance,'мм'),
      ...[['Номинал ИБП',p.sizing?.ratedKw,'кВт'],['Мощность в заказе',p.sizing?.orderKw,'кВт'],['Номинал ИБП для BW',p.ups,'кВА'],
        ['Лимит высоты',p.height,'мм'],['Доля нижнего яруса',p.basePercent,'%']].filter(v=>v[1]!=null).map(v=>pair(...v)),
      pair('Разделение линейки',p.split?'Разрешено':'Запрещено'),pair('Нестандартные шкафы',p.nonstandard?'Включены':'Исключены'),
      ...extra
    ]};
}
function amountRow([label,description,value]){
  if(String(value).startsWith('Нет данных · ')){
    description+='. Для оценки нужны данные по позициям '+value.slice('Нет данных · '.length)+'.';
    value='Нет данных';
  }
  const m=String(value).match(/^([\d\s\u00a0\u202f]+(?:,\d+)?) (шт\.|компл\.|цеп\.|мест|м|мм²|лин\.|поз\.|₽)$/u);
  const x=m?Number(m[1].replace(/\s/g,'').replace(',','.')):value;
  const clean=s=>String(s).replaceAll(' · ',', ');
  return {cells:[clean(label),clean(description),x,m?.[2]||''],
    warning:/Не подобран|Размещение не подобрано|требуют проверки/i.test(description)};
}
export function specification({data,items,checks,leads,ups,jumpers,layout,parts,tree,loads=[],rack}){
  const p=data.inputs,a=data.selected;
  const params=parameters(p,[
    row('АКБ в линейке',p.series,'шт.'),row('Линейки',a.strings,'шт.'),
    row('База АКБ',data.revision),row('Комплектующие РФ',data.local),
    ...(rack?[
      ...group('Стеллаж серии 1974'),header('Параметр','Значение','Единица'),
      row('Данные поставщика','Чертежи и рабочие нагрузки от 28.12.2026'),
      row('Рам на стеллаж',rack.geometry.axes.length,'шт.'),row('Пролётов',rack.geometry.centers.length,'шт.'),
      row('Расчётный просвет',rack.geometry.clear,'мм'),row('Глубина внутри рамы',rack.geometry.depth,'мм'),
      row('Первый ярус',rack.geometry.base,'мм'),row('Шаг',rack.geometry.pitch,'мм'),
      row('Высота с АКБ и зазором',rack.height,'мм'),row('Масса стеллажа без АКБ',rack.weight,'кг'),
      row('Максимум на ярусе',rack.loads.tier,'кг'),row('На ярусе одного пролёта',rack.loads.bayTier,'кг'),
      ...group('Проверка нагрузок'),header('Элемент','Нагрузка, кг','Предел, кг'),
      ...loads.map(v=>row(...v))]:[]),
    ...group('Перед заказом'),header('Проверка','Условия и ограничения',''),
    ...checks.slice(1).map((s,i)=>row('Проверка '+(i+1),s.replaceAll(' · ',', ')))
  ]);
  const wires=lengths(list('Перемычки','YELLOW. Межбатарейные перемычки',
    [14,12,11,11,24,15,14,16,19,17],
    ['Линейка','№ связи','От АКБ (−)','К АКБ (+)','Переход','Принято, мм','Трасса, мм',tree?'По чертежу, мм':'С запасом, мм','Основание','Обход'],
    jumpers,{6:'decimal'},2),jumpers,5);
  const outputs=lengths(list('Выводы','YELLOW. Подключение к защите',
    [14,12,39,16,17,14,21,34],['Линейка','Вывод','Точка подключения',tree?'По чертежу, мм':'Принято, мм','До ПВР, мм','Запас, мм','Трасса','Основание'],leads,{4:'decimal'},2),leads,3);
  let feeders;
  if(ups){
    const lines=Array.from({length:ups.count},(_,i)=>ups.cuts.map(c=>[
      ups.shared?'Общая':i+1,c.pole,ups.origin,c.value,
      ups.pvr?ups.holder+' / '+ups.pvr+' (проверить)':'Уточнить',c.tip,c.section??'По проекту',
      c.projectReason||'По перемычкам, предварительно'
    ])).flat();
    feeders=lengths(list('ПВР-ИБП','YELLOW. Кабели от ПВР до ИБП по заданию',
      [15,14,23,17,32,24,18,36],['Линия','Полюс','Откуда','Отрез, мм','Крепёж ПВР','Наконечник ИБП','Сечение, мм²','Основание'],
      lines,{},2),lines,3);
  }
  const places=list('Раскладка АКБ','YELLOW. Размещение батарей от L+ к L−',
    [16,14,15,13,13,13,18,40],['Линейка','№ АКБ','Корпус','Ярус','Ряд','Место','Поворот, °','Пролёт и подключение'],layout,{},2);
  const columns=[34,76,21,12];
  const summary={name:'Спецификация',title:'YELLOW. Предварительная спецификация',widths:columns,color:'24303A',
    rows:[header('Показатель','Характеристика','Значение','Единица'),
      row('Автономия',a.time.upper_minutes?'Нижняя граница интервала':'Расчётное время',a.time.minutes??'Нет данных','мин'),
      ...(a.time.upper_minutes?[row('Автономия','Верхняя граница интервала',a.time.upper_minutes,'мин')]:[]),
      row('Напряжение','Номинальное напряжение линейки',a.nominal,'В'),
      row('Масса батарей','Без корпуса и принадлежностей',data.battery?data.battery.kg*a.total:'Нет данных','кг'),
      ...group('Комплектация'),header('Наименование','Модель и параметры','Количество','Единица'),
      ...items.map(entry=>{
        const r=amountRow(entry);
        const source=entry[0]==='Сумма длин перемычек'?[wires,'G']:entry[0]==='Сумма длин выводов'?[outputs,'E']:
          entry[0]==='Сумма длин до ИБП'&&feeders?[feeders,'E']:null;
        if(source&&source[0].rows.at(-1)?.kind==='sum'){
          const [sheet,key]=source;
          r.cells[2]=formula("'"+sheet.name+"'!"+key+(sheet.rows.length+4),sheet.rows.at(-1).cells[key.charCodeAt(0)-66].v);
          r.cells[3]='мм';
          r.kind='sum';
        }
        return r;
      })]};
  const sheets=[summary,params];
  if(jumpers.length)sheets.push(wires);
  sheets.push(outputs);
  if(feeders)sheets.push(feeders);
  if(layout.length)sheets.push(places);
  if(parts.length)sheets.push(list('Состав стеллажа','YELLOW. Детали в комплекте стеллажа',
      [26,68,20,16],['Артикул детали','Наименование','На 1 стеллаж','Всего'],parts.map(([id,name,per,total],i)=>[
        id,name,per,formula('D'+(i+6)+"*'Спецификация'!D"+(summary.rows.findIndex(r=>r.cells?.[0]==='Стеллаж')+5),total)])));
  return sheets;
}
export function comparison(result,p,filters){
  const records=result.map(r=>[r.id,r.strings,r.series,r.minutes,r.box+(r.nonstandard?' (нестандартный)':''),r.levels,r.boxes,r.area,
    r.weight,r.price,r.batteryKg,r.section,r.length,r.protection,r.uncertain?'Уточнить защиту в ТКО':'Предварительно']);
  return [list('Сравнение','YELLOW. Сравнение решений',
    [22,12,12,15,26,12,12,13,13,17,14,13,15,21,25],
    ['АКБ','Линеек','АКБ в линейке','Автономия, мин','Корпус','Ярусов','Корпусов','Площадь, м²','Масса, кг','Цена, ₽','Масса АКБ, кг','Сечение, мм²','Длина, мм','Защита линейки / общая','Статус'],
    records,{3:'decimal',7:'fine',8:'decimal',9:'decimal',10:'decimal'},1),
    parameters(p,[...group('Условия сравнения'),...filters.map(x=>row(...x)),
      row('Отсутствующие значения','Пустые поля означают, что для расчёта недостаточно данных.')])];
}
