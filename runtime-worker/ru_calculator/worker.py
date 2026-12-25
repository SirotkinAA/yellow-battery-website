"""RU mirror. Only the portal session and staff registry grant access to kits."""
import json

from workers import Response
from battery_calculator.__main__ import reject_constant, unique_object
from battery_portal.service import PortalError
from .bundle import ASSETS, CATALOG
from .core import calculate
from .kits_api import dispatch_kits, PATHS


POLICY = ("default-src 'self'; img-src 'self' data:; object-src 'none'; "
          "base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
HEADERS = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
           'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
           'Content-Security-Policy': POLICY, 'Vary': 'User-Agent'}


def respond(data, status=200, mime='application/json', private=False):
    if not isinstance(data, str):
        data = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    headers = {**HEADERS, 'Content-Type': mime + '; charset=utf-8'}
    if private:
        headers.update({'Cache-Control': 'private, no-store', 'Vary': 'Cookie, User-Agent',
                        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
                        'Cross-Origin-Resource-Policy': 'same-origin'})
    return Response(data, status=status, headers=headers)


async def serve(request, path, origin, portal):
    # The existing REG.RU router sets this agent. This is a market routing hint,
    # never authentication. Do not mount /calc on the other site mirrors.
    if not str(request.headers.get('User-Agent') or '').startswith('YELLOW-RU-Mirror/'):
        return respond({}, 404)
    if path in PATHS:
        headers = {k.lower(): str(request.headers.get(k) or '') for k in
                   ('Cookie', 'Origin', 'X-CSRF-Token', 'Content-Type')}
        body = b''
        if request.method == 'POST':
            length = str(request.headers.get('Content-Length') or '')
            if not length.isdecimal() or len(length) > 5 or int(length) > 4096:
                return respond({}, 413, private=True)
            body = (await request.text()).encode()
        status, result = await dispatch_kits(portal, path, request.method, headers, body)
        return respond(result, status, private=True)
    if path in ASSETS:
        if request.method not in ('GET', 'HEAD'):
            return respond({}, 405)
        mime, body = ASSETS[path]
        return respond('' if request.method == 'HEAD' else body, mime=mime)
    if path != '/calc/calculate':
        return respond({}, 404)
    if request.method != 'POST':
        return respond({}, 405)
    supplied_origin = request.headers.get('Origin')
    if supplied_origin and supplied_origin != origin:
        return respond({}, 403)
    media = str(request.headers.get('Content-Type') or '').split(';')[0].strip()
    if media != 'application/json':
        return respond({}, 415)
    try:
        if not 0 < int(request.headers.get('Content-Length') or 0) <= 8192:
            return respond({}, 413)
        body = await request.text()
        if len(body.encode('utf-8')) > 8192:
            return respond({}, 413)
        raw = json.loads(body, parse_constant=reject_constant, object_pairs_hook=unique_object)
    except (ValueError, RecursionError, OverflowError):
        return respond({'error': 'Ошибка чтения параметров.'}, 400)
    if portal is None:
        return respond({'error': 'Общая база АКБ временно недоступна.'}, 503)
    try:
        dataset = await portal.dataset()
    except PortalError:
        return respond({'error': 'Общая база АКБ временно недоступна.'}, 503)
    try:
        return respond(calculate(raw, dataset, catalog=CATALOG))
    except (ValueError, OverflowError) as exc:
        if str(exc).startswith(('Для FT ','Для своей АКБ ','Клеммы не могут','Для модели используйте',
                                'Размеры полок ','Максимальное напряжение','Выберите сечение ','Задайте координаты')):
            return respond({'error':str(exc)},400)
        return respond({'error': 'Проверьте параметры расчёта и напряжение заряда.'}, 400)
