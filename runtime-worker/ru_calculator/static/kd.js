import {kdModel,kdPages} from './kd-pages.js';
import {dwg,dxf,pdf,prepare,resources} from './kd-format.js';
import {pack} from './excel.js';

// Do not include contact data, stock, pricing, catalogues or the full calculator response.
export async function makeKD(input){
  const doc=kdModel(input);
  const assets=await resources();
  if(doc.tip)doc.tip={...doc.tip,dimensions_mm:assets.dims[doc.tip.article]};
  const pages=kdPages(doc).map(p=>prepare(p,assets));
  const content=pdf(pages,assets);
  const files={'YELLOW-KD.pdf':content};
  for(const p of pages){
    files['DWG/'+p.name+'.dwg']=dwg(p,assets);
    files['DXF/'+p.name+'.dxf']=dxf(p,assets);
  }
  const design=new Map(doc.groups.map(g=>[g.code,g.design]));
  const rows=[['Линейка','№ связи','Обозначение','От АКБ (-)','К АКБ (+)','Узел','Принято, мм','Трасса, мм','Основание']];
  for(let i=1;i<=doc.strings;i++)for(const r of doc.links)
    rows.push([i,r.num,design.get(r.code),r.from.num,r.to.num,r.node?'N':'',r.value,r.trace,r.source]);
  files['connections.csv']='\uFEFF'+rows.map(row=>row.join(';')).join('\r\n');
  files['review.json']=JSON.stringify({status:'review_only',rack_pvr:doc.rackMount,assembly_count:doc.assemblyCount,items:doc.items.map(g=>({
    designation:g.design,quantity:g.qty,lead:g.lead||null,origin:g.origin||null,
    ...(g.ups?{destination:'ИБП',poles:g.poles,shared:doc.ups.shared,requested_cut_mm:g.value,
      section_basis:g.section?'jumpers':'project',ups_lug:g.tip,pvr_holder:doc.ups.holder,pvr_fastener:doc.ups.pvr}:{}),
    reference_mm:g.value,basis:g.source,section_mm2:g.ups?g.section:g.lead?null:doc.section,
    lug:g.lead?null:doc.tip?.article??null,marking:null,finished_length_mm:null,tolerance_mm:null,
    wire_cut_mm:null,lug_angle_deg:g.lead?null:0,
    proposed_cut_tolerance_ranges_mm:g.ranges?.length??[],
    proposed_angle_tolerance_range_deg:g.ranges?.angle??null,approved:false
  }))},null,2);
  files['README.txt']='\uFEFF'+[
    'YELLOW   /   КД НА ПЕРЕМЫЧКИ   /   '+doc.day,
    'Проект для согласования. Не для изготовления и монтажа.',
    '',doc.box+'   /   '+doc.model+'   /   '+doc.order,
    doc.strings+' лин. по '+doc.series+' АКБ. Общее количество кабельных сборок — '+doc.assemblyCount+' шт.',
    'Межбатарейные перемычки — '+doc.qty+' шт. Выводы от АКБ до ПВР — '+doc.leadQty+' шт.',
    'Сводная ведомость, схема соединений, сборочные чертежи А3 и отдельные спецификации А4.',
    'Схемы и номера перемычек повторяются для каждой линейки. Количество в комплекте суммарное.',
    'Обозначения YB.PM, YB.VD'+(doc.ups?' и YB.UP':'')+' действуют только в данном комплекте. Артикулы 1С не присваиваются.',
    ...(doc.ups?['Кабели от ПВР до ИБП, '+doc.ups.qty+' шт., всего '+doc.ups.total+' мм. '+doc.ups.origin+'.',
      doc.ups.sectionNote,...doc.ups.cuts.map(c=>c.pole+' / '+c.value+' мм / '+(c.section?c.section+' мм²':'сечение по проекту')),
      'Длины и наконечники ИБП заданы пользователем. Проверить сечение, крепёж ПВР, трассу и допуски.']:[]),
    'На выводы к ПВР с известной длиной даны отдельные листы. Выводы без размеров в состав не включены.',
    'connections.csv содержит номера связей, review.json содержит параметры для согласования.',
    doc.rackMount?'Размещение ПВР (условно) · '+doc.rackMount+'. Проверить по проекту.':'Проверить место установки ПВР.',
    'Размер для сверки относится к отрезу провода до опрессовки. Межосевой размер сборки не задан.',
    'Диапазоны величин симметричных допусков в review.json приведены для согласования. При 400 мм указаны обе группы.',
    'Уточнить полярность и крепёж клемм, трассы, опрессовку, конкретные допуски и раскрой.',
    'Знак ! отмечает замер короче расчётной трассы. Неизвестные длины исключены из суммы.',
    '', 'Общий PDF, отдельные листы DWG и DXF, А3 и А4. В модели CAD единица равна 1 мм на листе.',
    'Изображения условные. Не снимать с рисунков размеры для изготовления.',
    'Для CAD используется шрифт Arial. Если лист не виден, выберите «Показать всё».',
    'Правила расчёта '+doc.revision
  ].join('\r\n');
  files['font-license.txt']=assets.license;
  const zip=await pack(files,'application/zip');
  const name=('YELLOW-KD-'+doc.box+'-'+doc.model+'-'+doc.strings+'x'+doc.series+(doc.ups?'-UPS':''))
    .replace(/[^\p{L}\d._-]+/gu,'-');
  return {doc,name,pages:pages.length,zip,book:new Blob([content],{type:'application/pdf'})};
}
