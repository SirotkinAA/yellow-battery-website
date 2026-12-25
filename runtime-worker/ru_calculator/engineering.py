"""RU engineering inputs. No implicit discharge curve for a third-party battery."""
import re
from math import isfinite


def number(x, low, high, whole=False):
    if (type(x) not in (int, float) or not low <= x <= high
            or not isfinite(x) or (whole and type(x) is not int)):
        raise ValueError('Проверьте диапазон значений в настройках подбора.')
    return x


def obj(x, required, optional=()):
    if not isinstance(x,dict) or not set(required)<=x.keys() or set(x)-set(required)-set(optional):
        raise ValueError('Проверьте состав дополнительных параметров.')
    return x


def label(value):
    if not isinstance(value,str) or not re.fullmatch(r'[\wА-Яа-яЁё][\wА-Яа-яЁё ./(),×+–-]{0,47}',value):
        raise ValueError('Для модели используйте буквы, цифры, дефис или пробел.')
    return value.strip()


def size(v):
    if not isinstance(v,list) or len(v)!=3:
        raise ValueError('Ожидается три размера в мм.')
    return [number(x,10,10000) for x in v]


def extensions(raw,p):
    if 'basePercent' in raw:
        p['basePercent']=number(raw['basePercent'],0,100,True)
    if 'sizing' in raw:
        s=obj(raw['sizing'],['mode'],['ratedKw','amps','section','orderKw'])
        mode=s['mode']
        if mode not in ('load','nominal','current','manual'):
            raise ValueError('Выберите способ определения сечения.')
        out={'mode':mode}
        if 'ratedKw' in s or mode=='nominal':
            out['ratedKw']=number(s.get('ratedKw'),0.01,100000)
        if 'orderKw' in s:
            out['orderKw']=number(s['orderKw'],0.01,100000)
        for key,m in [('amps','current'),('section','manual')]:
            if mode==m:
                out[key]=number(s.get(key),0.01,100000)
            elif key in s:
                raise ValueError('Параметр не относится к выбранному режиму.')
        p['sizing']=out
    if 'customBattery' in raw:
        b=obj(raw['customBattery'],['name','size','kg','capacity','cells','ft'],['minus','plus'])
        if type(b['ft'])!=bool or not p['strings']:
            raise ValueError('Для своей АКБ задайте число линеек и ориентацию.')
        bat=dict(name=label(b['name']),size=size(b['size']),kg=number(b['kg'],.01,10000),
                 capacity=number(b['capacity'],.01,100000),cells=number(b['cells'],1,24,True),ft=b['ft'])
        if 'minus' in b or 'plus' in b:
            for k in ('minus','plus'):
                if not isinstance(b.get(k),list) or len(b[k])!=2:
                    raise ValueError('Задайте координаты обеих клемм.')
                x,y=b[k]
                bat[k]=[number(x,0,bat['size'][0]),number(y,0,bat['size'][1])]
                if bat['ft'] and y>bat['size'][1]/2:
                    raise ValueError('Для FT клеммы должны находиться у передней стороны.')
            if sum((a-b)**2 for a,b in zip(bat['minus'],bat['plus']))<1:
                raise ValueError('Клеммы не могут совпадать.')
        p['customBattery']=bat
    if 'customCabinet' in raw:
        c=obj(raw['customCabinet'],['name','dimensions','levels','shelf','shelfKg'],['kg'])
        cab=dict(name=label(c['name']),dimensions=size(c['dimensions']),levels=number(c['levels'],1,20,True),
                 shelf=size(c['shelf']),shelfKg=number(c['shelfKg'],.1,100000))
        if 'kg' in c:
            cab['kg']=number(c['kg'],.01,100000)
        if any(s>d for s,d in zip(cab['shelf'],cab['dimensions'])) or cab['levels']*cab['shelf'][2]>cab['dimensions'][2]:
            raise ValueError('Размеры полок или суммарная высота ярусов превышают габариты шкафа.')
        p['customCabinet']=cab


def cabinets(p,ru):
    if 'customCabinet' not in p:
        return ru['cabinets']
    c=p['customCabinet']
    return [dict(id='Свой шкаф · '+c['name'],dimensions=c['dimensions'],shelf=c['shelf'],
                 levels=[c['levels']],shelf_kg=c['shelfKg'],weight_kg=c.get('kg'),custom=True)]


def custom(p):
    b=p['customBattery']
    n=p['strings']
    a=dict(key='custom/'+str(n),id=b['name'],strings=n,total=n*p['series'],capacity=b['capacity'],
           time=dict(kind='unknown',minutes=None),nominal=2*b['cells']*p['series'],cells=b['cells'],
           currentStatus='not_checked',custom=True)
    bat=dict(size=b['size'],kg=b['kg'],maxKg=b['kg'],terminal='FT' if b['ft'] else 'Уточнить',
             ft=b['ft'],custom=True)
    if 'plus' in b:
        bat['pins']=dict(size=b['size'],minus=b['minus'],plus=b['plus'],basis='manual',polarityAssumed=False)
    return a,bat


def size_circuit(p,a,table,allowed,interconnects):
    s=p.get('sizing',{'mode':'load'})
    n=a['strings']
    end=p['series']*a['cells']*p['cutoff']
    kw=p.get('load',0)*p.get('pf',1)
    rated=s.get('ratedKw')
    order=s.get('orderKw')
    design=max(kw,rated or 0,order or 0)
    to_amps=1000/(p['efficiency']/100)/end/n
    load_current=kw*to_amps
    floor_current=design*to_amps
    current=max(floor_current,s.get('amps',0))
    warnings=[]
    if p.get('replacement'):
        warnings.append('Замена без проверки автономии и допустимого тока АКБ. Сверьте модель и ток с паспортом.')
    if order and (not rated or abs(order-rated)>.001):
        warnings.append('Сверьте номинал с заказом. Взято наибольшее из заданных значений мощности.')
    if rated and rated<kw:
        warnings.append('Нагрузка превышает номинал ИБП. Проверьте исходные данные.')
    if not rated and not order:
        warnings.append('Номинал ИБП не задан. Перед заказом сверить с мощностью ИБП.')
    if s.get('amps',current)+1e-8<floor_current:
        warnings.append('Заданный ток ниже расчётного. Использован больший ток.')
    if not current:
        section=s.get('section')
        if not p.get('replacement') or section not in allowed:
            raise ValueError('Выберите сечение из рабочего ряда.')
        warnings.append('Замена по заданному сечению. Без исходного тока сечение и защита не проверены.')
        branch=dict(design_current_a=None,fuse_candidate_a=None,section_label_mm2=None)
        info=dict(mode='manual',requested=section,minimum=None,loadCurrent=None,current=None,
                  conflict=False,warnings=warnings,nominalKw=None,orderKw=None)
        return branch,branch if n>1 else None,section,info,end
    branch=interconnects.cable_candidate(current,1,p['factor'],table)
    main=interconnects.cable_candidate(current*n,1,p['factor'],table) if n>1 else None
    ratings={float(r['section_label_mm2']):r['ampacity_a']*p['factor']
             for r in table['ampacities'] if re.fullmatch(r'[0-9.]+',r['section_label_mm2'])}
    fuse=branch['fuse_candidate_a']
    needed=next((x for x in sorted(allowed) if fuse and ratings.get(x,0)>fuse),None)
    section=s.get('section',needed)
    if section is not None and section not in allowed:
        raise ValueError('Выберите сечение из рабочего ряда.')
    conflict=not needed or not section or ratings.get(section,0)<=fuse
    if conflict:
        warnings.append('Сечение не прошло проверку по таблице. Нужен расчёт ТКО.')
        section=None
    info=dict(mode=s['mode'],requested=s.get('section'),minimum=needed,loadCurrent=load_current,
              current=current,conflict=conflict,warnings=warnings,nominalKw=rated,orderKw=order)
    return branch,main,section,info,end
