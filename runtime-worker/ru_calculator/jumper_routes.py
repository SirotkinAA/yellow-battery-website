"""Server equivalent of the RU plan.js and routes.js default terminal routing."""
from math import ceil, hypot


KINDS = ('row', 'between_rows', 'between_levels', 'between_housings')


def widths(o):
    largest = max(max(box) for box in o['blocks'])
    return list(range(min(o['cols'], largest), ceil(largest / o['rows']) - 1, -1))


def arrange(o, cols, vertical, mirror):
    cells = []
    for unit, box in enumerate(o['blocks']):
        for tier, count in enumerate(box):
            layer = []
            for i in range(count):
                row, col = divmod(i, cols)
                major, minor = (col, row) if vertical else (row, col)
                order = (major, -minor if major % 2 else minor)
                layer.append((order, (unit, tier, row, cols-1-col if mirror else col)))
            cells.extend(cell for _, cell in sorted(layer, reverse=bool(tier % 2)))
    return cells


def pins(cell, flip, o, battery, gap, spec):
    unit, tier, row, col = cell
    l, w, h = battery['size']
    dx, dy = (w, l) if o['rotated'] else (l, w)
    width, depth = o['dimensions'][:2]
    bx = (width - o['cols']*(dx+gap) + gap)/2 + col*(dx+gap)
    by = (depth - o['rows']*(dy+gap) + gap)/2 + row*(dy+gap)
    shift = unit * (width + (spec['between'] or 0))
    for pole in ('minus', 'plus'):
        x, y = battery['pins'][pole]
        if flip:
            x, y = l-x, w-y
        if o['rotated']:
            x, y = w-y, x
        yield x+bx+shift, y+by, tier*spec['pitch']+h


def distance(a, b, kind, depth, spec):
    if kind == 3 and spec['between'] is None:
        return None, 0
    x, y, z = a
    u, v, t = b
    rise = spec['rise']
    if kind < 2:
        raw = rise + hypot(x-u, y-v) + rise
    else:
        side = spec['side']
        front = side == 'front' or (side == 'near' and y+v <= depth)
        outer = -rise if front else depth+rise
        raw = rise + abs(y-outer) + abs(z-t) + abs(x-u) + abs(v-outer) + rise
    return ceil((raw+spec['allowance']) / spec['step']-1e-10)*spec['step'], raw


def lengths(cells, kinds, o, battery, gap, spec):
    if not battery.get('pins'):
        return [None]*len(kinds)
    # Minimize rounded total, then actual total, then the number of 180° turns.
    states = range(2 if spec['flip'] else 1)
    variants = [[tuple(pins(c, f, o, battery, gap, spec)) for f in states] for c in cells]
    scores = [(0, 0, f) for f in states]
    steps = []
    for i, kind in enumerate(kinds):
        layer = []
        for end in states:
            choices = []
            for start, (total, raw, turns) in enumerate(scores):
                length, exact = distance(variants[i][start][1], variants[i+1][end][0],
                                         kind, o['dimensions'][1], spec)
                # Integer micrometres avoid runtime-specific ties in symmetric layouts.
                choices.append(((total+(length or 0), raw+int(exact*1000+0.5), turns+end), start, length))
            layer.append(min(choices, key=lambda x: x[0]))
        scores = [item[0] for item in layer]
        steps.append(layer)
    end = min(states, key=lambda i: scores[i])
    result = []
    for layer in reversed(steps):
        _, end, length = layer[end]
        result.append(length)
    return result[::-1]


def routing(o, battery, gap, strings, layout):
    h = battery['size'][2]
    pitch = o['shelf'][2] if o['shelf'] else 442
    spec = dict(width=widths(o)[0], vertical=False, mirror=False, flip=True, side='near',
                between=None, pitch=pitch, rise=min(20, pitch-h), allowance=50, step=10)
    if not isinstance(layout, dict) or set(layout)-spec.keys():
        raise ValueError('Недопустимые параметры раскладки.')
    spec.update(layout)
    if (type(spec['width']) is not int or spec['width'] not in widths(o)
            or any(type(spec[k]) is not bool for k in ('vertical','mirror','flip'))
            or spec['side'] not in ('front','back','near')):
        raise ValueError('Проверьте ширину, порядок обхода и сторону раскладки.')
    for k, low, high in [('pitch', h, 5000), ('rise', 0, 500), ('allowance', 0, 5000),
                         ('step', 1, 1000), ('between', 0, 100000)]:
        v = spec[k]
        if k == 'between' and v is None:
            continue
        if type(v) not in (int,float) or not low <= v <= high or (k == 'step' and type(v) is not int):
            raise ValueError('Проверьте размер в мм для layout.' + k)
    span = (o['levels']-1)*spec['pitch']
    top = h + spec['rise']
    if ((any(len(b)>1 for b in o['blocks']) and spec['pitch'] < top)
            or span + (top if o['shelf'] else 0) > o['dimensions'][2]
            or (o['shelf'] and o['shelf'][2] < top)):
        raise ValueError('При заданном шаге или подъёме трасса выходит за габариты корпуса.')
    cells = arrange(o, spec['width'], spec['vertical'], spec['mirror'])
    kinds = [3 if a[0]!=b[0] else 2 if a[1]!=b[1] else 1 if a[2]!=b[2] else 0
             for a, b in zip(cells, cells[1:])]
    values = lengths(cells, kinds, o, battery, gap, spec)
    groups = {}
    # Keep physical packing and its tie-breaks unchanged. Number the links
    # from L+ so link i is i (−) to i+1 (+), also between housings.
    for i, key in enumerate(zip(reversed(kinds), reversed(values)), 1):
        groups.setdefault(key, []).append(i)
    rows = [dict(kind=KINDS[k], length_mm=v, quantity=len(numbers)*strings, numbers=numbers)
            for (k,v),numbers in sorted(groups.items(), key=lambda a: (a[0][0], a[0][1] or 0))]
    return dict(layout=spec, groups=rows, unknown=values.count(None)*strings,
                known_total_mm=sum(v or 0 for v in values)*strings)
