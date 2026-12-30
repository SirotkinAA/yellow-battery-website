"""Versioned read-only RU partner calculation, separate from portal exports and kit sessions."""
from hashlib import sha256
import json
import re

from battery_calculator.__main__ import reject_constant, unique_object
from battery_calculator.core import CalculationError, ENGINE_VERSION
from battery_portal.service import PortalError
from .core import calculate, rack_loads, SelectionChanged
from .jumper_routes import routing, widths, tree_leads

PATH = '/partner-api/v1/calculate'
SCOPE = 'calculate:ru'
MAX_BYTES = 8192
RULES = 'ru-api-1.9'
RACK_PVR = {'box': 'Отдельный шкаф предохранителей', 'end': 'Торцевая панель',
            'vertical': 'Общая вертикальная панель'}
API_COOKIE = '__Secure-YellowCalc'


def key_headers(headers):
    """REG.RU drops Authorization. Accept one explicit server-to-server API cookie.

    Never set this cookie, use portal cookies as authentication, or accept an
    ambient browser request in cookie mode. The same key scope applies to both.
    """
    values = [part.strip().partition('=')[2] for part in headers.get('cookie','').split(';')
              if part.strip().partition('=')[0] == API_COOKIE]
    bearer = headers.get('authorization','')
    if not values:
        return {'authorization':bearer}
    if (len(values)!=1 or bearer or headers.get('origin')
            or not re.fullmatch(r'ylw_[A-Za-z0-9_-]{43}',values[0])):
        raise PortalError(403,'Проверьте способ передачи ключа расчёта.')
    return {'authorization':'Bearer '+values[0]}


def catalog_reference():
    # The worker bundles only allowlisted technical fields. Source checkouts use the same set.
    try:
        from .bundle import CATALOG
    except ModuleNotFoundError as e:
        if e.name != 'ru_calculator.bundle':
            raise
        from .core import reference
        return reference()
    return CATALOG


def revision(dataset, catalog):
    source = [RULES, ENGINE_VERSION, dataset['dataset_id'], dataset['revision'], catalog]
    return sha256(json.dumps(source, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def candidate(c):
    return dict(key=c['key'], model=c['id'], strings=c['strings'], quantity=c['total'],
                runtime_min=c['time']['minutes'], capacity_ah=c['capacity'],
                current_check=c['currentStatus'])


def option(o):
    return dict(key=f"{o['type']}:{o['id']}:{o['levels']}", kind=o['type'], model=o['id'],
                quantity=o['count'], levels=o['levels'], dimensions_mm=o['dimensions'],
                height_mm=o['height'], widths=widths(o), blocks=o['blocks'],
                nonstandard=o.get('nonstandard',False),required_pvr_a=o.get('mount',{}).get('amps'))


def protection(c):
    if not c:
        return None
    pair = c['pair']
    result = dict(status=pair['status'], reason=pair['reason'], current_a=c['current'],
                  fuse_a=c['fuse'], holder_code=None, fuse_code=None)
    if pair['status'] == 'preliminary':
        result.update(holder_code=pair['holder']['id'], fuse_code=pair['fuse']['id'])
    return result


class Conflict(Exception):
    pass


def run(request, dataset, catalog):
    if set(request)&{'customBattery','scanTo','replacement'}:
        raise ValueError('Механическая проверка сторонних АКБ и поиск по диапазону доступны в интерфейсе.')
    extra = {'revision','housing','layout','rack_pvr'}
    mode = request.get('rack_pvr','box')
    if 'rack_pvr' in request and (not isinstance(mode,str) or mode not in RACK_PVR or
                                  not str(request.get('housing','')).startswith('rack:')):
        raise ValueError('Укажите для выбранного стеллажа rack_pvr из box, end, vertical.')
    raw = {k:v for k,v in request.items() if k not in extra}
    for key in ('selected','housing','revision'):
        if key in request and (not isinstance(request[key], str) or not 1 <= len(request[key]) <= 160
                               or not request[key].isprintable()):
            raise ValueError('Некорректный идентификатор ' + key)
    if 'topology' not in request:
        raise ValueError('Укажите схему включения topology.')
    if 'selected' in request and 'revision' not in request:
        raise ValueError('Верните revision из ответа на подбор.')
    if 'housing' in request and 'selected' not in request:
        raise ValueError('Укажите выбранную АКБ в selected.')
    if 'layout' in request and 'housing' not in request:
        raise ValueError('Для раскладки укажите housing.')
    if raw.get('unit') == 'kW' and 'pf' in raw:
        raise ValueError('Передавайте pf только для kVA.')
    rev = revision(dataset, catalog)
    if 'revision' in request and request['revision'] != rev:
        raise Conflict('Версия данных изменилась. Выполните новый подбор.')
    data = calculate(raw, dataset, catalog=catalog)
    out = dict(schema_version='1', status='selection', approved=False, revision=rev,
               source=dict(engine=ENGINE_VERSION, batteries=data['revision'], hardware=data['local'], rules=RULES),
               inputs=data['inputs'], candidates=[candidate(c) for c in data['candidates']],
               selected=None, options=[], housing=None, items=[], parts=[], jumpers=None,
               connection=None, protection=None, warnings=[])
    if not out['candidates']:
        if 'selected' in raw:
            raise Conflict('Вариант АКБ недоступен. Повторите подбор.')
        out.update(status='no_match', warnings=['Нет подходящих АКБ при заданных параметрах.'])
        return out
    a = data['selected']
    choices = [(option(o), o) for rows in data['options'].values() for o in rows]
    if raw['topology'] == 'midpoint':
        for choice, original in choices:
            if original.get('reference'):
                choice['pattern'] = original['reference']['pattern']
    link = data['connections'][raw['topology']]
    out.update(selected=candidate(a), options=[x for x,_ in choices],
               connection=dict(jumpers=data['links'], leads=data['leads'], tap_after=link['tap']),
               protection=dict(branch=protection(data['branch']), main=protection(data['main'])))
    warnings = out['warnings']
    if data.get('cabinetLimit'):
        warnings.append(data['cabinetLimit'])
    if 'sizing' in raw:
        warnings.extend(data['sizing']['warnings'])
    warnings.append('Предварительный расчёт. Требуется проверка ТКО до заказа и изготовления.')
    if a['currentStatus'] == 'not_checked':
        warnings.append('Предельный ток АКБ не проверен.')
    for kind, reason in data['missing'].items():
        warnings.append(('Стеллажи. ' if kind=='rack' else 'Шкафы. ') + reason)
    for name, label in [('branch','Линейка'), ('main','Общая цепь')]:
        circuit = out['protection'][name]
        if circuit:
            warnings.append(label + '. ' + circuit['reason'])
    if 'housing' not in request:
        return out
    chosen = next((pair for pair in choices if pair[0]['key']==request['housing']), None)
    if not chosen:
        raise Conflict('Корпус недоступен для этой АКБ. Обновите варианты.')
    item, o = chosen
    out.update(status='configured', housing=item,
               items=[dict(kind='battery', code=a['id'], quantity=a['total']),
                      dict(kind=o['type'], code=o['id'], levels=o['levels'], quantity=o['count'])],
               parts=[dict(code=p['code'], name=p['name'], per_rack=p['perRack'], quantity=p['total'])
                      for p in o.get('parts', [])])
    if o['type'] == 'rack':
        out['rack_protection'] = dict(mode=mode, mounts=1 if mode=='vertical' else a['strings'],
                                      devices=a['strings'], preliminary=True)
        warnings.append(RACK_PVR[mode]+'. Проверить вместимость, крепление и длины выводов. '
                        'Узел защиты не входит в перечень деталей стеллажа.')
        if o['geometry']['braceReview']:
            warnings.append('Укосины требуют сверки. В конфигураторе четыре комплекта, на чертеже два.')
        warnings.append('Рамы рассчитаны при равномерном опирании. С профилем сопоставлена масса ряда в пролёте. '
                        'Проверить опирание АКБ и коэффициент 0,95. Дополнительно он не применён.')
    if item['nonstandard']:
        warnings.append('Непрайсовое исполнение. Крепление ПВР и длины выводов по проекту.')
    if item['required_pvr_a']:
        warnings.append('А16. Только ПВР 160 А. Сверьте крепление с RBK_000 и габариты шкафа с КД.')
    pins = data['battery'].get('pins', {})
    layout = request.get('layout', {})
    if isinstance(layout,dict) and 'pattern' in layout:
        if not item.get('pattern') or layout != {'pattern':item['pattern']}:
            raise ValueError('Пример БК800 требует подходящего корпуса, схемы с N и фиксированной раскладки.')
        ref = o['reference']
        groups = [dict(kind=kind, length_mm=mm, quantity=len(numbers), numbers=numbers)
                  for kind, mm, numbers in (
                      ('row', ref['turn_mm'], [5,15,25,35]),
                      ('between_rows', ref['diagonal_mm'], [k for k in range(1,40) if k % 5]),
                      ('between_levels', ref['level_mm'], [10,20,30]))]
        j = dict(layout=layout, groups=groups, unknown=0, leads_mm=ref['leads_mm'],
                 lead_routes=tree_leads(o,data['battery'],data['inputs']['gap']),
                 known_total_mm=sum(g['quantity']*g['length_mm'] for g in groups))
        warnings.append('БК800, пример по чертежу. Нумерация от L+ снизу, полярность и длины требуют сверки.')
    else:
        j = routing(o, data['battery'], data['inputs']['gap'], a['strings'], layout, link['tap'])
        if not j['layout']['flip']:
            warnings.append('Без разворота АКБ проверьте обход соседних клемм. Длины рассчитаны по прямым участкам.')
    j.update(numbering='plus_to_minus', section_mm2=data['section'], wire=data['wire'], terminal_basis=pins.get('basis'),
             polarity_assumed=pins.get('polarityAssumed'), quantity=data['links'])
    out['jumpers'] = j
    if o['type']=='rack':
        g = o['geometry']
        m = rack_loads(o, data['battery']['maxKg'], j['layout']['width'])
        out['rack_check'] = dict(bays=len(g['centers']), frames=len(g['axes']), clear_mm=g['clear'],
            rack_kg=m['total'], rack_limit_kg=o['rackKg'], peak_frame_kg=m['frame'], frame_limit_kg=g['frameKg'],
            peak_tier_kg=m['tier'], peak_bay_tier_kg=m['bayTier'], peak_row_kg=m['row'],
            h_profile_limit_kg=g['profileKg'][0], c_profile_limit_kg=g['profileKg'][1],
            brace_review=g['braceReview'], preliminary=True)
    if o.get('mount'):
        warnings.append('Выводы одной линейки оценены по передним стойкам до центра ПВР. Сверьте запас и точки подключения.')
        if len(o['blocks'])>1:
            warnings.append('ПВР условно в первом шкафу. Для переходов нужен зазор корпусов.')
    if link['tap']:
        warnings.append('Клемму отвода N подтвердить по проекту.')
    if not data['section']:
        warnings.append('Нет подтверждённого сечения одиночного провода.')
    if j['unknown']:
        warnings.append('Есть неизвестные длины. Проверьте клеммы и расстояние между корпусами.')
    if pins.get('polarityAssumed'):
        warnings.append('Подтвердите полярность клемм.')
    warnings.append('Длины оценочные. Силовые выводы в метраж не входят.')
    return out


async def dispatch_calculation(portal, method, headers, body):
    def fail(status, code, message):
        return status, dict(schema_version='1', error=code, message=message), {}
    if method != 'POST':
        return fail(405,'method_not_allowed','Используйте POST.')
    if len(body) > MAX_BYTES:
        return fail(413,'body_too_large','Предел запроса 8192 байта.')
    if headers.get('content-type','').split(';')[0].strip().lower() != 'application/json':
        return fail(415,'json_required','Ожидается application/json.')
    try:
        user = await portal.api_user(key_headers(headers))
        if json.loads(user['scopes']) != [SCOPE]:
            return fail(403,'forbidden','Для расчёта нужен отдельный ключ calculate:ru.')
        try:
            request = json.loads(body.decode('utf-8-sig'), parse_constant=reject_constant,
                                 object_pairs_hook=unique_object)
            if not isinstance(request, dict):
                raise ValueError
        except (ValueError, CalculationError, RecursionError, OverflowError):
            return fail(400,'invalid_json','Ожидается объект JSON в UTF-8 без повторов полей.')
        dataset = await portal.dataset()
        if not dataset:
            raise PortalError(503,'Нет базы АКБ.')
        catalog = catalog_reference()
        try:
            result = run(request, dataset, catalog)
        except (Conflict, SelectionChanged) as exc:
            return fail(409,'stale_selection',str(exc))
        except CalculationError:
            return fail(503,'unavailable','Справочник АКБ временно недоступен.')
        except (ValueError, OverflowError) as exc:
            return fail(400,'invalid_input',str(exc)[:240])
        await portal.audit(user['id'],'api_calculate_ru',user['key_id'],
                           {'status': result['status'], 'revision': result['revision']})
        return 200,result,{}
    except PortalError as exc:
        codes = {401:'unauthorized',403:'forbidden',429:'rate_limit'}
        if exc.status in codes:
            return fail(exc.status,codes[exc.status],exc.message)
    except Exception:
        # Never pass database, session or catalogue internals through the integration.
        pass
    return fail(503,'unavailable','Сервис расчёта временно недоступен.')
