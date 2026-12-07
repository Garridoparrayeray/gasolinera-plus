import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / 'tools' / 'i18n'
LANGS = tuple(json.loads((ROOT / 'config' / 'languages.json').read_text(encoding='utf-8')))
OTHERS = LANGS[1:]


def rows(name, columns):
    out = []
    for line in (HERE / name).read_text(encoding='utf-8').splitlines():
        if line.strip():
            parts = line.split('\t')
            assert len(parts) == columns, (name, line)
            out.append(parts)
    return out


seo = {key: dict(zip(LANGS, values)) for key, *values in rows('seo.tsv', len(LANGS) + 1)}
texts = {source: dict(zip(OTHERS, values)) for source, *values in rows('texts.tsv', len(LANGS))}
patterns = {source: dict(zip(OTHERS, values)) for source, *values in rows('patterns.tsv', len(LANGS))}

everything = {}
for lang in LANGS:
    path = ROOT / 'config' / 'i18n' / (lang + '.json')
    data = json.loads(path.read_text(encoding='utf-8'))
    for key, values in seo.items():
        data[key] = values[lang]
    if lang != 'es':
        data['texts'] = {source: row[lang] for source, row in texts.items()}
        data['patterns'] = {source: row[lang] for source, row in patterns.items()}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    everything[lang] = data
    print(lang, len(data.get('texts', {})), 'textos,', len(data.get('patterns', {})), 'patrones,', len(seo), 'claves seo')

# Los diccionarios van en un fichero estático que la CDN sirve y el navegador guarda, no dentro del HTML de cada página
# (con las cinco lenguas el HTML pesaba 390 KB y cada visita de un buscador pagaba esa transferencia)
(ROOT / 'js' / 'i18n-data.js').write_text('window.GP_I18N=' + json.dumps(everything, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
