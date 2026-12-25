import hashlib
import json
from pathlib import Path
import tempfile
import time
import unittest

from battery_portal.security import digest
from battery_portal.service import Portal, COOKIE
from battery_portal.storage import SQLiteStore
from ru_calculator.kits_api import BASE, dispatch_kits

SCHEMA = Path(__file__).resolve().parents[2] / 'ru_calculator/kits.sql'
TEXT = '{"format":"yellow.ru.kits.v1","kits":[{"code":"К001"}]}'
HASH = hashlib.sha256(TEXT.encode()).hexdigest()


class KitAccess(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = SQLiteStore(Path(temp.name)/'test.sqlite')
        self.portal = Portal(self.db, None, 'https://test.invalid')
        with self.db.connect() as db:
            db.executescript(SCHEMA.read_text(encoding='utf-8'))
            db.execute("INSERT INTO ru_kit_head VALUES(1,?,2,'2026-01-01',1)", (HASH,))
            for i, part in enumerate([TEXT[:20], TEXT[20:]]):
                db.execute("INSERT INTO ru_kit_parts VALUES(?,?,?)", (HASH,i,part))
            for uid in ('owner', 'staff', 'external', 'other-admin'):
                role = 'admin' if uid in ('owner', 'other-admin') else 'partner'
                db.execute('INSERT INTO portal_users VALUES(?,?,NULL,?,1,?,0)',
                           (uid, uid+'@test.invalid', role, '["api:export","widget:embed","prices:read"]'))
                db.execute('INSERT INTO portal_sessions VALUES(?,?,?,?)',
                           (digest(uid),uid,'dummy-csrf',int(time.time())+600))
            db.execute("INSERT INTO ru_kit_staff VALUES('owner','fixture',0),('staff','owner',0)")

    async def call(self, account=None, path='', body=None, **extra):
        headers = {'origin': self.portal.origin, 'content-type': 'application/json',
                   'x-csrf-token':'dummy-csrf', **extra}
        if account:
            headers['cookie'] = COOKIE+'='+account
        return await dispatch_kits(self.portal, BASE+path, 'POST' if body is not None else 'GET',
                                   headers, json.dumps(body).encode())

    async def test_only_confirmed_employees(self):
        for who, denied in [(None,401), ('external',403), ('other-admin',403)]:
            status, state = await self.call(who,'/status')
            self.assertEqual((status,state),(200,{'access':False,'signedIn':who is not None}))
            for endpoint in ('','/staff'):
                status, result = await self.call(who,endpoint,authorization='Bearer partner-api')
                self.assertEqual(status,denied)
                self.assertNotIn('К001',str(result))
        self.assertEqual(await self.call('staff'),(200,TEXT))
        self.assertEqual((await self.call('staff','/staff'))[0],403)
        self.assertEqual((await self.call('owner',origin='https://other.invalid'))[0],403)
        self.assertEqual((await self.call('owner',body={}))[0],405)

    async def test_revocation_and_session_expiry(self):
        change = dict(action='grant',id='external')
        for who, extra in [('staff',{}),('owner',{'x-csrf-token':'no'}),('owner',{'origin':'https://other.invalid'})]:
            self.assertEqual((await self.call(who,'/staff',change,**extra))[0],403)
        self.assertEqual((await self.call('owner','/staff',change))[0],200)
        self.assertEqual(await self.call('external'),(200,TEXT))
        self.assertEqual((await self.call('owner','/staff',dict(change,action='revoke')))[0],200)
        self.assertEqual((await self.call('external'))[0],403)
        await self.db.query("UPDATE portal_users SET active=0 WHERE id='staff'")
        self.assertEqual((await self.call('staff'))[0],401)
        await self.db.query("UPDATE portal_sessions SET expires_at=0 WHERE user_id='owner'")
        self.assertEqual((await self.call('owner'))[0],401)

    async def test_invite_is_explicit_and_never_takes_over_an_existing_account(self):
        invite = dict(action='invite',email='new@test.invalid')
        self.assertEqual((await self.call('external','/staff',invite))[0],403)
        status, result = await self.call('owner','/staff',invite)
        self.assertEqual(status,200)
        self.assertTrue(result['activation_url'].startswith(self.portal.origin+'/admin/#activate='))
        for address in [invite['email'],'external@test.invalid']:
            self.assertEqual((await self.call('owner','/staff',dict(invite,email=address)))[0],409)
        self.assertEqual((await self.call('external'))[0],403)
        self.assertEqual((await self.call('owner','/staff',dict(action='revoke',id='owner')))[0],409)
        self.assertEqual(await self.db.query("SELECT permissions FROM portal_users WHERE email=?",(invite['email'],)),
                         [{'permissions':'[]'}])

    async def test_damaged_or_incomplete_revision_never_served(self):
        await self.db.query("UPDATE ru_kit_parts SET payload='broken' WHERE part=1")
        self.assertEqual((await self.call('staff'))[0],503)
        await self.db.query('DELETE FROM ru_kit_parts WHERE part=1')
        self.assertEqual((await self.call('staff'))[0],503)
        self.assertEqual((await self.call('external'))[0],403)
