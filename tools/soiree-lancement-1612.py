"""16/12/2026 : photos de la « Soirée de lancement — 11 décembre 2026 » pour la page « Occasions spéciales ».
  · 49 photos du dossier « obvisions_… » → WebP 480 / 800 / 1400 px de large (mobile → grand écran), sans métadonnées (EXIF, GPS), profil sRGB
  · noms de fichiers descriptifs (SEO), texte alternatif et légende pour chaque photo
  · écrit data/soiree-lancement.json (lu par server/seo.mjs : données structurées + plan du site) et la galerie HTML dans public/occasions.html
Usage : python3 tools/soiree-lancement-1612.py "<dossier des photos>" ; puis npm run build"""
import io, json, os, re, sys
from PIL import Image, ImageCms

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = sys.argv[1]
OUT = os.path.join(ROOT, 'public', 'assets', 'img', 'soiree-lancement'); os.makedirs(OUT, exist_ok=True)
SUFFIXE = 'soiree-lancement-magalai-11-decembre-2026'
LARGEURS = (480, 800, 1400); QUALITE = {480: 68, 800: 72, 1400: 74}

# (fichier, mot-clé du nom de fichier, texte alternatif — décrit ce qu'on voit, sans nommer personne)
P = [
 ('DSC05489-1', 'table-des-creations', 'Table des créations sous l’enseigne MAGALAÏ, nappe bordeaux et boucles d’oreilles sur présentoirs dorés'),
 ('DSC05857-55', 'lampe-en-cristal', 'Lampe en cristal éclairant des présentoirs de boucles d’oreilles dorées'),
 ('DSC05768-43', 'boucles-cauris', 'Boucles d’oreilles en coquillages cauris posées sur deux pochettes en velours rouge MAGALAÏ'),
 ('DSC05775-44', 'ecrin-rouge', 'Écrin rouge MAGALAÏ ouvert sur des boucles d’oreilles vertes en forme de soleil'),
 ('DSC05840-53', 'boucle-doree-strass', 'Gros plan sur une boucle d’oreille dorée ajourée ornée de strass multicolores'),
 ('DSC05797-47', 'boucles-soraia', 'Boucles d’oreilles perlées Soraia en trois coloris, noir, rouge et blanc, sur un présentoir doré'),
 ('DSC05535-9', 'boucles-lilianne', 'Boucles d’oreilles Lilianne en bois à motif d’Afrique, étiquette à CHF 35'),
 ('DSC05945-61', 'carte-les-essentielles', 'Carte de collection « Les Essentielles » posée sur la table des créations'),
 ('DSC05609-21', 'cartes-de-visite', 'Cartes de visite MAGALAÏ dorées dans un support en bois'),
 ('DSC05782-45', 'presentoirs-eva-soraia', 'Une main ajuste les boucles d’oreilles Eva et Soraia sur leurs présentoirs'),
 ('DSC05884-57', 'preparation-de-la-table', 'Deux personnes de l’équipe disposent les créations sur la table avant l’arrivée des invitées'),
 ('DSC05751-42', 'organisatrice-ordinateur', 'Une organisatrice travaille sur son ordinateur près d’une fenêtre en arche'),
 ('DSC05578-15', 'hotesse-plateau-en-bois', 'Une hôtesse en polo bordeaux MAGALAÏ présente des boucles d’oreilles dorées sur un plateau en bois'),
 ('DSC05636-26', 'service-champagne', 'Un serveur en polo bordeaux MAGALAÏ apporte un plateau de flûtes de champagne'),
 ('DSC06025-72', 'buffet-canapes', 'Buffet de canapés et de douceurs, avec l’enseigne MAGALAÏ reflétée dans le miroir rond'),
 ('DSC05514-7', 'dj-et-organisatrice', 'Le DJ de la soirée et une organisatrice posent devant la table de mixage'),
 ('DSC05984-64', 'invitee-pull-bleu', 'Une invitée en pull bleu ciel observe les créations exposées'),
 ('DSC05593-17', 'invitee-chapeau-leopard', 'Une invitée au chapeau léopard se penche sur la table des créations'),
 ('DSC05597-18', 'invitee-veste-paillettes', 'Une invitée en veste à paillettes regarde les boucles d’oreilles, au pied de l’enseigne MAGALAÏ'),
 ('DSC06046-76', 'invitee-fourrure-brune', 'Une invitée en fourrure brune se penche sur les boucles d’oreilles, l’équipe en arrière-plan'),
 ('DSC06095-84', 'invitees-rient-miroir', 'Deux invitées rient en choisissant leurs boucles d’oreilles devant un miroir doré'),
 ('DSC06158-97', 'essai-boucle-eclatantes', 'Une invitée essaie une boucle d’oreille devant un miroir doré, près de la carte « Les Éclatantes »'),
 ('DSC06161-99', 'essai-boucle-miroir', 'Une invitée essaie une boucle d’oreille, penchée vers le miroir de la table des Éclatantes'),
 ('DSC06163-100', 'invitee-miroir-dore', 'Une invitée en col roulé noir tient un miroir doré près de la table des créations'),
 ('DSC06165-102', 'invitee-ajuste-boucle', 'Une invitée ajuste une boucle d’oreille devant un miroir, à côté d’une lampe en cristal'),
 ('DSC06170-104', 'gros-plan-essai-boucle', 'Gros plan : une invitée essaie une boucle d’oreille ajourée devant un miroir rond doré'),
 ('DSC06176-107', 'profil-essai-boucle', 'Profil d’une invitée qui ajuste une boucle d’oreille devant un miroir rond doré'),
 ('DSC05922-59', 'invitee-assise-boucle', 'Une invitée assise ajuste sa boucle d’oreille'),
 ('DSC06226-124', 'deux-invitees-miroir', 'Deux invitées essaient des boucles d’oreilles devant un miroir, près de la table bordeaux'),
 ('DSC06200-117', 'conseil-essai-boucle', 'Une organisatrice aide une invitée assise à essayer une boucle d’oreille, le buffet en arrière-plan'),
 ('DSC05533-8', 'invitees-rideau-bordeaux', 'Trois invitées échangent devant le rideau de velours bordeaux'),
 ('DSC05549-12', 'invitees-echangent', 'Deux invitées échangent en souriant, l’une de dos dans une veste à paillettes'),
 ('DSC05684-31', 'retrouvailles', 'Deux amies se retrouvent et s’étreignent dans la salle de la soirée'),
 ('DSC06052-77', 'invitee-sourire-coupe', 'Une invitée sourit, une coupe de champagne à la main'),
 ('DSC06115-85', 'trois-invitees-discutent', 'Trois invitées discutent devant la table des créations'),
 ('DSC06143-92', 'invitees-assises-table', 'Trois invitées bavardent autour d’une table, une pochette rouge MAGALAÏ devant elles'),
 ('DSC06240-128', 'ambiance-salle', 'Des invitées circulent et discutent dans la salle, sous les lumières chaudes'),
 ('DSC06183-109', 'portrait-deux-invitees', 'Deux invitées posent ensemble devant le rideau de velours bordeaux'),
 ('DSC06187-112', 'portrait-chemise-blanche', 'Portrait d’une invitée en chemise blanche et boucles d’oreilles dorées devant le rideau bordeaux'),
 ('DSC06192-114', 'portrait-haut-noir', 'Portrait d’une invitée en haut noir, regard par-dessus l’épaule, devant le rideau bordeaux'),
 ('DSC06207-119', 'portrait-boucles-strass', 'Portrait d’une invitée en chemisier bleu nuit portant de longues boucles d’oreilles à strass'),
 ('DSC06212-120', 'portrait-chemisier-bleu', 'Portrait d’une invitée en chemisier bleu nuit, longues boucles d’oreilles à strass'),
 ('DSC06216-122', 'portrait-main-boucle', 'Portrait d’une invitée qui effleure sa boucle d’oreille, devant le rideau bordeaux'),
 ('DSC06231-126', 'portrait-veste-blanche', 'Une invitée en veste blanche sourit devant le rideau de velours bordeaux'),
 ('DSC06259-132', 'deux-femmes-rideau', 'Une organisatrice et une invitée en veste blanche posent devant le rideau bordeaux'),
 ('DSC06262-133', 'plateau-boucles', 'Une organisatrice et une invitée sourient, un plateau en bois de boucles d’oreilles entre les mains'),
 ('DSC06266-134', 'deux-invitees-champagne', 'Deux invitées posent en souriant, une coupe de champagne à la main'),
 ('DSC06206-118', 'invitees-assises-rient', 'Deux invitées assises posent en riant, une coupe à la main'),
 ('/Volumes/My Passport for Mac/MAGALAÏ/Events/11Dec26/Photos/DSC05505-4', 'equipe-polos-bordeaux', 'L’équipe de la soirée en polos bordeaux MAGALAÏ, devant le rideau de velours bordeaux'),
 ('DSC06251-130', 'groupe-sacs-rouges', 'Un groupe d’invitées pose avec les sacs rouges MAGALAÏ devant le rideau bordeaux'),
 # 16/12 (soir) : 4 photos ajoutées (la 5e envoyée, DSC05922-59, y était déjà)
 ('DSC06085-82', 'robe-dentelle-grande-boucle', 'Une invitée en robe noire en dentelle tient une grande boucle d’oreille dorée près de la table des créations'),
 ('DSC06230-125', 'portrait-paillettes-bonnet', 'Deux invitées posent côte à côte, l’une en haut à paillettes et veste blanche, l’autre en pull beige et bonnet de fourrure'),
 ('DSC06092-83', 'manteau-noir-essai-boucle', 'Une invitée en manteau noir à col de fourrure essaie une boucle d’oreille, des coupes de champagne au premier plan'),
 ('DSC05999-69', 'serveur-plateau-flutes', 'Un serveur en polo bordeaux MAGALAÏ porte un plateau de flûtes de champagne'),
 # 23/12 : 4 photos ajoutées (dossier Events/11Dec26/Photos)
 ('DSC06022-71', 'invitees-manteaux-noirs-dj', 'Deux invitées en manteau noir, une coupe à la main, se penchent en souriant sur la table des créations, le DJ en arrière-plan'),
 ('DSC06014-70', 'invitees-table-chemin-rouge', 'Des invitées observent les créations sur la table au chemin rouge, devant les rideaux de velours bordeaux et un bouquet d’herbes de la pampa'),
 ('DSC06036-74', 'boucles-hermesa', 'Boucles d’oreilles Hermesa à double anneau serti de zircons sur un présentoir doré, étiquette à CHF 69'),
 ('DSC06130-89', 'ecrin-aliah-oursons', 'Parure Aliah en oursons de zircons à cœur, dans un écrin rouge MAGALAÏ « Every earring tells her story », étiquette à CHF 39'),
]
assert len(P) == 58 and len({p[0] for p in P}) == 58

SRGB = ImageCms.createProfile('sRGB')
def ouvre(f):
    im = Image.open((f if f.startswith('/') else os.path.join(SRC, f)) + '.jpg')
    icc = im.info.get('icc_profile'); im = im.convert('RGB')
    if icc:
        try: im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), SRGB, outputMode='RGB')
        except Exception: pass
    return im

items = []; total = 0
for n, (f, mot, alt) in enumerate(P, 1):
    base = f'{SUFFIXE}-{n:02d}-{mot}'; dims = {}
    deja = all(os.path.exists(os.path.join(OUT, f'{base}-{lg}.webp')) for lg in LARGEURS) and not os.environ.get('FORCE')
    im = None if deja else ouvre(f); W, H = Image.open(os.path.join(OUT, f'{base}-{LARGEURS[-1]}.webp')).size if deja else im.size
    for lg in LARGEURS:
        h = round(H * lg / W)
        if not deja: im.resize((lg, h), Image.LANCZOS).save(os.path.join(OUT, f'{base}-{lg}.webp'), 'WEBP', quality=QUALITE[lg], method=6)   # aucune métadonnée écrite
        dims[lg] = [lg, h]; total += os.path.getsize(os.path.join(OUT, f'{base}-{lg}.webp'))
    legende = alt[0].upper() + alt[1:] if alt[0].islower() else alt
    items.append({'n': n, 'base': base, 'alt': alt + ' — soirée de lancement MAGALAÏ', 'legende': legende, 'dims': dims})
# ordre d'affichage : les 12 premières mélangent créations, équipe et invitées (les autres s'ouvrent avec « Voir toutes les photos »)
PREMIERES = ['essai-boucle-miroir', 'gros-plan-essai-boucle', 'equipe-polos-bordeaux', 'portrait-main-boucle', 'boucles-soraia', 'invitee-fourrure-brune', 'invitee-miroir-dore', 'table-des-creations', 'portrait-chemise-blanche', 'lampe-en-cristal', 'invitees-echangent', 'boucles-cauris', 'portrait-boucles-strass', 'ecrin-rouge', 'deux-femmes-rideau', 'boucle-doree-strass', 'essai-boucle-eclatantes', 'invitees-rient-miroir']
rang = {m: i for i, m in enumerate(PREMIERES)}
items.sort(key=lambda it: (rang.get(it['base'].split('-', 6)[-1].split('-', 1)[-1], 99), it['n']))
# 16/12 : les photos affichées en 48e et 49e position passent en 31e et 32e
d1, d2 = items[47], items[48]; del items[47:49]; items[30:30] = [d1, d2]
# 16/12 : les photos de la même invitée (chemise blanche, à la table) éparpillées : 1re, 13e, 25e et 38e place
for mot, pos in (('essai-boucle-eclatantes', 12), ('invitee-ajuste-boucle', 24), ('profil-essai-boucle', 37)):
    k = next(i for i, it in enumerate(items) if it['base'].endswith('-' + mot)); items.insert(pos, items.pop(k))
# 16/12 (soir) : les 4 nouvelles photos sont réparties dans la galerie (3e, 9e, 17e, 26e place) au lieu de finir toutes à la fin
for mot, pos in (('robe-dentelle-grande-boucle', 2), ('serveur-plateau-flutes', 8), ('manteau-noir-essai-boucle', 16), ('portrait-paillettes-bonnet', 25)):
    k = next(i for i, it in enumerate(items) if it['base'].endswith('-' + mot)); items.insert(pos, items.pop(k))
# 19/12 : la photo du groupe aux sacs rouges (dernière) passe au milieu de la galerie (27e place)
k = next(i for i, it in enumerate(items) if it['base'].endswith('-groupe-sacs-rouges')); items.insert(26, items.pop(k))
# 23/12 : les 4 nouvelles photos sont réparties parmi les premières (4e, 8e, 11e, 12e place)
for mot, pos in (('invitees-manteaux-noirs-dj', 3), ('invitees-table-chemin-rouge', 7), ('boucles-hermesa', 10), ('ecrin-aliah-oursons', 11)):
    k = next(i for i, it in enumerate(items) if it['base'].endswith('-' + mot)); items.insert(pos, items.pop(k))
print(f'{len(items)} photos, {total / 1e6:.1f} Mo au total')

chemin = lambda it, lg: f"assets/img/soiree-lancement/{it['base']}-{lg}.webp"
json.dump({'titre': 'Soirée de lancement', 'date': '2026-12-11', 'dateLisible': '11 décembre 2026', 'dossier': 'assets/img/soiree-lancement', 'largeurs': list(LARGEURS), 'photos': items},
          open(os.path.join(ROOT, 'data', 'soiree-lancement.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

VISIBLES = 12   # les autres s'affichent avec « Voir toutes les photos » (la page reste légère sur mobile)
html = []
for k, it in enumerate(items):
    w, h = it['dims'][800]
    html.append(f'''<figure class="soiree-item{' plus' if k >= VISIBLES else ''}" data-k="{k}"><button type="button" class="soiree-btn" aria-label="Agrandir la photo : {it['legende'].replace('"', '&quot;')}"><img src="{chemin(it, 800)}" srcset="{chemin(it, 480)} 480w, {chemin(it, 800)} 800w, {chemin(it, 1400)} 1400w" sizes="(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 360px" width="{w}" height="{h}" alt="{it['alt'].replace('"', '&quot;')}" loading="lazy" decoding="async"></button></figure>''')
bloc = ('<!--SOIREE-->\n<section class="section soiree" id="soiree-lancement" aria-labelledby="t-soiree">\n  <div class="wrap">\n'
        '    <h2 class="sr-only" id="t-soiree">Photos de la soirée de lancement MAGALAÏ, 11 décembre 2026</h2>\n'
        '    <div class="soiree-grille" id="soiree-grille">\n' + '\n'.join(html) + '\n    </div>\n'
        f'    <p class="soiree-plus"><button type="button" class="btn contour" id="soiree-plus" aria-expanded="false">Voir toutes les photos ({len(items) - VISIBLES} de plus)</button></p>\n'
        '  </div>\n</section>\n<!--/SOIREE-->')
p = os.path.join(ROOT, 'public', 'occasions.html'); s = open(p, encoding='utf-8').read()
s, k = re.subn(r'<!--SOIREE-->.*?<!--/SOIREE-->', lambda m: bloc, s, flags=re.S); assert k == 1, 'marqueurs <!--SOIREE--> absents de occasions.html'
open(p, 'w', encoding='utf-8').write(s)
