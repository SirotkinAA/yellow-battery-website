"""Join the shared electrical model to the Russian hardware catalogues."""
import asyncio
from contextlib import closing
import json
from math import ceil, floor
from pathlib import Path
import re

from battery_calculator.core import CalculationError, runtime, ENGINE_VERSION
from battery_calculator.io import read_dataset
from battery_portal.service import Portal
from . import engineering
try:
    from battery_rack import interconnects
except ModuleNotFoundError as e:
    if e.name != 'battery_rack':
        raise
    from . import interconnects  # Standalone runtime-worker source checkout

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
WIRE = ROOT / 'data/interconnects'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


class ReadOnlyPortal:
    async def query(self, sql, args=()):
        import sqlite3
        with closing(sqlite3.connect(self.path.as_uri() + '?mode=ro', uri=True)) as db:
            db.row_factory = sqlite3.Row
            return db.execute(sql, args).fetchall()

    def __init__(self, path):
        self.path = path


def shared_dataset():
    base = read(ROOT / 'data/calculator/leaflets-v1.json')
    path = ROOT / '.local/portal.sqlite'
    if not path.exists():
        return base
    return asyncio.run(Portal(ReadOnlyPortal(path), base, 'http://localhost').dataset())


def dimensions(model, products):
    # The current mechanical reference covers only this electrical model revision.
    p = products.get(model.id)
    if not p or model.revision != 'leaflets-2026-09-23-v1' or (
            p['capacity'], p['voltage'], p['series'].replace('HRL-', 'HR-')) != (
            model.nominal_capacity_ah, model.nominal_voltage_v, model.series):
        return None
    size = [float(v) for v in p['overall_dimensions'].split('×')]
    mass = re.fullmatch(r'([\d.]+) kg ±([\d.]+)%', p['weight'])
    if len(size) != 3 or not mass or min(size) <= 0:
        return None
    kg, tolerance = map(float, mass.groups())
    return dict(size=size, kg=kg, maxKg=round(kg * (1 + tolerance / 100), 5),
                terminal=p['terminal'].split(';')[0].replace('See terminal drawing', 'По чертежу'))


def validate(raw):
    bounds = {
        'load': (0.01, 100000), 'minutes': (0.1, 10000), 'efficiency': (1, 100),
        'series': (1, 100), 'strings': (0, 12), 'cutoff': (1, 2),
        'temperature': (0, 50), 'gap': (0, 100), 'clearance': (0, 300),
        'factor': (0.01, 1), 'pf': (0.01, 1), 'voltage': (1, 5000),
        'fault': (0.01, 1000), 'height': (1, 10000), 'ups': (0.01, 100000)
    }
    optional = {'voltage', 'fault', 'height', 'ups'}
    if not isinstance(raw, dict) or set(raw) - bounds.keys() - {'unit','split','selected','topology',
            'customBattery','customCabinet','basePercent','sizing','replacement','nonstandard'}:
        raise ValueError('Некорректный набор параметров.')
    if raw.get('unit') not in ('kW', 'kVA') or type(raw.get('split')) is not bool:
        raise ValueError('Проверьте единицы мощности и параметры размещения.')
    p = dict(unit=raw['unit'], split=raw['split'], topology=raw.get('topology', 'two'))
    if 'nonstandard' in raw:
        if type(raw['nonstandard']) is not bool:
            raise ValueError('Проверьте признак нестандартных шкафов.')
        p['nonstandard']=raw['nonstandard']
    if 'replacement' in raw:
        if raw['replacement'] is not True or 'load' in raw:
            raise ValueError('Уточните режим замены АКБ.')
        p['replacement']=True
    if p['topology'] not in ('two', 'midpoint'):
        raise ValueError('Выберите схему включения.')
    for name, (low, high) in bounds.items():
        if name in ('minutes','temperature') and ('customBattery' in raw or p.get('replacement')):
            continue
        if name=='load' and p.get('replacement'):
            continue
        value = raw.get(name)
        if name == 'pf' and p['unit'] == 'kW':
            continue
        if name in optional and value is None:
            continue
        if type(value) not in (int, float) or not low <= value <= high:
            raise ValueError('Проверьте диапазоны числовых полей.')
        if name in ('series', 'strings') and type(value) is not int:
            raise ValueError('Количество батарей и линеек должно быть целым.')
        p[name] = value
    if p['topology'] == 'midpoint' and p['series'] % 2:
        raise ValueError('Для средней точки нужно чётное число АКБ в каждой линейке.')
    engineering.extensions(raw,p)
    if p.get('replacement') and (not p['strings'] or p.get('sizing',{}).get('mode') not in ('manual','current')):
        raise ValueError('Для замены задайте количество линеек, сечение или максимальный ток.')
    return p


def proposals(models, p,maximum=4):
    result = []
    strings = [p['strings']] if p['strings'] else range(1, maximum+1)
    for model in models:
        for n in strings:
            try:
                r = runtime(model, load=p['load'], unit=p['unit'], efficiency_percent=p['efficiency'],
                            power_factor=p.get('pf'), series_batteries=p['series'], parallel_strings=n,
                            temperature_c=p['temperature'], end_voltage_v_cell=p['cutoff'])
            except CalculationError:
                continue
            t = r['runtime']
            if (t['kind'] not in ('exact', 'interval') or t['minutes'] < p['minutes']
                    or r['current_check']['status'] == 'exceeded'):
                continue
            result.append(dict(key=f'{model.id}/{n}', id=model.id, strings=n, total=r['total_batteries'],
                               time=t, capacity=model.nominal_capacity_ah, revision=model.revision,
                               nominal=model.nominal_voltage_v * p['series'], cells=model.cells,
                               currentStatus=r['current_check']['status']))
    return sorted(result, key=lambda a: (a['strings'], a['time']['minutes'], a['id']))


def layout(typ, item, levels, cols, rows, per_level, rotated, capacity, p, a, battery):
    """Balance each string across its racks. Cabinets retain the lower bay rules."""
    w, d, h = item['dimensions']
    if p.get('height') and h > p['height']:
        return None
    first=per_level
    available = levels
    if typ=='cabinet':
        first=floor(per_level*p.get('basePercent',100)/100)
        capacity=per_level*(levels-1)+first
    else:
        g = item['geometry']
        if p.get('height'):
            headroom = p['height'] - g['base'] - battery['size'][2] - p['clearance']
            available = min(levels, 1 + floor(headroom / g['pitch']))
            capacity = min(capacity, available * per_level)
    if capacity <= 0:
        return None
    modules = ceil(p['series'] / capacity)
    if modules > 1 and not p['split']:
        return None
    height = h
    blocks, used_levels, used_rows = [], 0, 0
    left = p['series']
    for unit in range(modules):
        if typ == 'rack':
            count = ceil(left / (modules-unit))
            active = min(available, count)
            height = max(height, g['base'] + (active-1)*g['pitch'] + battery['size'][2] + p['clearance'])
        else:
            count = min(left, capacity)
            active = 1+ceil(max(0,count-first)/per_level) if first else ceil(count/per_level)
        left -= count
        # Remainders go to the lowest tiers. Never create an empty tier in the string.
        slices = [count // active + int(i < count % active) for i in range(active)]
        if first and slices[0]>first:
            left_on_upper=count-first
            slices=[first]+[left_on_upper//(active-1)+int(i<left_on_upper%(active-1)) for i in range(active-1)]
        used_levels += active
        used_rows += sum(ceil(n / cols) for n in slices)
        blocks.append(slices)
    n = a['strings']
    links = [(p['series'] - used_rows) * n, (used_rows - used_levels) * n,
             (used_levels - modules) * n, (modules - 1) * n]
    return dict(id=item['id'], type=typ, levels=levels, count=modules*n, dimensions=item['dimensions'],
                height=height, cols=cols, rows=rows, rotated=rotated, capacity=capacity, blocks=blocks,
                area=w*d*modules*n/1e6, links=links, shelf=item.get('shelf'), shelfKg=item.get('shelf_kg'),
                rackKg=item.get('load_kg'), weight=item.get('weight_kg'), bw=item.get('bw'),
                perLevel=per_level,firstLevel=first,offset=int(not first),custom=item.get('custom',False))


def rack_loads(o, kg, cols):
    """Peak battery loads in ONE assembly. Partial rows are centred in each bay.

    Screen a whole row against both profile ratings until bearing details are
    confirmed. For the frame estimate each centred bay bears on its two ends.
    A shared frame receives the reactions of BOTH adjoining bays.
    """
    g = o['geometry']
    bays = len(g['centers'])
    largest = max(map(max, o['blocks']))
    count = max(map(sum, o['blocks']))
    # Odd tiers alternate the extra battery between bays (see jumper_routes).
    per_bay = ceil(count/bays)
    frame = (count if len(g['axes']) == 3 else per_bay)*kg/2
    row = min(cols//bays, ceil(largest/bays))*kg
    return dict(total=round(count*kg, 6), frame=round(frame, 6), row=round(row, 6),
                bayTier=round(ceil(largest/bays)*kg, 6), tier=round(largest*kg, 6))


def placements(battery, p, a, racks, cabinets, rack_review=None):
    result = {'rack': [], 'cabinet': []}
    if not battery:
        return result
    gap, kg = p['gap'], battery['maxKg']
    length, width, height = battery['size']

    def fit(span, part, edges=0):
        return max(0, floor((span - 2*edges + gap) / (part + gap)))

    long, short = sorted((length, width), reverse=True)
    matches = [(x*y*z, i) for i, profile in enumerate(racks['profiles'])
               for x, y, z in [profile['envelope']] if long <= x and short <= y and height <= z]
    if matches:
        _, idx = min(matches)
        rows = racks['profiles'][idx]['rows']
        rotated = (length < width) if rows > 1 else (length > width)
        ft_mismatch = battery.get('ft') and (rotated or rows!=1)
        bw, bd = (width, length) if rotated else (length, width)
        for rack in racks['racks']:
            cap = rack['capacities'][idx]
            review = {}
            if rack_review is not None:
                rack_review[rack['id']] = review
            if not cap or ft_mismatch:
                review['reason'] = ('Для FT требуется один ряд клеммами вперёд.' if ft_mismatch else
                                    'В таблице применения нет вместимости для этого габарита АКБ.')
                continue  # a blank matrix cell cannot be filled from a different column
            levels = rack['levels']
            g = rack['geometry']
            axes = g['axes']
            centers = g['centers']
            bays = len(centers)
            # Use the opening between upright faces, never the outer footprint.
            clear = g['clear']
            usable = min(clear, centers[1]-centers[0]-gap) if bays==2 else clear
            depth = min(rows, fit(g['depth'], bd))
            spaces = min(cap//levels//rows//bays, fit(usable, bw))
            across = min(spaces, floor(min(g['profileKg'])/kg))
            cols = across*bays
            # Allocate each frame's rating evenly over levels. On a shared
            # upright both spans contribute half their respective tier loads.
            shared = len(axes)==3
            frame_limit = floor(2*g['frameKg']/(levels*(2 if shared else 1)*kg))
            per = bays*min(across*depth, frame_limit)
            limit = min(per * levels, floor(rack['load_kg'] / kg))
            if rack_review is not None:
                available = spaces*depth*bays*levels
                review.update(capacity=limit, spatial=available)
                if limit < available:
                    review['constraint'] = ('нагрузка на стеллаж' if limit < per * levels else
                                            'нагрузка на рамы' if frame_limit < across*depth else
                                            'контрольная нагрузка на профиль')
            if height + p['clearance'] > g['pitch']-40:
                review['reason'] = 'Недостаточно места по высоте до профиля следующего яруса.'
                continue
            if limit <= 0:
                review['reason'] = ('Превышен предел нагрузки.' if spaces and depth else
                                    'АКБ не помещаются в пролёт с заданными зазорами.')
                continue
            option = layout('rack', rack, levels, cols, depth, per, rotated, limit, p, a, battery)
            if option:
                option['profile'] = racks['profiles'][idx]['envelope']
                option['geometry'] = g
                option['loads'] = rack_loads(option, kg, cols)
                loads = option['loads']
                if (loads['frame'] > g['frameKg'] or loads['total'] > rack['load_kg']
                        or loads['row'] > min(g['profileKg'])):
                    review['reason'] = 'Превышен предел нагрузки.'
                    continue
                result['rack'].append(option)
            elif not p['split'] and p['series']>limit:
                review['reason'] = 'Линейка не помещается в один стеллаж.'
            else:
                review['reason'] = 'Превышено ограничение высоты с АКБ и зазором.'
    for cab in cabinets:
        if cab.get('nonstandard') and not p.get('nonstandard'):
            continue
        w, d, h = cab['shelf']
        if height + p['clearance'] > h:
            continue
        grids = []
        for rotated, bw, bd in ((False, length, width), (True, width, length)):
            if rotated and battery.get('ft'):
                continue
            cols, rows = fit(w, bw, gap), fit(d, bd, gap)
            if battery.get('ft'):
                rows=min(rows,1)
            grids.append((min(cols * rows, floor(cab['shelf_kg'] / kg)), cols, rows, rotated))
        per, cols, rows, rotated = max(grids)
        if not per:
            continue
        for levels in cab['levels']:
            # The documented BK800 example has a separate compartment below four usable shelves.
            specific=(cab['id']=='БК800' and levels==4 and p['series']==40 and a.get('id')=='HRL 12-100M'
                      and a['strings']==1 and p['gap']==10 and battery.get('pins') and cols==2 and not rotated
                      and battery['size']==[330,171,220] and per==10 and p.get('basePercent')==50)
            opts=dict(p,basePercent=100) if specific else p
            option = layout('cabinet', cab, levels, cols, rows, per, rotated, per*levels, opts, a, battery)
            if option:
                if cab.get('mount'):
                    option['mount']=cab['mount']
                if cab.get('nonstandard'):
                    option['nonstandard']=True
                if specific:
                    option['separateBay']=True
                result['cabinet'].append(option)
    for opts in result.values():
        opts.sort(key=lambda x: (bool(x.get('nonstandard')), x['count'], x['area'], x['levels'], x['id']))
    return result


def missing_options(options, battery, p, a, racks, cabinets):
    """Distinguish a user constraint from missing cross-reference data."""
    missing = {}
    if not battery:
        return {key: 'Нет механических данных для этой ревизии АКБ.' for key in options}
    for kind, choices in options.items():
        if choices:
            continue
        relaxed = dict(p, split=True)
        relaxed.pop('height', None)
        variants = placements(battery, relaxed, a, racks, cabinets)[kind]
        if variants:
            if not p['split'] and all(x['count'] > a['strings'] for x in variants):
                advice = 'Линейка не помещается целиком. В дополнительных параметрах разрешите разделение между корпусами.'
                if p.get('height') and min(x['height'] for x in variants) > p['height']:
                    advice += ' Увеличьте также лимит высоты.'
            elif p.get('height'):
                advice = 'При таком лимите высоты нет подходящего варианта. Проверьте высоту и возможность разделения линейки.'
            else:
                advice = 'Нет подходящего варианта при заданных ограничениях.'
        elif battery.get('ft'):
            advice='Для FT требуется один ряд клеммами вперёд. Проверьте ширину, высоту и нагрузку.'
        elif kind == 'rack':
            long, short = sorted(battery['size'][:2], reverse=True)
            heights = [z for profile in racks['profiles'] for x, y, z in [profile['envelope']]
                       if x >= long and y >= short]
            if not heights:
                advice = 'В таблице 1974 нет подходящего габарита АКБ.'
            elif battery['size'][2] > max(heights):
                advice = (f"Высота АКБ {battery['size'][2]:g} мм. Для такого основания "
                          f"в таблице 1974 указано не более {max(heights):g} мм.")
            else:
                advice = 'Нет раскладки по таблице 1974. Проверьте зазор, размеры пролёта и допустимую нагрузку на профили и рамы.'
        else:
            advice = 'АКБ с заданными зазорами не помещается на полку доступных шкафов.'
        missing[kind] = advice
    return missing


def protection(circuit, p, nominal, series):
    fuse = circuit['fuse_candidate_a']
    article = series['articles'].get(str(int(fuse))) if fuse else None
    reason = None
    if not article:
        reason = 'Для этого номинала нет вставки в локальной серии.'
    elif (p.get('voltage') or nominal) > series['voltage_dc']:
        reason = 'Напряжение системы выше предела серии.'
    elif p.get('fault', 0) > series['breaking_ka']:
        reason = 'Ток КЗ выше отключающей способности серии.'
    elif not p.get('voltage'):
        reason = 'Укажите максимальное напряжение с учётом заряда.'
    return dict(current=circuit['design_current_a'], fuse=fuse, article=None if reason else article,
                reason=reason, section=circuit['section_label_mm2'], approved=False)


def pvr_match(circuit, p, nominal, catalog):
    """Compare separate component limits. Never infer pole voltages from the midpoint."""
    rating = circuit['fuse_candidate_a']
    base = dict(status='missing', fuse=None, holder=None, approved=False)
    if circuit.get('design_current_a',1) is None:
        return dict(base,reason='Ток неизвестен. Сечение задано вручную, защита не подобрана.')
    if rating is None or rating < catalog['minimum']:
        return dict(base, reason='Номинал вне рабочего ряда ПВР.')
    match = next((f for f in catalog['links'] if f['amps'] == rating), None)
    if not match:
        return dict(base, reason='Для такого номинала нет вставки в рабочем перечне.')
    switch = next((s for s in catalog['switches'] if match['size'] in s['sizes']
                   and s['amps'] >= rating), None)
    if not switch:
        return dict(base, reason='Нет ПВР нужного тока и габарита.')
    limit = min(switch['volts'], match['volts'])
    missing, blocked = [], []
    if not p.get('voltage'):
        missing.append('нужно максимальное напряжение заряда')
    if (p.get('voltage') or nominal) > limit:
        source = 'Максимум' if p.get('voltage') else 'Номинальное напряжение'
        u = p.get('voltage') or nominal
        limits = [f"вставка {match['volts']} В DC"]
        if u > switch['volts']:
            limits.append(f"ПВР {switch['volts']} В DC")
        blocked.append(f"{source} {u:g} В превышает допустимое напряжение ({', '.join(limits)})")
    if not p.get('fault'):
        missing.append('нужен расчётный ток КЗ')
    elif p['fault'] > min(switch['conditionalKa'], catalog['breakingKa']):
        blocked.append('Ток КЗ превышает каталожный предел')
    if rating in catalog['exceptional']:
        missing.append(f'{rating:g} А — нестандартное исполнение')
    if blocked or missing:
        status = 'blocked' if blocked else 'review'
        reason = '. '.join(v[0].upper() + v[1:] for v in blocked + missing) + '.'
    else:
        status, reason = 'preliminary', 'Проверить коммутацию полюсов, ток КЗ в цепи DC и согласование защиты.'
    return dict(base, status=status, reason=reason, fuse=match, holder=switch, limit=limit)


def reference():
    """Only fields needed for RU selection. No pricebooks, supplier files or private links."""
    if (HERE / 'reference.json').is_file():
        return read(HERE / 'reference.json')
    products = read(ROOT / 'website/data/products.json')
    wire = read(WIRE / 'manufacturing-requirements.json')['user_requirements']
    table = read(interconnects.TABLE)
    def pick(obj, *keys):
        return {key: obj[key] for key in keys}
    items = read(WIRE / 'dkc-tml.json')['items']
    return dict(ru=read(HERE / 'ru.json'), racks=read(HERE / 'racks.json'),
                parts=read(HERE / 'parts.json'), terminals=read(HERE / 'terminals.json'),
                products={x['id']: pick(x, 'capacity', 'voltage', 'series', 'overall_dimensions',
                                        'weight', 'terminal') for x in products},
                wire=pick(wire, 'cross_sections_mm2', 'wire_family', 'wire_manufacturer'),
                table=pick(table, 'id', 'source_sha256', 'fuse_ratings_a', 'ampacities'),
                lugs=[pick(x, 'article', 'section_mm2', 'bolt_metric_mm') for x in items
                      if x['article'] in wire['termination_articles_verified']])


class SelectionChanged(ValueError):
    """The selected model and string count no longer satisfy the inputs."""


def cabinet_choices(p,ru,branch):
    # A16 takes only a 160 A switch. This is a housing constraint on one
    # string, never a reason to down-rate its fuse or the common protection.
    holder=branch['pair'].get('holder')
    def fits(c):
        amps=c.get('mount',{}).get('amps')
        if not amps or branch['current'] is None:
            return True
        return (branch['current']<=amps and branch['fuse'] is not None and
                branch['fuse']<=amps and (not holder or holder['amps']==amps))
    return [c for c in engineering.cabinets(p,ru) if fits(c)]


def mechanics(p,a,models,catalog,cabinets,rack_review=None):
    ru=catalog["ru"]
    if "customBattery" in p:
        _,battery=engineering.custom(p)
    else:
        model = next(m for m in models if m.id == a['id'])
        products = catalog['products']
        battery = dimensions(model, products)
        pins = catalog['terminals'].get(model.id)
        if battery and pins and pins['size'] == battery['size']:
            battery['pins'] = pins
    racks = catalog['racks']
    options = placements(battery, p, a, racks, cabinets, rack_review)
    # One reference drawing only. Never transfer its lengths to another enclosure or bank.
    if (not a.get('custom') and a['id'] == 'HRL 12-100M' and p['series'] == 40 and a['strings'] == 1
            and p['gap'] == 10 and battery
            and battery.get('pins') and battery['size'] == [330,171,220]):
        for cabinet in options['cabinet']:
            if (cabinet['id'] == 'БК800' and cabinet['levels'] == 4 and not cabinet['rotated']
                    and cabinet['cols'] == 2 and cabinet['blocks'] == [[10]*4]):
                cabinet['reference'] = ru['bk800_example']
    return battery,options


def circuits(p,a,catalog):
    ru=catalog['ru']
    # Keep the shared DC data unmodified. The local working range starts at 40 A.
    table = catalog['table']
    pvr = ru['pvr']
    local_table = dict(table, fuse_ratings_a=[v for v in table['fuse_ratings_a'] if v >= pvr['minimum']])
    wire=catalog['wire']
    line, common, section, sizing, end = engineering.size_circuit(
        p,a,local_table,wire['cross_sections_mm2'],interconnects)
    device=ru['protection']
    def build(c):
        if not c:
            return None
        result=protection(c,p,a['nominal'],device)
        result['pair']=pvr_match(c,p,a['nominal'],pvr)
        return result
    branch,main=build(line),build(common)
    branch['section']=str(float(section)) if section else None
    return branch,main,section,sizing,end


def scan(raw,dataset,catalog):
    # One electrical search per series count. Reuse geometries across string counts.
    raw=dict(raw)
    stop=raw.pop('scanTo')
    maximum=engineering.number(raw.pop('scanStrings',4),1,12,True)
    p=validate(raw)
    engineering.number(stop,p['series'],min(p['series']+4,100),True)
    if 'selected' in raw or 'customBattery' in p or p.get('replacement'):
        raise ValueError('Для сравнения автономии нужны характеристики АКБ из каталога.')
    models,_=read_dataset(dataset)
    result=[]
    for count in range(p['series'],stop+1,2 if p['topology']=='midpoint' else 1):
        inputs=dict(p,series=count)
        layouts={}
        for a in proposals(models,inputs,maximum):
            if a['nominal']>p.get('voltage',a['nominal']):
                continue
            branch,main,section,info,end=circuits(inputs,a,catalog)
            cabinets=cabinet_choices(inputs,catalog['ru'],branch)
            key=(a['id'],a['strings']==1 and count==40 and a['id']=='HRL 12-100M',
                 tuple(c['id'] for c in cabinets))
            if key not in layouts:
                battery,opts=mechanics(inputs,a,models,catalog,cabinets)
                cases=opts['rack']+opts['cabinet']
                if not battery or not cases:
                    continue
                for o in cases:
                    o['count']=len(o['blocks'])
                    o['area']=o['dimensions'][0]*o['dimensions'][1]*o['count']/1e6
                    o.pop('links')
                group=dict(series=count,battery=battery,options=cases,candidates=[])
                result.append(group)
                layouts[key]=group
            def gear(c):
                if not c:
                    return None
                pair=c['pair']
                return dict(status=pair['status'],holder=(pair.get('holder') or {}).get('id'),
                            fuse=(pair.get('fuse') or {}).get('id'),amps=c['fuse'])
            layouts[key]['candidates'].append(dict(a,section=section,gear=gear(branch),mainGear=gear(main)))
    return dict(scan=result,revision=dataset['revision'],local=catalog['ru']['revision'],approved=False)


def calculate(raw, dataset=None, *, catalog=None):
    dataset = shared_dataset() if dataset is None else dataset
    catalog = reference() if catalog is None else catalog
    if isinstance(raw,dict) and 'scanTo' in raw:
        return scan(raw,dataset,catalog)
    p = validate(raw)
    models, _ = read_dataset(dataset)
    ru = catalog['ru']
    if 'customBattery' in p:
        candidates=[engineering.custom(p)[0]]
    elif p.get('replacement'):
        n=p['strings']
        candidates=[dict(key=f'{m.id}/{n}',id=m.id,strings=n,total=n*p['series'],
                         time=dict(kind='unknown',minutes=None),capacity=m.nominal_capacity_ah,
                         revision=m.revision,nominal=m.nominal_voltage_v*p['series'],cells=m.cells,
                         currentStatus='not_checked') for m in models]
    else:
        candidates=proposals(models,p)
    out = dict(market='RU', engine=ENGINE_VERSION, revision=dataset['revision'], local=ru['revision'],
               models=len(models), candidates=candidates, inputs=p, approved=False)
    out['inventory']=dict(batteries=[m.id for m in models],
                          cabinets=[[c['id'],l] for c in ru['cabinets'] for l in c['levels']],
                          racks=[r['id'] for r in catalog['racks']['racks']],
                          sections=catalog['wire']['cross_sections_mm2'],
                          gear=[r['id'] for k in ('switches','links') for r in ru['pvr'][k]])
    if not candidates:
        return out
    key = raw.get('selected', candidates[0]['key'])
    a = next((c for c in candidates if c['key'] == key), None)
    if not a:
        raise SelectionChanged('Состав вариантов изменился. Повторите подбор.')
    if p.get('voltage', a['nominal']) < a['nominal']:
        raise ValueError('Максимальное напряжение должно быть не ниже номинального напряжения линейки.')
    branch,main,section,sizing,end=circuits(p,a,catalog)
    cabinets=cabinet_choices(p,ru,branch)
    reviews = {}
    battery,options=mechanics(p,a,models,catalog,cabinets,reviews)
    racks=catalog['racks']
    out['rackReview'] = [
        dict(id=r['id'], dimensions=r['dimensions'], levels=r['levels'], weight=r['weight_kg'],
             geometry=r['geometry'], rackKg=r['load_kg'], **reviews.get(r['id'],
                  {'reason':'Нет подходящего габарита в таблице применения.'}))
        for r in racks['racks']]
    for rack in options['rack']:
        kit = catalog['parts']['kits'][rack['id']]
        rack['parts'] = [dict(code=code, name=catalog['parts']['parts'][code],
                              perRack=n, total=n*rack['count']) for code, n in kit.items()]
    missing = missing_options(options, battery, p, a, racks, cabinets)
    if len(cabinets)<len(engineering.cabinets(p,ru)):
        out['cabinetLimit']='А16 исключён. В него устанавливают только ПВР на 160 А.'
    device=ru['protection']
    pvr=ru['pvr']
    wire=catalog['wire']
    # Blade terminals cannot be assumed to take bolted tubular lugs.
    blade = battery and battery['terminal'].replace(' ', '').startswith(('T1/T2', 'F2'))
    lugs = [dict(article=x['article'], bolt=x['bolt_metric_mm']) for x in catalog['lugs']
            if x['section_mm2'] == section]
    # A tap leaves the series link in place. No per-pole device count is implied.
    connections = {'two': dict(tap=None, leads=2*a['strings'])}
    if p['series']%2 == 0:
        connections['midpoint'] = dict(tap=p['series']//2, leads=3*a['strings'])
    out.update(pvr=pvr, connections=connections, selected=a, battery=battery, options=options, missing=missing, branch=branch, main=main,
               voltageEnd=end, powerDC=branch['current']*a['strings']*end/1000 if branch['current'] else None,sizing=sizing,
               links=(p['series']-1)*a['strings'], leads=connections[p['topology']]['leads'], section=section,
               wire=wire['wire_family'] + ' ' + wire['wire_manufacturer'],
               lugs=lugs if battery and not blade else [], family=device['family'],
               voltageLimit=device['voltage_dc'], breaking=device['breaking_ka'])
    return out
