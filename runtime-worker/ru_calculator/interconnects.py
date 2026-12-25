"""Preliminary DC cable sizing and connection counts, independent of rack geometry.

Lookup policy reproduces the colleagues' next-higher-rating rule. It is not a
protective-device coordination check or approval of a cable for installation.
"""
import argparse
from bisect import bisect_right
import json
from math import ceil, dist, isfinite
from pathlib import Path

TABLE = Path(__file__).resolve().parents[1] / 'data/interconnects/colleagues-dc-air.json'


def positive(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value) or value <= 0:
        raise ValueError(name + ': expected positive finite number')
    return value


def integer(value, name):
    if type(value) is not int or value <= 0:
        raise ValueError(name + ': expected positive integer')
    return value


def next_rating(value, ratings):
    """Strictly greater, including at exact boundaries; None above the table."""
    positive(value, 'required current')
    if not ratings or any(b <= a for a, b in zip(ratings, ratings[1:])):
        raise ValueError('ratings must be strictly increasing')
    for rating in ratings:
        positive(rating, 'rating')
    index = bisect_right(ratings, value)
    return ratings[index] if index < len(ratings) else None


def cable_candidate(current, conductors, correction_factor, table):
    fuse = next_rating(current, table['fuse_ratings_a'])
    out = {'design_current_a': current, 'fuse_candidate_a': fuse,
           'parallel_conductors_per_pole': conductors, 'section_label_mm2': None,
           'corrected_ampacity_per_conductor_a': None}
    if fuse is None:
        out['status'] = 'FUSE_TABLE_EXCEEDED'
        return out
    target = fuse / conductors
    for row in table['ampacities']:
        corrected = row['ampacity_a'] * correction_factor
        if corrected > target:
            out.update(section_label_mm2=row['section_label_mm2'],
                       corrected_ampacity_per_conductor_a=corrected,
                       status='PRELIMINARY_TABLE_MATCH')
            return out
    out['status'] = 'CABLE_TABLE_EXCEEDED'
    return out


def connection_plan(series_batteries, parallel_strings):
    """Explicit independent series strings, each with two leads to a common bus.

    Logical order only: a row/level on a rack is never treated as a string.
    No common bus-to-UPS feeder or links inside each battery are counted here.
    """
    integer(series_batteries, 'series_batteries')
    integer(parallel_strings, 'parallel_strings')
    if series_batteries * parallel_strings > 10000:
        raise ValueError('connection plan exceeds 10000 batteries')
    links = []
    for string in range(1, parallel_strings + 1):
        prefix = f'S{string}'
        for battery in range(1, series_batteries):
            links.append({'id': f'{prefix}-J{battery}', 'kind': 'interbattery',
                          'from': f'{prefix}-B{battery}:+',
                          'to': f'{prefix}-B{battery+1}:-', 'length_mm': None})
        links.extend([
            {'id': f'{prefix}-NEG', 'kind': 'string_lead', 'from': f'{prefix}-B1:-',
             'to': 'BUS:-', 'length_mm': None},
            {'id': f'{prefix}-POS', 'kind': 'string_lead',
             'from': f'{prefix}-B{series_batteries}:+', 'to': 'BUS:+', 'length_mm': None}])
    return links


def routed_length_mm(points_mm, allowance_mm, rounding_step_mm):
    """Length along an explicit terminal-to-terminal route, NOT rack envelopes.

    Allowance and manufacturing rounding must be supplied, not inferred.
    This does not check bend radii, obstacles or crimp cut-length conventions.
    """
    if not isinstance(points_mm, (list, tuple)) or len(points_mm) < 2:
        raise ValueError('at least two route points required')
    for point in points_mm:
        if len(point) != 3 or any(isinstance(v, bool) or not isinstance(v, (int, float)) or not isfinite(v) for v in point):
            raise ValueError('route points must be finite XYZ millimetres')
    if isinstance(allowance_mm, bool) or not isinstance(allowance_mm, (int, float)) or not isfinite(allowance_mm) or allowance_mm < 0:
        raise ValueError('allowance_mm must be finite and non-negative')
    positive(rounding_step_mm, 'rounding_step_mm')
    path_length = sum(dist(a, b) for a, b in zip(points_mm, points_mm[1:]))
    positive(path_length, 'route length')
    return ceil((path_length + allowance_mm) / rounding_step_mm) * rounding_step_mm


def calculate(request, *, table=None):
    allowed = {'load', 'unit', 'power_factor', 'efficiency_percent', 'series_batteries',
               'parallel_strings', 'cells_per_battery', 'end_voltage_v_cell',
               'redundancy', 'main_conductors_per_pole', 'ampacity_correction_factor'}
    if set(request) - allowed:
        raise ValueError('unknown fields: ' + ', '.join(sorted(set(request) - allowed)))
    load = positive(request['load'], 'load')
    unit = request['unit']
    if unit not in ('kVA', 'kW'):
        raise ValueError('unit must be kVA or kW')
    pf = positive(request['power_factor'], 'power_factor') if unit == 'kVA' else 1
    efficiency = positive(request['efficiency_percent'], 'efficiency_percent') / 100
    if pf > 1 or efficiency > 1:
        raise ValueError('power factor and efficiency cannot exceed 1')
    series = integer(request['series_batteries'], 'series_batteries')
    strings = integer(request['parallel_strings'], 'parallel_strings')
    cells = integer(request['cells_per_battery'], 'cells_per_battery')
    eod = positive(request['end_voltage_v_cell'], 'end_voltage_v_cell')
    redundancy = request.get('redundancy', 'N')
    if redundancy not in ('N', 'N+1') or (redundancy == 'N+1' and strings < 2):
        raise ValueError('N+1 requires at least two installed strings')
    conductors = integer(request.get('main_conductors_per_pole', 1), 'main_conductors_per_pole')
    factor = positive(request.get('ampacity_correction_factor', 1), 'ampacity_correction_factor')
    if factor > 1:
        raise ValueError('ampacity_correction_factor above 1 is not supported')
    if table is None:
        table = json.loads(TABLE.read_text())
    voltage = series * cells * eod
    power = load * 1000 * pf / efficiency
    total_current = power / voltage
    design_strings = strings - (redundancy == 'N+1')
    links = connection_plan(series, strings)
    return {
        'schema_version': 1, 'status': 'PRELIMINARY',
        'input': dict(request), 'table_id': table['id'], 'source_sha256': table['source_sha256'],
        'lookup_policy': 'strictly_greater', 'ampacity_correction_factor': factor,
        'dc_power_w': power, 'end_string_voltage_v': voltage,
        'total_current_a': total_current, 'normal_string_current_a': total_current / strings,
        'design_active_strings': design_strings, 'design_string_current_a': total_current / design_strings,
        'main_feeder': cable_candidate(total_current, conductors, factor, table),
        'string_circuit': cable_candidate(total_current / design_strings, 1, factor, table),
        'topology': 'independent_series_strings_to_common_bus',
        'total_batteries': series * strings,
        'interbattery_links': (series - 1) * strings, 'string_leads': 2 * strings,
        'terminated_ends_in_strings': 2 * len(links),
        'main_feeder_conductors': 2 * conductors,
        'main_feeder_terminated_ends': 4 * conductors,
        'links': links, 'length_status': 'NEEDS_TERMINALS_AND_ROUTES',
        'unverified': ['cable_type_and_installation', 'fuse_DC_voltage_and_breaking_capacity',
                       'protection_coordination', 'short_circuit_withstand', 'voltage_drop',
                       'terminal_compatibility', 'charging_current', 'parallel_current_sharing',
                       'N+1_autonomy'],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('request', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    result = calculate(json.loads(args.request.read_text()))
    text = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text)
    else:
        print(text, end='')


if __name__ == '__main__':
    main()
