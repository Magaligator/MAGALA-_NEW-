"""16/12/2026 : photos de la boucle Mystère (MG-049) — 3 photos du dossier « Batch 7 (1) », recadrées en 4:5 comme les autres fiches.
  « Mystère 2 » → vue d'ensemble · « Mystère » → vue 1 · « Mystère . mannequin » → portée
Usage (une seule fois) : python3 tools/mystere-1612.py "<dossier Batch 7 (1)>" ; puis npm run build"""
import json, os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = sys.argv[1]
D = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire', 'mystere'); os.makedirs(D, exist_ok=True)

def crop45(im, cx=.5):   # cx = position horizontale du centre de la découpe (0-1)
    w, h = im.size; nw = round(h * .8)
    x = min(max(round(w * cx - nw / 2), 0), w - nw); return im.crop((x, 0, x + nw, h))
def save(im, nom):
    im.resize((1000, 1250), Image.LANCZOS).save(os.path.join(D, nom + '.webp'), 'WEBP', quality=82, method=6)
    im.resize((480, 600), Image.LANCZOS).save(os.path.join(D, nom + '-480.webp'), 'WEBP', quality=82, method=6)
    return im
ens = save(crop45(Image.open(os.path.join(B, 'Mystère 2@3x.avif')).convert('RGB')), 'ensemble')
ens.resize((480, 600), Image.LANCZOS).save(os.path.join(D, 'mini.webp'), 'WEBP', quality=82, method=6)
save(crop45(Image.open(os.path.join(B, 'Mystère@3x.avif')).convert('RGB')), 'vue-1')
save(crop45(Image.open(os.path.join(B, 'Mystère . mannequin@3x.avif')).convert('RGB'), .42), 'porte-1')   # la boucle est à gauche du cadre
p = os.path.join(ROOT, 'data', 'catalogue.json'); cat = json.load(open(p, encoding='utf-8'))
m = next(x for x in cat['produits'] if x['slug'] == 'mystere')
m['images'] = [{'id': 'ensemble', 'label': "Vue d'ensemble", 'src': 'assets/img/ivoire/mystere/ensemble.webp'},
               {'id': 'vue-1', 'label': 'Vue 1', 'src': 'assets/img/ivoire/mystere/vue-1.webp'},
               {'id': 'porte-1', 'label': 'Portée', 'src': 'assets/img/ivoire/mystere/porte-1.webp'}]
json.dump(cat, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
