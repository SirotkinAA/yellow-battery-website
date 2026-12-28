"""Bundle the allowlisted RU resources into the Python worker."""
import json
from pathlib import Path
from shutil import copyfile


def bundle(folder, target):
    package = target / 'ru_calculator'
    package.mkdir(exist_ok=True)
    for name in ('__init__.py', 'core.py', 'worker.py', 'kits_api.py', 'partner.py', 'jumper_routes.py', 'engineering.py'):
        copyfile(folder / name, package / name)
    wire = target / 'battery_rack'
    wire.mkdir(exist_ok=True)
    (wire / '__init__.py').write_text('')
    copyfile(folder / 'interconnects.py', wire / 'interconnects.py')
    mime = {'.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml', '.js':'text/javascript'}
    assets = {}
    for name in ('index.html', 'style.css', 'yellow.svg', 'app.js', 'diagram.js', 'plan.js', 'routes.js',
                 'kits.js', 'kit-match.js', 'selection.js', 'quick.js', 'cables.js', 'cable-scene.js',
                 'excel.js', 'excel-style.js', 'kd.js', 'kd-pages.js', 'kd-format.js', 'kd-assets.js'):
        path = folder / 'static' / name
        url = '/calc' if name == 'index.html' else '/calc/' + name
        assets[url] = (mime[path.suffix], path.read_text(encoding='utf-8'))
    catalog = json.loads((folder / 'reference.json').read_text(encoding='utf-8'))
    assert set(catalog['parts']['kits']) == {x['id'] for x in catalog['racks']['racks']}
    (package / 'bundle.py').write_text(
        'CATALOG = ' + repr(catalog) + '\nASSETS = ' + repr(assets) +
        "\nASSETS['/calc/'] = ASSETS['/calc']\n", encoding='utf-8')
