"""Server equivalent of the RU plan.js and routes.js default terminal routing."""
from collections import Counter
from math import ceil, hypot


KINDS = ('row', 'between_rows', 'between_levels', 'between_housings')


def widths(o):
    largest = max(max(box) for box in o['blocks'])
    bays = len(o['geometry']['centers']) if o.get('geometry') else 1
    maximum = min(o['cols'], ceil(largest/bays)*bays)
    return list(range(maximum, ceil(largest / o['rows']) - 1, -bays))


def left_count(box, tier, n, mirror):
    """Split the partial row. Only a preceding odd tier changes the extra side."""
    right_extra = (sum(box[:tier]) % 2) ^ int(mirror)
    return (n + 1 - right_extra) // 2


def arrange(o, cols, vertical, mirror):
    cells = []
    for unit, box in enumerate(o['blocks']):
        for tier, count in enumerate(box):
            layer = []
            for i in range(count):
                row, col = divmod(i, cols)
                if o.get('geometry') and len(o['geometry']['centers'])==2:
                    col += cols//2-left_count(box, tier, min(cols, count-row*cols), False)
                major, minor = (col, row) if vertical else (row, col)
                order = (major, -minor if major % 2 else minor)
                layer.append((order, (unit, tier, row, cols-1-col if mirror else col)))
            alternate = o.get('type') != 'rack' and tier % 2 == 1
            cells.extend(cell for _, cell in sorted(layer, reverse=alternate))
    return cells


def pins(cell, flip, o, battery, gap, spec):
    unit, tier, row, col = cell
    l, w, h = battery['size']
    dx, dy = (w, l) if o['rotated'] else (l, w)
    width, depth = o['dimensions'][:2]
    bx = (width - spec['width']*(dx+gap) + gap)/2 + col*(dx+gap)
    if o.get('geometry'):
        centers = o['geometry']['centers']
        cols = spec['width']
        n = min(cols, o['blocks'][unit][tier]-row*cols)
        bay = int(len(centers)==2 and col>=cols//2)
        left = left_count(o['blocks'][unit],tier,n,spec['mirror']) if len(centers)==2 else n
        start = cols//2 if bay else cols//2-left
        if len(centers)==1:
            start = cols-n if spec['mirror'] else 0
        occupied = n-left if bay else left
        bx = centers[bay] + (col-start-occupied/2)*(dx+gap) + gap/2
        # Keep whole support pitches when centring a partially occupied tier.
        row += (o['rows']-ceil(o['blocks'][unit][tier]/cols))//2
    by = (depth - o['rows']*(dy+gap) + gap)/2 + row*(dy+gap)
    shift = unit * (width + (spec['between'] or 0))
    for pole in ('minus', 'plus'):
        x, y = battery['pins'][pole]
        if flip:
            x, y = l-x, w-y
        if o['rotated']:
            x, y = w-y, x
        yield x+bx+shift, y+by, tier*spec['pitch']+h


def distance(a, b, kind, depth, spec, rack=False):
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
    rounded = ceil((raw+spec['allowance']) / spec['step']-1e-10)*spec['step']
    if rack and kind < 2 and rounded == 170 and 180 % spec['step'] == 0:
        rounded = 180
    return rounded, raw


def rack_turns(cells, kinds, variants, depth, spec):
    """Choose one orientation per (row, column) across all tiers in a string.

    Number the slots from L+ like the browser. Each real jumper is scored
    once when both slots are known, including returns between unequal tiers.
    Keep only decisions used by a later link when merging equivalent prefixes.
    """
    slots = {}
    indices = [slots.setdefault(cell[2:], len(slots)) for cell in reversed(cells)]
    indices.reverse()
    counts = Counter(indices)
    groups = [[] for _ in slots]
    last = list(range(len(slots)))
    for i, kind in enumerate(kinds):
        a, b = indices[i:i+2]
        end = max(a, b)
        start = min(a, b)
        last[start] = max(last[start], end)
        groups[end].append((i, a, b, kind))
    # Rounded length, exact length in micrometres, turns, then L+ slot order.
    best = {(): (0, 0, 0, ())}
    for j, group in enumerate(groups):
        keep = [k for k in range(j+1) if last[k] > j]
        choices = {}
        for cost, raw, turns, prefix in best.values():
            for f in (0, 1):
                bits = prefix + (f,)
                total, exact = cost, raw
                for i, a, b, kind in group:
                    mm, trace = distance(variants[i][bits[a]][1], variants[i+1][bits[b]][0],
                                         kind, depth, spec, rack=True)
                    total += mm or 0
                    exact += int(trace*1000+0.5)
                score = (total, exact, turns + f*counts[j], bits)
                key = tuple(bits[k] for k in keep)
                if key not in choices or score < choices[key]:
                    choices[key] = score
        best = choices
    pattern = best[()][3]
    return [pattern[k] for k in indices]


def solve(cells, kinds, o, battery, gap, spec):
    if not battery.get('pins'):
        return [None]*len(kinds), [None]*len(cells)
    # Minimize rounded total, then actual total, then the number of 180° turns.
    states = range(2 if spec['flip'] else 1)
    variants = [[tuple(pins(c, f, o, battery, gap, spec)) for f in states] for c in cells]
    if o.get('type') == 'rack' and spec['flip']:
        turns = rack_turns(cells, kinds, variants, o['dimensions'][1], spec)
        posts = [pair[f] for pair, f in zip(variants, turns)]
        values = [distance(posts[i][1], posts[i+1][0], kind, o['dimensions'][1], spec, rack=True)[0]
                  for i, kind in enumerate(kinds)]
        return values, posts[::-1]
    scores = [(0, 0, f) for f in states]
    steps = []
    for i, kind in enumerate(kinds):
        layer = []
        for end in states:
            choices = []
            for start, (total, raw, turns) in enumerate(scores):
                length, exact = distance(variants[i][start][1], variants[i+1][end][0],
                                         kind, o['dimensions'][1], spec, rack=o.get('type')=='rack')
                # Integer micrometres avoid runtime-specific ties in symmetric layouts.
                choices.append(((total+(length or 0), raw+int(exact*1000+0.5), turns+end), start, length))
            layer.append(min(choices, key=lambda x: x[0]))
        scores = [item[0] for item in layer]
        steps.append(layer)
    end = min(states, key=lambda i: scores[i])
    result,posts = [],[variants[-1][end]]
    for i in range(len(steps)-1,-1,-1):
        layer=steps[i]
        _, end, length = layer[end]
        result.append(length)
        posts.append(variants[i][end])
    return result[::-1],posts


def lead_routes(o,battery,cells,posts,s,tap,drawing=None):
    """Same floor datum, front uprights and fixed body centres as routes.js.
    Cells and oriented terminal pairs are already ordered from L+ to L−.
    """
    m=o.get('mount')
    width,_,height=o['dimensions']
    if m:
        available=height-(o['levels']-1)*s['pitch']-battery['size'][2]
        if m.get('side'):
            base=min(m['base'],available-s['rise'])
            y=m['y']
        else:
            base=min(460-(s['pitch'] if o['levels']==5 else 0),available-55)
            y=m['depth']-75/2
        z0=max(0,base)+o.get('offset',0)*s['pitch']
        edge=min(34,max(16,width*.029))/2

    def one(name,index,pole):
        unit,tier,*_=cells[index]
        row=dict(lead=name,battery=index+1,pole='plus' if pole else 'minus',
                 housing=unit+1,level=tier+1+o.get('offset',0),front_post=None,
                 path_mm=None,allowance_mm=None,length_mm=None,basis='unknown')
        if not m or not posts[index] or (unit and s['between'] is None):
            return row
        x,depth,z=posts[index][pole]
        left=unit*(width+(s['between'] or 0))
        right=x-left>width/2
        post=left+(width-edge if right else edge)
        raw=(s['rise']+abs(depth-edge)+abs(x-post)+abs(z+z0+s['rise']-m['axis'])+
             abs(post-m['x'])+abs(y-edge))
        allowance=s.get('leadAllowance') if not drawing else None
        estimate=ceil((raw+(allowance or 0))/s['step']-1e-10)*s['step']
        return dict(row,front_post='right' if right else 'left',path_mm=round(raw,6),
                    allowance_mm=allowance,length_mm=drawing[name] if drawing else estimate,
                    basis='drawing' if drawing else 'pvr_center')

    rows=[one('plus',0,1)]
    if tap:
        minus=one('neutral',tap-1,0)
        plus=one('neutral',tap,1)
        use_minus=drawing or s['neutral']=='minus' or (s['neutral']=='auto' and
                  minus['path_mm'] is not None and
                  (plus['path_mm'] is None or minus['path_mm']<=plus['path_mm']))
        rows.append(minus if use_minus else plus)
    rows.append(one('minus',len(cells)-1,0))
    return rows


def tree_leads(o,battery,gap):
    spec=dict(pitch=o['shelf'][2],rise=min(20,o['shelf'][2]-battery['size'][2]),
              width=2,between=None,step=10)
    cells=[(0,tier,i if i<5 else 9-i,int(i>=5)) for tier in range(4) for i in range(10)]
    posts=[tuple(pins(c,True,o,battery,gap,spec)) for c in cells]
    return lead_routes(o,battery,cells,posts,spec,20,o['reference']['leads_mm'])


def routing(o, battery, gap, strings, layout, tap=None):
    h = battery['size'][2]
    pitch = o.get('geometry',o.get('mount',{})).get('pitch',o['shelf'][2] if o['shelf'] else 442)
    spec = dict(width=widths(o)[0], vertical=False, mirror=False, flip=True, side='near',
                between=None, pitch=pitch, rise=min(20, (o['shelf'][2] if o['shelf'] else pitch)-h),
                allowance=50, step=10,leadAllowance=None,neutral='auto')
    if not isinstance(layout, dict) or set(layout)-spec.keys():
        raise ValueError('Недопустимые параметры раскладки.')
    spec.update(layout)
    if (type(spec['width']) is not int or spec['width'] not in widths(o)
            or any(type(spec[k]) is not bool for k in ('vertical','mirror','flip'))
            or spec['side'] not in ('front','back','near')
            or spec['neutral'] not in ('auto','minus','plus')):
        raise ValueError('Проверьте ширину, порядок обхода и сторону раскладки.')
    for k, low, high in [('pitch', h, 5000), ('rise', 0, 500), ('allowance', 0, 5000),
                         ('step', 1, 1000), ('between', 0, 100000), ('leadAllowance',0,5000)]:
        v = spec[k]
        if k in ('between','leadAllowance') and v is None:
            continue
        if type(v) not in (int,float) or not low <= v <= high or (k == 'step' and type(v) is not int):
            raise ValueError('Проверьте размер в мм для layout.' + k)
    span = (o['levels']-1)*spec['pitch']
    top = h + spec['rise']
    if o.get('geometry') and (spec['pitch'] != pitch or top > pitch-40):
        raise ValueError('Проверьте шаг по чертежу и зазор до профиля следующего яруса.')
    if ((any(len(b)>1 for b in o['blocks']) and spec['pitch'] < top)
            or span + (top if o['shelf'] else 0) > o['dimensions'][2]
            or (o['shelf'] and o['shelf'][2] < top)):
        raise ValueError('При заданном шаге или подъёме трасса выходит за габариты корпуса.')
    cells = arrange(o, spec['width'], spec['vertical'], spec['mirror'])
    kinds = [3 if a[0]!=b[0] else 2 if a[1]!=b[1] else 1 if a[2]!=b[2] else 0
             for a, b in zip(cells, cells[1:])]
    values,posts = solve(cells, kinds, o, battery, gap, spec)
    groups = {}
    # Keep physical packing and its tie-breaks unchanged. Number the links
    # from L+ so link i is i (−) to i+1 (+), also between housings.
    for i, key in enumerate(zip(reversed(kinds), reversed(values)), 1):
        groups.setdefault(key, []).append(i)
    rows = [dict(kind=KINDS[k], length_mm=v, quantity=len(numbers)*strings, numbers=numbers)
            for (k,v),numbers in sorted(groups.items(), key=lambda a: (a[0][0], a[0][1] or 0))]
    return dict(layout=spec, groups=rows, unknown=values.count(None)*strings,
                lead_routes=lead_routes(o,battery,cells[::-1],posts,spec,tap),
                known_total_mm=sum(v or 0 for v in values)*strings)
