"""Employee catalogue. Access is tied to current portal sessions and an explicit staff list."""
import hashlib
import json
import time

from battery_calculator.__main__ import reject_constant, unique_object
from battery_portal.security import email, token
from battery_portal.service import PortalError, allowed

BASE = '/calc/api/kits'
PATHS = (BASE, BASE + '/status', BASE + '/staff')


async def manage(portal, actor, method, raw):
    if method == 'GET':
        rows = await portal.db.query("""
            SELECT u.id, u.email, u.active, (s.user_id IS NOT NULL) AS confirmed
            FROM portal_users u LEFT JOIN ru_kit_staff s ON s.user_id=u.id ORDER BY u.email
        """)
        return {'users': rows}
    try:
        data = json.loads(raw, parse_constant=reject_constant, object_pairs_hook=unique_object)
        if not isinstance(data, dict):
            raise ValueError
        action = data.get('action')
        if action == 'invite':
            address = email(data.get('email', ''))
        elif action not in ('grant', 'revoke') or not isinstance(data.get('id'), str):
            raise ValueError
    except (ValueError, RecursionError, UnicodeError):
        raise PortalError(400, 'Проверьте поля запроса')
    now = int(time.time())
    if action == 'invite':
        # No automatic conversion of an existing external user or pending application.
        uid = token()
        created, granted = await portal.db.batch([
            ("""INSERT INTO portal_users(id,email,role,active,permissions,created_at)
                SELECT ?,?,'partner',1,'[]',? WHERE NOT EXISTS
                (SELECT 1 FROM portal_applications WHERE email=? AND status='pending')
                ON CONFLICT(email) DO NOTHING RETURNING id""", (uid, address, now, address)),
            ("""INSERT INTO ru_kit_staff SELECT id,?,? FROM portal_users
                WHERE id=? AND email=? RETURNING user_id""", (actor, now, uid, address))
        ])
        if not created or not granted:
            raise PortalError(409, 'Проверьте существующую учётную запись или заявку на эту почту.')
        link = await portal.invite(uid, actor)
        await portal.audit(actor, 'kit_employee_invited', uid)
        return {'activation_url': link}
    uid = data['id']
    if uid == actor:
        raise PortalError(409, 'Собственный доступ этим способом изменить нельзя.')
    if action == 'grant':
        rows = await portal.db.query("""
            INSERT INTO ru_kit_staff SELECT id,?,? FROM portal_users WHERE id=? AND active=1
            ON CONFLICT(user_id) DO NOTHING RETURNING user_id""", (actor, now, uid))
    else:
        rows = await portal.db.query('DELETE FROM ru_kit_staff WHERE user_id=? RETURNING user_id', (uid,))
    if not rows:
        raise PortalError(409, 'Данные изменились. Обновите список.')
    await portal.audit(actor, 'kit_staff_' + action, uid)
    return {'ok': True}


async def request_kits(portal, path, method, headers, body=b''):
    if path not in PATHS:
        return 404, {}
    staff = path == BASE + '/staff'
    status = path == BASE + '/status'
    if method != 'GET' and not (staff and method == 'POST'):
        return 405, {}
    if portal is None:
        return 503, {}
    if headers.get('origin') and headers['origin'] != portal.origin:
        return 403, {}
    try:
        user, session = await portal.authorize(headers, method, admin=staff)
    except PortalError as exc:
        if status and exc.status == 401:
            return 200, {'access': False, 'signedIn': False}
        raise
    member = await portal.db.query('SELECT 1 FROM ru_kit_staff WHERE user_id=?', (user['id'],))
    if not member:
        if status:
            return 200, {'access': False, 'signedIn': True}
        return 403, {}
    if staff:
        if method == 'POST':
            if headers.get('content-type', '').partition(';')[0].strip() != 'application/json':
                return 415, {}
            if len(body) > 4096:
                return 413, {}
        return 200, await manage(portal, user['id'], method, body)
    if status:
        rows = await portal.db.query('SELECT revision FROM ru_kit_head WHERE slot=1')
        market={'prices':await portal.prices()} if allowed(user,'prices:read') else {}
        return 200, {'access': True, 'market':market, 'signedIn': True, 'manager': user['role'] == 'admin',
                     'revision': rows[0]['revision'] if rows else None}
    # Recheck the live grant and session in the actual data read. Fetch one
    # consistent revision, including during a switch to an updated catalogue.
    rows = await portal.db.query("""
        SELECT h.revision,h.parts,p.part,p.payload FROM ru_kit_head h
        JOIN ru_kit_parts p ON h.revision=p.revision
        JOIN ru_kit_staff e ON e.user_id=?
        JOIN portal_users u ON u.id=e.user_id AND u.active=1
        JOIN portal_sessions s ON s.user_id=u.id AND s.token_hash=? AND s.expires_at>?
        WHERE h.slot=1 ORDER BY p.part""", (user['id'], session, int(time.time())))
    if not rows or len(rows) != rows[0]['parts']:
        return 503, {}
    text = ''.join(row['payload'] for row in rows)
    revision = rows[0]['revision']
    if hashlib.sha256(text.encode()).hexdigest() != revision:
        return 503, {}
    await portal.audit(user['id'], 'kit_catalog_read', revision)
    return 200, text


async def dispatch_kits(portal, path, method, headers, body=b''):
    try:
        return await request_kits(portal, path, method, headers, body)
    except PortalError as exc:
        return exc.status, {'message': exc.message}
    except Exception:
        # Never include SQL, source fragments or session information in an error.
        return 503, {'message': 'Каталог временно недоступен.'}
