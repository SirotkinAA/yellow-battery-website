from pathlib import Path
import tempfile
import json
import time
import unittest

from battery_portal.security import digest
from battery_portal.service import Portal, PortalError, COOKIE
from battery_portal.storage import SQLiteStore
from battery_portal.transport import dispatch
from ru_calculator.partner import PATH, SCOPE
from ru_calculator.jumper_routes import routing
from ru_calculator.core import calculate

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT/'data/calculator/leaflets-v1.json').read_text())
P = dict(load=60,unit='kW',minutes=15,efficiency=95,series=40,strings=1,temperature=25,
         cutoff=1.75,gap=10,clearance=30,factor=1,voltage=600,split=False,topology='midpoint')


class Partner(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = SQLiteStore(Path(tmp.name)/'db.sqlite')
        self.portal = Portal(self.db, DATA, 'https://test.invalid')
        for who in ('admin','partner'):
            await self.db.query('INSERT INTO portal_users VALUES (?,?,NULL,?,1,?,1)',
                                (who,who+'@test.invalid',who,'["api:export"]'))
            await self.db.query('INSERT INTO portal_sessions VALUES (?,?,?,?)',
                                (digest(who),who,'csrf',int(time.time())+600))
        self.key = await self.issue([SCOPE])
        self.auth = dict(authorization='Bearer '+self.key['token'])

    async def issue(self, scopes, actor='admin'):
        headers = dict(origin=self.portal.origin,cookie=f'{COOKIE}={actor}')
        headers['x-csrf-token']='csrf'
        _,key,_ = await self.portal.handle('/admin/api/key-create','POST',headers,
                                            dict(user_id='partner',scopes=scopes))
        return key

    async def call(self, body=P, code=200, auth=None, method='POST', mime='application/json', path=PATH):
        headers = dict(self.auth if auth is None else auth)
        headers['content-type']=mime
        if not isinstance(body,bytes):
            body=json.dumps(body,ensure_ascii=False).encode()
        status,raw,h=await dispatch(self.portal,path,method,headers,body,'127.0.0.1')
        self.assertEqual(status,code,raw[:200])
        self.assertIn('no-store',h['Cache-Control'])
        if code==429:self.assertEqual(h['Retry-After'],'60')
        self.assertNotIn(self.key['token'].encode(),raw)
        return json.loads(raw)

    async def test_least_privilege(self):
        await self.call(auth={},code=401)
        await self.call(auth={'cookie':COOKIE+'=admin'},code=401)
        await self.call(auth={'authorization':'Bearer invalid'},code=403)
        key=await self.issue(['catalog:read'])
        await self.call(auth={'authorization':'Bearer '+key['token']},code=403)
        await self.call(path='/partner-api/v1/catalog',method='GET',code=403)
        with self.assertRaises(PortalError):await self.issue([SCOPE],actor='partner')
        with self.assertRaises(PortalError):await self.issue([SCOPE,'catalog:read'])
        await self.db.query("UPDATE portal_users SET permissions='[]' WHERE id='partner'")
        await self.call(code=403)
        await self.db.query("UPDATE portal_users SET permissions='[\"api:export\"]' WHERE id='partner'")
        for col in ['expires_at','revoked_at']:
            await self.db.query('UPDATE portal_api_keys SET '+col+'=1 WHERE id=?',(self.key['id'],))
            await self.call(code=403)
            await self.db.query('UPDATE portal_api_keys SET expires_at=?,revoked_at=NULL WHERE id=?',
                                (int(time.time())+1000,self.key['id']))
        await self.db.query("UPDATE portal_users SET active=0 WHERE id='partner'")
        await self.call(code=403)

    async def test_ru_mirror_server_cookie(self):
        cookie='__Secure-YellowCalc='+self.key['token']
        direct=await self.call()
        self.assertEqual(direct,await self.call(auth={'cookie':cookie}))
        for extra in ({'origin':'https://test.invalid'},self.auth,{'cookie':cookie+'; '+cookie}):
            await self.call(auth={'cookie':cookie,**extra},code=403)
        other=await self.issue(['catalog:read'])
        await self.call(auth={'cookie':'__Secure-YellowCalc='+other['token']},code=403)
        await self.call(path='/partner-api/v1/catalog',method='GET',auth={'cookie':cookie},code=401)
        await self.db.query('UPDATE portal_api_keys SET revoked_at=1')
        await self.call(auth={'cookie':cookie},code=403)

    async def test_limits_and_unavailable(self):
        self.portal.base_dataset=None
        await self.call(code=503)
        for _ in range(59):await self.call(b'[]',code=400)
        await self.call(code=429)

    async def test_validation(self):
        await self.call(code=405,method='GET')
        await self.call(b'x'*8193,code=413)
        await self.call(code=415,mime='text/plain')
        for bad in (b'{}',b'{"load":1,"load":2}',b'[',b'{"a":NaN}',b'\xff',dict(P,company='X'),
                    dict(P,series=39),dict(P,strings=True),dict(P,unit='kVA'),dict(P,layout={}),
                    dict(P,selected='X'),dict(P,housing='X'),dict(P,pf=0.9),dict(P,voltage=2)):
            await self.call(bad,400)
        await self.call(dict(P,revision='old'),409)
        resp=await self.call(dict(P,minutes=9999))
        self.assertEqual((resp['status'],resp['items'],resp['options']),('no_match',[],[]))

    async def test_bk_and_rack(self):
        r=await self.call()
        self.assertEqual(r['items'],[])
        self.assertEqual(r['selected']['key'],'HRL 12-100M/1')
        self.assertEqual(r['connection'],dict(jumpers=39,leads=3,tap_after=20))
        self.assertEqual(r['protection']['branch']['status'],'blocked')
        p=dict(P,revision=r['revision'],selected=r['selected']['key'])
        await self.call(dict(p,selected='obsolete'),409)
        await self.call(dict(p,housing='cabinet:БК800:99'),409)
        p['housing']='cabinet:БК800:4'
        for bad in (None,{'width':3},{'pitch':900},{'between':-1},{'vertical':0},{'step':0},{'extra':0}):
            await self.call(dict(p,layout=bad),400)
        box=await self.call(p)
        self.assertFalse(box['approved'])
        self.assertEqual(box['jumpers']['known_total_mm'],10050)
        leads=box['jumpers']['lead_routes']
        self.assertEqual([x['length_mm'] for x in leads],[2250,1570,1320])
        self.assertEqual(leads[1]['battery'],21)
        self.assertTrue(all(x['allowance_mm'] is None for x in leads))
        forced=await self.call(dict(p,layout={'leadAllowance':100,'neutral':'minus'}))
        self.assertEqual([x['length_mm'] for x in forced['jumpers']['lead_routes']],[2350,2100,1420])
        self.assertEqual(forced['jumpers']['groups'],box['jumpers']['groups'])
        for bad in [{'leadAllowance':-1},{'leadAllowance':True},{'neutral':'invalid'}]:
            await self.call(dict(p,layout=bad),400)
        self.assertEqual([x['quantity'] for x in box['items']],[40,1])
        self.assertEqual([x['length_mm'] for x in box['jumpers']['groups']],[170,180,370,750])
        self.assertEqual(box,await self.call(p))
        layout={'pattern':'bk800_tree'}
        tree=await self.call(dict(p,layout=layout))
        self.assertEqual(tree['housing']['pattern'],'bk800_tree')
        jumpers=tree['jumpers']
        self.assertEqual(jumpers['numbering'],'plus_to_minus')
        self.assertEqual(jumpers['known_total_mm'],19700)
        self.assertEqual(jumpers['leads_mm'],dict(minus=2950,neutral=2050,plus=1550))
        self.assertEqual([x['length_mm'] for x in jumpers['lead_routes']],[1550,2050,2950])
        self.assertEqual(jumpers['lead_routes'][1]['battery'],20)
        self.assertEqual([(g['quantity'],g['length_mm']) for g in jumpers['groups']],[(4,200),(32,450),(3,1500)])
        self.assertEqual(sorted(n for g in jumpers['groups'] for n in g['numbers']),list(range(1,40)))
        for conflict in (dict(layout=dict(layout,flip=False)),dict(layout=layout,topology='two'),
                         dict(layout=layout,gap=8),dict(layout=layout,housing='rack:1974-5E-PGL 4-09:5')):
            await self.call(dict(p,**conflict),400)
        rack=await self.call(dict(p,housing='rack:1974-5E-PGL 4-09:5'))
        self.assertEqual(len(rack['parts']),5)
        self.assertTrue(all(x['length_mm'] is None for x in rack['jumpers']['lead_routes']))
        for key in ('curves','prices','api_key','@','SV160-3','FNH000S-160','portal_','source_ref','kits'):
            self.assertNotIn(key,json.dumps(rack))
        rows=await self.db.query("SELECT detail FROM portal_audit WHERE action='api_calculate_ru'")
        self.assertTrue(rows)
        self.assertEqual(set(json.loads(rows[0]['detail'])),{'status','revision'})

    async def test_multiple_strings_and_split(self):
        raw=dict(P,unit='kVA',pf=.8,load=75,strings=2,topology='two')
        r=await self.call(raw)
        self.assertEqual(r['connection'],dict(jumpers=78,leads=4,tap_after=None))
        box=await self.call(dict(raw,revision=r['revision'],selected=r['selected']['key'],housing=r['options'][0]['key']))
        self.assertTrue(all(x['quantity']==2*x['per_rack'] for x in box['parts']))
        self.assertEqual(sum(g['quantity'] for g in box['jumpers']['groups']),78)
        raw=dict(P,series=62,voltage=900,height=1200,load=93,split=True)
        p=dict(raw,revision=r['revision'],selected='HRL 12-100M/1')
        opts=(await self.call(p))['options']
        without=await self.call(dict(p,housing=opts[0]['key']))
        self.assertGreater(without['jumpers']['unknown'],0)
        self.assertEqual(without['jumpers']['numbering'],'plus_to_minus')
        crossings=[number for g in without['jumpers']['groups'] if g['kind']=='between_housings' for number in g['numbers']]
        blocks=opts[0]['blocks']
        self.assertEqual(crossings,[sum(sum(b) for b in blocks[-i:]) for i in range(1,len(blocks))])
        with_gap=await self.call(dict(p,housing=opts[0]['key'],layout={'between':200}))
        self.assertEqual(with_gap['jumpers']['unknown'],0)
        self.assertGreater(with_gap['jumpers']['known_total_mm'],without['jumpers']['known_total_mm'])

    async def test_missing_pins(self):
        from ru_calculator.partner import catalog_reference
        r=calculate(P,DATA,catalog=catalog_reference())
        del r['battery']['pins']
        result=routing(r['options']['rack'][0],r['battery'],10,1,{})
        self.assertEqual(result['unknown'],39)
        self.assertTrue(all(row['length_mm'] is None for row in result['groups']))
