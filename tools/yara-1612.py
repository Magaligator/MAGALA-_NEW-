"""16/12/2026 : nouvelles photos de Yara (MG-048) — recadrées en 4:5.
  IMG_1412 (Embellisseur, Batch 9) → vue d'ensemble · IMG_1400 (Embellisseur, Batch 9) → vue 1 · IMG_1412 (Modifier avec IA) → portée (nouvelle)
Usage (une seule fois) : python3 tools/yara-1612.py ~/Downloads ; puis npm run build"""
import json, os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DL = sys.argv[1]
D = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire', 'yara')

def crop45(im, cx=.5):
    w, h = im.size; nw = round(h * .8)
    x = min(max(round(w * cx - nw / 2), 0), w - nw); return im.crop((x, 0, x + nw, h))
def save(im, nom):
    im.resize((1000, 1250), Image.LANCZOS).save(os.path.join(D, nom + '.webp'), 'WEBP', quality=82, method=6)
    im.resize((480, 600), Image.LANCZOS).save(os.path.join(D, nom + '-480.webp'), 'WEBP', quality=82, method=6)
    return im
op = lambda f: Image.open(f).convert('RGB')
ens = save(crop45(op(os.path.join(DL, 'Batch 9', 'IMG_1412 (Embellisseur de produit)@3x.avif')), .51), 'ensemble')
ens.resize((480, 600), Image.LANCZOS).save(os.path.join(D, 'mini.webp'), 'WEBP', quality=82, method=6)
save(crop45(op(os.path.join(DL, 'Batch 9', 'IMG_1400 (Embellisseur de produit)@3x.avif')), .5), 'vue-1')
save(crop45(op(os.path.join(DL, 'IMG_1412 (Modifier avec IA)@3x.avif')), .52), 'porte-1')
p = os.path.join(ROOT, 'data', 'catalogue.json'); cat = json.load(open(p, encoding='utf-8'))
y = next(x for x in cat['produits'] if x['slug'] == 'yara')
y['images'] = [{'id': 'ensemble', 'label': "Vue d'ensemble", 'src': 'assets/img/ivoire/yara/ensemble.webp'},
               {'id': 'vue-1', 'label': 'Vue 1', 'src': 'assets/img/ivoire/yara/vue-1.webp'},
               {'id': 'porte-1', 'label': 'Portée', 'src': 'assets/img/ivoire/yara/porte-1.webp'}]
json.dump(cat, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
