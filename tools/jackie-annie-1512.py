"""Retours du 15/12/2026 (soir) :
  · Agnie devient Annie (prénom seulement : slug « agnie » et MG-043 gardés pour conserver le stock en base, comme Hermesa/hermes)
  · Nouvelle pièce « Jackie » (MG-060) : créoles bombées dorées aux touches roses, 4 photos du Batch 7
      IMG_1863 → vue d'ensemble · IMG_1867 → vue 1 · IMG_1869 → vue 2 · portée = « IMG_1863 (Mannequins IA) » du dossier Téléchargements (remplace IMG_1866)
    Prix (CHF 100), stock (1) et collection (Les Éclatantes) PROVISOIRES — à confirmer dans /admin.
Usage (une seule fois) : python3 tools/jackie-annie-1512.py ~/Downloads ; puis python3 tools/images-480.py ; npm run build ; node tools/sync-catalogue-serveur.mjs"""
import json, os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DL = sys.argv[1]
IV = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire'); B7 = os.path.join(DL, 'Batch 7')


def crop45(im, ancre=.5):
    w, h = im.size
    if w / h > 0.8: nw = round(h * 0.8); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w / 0.8); y = round((h - nh) * ancre); return im.crop((0, y, w, y + nh))
def save(im, p, size): im.resize(size, Image.LANCZOS).save(p, 'WEBP', quality=82, method=6)
def src(num, nom): return os.path.join(B7, f'IMG_{num} ({nom})@3x.avif')


os.makedirs(os.path.join(IV, 'jackie'), exist_ok=True)
for id_, num, nom in [('ensemble', '1863', 'Embellisseur de produit'), ('vue-1', '1867', 'Embellisseur de produit'),
                      ('vue-2', '1869', 'Embellisseur de produit'), ('porte-1', None, None)]:
    f = os.path.join(DL, 'IMG_1863 (Mannequins IA)@3x.avif') if id_ == 'porte-1' else src(num, nom)   # 15/12 : portée remplacée à sa demande
    save(crop45(Image.open(f).convert('RGB')), os.path.join(IV, 'jackie', id_ + '.webp'), (1000, 1250))
save(Image.open(os.path.join(IV, 'jackie', 'ensemble.webp')).convert('RGB'), os.path.join(IV, 'jackie', 'mini.webp'), (480, 600))

cp = os.path.join(ROOT, 'data', 'catalogue.json'); cat = json.load(open(cp, encoding='utf8'))
P = {p['slug']: p for p in cat['produits']}
P['agnie']['nom'] = 'Annie'

if 'jackie' not in P:
    assert all(p['ref'] != 'MG-060' for p in cat['produits']), 'MG-060 déjà pris'
    cat['produits'].append({
        'ref': 'MG-060', 'slug': 'jackie', 'nom': 'Jackie', 'nomSource': 'Jackie', 'collection': 'essentielles', 'type': None,
        'prix': 100, 'stock': 1, 'nouveau': True, 'vedette': False, 'actif': True, 'ordre': len(cat['produits']) + 1, 'provisoire': True,
        'matiere': None, 'pierre': None, 'finition': 'dorée', 'couleurs': ['rose'], 'occasions': [],
        'description': "Des créoles bombées à la finition dorée, dont le volume généreux capte la lumière à chaque mouvement. De délicates touches roses s'enroulent autour de la courbe, comme des pétales posés sur le bijou. Un modèle franc et joyeux, qui donne du relief à une tenue simple ou réveille un look neutre.",
        'personnalite': 'Un éclat rose, sans retenue.',
        'dimensions': None, 'poids': None, 'fermoir': None,
        'details': 'Créoles bombées, finition dorée, touches roses',
        'refListing': None, 'aValider': ['prix', 'stock', 'collection', 'matière'],
        'images': [{'id': 'ensemble', 'label': "Vue d'ensemble", 'src': 'assets/img/ivoire/jackie/ensemble.webp'},
                   {'id': 'vue-1', 'label': 'Vue 1', 'src': 'assets/img/ivoire/jackie/vue-1.webp'},
                   {'id': 'vue-2', 'label': 'Vue 2', 'src': 'assets/img/ivoire/jackie/vue-2.webp'},
                   {'id': 'porte-1', 'label': 'Portée', 'src': 'assets/img/ivoire/jackie/porte-1.webp'}]})
open(cp, 'w', encoding='utf8').write(json.dumps(cat, ensure_ascii=False, indent=2) + '\n')
print('ok :', len(cat['produits']), 'pièces')
