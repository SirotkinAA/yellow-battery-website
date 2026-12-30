"""Drawing geometry, applicability matrix and preliminary load checks."""
import unittest
from copy import deepcopy
from itertools import product
from ru_calculator.core import reference, placements, calculate, read, ROOT
from ru_calculator.jumper_routes import widths, arrange, pins, routing, solve, distance
from ru_calculator.partner import run

CAT = reference()
RACKS = CAT['racks']
DATA = read(ROOT/'data/calculator/leaflets-v1.json')
P = dict(load=60, unit='kW', minutes=15, efficiency=95, series=40, strings=1,
         temperature=25, cutoff=1.75, gap=10, clearance=30, factor=1, split=False, topology='two')
X2 = '1974-5E-PGL 4-11-X2'
SHARED = '1974-5E-PGL 4-18'


def options(battery, catalog=RACKS, **kwargs):
    rows = placements(battery, dict(P, **kwargs), dict(strings=1), catalog, [])['rack']
    return {o['id']: o for o in rows}


class TestRacks(unittest.TestCase):
    def setUp(self):
        self.calc = calculate(P, DATA, catalog=CAT)
        self.b = self.calc['battery']

    def test_drawings(self):
        self.assertEqual(len(self.calc['rackReview']),25)
        models = {r['id']:r for r in RACKS['racks']}
        self.assertEqual(len(models),25)
        self.assertEqual(set(models), set(CAT['parts']['kits']))
        self.assertEqual(sum(m['geometry']['braceReview'] for m in models.values()),6)
        for level in range(2,7):
            code = f'1974-{level}E-PGL 4-11-X2'
            self.assertEqual(models[code]['dimensions'],[2156,940,652.5+442*(level-2)])
            self.assertEqual(CAT['parts']['kits'][code]['САУ.КСС.000СБ'],4)
            self.assertEqual(models[code]['load_kg'],1200*level)
        self.assertEqual(models[X2]['weight_kg'],255.06)
        self.assertEqual(models[SHARED]['geometry']['clear'],810)
        self.assertEqual(models[X2]['geometry']['clear'],952)
        # 2-4 tiers have only one populated column. Never duplicate a 4-11 capacity.
        for level in (2,3,4):
            code=f'1974-{level}E-PGL 4-11-X2'
            self.assertNotIn(code,options(self.b, series=1))
            self.assertIn(code,options(dict(self.b,size=[342,172,285]),series=1))

    def test_distinct_frames_and_partial_rows(self):
        for count in (1,2,3,5,7,10,14,17,25,39,40,41,43,61,83):
            for o in options(self.b,series=count,split=True).values():
                g=o['geometry']
                totals=list(map(sum,o['blocks']))
                self.assertLessEqual(max(totals)-min(totals),1)
                for block in o['blocks']:
                    self.assertEqual(len(block),min(sum(block),o['levels']))
                    self.assertEqual(block,sorted(block,reverse=True))
                    self.assertLessEqual(max(block)-min(block),1)
                for width in widths(o):
                    for mirror in (True,False):
                        cells=arrange(o,width,False,mirror)
                        self.assertEqual(len(cells),count)
                        left={}
                        bays=[[0]*len(g['centers']) for b in o['blocks']]
                        for cell in cells:
                            u,t,r,c=cell
                            i=c//(width//len(g['centers']))
                            bays[u][i]+=1
                            center=g['centers'][i]
                            px=next(pins(cell,0,o,self.b,10,dict(width=width,mirror=mirror,
                                                          between=0,pitch=g['pitch'])))[0]
                            x=px-self.b['pins']['minus'][0]-u*o['dimensions'][0]
                            self.assertGreaterEqual(x,center-g['clear']/2)
                            self.assertLessEqual(x+self.b['size'][0],center+g['clear']/2)
                            left.setdefault((u,t,r),[]).append(x)
                        for row in left.values():
                            row.sort()
                            self.assertTrue(all(b-a>=340 for a,b in zip(row,row[1:])))
                        self.assertTrue(all(max(s)-min(s)<=1 for s in bays))
                        if len(g['axes'])==4:
                            self.assertAlmostEqual(o['loads']['frame'],max(map(max,bays))*self.b['maxKg']/2)

    def test_equal_distribution_and_headroom(self):
        for code in (SHARED,X2):
            o=options(self.b)[code]
            self.assertEqual(o['blocks'],[[8]*5])
            self.assertEqual(o['links'],[30,5,4,0])
            self.assertEqual(o['loads']['tier'],243.08)
            self.assertEqual(o['loads']['bayTier'],121.54)
            self.assertEqual(o['height'],2214)
            self.assertEqual(options(self.b,height=2214)[code]['blocks'],[[8]*5])
            lower=options(self.b,height=2213)[code]
            self.assertEqual(lower['blocks'],[[10]*4])
            self.assertEqual(lower['height'],1978.5)
            self.assertEqual(lower['capacity'],64)
            self.assertNotIn(code,options(self.b,height=2213,series=65))
            self.assertEqual(options(self.b,series=43)[code]['blocks'],[[9,9,9,8,8]])
            for width in widths(o):
                for mirror in (False,True):
                    for vertical in (False,True):
                        cells=arrange(o,width,vertical,mirror)
                        for level in range(5):
                            for side in range(2):
                                self.assertEqual(sum(t==level and c//(width//2)==side for _,t,_,c in cells),4)

    def test_common_orientation_minimum(self):
        # Compare the solver with all shared patterns, including missing slots
        # on alternating sides and a partly occupied last tier.
        rack=options(self.b,series=23)[X2]
        self.assertEqual(rack['blocks'],[[5,5,5,4,4]])
        for vertical,mirror in product((False,True),repeat=2):
            route=routing(rack,self.b,10,1,dict(width=4,vertical=vertical,mirror=mirror))
            spec=route['layout']
            cells=arrange(rack,4,vertical,mirror)
            kinds=[2 if a[1]!=b[1] else int(a[2]!=b[2]) for a,b in zip(cells,cells[1:])]
            lengths,posts=solve(cells,kinds,rack,self.b,10,spec)
            slots=sorted({c[2:] for c in cells})
            selected={}
            for c,post in zip(cells,reversed(posts)):
                turn=tuple(pins(c,True,rack,self.b,10,spec))==post
                self.assertEqual(turn,selected.setdefault(c[2:],turn))
            def total(pattern):
                points=[tuple(pins(c,pattern[c[2:]],rack,self.b,10,spec)) for c in cells]
                return sum(distance(a[1],b[0],k,rack['dimensions'][1],spec,rack=True)[0]
                           for a,b,k in zip(points,points[1:],kinds))
            optimum=min(total(dict(zip(slots,bits))) for bits in product((0,1),repeat=len(slots)))
            self.assertEqual(sum(lengths),optimum)
            self.assertEqual(route['known_total_mm'],optimum)

    def test_load_filter_and_drawing_pitch(self):
        opt=options(self.b)
        self.assertEqual(opt[SHARED]['loads']['frame'],607.7)
        self.assertEqual(opt[X2]['loads']['frame'],303.85)
        self.assertEqual(opt[X2]['loads']['row'],60.77)
        self.assertEqual(opt[X2]['height'],2214)
        self.assertNotIn(X2,options(self.b,height=1978))
        self.assertEqual(opt['1974-5E-PGL 4-09']['height'],2214)
        for layout in (dict(pitch=443),dict(width=3),dict(rise=183)):
            with self.assertRaises(ValueError):
                routing(opt[X2],self.b,10,1,layout)
        self.assertIn(X2,options(dict(self.b,maxKg=122),series=1))
        self.assertNotIn(X2,options(dict(self.b,maxKg=122.01),series=1))
        weakened=deepcopy(RACKS)
        for r in weakened['racks']:
            r['geometry']['frameKg']=500
        self.assertNotIn(SHARED,options(self.b,weakened))
        self.assertIn(X2,options(self.b,weakened))
        for r in weakened['racks']:
            r['load_kg']=1200
        self.assertNotIn(X2,options(self.b,weakened))

    def test_partner(self):
        first=run(P,DATA,CAT)
        for code,frames in [(X2,4),(SHARED,3)]:
            req=dict(P,housing='rack:'+code+':5',selected=first['selected']['key'],revision=first['revision'])
            res=run(req,DATA,CAT)
            self.assertEqual(res['housing']['blocks'],[[8]*5])
            self.assertEqual(res['jumpers']['known_total_mm'],16280 if frames==4 else 14180)
            groups=res['jumpers']['groups']
            self.assertEqual(sum(g['quantity'] for g in groups if g['length_mm']==180),25)
            self.assertEqual([(g['length_mm'],g['quantity']) for g in groups if g['kind']=='row'],
                             [(180,20),(570 if frames==4 else 360,10)])
            self.assertEqual([(g['length_mm'],g['numbers']) for g in groups if g['kind']=='between_levels'],
                             [(1520,[8,16,24,32])])
            self.assertEqual([(g['length_mm'],g['numbers']) for g in groups if g['kind']=='between_rows'],
                             [(180,[4,12,20,28,36])])
            self.assertEqual(res['rack_check']['frames'],frames)
            self.assertTrue(res['rack_check']['preliminary'])
            self.assertEqual(res['rack_check']['brace_review'],frames==3)
            self.assertEqual(res['jumpers']['quantity'],39)
            self.assertEqual(res['rack_protection']['mode'],'box')
            for mode in ('end','vertical','box'):
                other=run(dict(req,rack_pvr=mode),DATA,CAT)
                self.assertEqual(other['rack_protection'],dict(mode=mode,devices=1,mounts=1,preliminary=True))
                self.assertEqual(other['jumpers'],res['jumpers'])
            for mode in ('cabinet',None,[]):
                with self.assertRaises(ValueError):
                    run(dict(req,rack_pvr=mode),DATA,CAT)
            with self.assertRaises(ValueError):
                run(dict(req,rack_pvr='vertical',housing='cabinet:БК800:4'),DATA,CAT)
            self.assertFalse(res['approved'])
