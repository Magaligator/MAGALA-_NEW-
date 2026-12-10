"""Retours du 10/12/2026, 22 h : toutes les pièces en vente (prix manquants = CHF 100 provisoire), photos Batch6 et corrections.
  · Anissa : la 4ᵉ photo (vue-3, bleue avec grande ombre) retirée ; Natalia : la rangée « trois teintes » (vue-3) retirée
  · Gihene : la mannequin ajoutée par erreur (porte-2) retirée — c'est la photo d'Anaïs → Anaïs porte-1 (mention du bas coupée)
  · Catherine : « Catherine.avif » en vue d'ensemble, l'ancienne vue d'ensemble en vue-1 (Kathy5, quasi identique, retirée)
  · Nayla : nouvelle photo portée (« IMG_1427 (Mannequins IA) ») ; Hinda : + version noire (2 vues + portée)
  · Aliah (les oursons) : + photo avec le pendentif et photo portée (fichiers nommés « Nayla » dans Batch6)
  · Toutes les pièces en vente sauf Fifi et Ornella (retirées à sa demande) et Daniela argentée (fusionnée dans Daniela)
Usage (une seule fois) : python3 tools/photos-batch6-1012.py ~/Downloads ; puis npm run build ; node tools/sync-1012-22h.mjs"""
import json, os, shutil, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DL = sys.argv[1]
IV = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire'); B6 = os.path.join(DL, 'Batch6')
CACHEES = {'fifi', 'ornella', 'daniela-argentee'}
PRIX_PROVISOIRE = 100


def crop45(im, ancre=.5):
    w, h = im.size
    if w / h > 0.8: nw = round(h * 0.8); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w / 0.8); y = round((h - nh) * ancre); return im.crop((0, y, w, y + nh))
def save(im, p, size): im.resize(size, Image.LANCZOS).save(p, 'WEBP', quality=82, method=6)
def poser(slug, id_, src, ancre=.5): save(crop45(Image.open(src).convert('RGB'), ancre), os.path.join(IV, slug, id_ + '.webp'), (1000, 1250))
def mini(slug): save(Image.open(os.path.join(IV, slug, 'ensemble.webp')).convert('RGB'), os.path.join(IV, slug, 'mini.webp'), (480, 600))
def retirer(slug, id_):
    f = os.path.join(IV, slug, id_ + '.webp')
    if os.path.exists(f): os.remove(f)
def im(slug, id_, label): return {'id': id_, 'label': label, 'src': f'assets/img/ivoire/{slug}/{id_}.webp'}

cp = os.path.join(ROOT, 'data', 'catalogue.json'); brut = open(cp, encoding='utf8').read(); cat = json.loads(brut)
P = {p['slug']: p for p in cat['produits']}
sans = lambda slug, ids: [x for x in P[slug]['images'] if x['id'] not in ids]

# Anissa, Natalia : photos retirées
retirer('anissa', 'vue-3'); P['anissa']['images'] = sans('anissa', {'vue-3'})
retirer('natalia', 'vue-3'); P['natalia']['images'] = sans('natalia', {'vue-3'}); mini('natalia')

# Gihene → Anaïs (même fichier que « AnaÏs - Mannequin.avif »)
retirer('gihene', 'porte-2'); P['gihene']['images'] = sans('gihene', {'porte-2'})
poser('anais', 'porte-1', os.path.join(DL, 'AnaÏs - Mannequin.avif'), 0)
if not any(x['id'] == 'porte-1' for x in P['anais']['images']): P['anais']['images'].append(im('anais', 'porte-1', 'Portée'))

# Catherine
c = os.path.join(IV, 'catherine')
if [x['id'] for x in P['catherine']['images']] == ['ensemble', 'vue-1', 'porte-1'] and not P['catherine'].get('lot6'):
    shutil.copyfile(os.path.join(c, 'ensemble.webp'), os.path.join(c, 'vue-1.webp'))   # ancienne vue d'ensemble → vue-1 (remplace Kathy5) — à ne lancer qu'une fois
poser('catherine', 'ensemble', os.path.join(DL, 'Bacth2photo finale boucle et mannequin', 'Catherine.avif')); mini('catherine')
P['catherine']['images'] = [im('catherine', 'ensemble', "Vue d'ensemble"), im('catherine', 'vue-1', 'Vue 1'), im('catherine', 'porte-1', 'Portée')]

# Nayla : nouvelle photo portée
poser('nayla', 'porte-1', os.path.join(DL, 'IMG_1427 (Mannequins IA)@3x.avif'))

# Hinda : vert + noir
poser('hinda', 'vue-1', os.path.join(B6, 'Hinda - noir.avif')); poser('hinda', 'vue-2', os.path.join(B6, 'Hinda2 - noir.avif'))
poser('hinda', 'porte-2', os.path.join(B6, 'Hinda - noir - mannequin.avif'))
P['hinda']['images'] = [im('hinda', 'ensemble', 'Vert'), im('hinda', 'vue-1', 'Noir'), im('hinda', 'vue-2', 'Noir'),
                        im('hinda', 'porte-1', 'Portée — vert'), im('hinda', 'porte-2', 'Portée — noir')]
P['hinda']['couleurs'] = list(dict.fromkeys((P['hinda'].get('couleurs') or []) + ['vert', 'noir']))

# Aliah (oursons) : fichiers « Nayla » de Batch6
poser('aliah', 'vue-2', os.path.join(B6, 'Nayla.avif')); poser('aliah', 'porte-1', os.path.join(B6, 'Nayla - mannquin.avif'))
P['aliah']['images'] = [x for x in P['aliah']['images'] if x['id'] in ('ensemble', 'vue-1')] + [im('aliah', 'vue-2', 'Avec le pendentif'), im('aliah', 'porte-1', 'Portée')]

# Toutes les pièces en vente (prix manquant → 100 provisoire, toujours « à valider »)
mises = []
for p in cat['produits']:
    if p['slug'] in CACHEES: continue
    if not p.get('prix'):
        p['prix'] = PRIX_PROVISOIRE
        if 'prix' not in p.setdefault('aValider', []): p['aValider'].append('prix')
    if p.get('actif') is False: p['actif'] = True; mises.append(p['slug'])

open(cp, 'w', encoding='utf8').write(json.dumps(cat, ensure_ascii=False, indent=2) + ('\n' if brut.endswith('\n') else ''))
print('mises en vente :', ', '.join(mises))
