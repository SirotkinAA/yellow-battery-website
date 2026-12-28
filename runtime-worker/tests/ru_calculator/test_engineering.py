import unittest
from pathlib import Path
import json
from ru_calculator.core import calculate,reference

BASE=Path(__file__).resolve().parents[2]
DATA=json.loads((BASE/'data/calculator/leaflets-v1.json').read_text())
CAT=reference()
P=dict(load=60,unit='kW',minutes=15,efficiency=95,series=40,strings=1,temperature=25,
       cutoff=1.75,gap=10,clearance=30,factor=1,split=False,basePercent=50,topology='midpoint')
FT=dict(name='Example FT',size=[130,510,200],kg=29,capacity=100,cells=6,ft=True,
        minus=[12,22],plus=[110,22])
BOX=dict(name='Test',dimensions=[1500,750,1900],shelf=[1430,700,330],levels=5,shelfKg=320,kg=100)

def calc(**kw):
    return calculate(dict(P,**kw),DATA,catalog=CAT)

class Engineering(unittest.TestCase):
    def test_a16_uses_string_holder_and_nonstandard_is_opt_in(self):
        fixed=dict(series=16,load=20,voltage=240,basePercent=100,selected='HRL 12-90M/1')
        d=calc(**fixed)
        side=next(o for o in d['options']['cabinet'] if o['id']=='А16')
        self.assertEqual(side['mount']['amps'],160)
        self.assertEqual(side['mount']['pitch'],280)
        self.assertEqual(side['dimensions'],[895,610,1288])
        self.assertEqual(side['mount']['drawing'],[893,608,1273])
        big=calc(**fixed,sizing=dict(mode='current',amps=180))
        self.assertGreater(big['branch']['fuse'],160)
        self.assertNotIn('А16',[o['id'] for o in big['options']['cabinet']])
        self.assertIn('160',big['cabinetLimit'])
        parallel=calc(**dict(fixed,load=40,strings=2,selected='HRL 12-90M/2'))
        self.assertGreater(parallel['main']['fuse'],160)
        self.assertIn('А16',[o['id'] for o in parallel['options']['cabinet']])
        for g in calc(series=16,load=30,strings=0,scanTo=16,scanStrings=3,split=True)['scan']:
            self.assertFalse(any(o.get('nonstandard') for o in g['options']))
            if any(o['id']=='А16' for o in g['options']):
                self.assertTrue(all(c['gear']['amps']<=160 for c in g['candidates']))

    def test_sizing(self):
        d=calc()
        b=calc(sizing=dict(mode='nominal',ratedKw=80,orderKw=95))
        self.assertEqual(d['selected'],b['selected'])
        self.assertGreater(b['section'],d['section'])
        self.assertAlmostEqual(b['branch']['current'],95000/.95/420)
        self.assertTrue(b['sizing']['warnings'])
        c=calc(sizing=dict(mode='current',amps=240),strings=2)
        self.assertEqual(c['branch']['current'],240)
        self.assertEqual(c['main']['current'],480)
        self.assertEqual(calc(sizing=dict(mode='current',amps=10))['section'],d['section'])
        bad=calc(sizing=dict(mode='manual',section=6))
        self.assertTrue(bad['sizing']['conflict'])
        self.assertEqual(bad['sizing']['minimum'],35)
        self.assertIsNone(bad['section'])
        self.assertFalse(bad['lugs'])
        self.assertEqual(calc(sizing=dict(mode='manual',section=70))['section'],70)
        for opt in (dict(mode='current'),dict(mode='manual',section=23),dict(mode='nominal'),dict(mode='manual',section=True),dict(mode='load',amps=100)):
            with self.assertRaises(ValueError):calc(sizing=opt)

    def test_replacement(self):
        p={k:v for k,v in P.items() if k not in ('load','minutes','temperature')}
        for mode,extra in [('manual',dict(section=16)),('current',dict(amps=145))]:
            r=calculate(dict(p,replacement=True,sizing=dict(mode=mode,**extra),selected='HRL 12-100M/1'),DATA,catalog=CAT)
            self.assertEqual(r['selected']['time']['minutes'],None)
            self.assertEqual(r['branch']['current'],extra.get('amps'))
            self.assertEqual(r['section'],16 if mode=='manual' else 35)
            self.assertFalse(r['approved'])
        with self.assertRaises(ValueError):calc(replacement=True)

    def test_ft_cabinet(self):
        for percent in (0,10,50,100):
            for series in (2,30,40,52):
                r=calc(customBattery=FT,customCabinet=BOX,series=series,basePercent=percent,split=True)
                self.assertIsNone(r['selected']['time']['minutes'])
                o=r['options']['cabinet'][0]
                self.assertEqual(o['rows'],1)
                self.assertFalse(o['rotated'])
                self.assertEqual(o['capacity'],40+percent//10)
                self.assertEqual(sum(sum(b) for b in o['blocks']),series)
                self.assertEqual(sum(o['links']),series-1)
                for block in o['blocks']:
                    self.assertLessEqual(len(block),5-o['offset'])
                    self.assertLessEqual(block[0],percent//10 if percent else 10)
                    self.assertLessEqual(max(block)*29,320)
        self.assertFalse(calc(customBattery=FT,customCabinet=BOX,series=50)['options']['cabinet'])
        for bad in (dict(FT,minus=[0,500]),dict(FT,plus=FT['minus']),dict(FT,name='<svg>'),dict(FT,kg=-1)):
            with self.assertRaises(ValueError):calc(customBattery=bad)
        with self.assertRaises(ValueError):calc(customCabinet=dict(BOX,levels=10))
        self.assertFalse(calc(customCabinet=dict(BOX,shelfKg=5))['options']['cabinet'])
        self.assertFalse(calc(customCabinet=dict(BOX,shelf=[1430,700,240]))['options']['cabinet'])
        b=next(x for x in calc()['options']['cabinet'] if x.get('reference'))
        self.assertTrue(b['separateBay'])
        self.assertEqual(b['blocks'],[[10]*4])

    def test_range(self):
        r=calc(scanTo=44,scanStrings=2,strings=0)
        self.assertEqual({g['series'] for g in r['scan']},{40,42,44})
        for group in r['scan']:
            for candidate in group['candidates']:
                self.assertGreaterEqual(candidate['time']['minutes'],15)
                self.assertLessEqual(candidate['strings'],2)
                self.assertEqual(group['series']*candidate['strings'],candidate['total'])
        g=r['scan'][0];a=g['candidates'][0]
        direct=calc(strings=a['strings'],series=g['series'],selected=a['key'])
        self.assertEqual(a['section'],direct['section'])
        self.assertEqual([(o['id'],o['blocks']) for o in g['options']],
                         [(o['id'],o['blocks']) for v in direct['options'].values() for o in v])
        for bad in (dict(scanTo=45),dict(scanTo=39),dict(scanTo=43,scanStrings=13),dict(scanTo=44,customBattery=FT),dict(basePercent=101)):
            with self.assertRaises(ValueError):calc(**bad)
