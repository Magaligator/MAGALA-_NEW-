"""Retours du 10/12/2026 au soir (photos lots 3 et 5 + réorganisation) → public/assets/img/ivoire/<slug>/ et data/catalogue.json.
Recadrage 4:5 (1000×1250, mini 480×600), WebP. Ensuite : npm run build ; node tools/sync-1012-soir.mjs (base locale).
  · Blenda : nouvelle vue d'ensemble (« Blenda (Modifier avec IA) ») ; Gihene : + mannequin (filigrane du bas coupé)
  · Magali : 2 nouvelles photos, anciennes retirées (la photo portée reste) ; Daniela dorée : nouvelle photo, anciennes dorées retirées
  · Lucette : + la vue du lot 1 ; Kathy → Les Essentiels, sa photo + la photo portée (mannequin, celle de Catherine : même paire)
  · Fifi → Christiane (photos et texte de Fifi, prix/stock/collection de Christiane) ; Fifi et Ornella retirées du site
  · Agnie (« Annie »), Fabiola, Reyhan (remise en ligne), Triana : photos studio, anciennes photos supprimées
  · Phrases de personnalité (les guillemets vides) : Elisabeth, Lilianne, Nayla, Rochelle
Usage : python3 tools/photos-batch3-1012.py ~/Downloads"""
import json, os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DL = sys.argv[1]
IV = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire')
PR = os.path.join(ROOT, 'public', 'assets', 'img', 'produits')
B3, B5 = os.path.join(DL, 'Batch 3'), os.path.join(DL, 'Batch5')

# slug → (photos gardées {id: libellé}, nouvelles [(id, fichier source, libellé, ancrage vertical 0..1)])
PLAN = {
    'blenda':    ({'porte-1': 'Portée'}, [('ensemble', f'{DL}/Blenda (Modifier avec IA)@3x.avif', "Vue d'ensemble", .5)]),
    'gihene':    ({'ensemble': "Vue d'ensemble", 'vue-1': 'Vue 1', 'vue-2': 'Vue 2', 'porte-1': 'Portée'},
                  [('porte-2', f'{DL}/Gihenne - mannequin@3x.avif', 'Portée', 0)]),   # ancrage haut : la mention « référence de casting » du bas disparaît
    'magali':    ({'porte-1': 'Portée'}, [('ensemble', f'{B3}/Magali (Modifier avec IA)@3x.avif', "Vue d'ensemble", .5),
                                          ('vue-1', f'{B3}/Magali3.avif', 'Vue 1', .5)]),
    'daniela':   ({'argentee-1': 'Finition argentée', 'argentee-2': 'Finition argentée, de trois quarts', 'porte-1': 'Portée — finition dorée'},
                  [('ensemble', f'{B3}/Daniela doré.avif', 'Finition dorée', .5)]),
    'lucette':   ({'ensemble': "Vue d'ensemble", 'porte-1': 'Portée'}, [('vue-1', f'{B3}/Lucette@3x.avif', 'Vue 1', .5)]),
    'agnie':     ({}, [('ensemble', f'{B5}/Annie@3x.avif', "Vue d'ensemble", .5), ('vue-1', f'{B5}/Annie 2@3x.avif', 'Vue 1', .5),
                       ('porte-1', f'{B5}/Annie - Mannequin.avif', 'Portée', .5)]),
    'fabiola':   ({}, [('ensemble', f'{B5}/Fabiola3@3x.avif', "Vue d'ensemble", .5), ('vue-1', f'{B5}/Fabiola4@3x.avif', 'Vue 1', .5),
                       ('porte-1', f'{B5}/Fabiola3  - mannequin.avif', 'Portée', .5)]),
    'reyhan':    ({}, [('ensemble', f'{B5}/Reyhan2@3x.avif', "Vue d'ensemble", .5), ('vue-1', f'{B5}/Reyhan4@3x.avif', 'Vue 1', .5),
                       ('porte-1', f'{B5}/Reyhan3 - mannequin.avif', 'Portée', .5)]),
    'triana':    ({}, [('ensemble', f'{B5}/Triana.avif', "Vue d'ensemble", .5), ('vue-1', f'{B5}/Triana@3x.avif', 'Vue 1', .5),
                       ('porte-1', f'{B5}/Triana2 - mannequin.avif', 'Portée', .5)]),
}
PERSO = {'elisabeth': 'La lumière juste, du bureau à la soirée.', 'lilianne': 'Ses racines, portées avec fierté.',
         'nayla': 'La clarté d’une perle, pour les jours qui comptent.', 'rochelle': 'Un air de rivage, où qu’elle aille.'}
ORDRE = lambda i: (0 if i == 'ensemble' else 2 if i.startswith('porte') else 1, i)


def crop45(im, ancre=.5):
    w, h = im.size
    if w / h > 0.8:
        nw = round(h * 0.8); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w / 0.8); y = round((h - nh) * ancre); return im.crop((0, y, w, y + nh))


def save(im, path, size):
    im.resize(size, Image.LANCZOS).save(path, 'WEBP', quality=82, method=6)


def mini(d):
    save(Image.open(os.path.join(d, 'ensemble.webp')).convert('RGB'), os.path.join(d, 'mini.webp'), (480, 600))


def images(slug, labels):
    return [{'id': i, 'label': labels[i], 'src': f'assets/img/ivoire/{slug}/{i}.webp'} for i in sorted(labels, key=ORDRE)]


cat_path = os.path.join(ROOT, 'data', 'catalogue.json'); brut = open(cat_path, encoding='utf8').read(); cat = json.loads(brut)
P = {p['slug']: p for p in cat['produits']}

# 1. photos des pièces du plan
for slug, (garder, nouvelles) in PLAN.items():
    d = os.path.join(IV, slug); os.makedirs(d, exist_ok=True)
    for f in os.listdir(d):
        if f.endswith('.webp') and f[:-5] not in garder and f != 'mini.webp':
            os.remove(os.path.join(d, f))
    for id_, src, _, ancre in nouvelles:
        save(crop45(Image.open(src).convert('RGB'), ancre), os.path.join(d, id_ + '.webp'), (1000, 1250))
    mini(d)
    if os.path.isdir(os.path.join(PR, slug)):
        shutil.rmtree(os.path.join(PR, slug))
    P[slug]['images'] = images(slug, {**garder, **{n[0]: n[2] for n in nouvelles}})
    print(slug, ':', ', '.join(i['id'] for i in P[slug]['images']))

# 2. Kathy → Les Essentiels, + la photo portée (mannequin de la même paire, photographiée pour Catherine)
k = os.path.join(IV, 'kathy')
shutil.copyfile(os.path.join(IV, 'catherine', 'porte-1.webp'), os.path.join(k, 'porte-1.webp'))
P['kathy']['collection'] = 'essentielles'
P['kathy']['images'] = images('kathy', {'ensemble': "Vue d'ensemble", 'porte-1': 'Portée'})

# 3. Fifi → Christiane (photos + texte de Fifi ; prix, stock, collection et référence de Christiane gardés), Fifi et Ornella retirées
fifi, chr_ = P['fifi'], P['christiane']
src_fifi, dst_chr = os.path.join(IV, 'fifi'), os.path.join(IV, 'christiane')
if os.path.isdir(src_fifi):
    if os.path.isdir(dst_chr):
        shutil.rmtree(dst_chr)
    shutil.move(src_fifi, dst_chr)
if os.path.isdir(os.path.join(PR, 'christiane')):
    shutil.rmtree(os.path.join(PR, 'christiane'))
if fifi.get('actif', True) or fifi['images']:
    for champ in ('description', 'details', 'couleurs', 'type', 'personnalite', 'occasions'):
        if fifi.get(champ) is not None:
            chr_[champ] = fifi[champ]
chr_['images'] = images('christiane', {i['id']: i['label'] for i in fifi['images']} or {i['id']: i['label'] for i in chr_['images']})
for slug in ('fifi', 'ornella'):
    P[slug]['actif'] = False; P[slug]['images'] = []
    if os.path.isdir(os.path.join(PR, slug)):
        shutil.rmtree(os.path.join(PR, slug))

# 4. Reyhan : photos reçues → en ligne
P['reyhan']['actif'] = True
P['reyhan']['aValider'] = [x for x in P['reyhan'].get('aValider', []) if x != 'photo']

# 5. guillemets vides
for slug, phrase in PERSO.items():
    if not P[slug].get('personnalite'):
        P[slug]['personnalite'] = phrase

open(cat_path, 'w', encoding='utf8').write(json.dumps(cat, ensure_ascii=False, indent=2) + ('\n' if brut.endswith('\n') else ''))
print('christiane :', ', '.join(i['id'] for i in chr_['images']), '| kathy → essentielles | fifi, ornella retirées | reyhan en ligne')
