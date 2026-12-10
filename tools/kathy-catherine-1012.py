"""10/12/2026, précision de Magali : Kathy = la boucle marbrée bleue ; Catherine = la créole dorée tressée.
La photo « Kathy5 » (créole dorée tressée) passe chez Catherine (vue-1) ; Kathy retrouve ses photos du lot 1 (bijou + mannequin).
Kathy reste dans Les Essentiels. Usage : python3 tools/kathy-catherine-1012.py "<dossier « 1 photo pour le site »>"."""
import json, os, shutil, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = sys.argv[1]
IV = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire')
def crop45(im):
    w, h = im.size
    if w / h > 0.8: nw = round(h * 0.8); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w / 0.8); y = (h - nh) // 2; return im.crop((0, y, w, y + nh))
def save(im, p, size): im.resize(size, Image.LANCZOS).save(p, 'WEBP', quality=82, method=6)
k, c = os.path.join(IV, 'kathy'), os.path.join(IV, 'catherine')
if not os.path.exists(os.path.join(c, 'vue-1.webp')):   # Kathy5 (créole tressée) → Catherine
    shutil.copyfile(os.path.join(k, 'ensemble.webp'), os.path.join(c, 'vue-1.webp'))
save(crop45(Image.open(os.path.join(SRC, 'kathy@3x.avif')).convert('RGB')), os.path.join(k, 'ensemble.webp'), (1000, 1250))
save(crop45(Image.open(os.path.join(SRC, 'Kathy - mannequin@3x.avif')).convert('RGB')), os.path.join(k, 'porte-1.webp'), (1000, 1250))
save(Image.open(os.path.join(k, 'ensemble.webp')).convert('RGB'), os.path.join(k, 'mini.webp'), (480, 600))
cp = os.path.join(ROOT, 'data', 'catalogue.json'); brut = open(cp, encoding='utf8').read(); cat = json.loads(brut)
P = {p['slug']: p for p in cat['produits']}
P['catherine']['images'] = [{'id': 'ensemble', 'label': "Vue d'ensemble", 'src': 'assets/img/ivoire/catherine/ensemble.webp'},
                            {'id': 'vue-1', 'label': 'Vue 1', 'src': 'assets/img/ivoire/catherine/vue-1.webp'},
                            {'id': 'porte-1', 'label': 'Portée', 'src': 'assets/img/ivoire/catherine/porte-1.webp'}]
P['kathy']['images'] = [{'id': 'ensemble', 'label': "Vue d'ensemble", 'src': 'assets/img/ivoire/kathy/ensemble.webp'},
                        {'id': 'porte-1', 'label': 'Portée', 'src': 'assets/img/ivoire/kathy/porte-1.webp'}]
P['kathy']['collection'] = 'essentielles'
open(cp, 'w', encoding='utf8').write(json.dumps(cat, ensure_ascii=False, indent=2) + ('\n' if brut.endswith('\n') else ''))
print('kathy : marbrée bleue + mannequin ; catherine : ensemble, vue-1 (Kathy5), porte-1')
