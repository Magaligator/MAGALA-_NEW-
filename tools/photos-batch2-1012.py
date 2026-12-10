"""Photos studio, lot 2 du 10/12/2026 (« Bacth2photo finale boucle et mannequin ») → public/assets/img/ivoire/<slug>/.
Recadrage 4:5 centré, 1000×1250 (+ mini 480×600 depuis la vue d'ensemble), WebP. Remplace les anciennes photos des
pièces concernées (dossier vidé puis réécrit, ou photos gardées explicitement) et met à jour data/catalogue.json (puis npm run build).
Valeria2 = doublon de Valeria : non utilisée. Usage : python3 tools/photos-batch2-1012.py "<dossier du lot 2>"."""
import json, os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
IVOIRE = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire')
PRODUITS = os.path.join(ROOT, 'public', 'assets', 'img', 'produits')

# slug → (photos gardées du lot 1, nouvelles photos [id, fichier, libellé]) ; l'ordre est celui de la galerie.
PLAN = {
    'gihene':    (['ensemble', 'porte-1'], [('vue-1', 'Gihenne5', 'Vue 1'), ('vue-2', 'Gihenne4', 'Vue 2')]),
    'kathy':     ([], [('ensemble', 'Kathy5', "Vue d'ensemble")]),
    'lucette':   (['porte-1'], [('ensemble', 'Lucette', "Vue d'ensemble")]),
    'lucie':     ([], [('ensemble', 'Lucie', "Vue d'ensemble"), ('vue-1', 'Lucie2', 'Vue 1'), ('vue-2', 'Lucie3', 'Vue 2'),
                       ('porte-1', 'Lucie - mannequin', 'Portée')]),
    'pascaline': ([], [('ensemble', 'Pascaline', "Vue d'ensemble"), ('vue-1', 'Pascaline2', 'Vue 1'),
                       ('porte-1', 'Pascaline - mannequin', 'Portée')]),
    'vale':      ([], [('ensemble', 'Valeria', "Vue d'ensemble"), ('porte-1', 'Valerie - mannquin', 'Portée')]),
}
LABEL_GARDE = {'ensemble': "Vue d'ensemble", 'porte-1': 'Portée'}
ORDRE = lambda i: (0 if i == 'ensemble' else 2 if i.startswith('porte') else 1, i)


def crop45(im):
    w, h = im.size
    if w / h > 0.8:
        nw = round(h * 0.8); x = (w - nw) // 2; im = im.crop((x, 0, x + nw, h))
    else:
        nh = round(w / 0.8); y = (h - nh) // 2; im = im.crop((0, y, w, y + nh))
    return im


def save(im, path, size):
    im.resize(size, Image.LANCZOS).save(path, 'WEBP', quality=82, method=6)


for slug, (garder, nouvelles) in PLAN.items():
    d = os.path.join(IVOIRE, slug); os.makedirs(d, exist_ok=True)
    for f in os.listdir(d):
        if f.endswith('.webp') and f[:-5] not in garder and f != 'mini.webp':
            os.remove(os.path.join(d, f))
    for id_, fichier, _ in nouvelles:
        im = crop45(Image.open(os.path.join(SRC, fichier + '@3x.avif')).convert('RGB'))
        save(im, os.path.join(d, id_ + '.webp'), (1000, 1250))
    save(Image.open(os.path.join(d, 'ensemble.webp')).convert('RGB'), os.path.join(d, 'mini.webp'), (480, 600))
    ancien = os.path.join(PRODUITS, slug)
    if os.path.isdir(ancien):
        shutil.rmtree(ancien)
    print(slug, ':', ', '.join(sorted(garder + [n[0] for n in nouvelles], key=ORDRE)))

for cat in ('data/catalogue.json',):  # public/assets/data/catalogue.json : régénéré par npm run build
    p = os.path.join(ROOT, cat); brut = open(p, encoding='utf8').read(); data = json.loads(brut)
    for prod in data['produits']:
        if prod['slug'] not in PLAN:
            continue
        garder, nouvelles = PLAN[prod['slug']]
        labels = {i: LABEL_GARDE[i] for i in garder} | {n[0]: n[2] for n in nouvelles}
        prod['images'] = [{'id': i, 'label': labels[i], 'src': f"assets/img/ivoire/{prod['slug']}/{i}.webp"}
                          for i in sorted(labels, key=ORDRE)]
    open(p, 'w', encoding='utf8').write(json.dumps(data, ensure_ascii=False, indent=2) + ('\n' if brut.endswith('\n') else ''))
    print('mis à jour :', cat)
