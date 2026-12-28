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
  files['README.txt']='\uFEFF'+[
    'YELLOW   /   КД НА ПЕРЕМЫЧКИ   /   '+doc.day,
    'Проект для согласования. Не для изготовления и монтажа.',
    '',doc.box+'   /   '+doc.model+'   /   '+doc.order,
    doc.strings+' лин. по '+doc.series+' АКБ. Межбатарейные перемычки, всего '+doc.qty+' шт.',
    'Выпуск содержит сводную ведомость, соединения по номерам, схемы ярусов и чертежи исполнений.',
    'Схемы и номера перемычек повторяются для каждой линейки. Количество в комплекте суммарное.',
    'Позиции П01 и далее действуют только в данном комплекте. Они не являются артикулами 1С.',
    'Выводы L+, L- и N показаны справочно, отдельно от межбатарейных перемычек.',
    'Уточнить полярность и крепёж клемм, базу длины, трассы, цвет, углы, опрессовку, допуски и раскрой.',
    'Знак ! отмечает замер короче расчётной трассы. Неизвестные длины исключены из суммы.',
    '', 'Общий PDF, отдельные листы DWG и DXF, А3. В модели CAD единица равна 1 мм на листе.',
    'Изображения условные. Не снимать с рисунков размеры для изготовления.',
    'Для CAD используется шрифт Arial. Если лист не виден, выберите «Показать всё».',
    'Правила расчёта '+doc.revision
  ].join('\r\n');
  files['font-license.txt']=assets.license;
  const zip=await pack(files,'application/zip');
  const name=('YELLOW-KD-'+doc.box+'-'+doc.model+'-'+doc.strings+'x'+doc.series)
    .replace(/[^\p{L}\d._-]+/gu,'-');
  return {doc,name,pages:pages.length,zip,book:new Blob([content],{type:'application/pdf'})};
}
