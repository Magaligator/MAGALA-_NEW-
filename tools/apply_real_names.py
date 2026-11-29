# -*- coding: utf-8 -*-
"""
Remplace le catalogue de démonstration par TES vrais prénoms et catégories (fichier Excel
« Liste et nom boucles_d_oreilles.xlsx »).

 - 48 prénoms, 5 collections (Essentielles, Éclatantes, Précieuses, Audacieuses, Nomades).
 - Les photos restent PROVISOIRES (images de démonstration détourées) : même collection = même style de pièce.
   Quand tu as tes photos, remplace-les depuis l'admin (/admin) ou dans public/assets/img/produits/<prenom>/.
 - Les 4 prénoms sans catégorie (Claire, Nadine, Solange, Tecla) sont créés MASQUÉS tant qu'ils ne sont pas classés.
 - Prix, stocks, descriptions : provisoires (à compléter).

Usage : PROJECT=<dossier du projet> python3 tools/apply_real_names.py   (openpyxl, pillow)
"""
import json, os, re, shutil, unicodedata
import openpyxl
from PIL import Image

P = os.environ["PROJECT"]
XLSX = os.environ.get("XLSX", "/Users/magalitshikudi/Documents/Projet/MAGALAÏ/Liste et nom boucles_d_oreilles.xlsx")
IMG = f"{P}/public/assets/img/produits"
OLD = json.load(open(f"{P}/data/catalogue.json", encoding="utf-8"))
DEMO = {p["slug"]: p for p in OLD["produits"]}

def slugify(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

# --- prénoms affichés : « juste les prénoms » (la liste d'origine contient des annotations)
DISPLAY = {
    "Angie - Jimmy": "Angie", "Anissa Jimmy": "Anissa", "Christel - ma sœur": "Christel", "Mété (marie-thérèse)": "Mété",
    "Crazy Mande": "Mande", "Daniela/Camila": "Daniela", "Fabio - Fabiola": "Fabiola", "Fifi ": "Fifi",
    "Kathy Udps - catherine": "Catherine", "Laura - Camila": "Laura", "Lucie Lake Parade": "Lucie", "Nadine Mundeba": "Nadine",
    "Nacho - Natacha": "Natacha", "Natalia (Eva)": "Natalia", "Ornella Daye": "Ornella", "Solange - Seli": "Solange",
    "Soso - Sofia Malea": "Sofia", "Tantine Agnie": "Agnie", "Triana Calame": "Triana", "Vale - Jimmy": "Vale", "Nat W": "Nat",
}
def collection_of(c):
    if not c: return None
    k = unicodedata.normalize("NFD", c).encode("ascii", "ignore").decode().lower()
    for key, col in (("essentiel", "essentielles"), ("eclatant", "eclatantes"), ("precieu", "precieuses"), ("nomade", "nomades"), ("audaci", "audacieuses")):
        if key in k: return col
    raise SystemExit(f"catégorie inconnue : {c!r}")

wb = openpyxl.load_workbook(XLSX, data_only=True); ws = wb.active
rows = [(r[1], r[2]) for r in ws.iter_rows(min_row=1, values_only=True) if r[1] and str(r[1]).strip() != "Nom"]
names = []
for raw, cat in rows:
    disp = DISPLAY.get(raw, str(raw).strip())
    names.append(dict(raw=str(raw), nom=disp, col=collection_of(cat)))
assert len(names) == 48, len(names)
assert len({slugify(n["nom"]) for n in names}) == len(names), "prénoms en double"

# --- images provisoires : (pièce de démo d'origine, 'ens' = image d'ensemble, 'v1' / 'v2' = un seul des deux modèles)
PLAN = {
    # Essentielles (19)
    "Alana": ("lucie", "ens"), "Aliah": ("nina", "ens"), "Anais": ("margot", "ens"), "Anissa": ("elia", "ens"), "Kristel": ("tina", "ens"),
    "Christiane": ("dina", "ens"), "Cataleya": ("alma", "ens"), "Gihene": ("mila", "ens"), "Javi": ("rosa", "ens"), "Jessica": ("diane", "ens"),
    "Catherine": ("cecile", "ens"), "Lucie": ("laure", "ens"), "Natacha": ("clara", "ens"), "Ornella": ("cleo", "ens"), "Romnea": ("iris", "ens"),
    "Sofia": ("lucie", "v1"), "Agnie": ("margot", "v1"), "Triana": ("dina", "v1"), "Nat": ("mila", "v1"),
    # Éclatantes (4)
    "Camila": ("stella", "ens"), "Mété": ("gaia", "ens"), "Hermès": ("oceane", "ens"), "Yara": ("ilona", "ens"),
    # Précieuses (3)
    "Patricia": ("aurelie", "ens"), "Magali": ("marine", "ens"), "Natalia": ("lucia", "ens"),
    # Audacieuses (16)
    "Angie": ("sira", "ens"), "Blenda": ("oumou", "ens"), "Christel": ("imani", "ens"), "Mande": ("soline", "ens"), "Daniela": ("binta", "ens"),
    "Eva": ("adama", "ens"), "Fabiola": ("rama", "ens"), "Fifi": ("dalila", "ens"), "Felicia": ("naima", "ens"), "Hinda": ("ramona", "ens"),
    "Kathy": ("salimata", "ens"), "Laura": ("isatou", "ens"), "Lucette": ("sidonie", "ens"),
    "Ramatou": ("oumou", "v1"), "Soraia": ("adama", "v1"), "Vale": ("rama", "v1"),
    # Nomades (2) — tes deux vraies photos
    "Pascaline": ("nala", "ens"), "Reyhan": ("amara", "ens"),
    # sans catégorie (masqués)
    "Claire": ("sira", "v1"), "Nadine": ("binta", "v1"), "Solange": ("isatou", "v1"), "Tecla": ("salimata", "v1"),
}
assert {n["nom"] for n in names} == set(PLAN), ({n["nom"] for n in names} ^ set(PLAN))

PERSO = {
    "essentielles": ["Pour celle qui aime le beau sans effort.", "La douceur qui ne se démode pas.", "Celle qu’on porte du matin au soir."],
    "eclatantes": ["Pour celle qui aime briller.", "Un éclat qui suit chaque mouvement.", "La lumière, toujours avec elle."],
    "precieuses": ["Pour celle qui aime les belles choses qui durent.", "Un bijou qu’on garde longtemps.", "La noblesse des matières vraies."],
    "audacieuses": ["Pour celle qui ose.", "Une présence qui se remarque, avec élégance.", "Elle n’attend pas la permission d’entrer."],
    "nomades": ["Pour celle qui porte ses racines avec fierté.", "Une pièce qui raconte d’où l’on vient."],
}
PRIX = {"essentielles": (25, 45), "eclatantes": (59, 79), "precieuses": (99, 129), "audacieuses": (69, 98), "nomades": (79, 95)}
VEDETTE = {"essentielles": "Alana", "eclatantes": "Camila", "precieuses": "Patricia", "audacieuses": "Angie", "nomades": "Pascaline"}
NOUVEAU = {"Camila", "Patricia", "Angie", "Pascaline", "Soraia"}
STOCK_FIXE = {"Eva": 0, "Fifi": 0, "Hermès": 1, "Camila": 2, "Magali": 1, "Angie": 2}
def h(s): return sum(ord(c) * (i + 3) for i, c in enumerate(s))

COLLECTIONS = [
    dict(id="essentielles", nom="Les Essentielles", accroche="Celles de tous les jours",
         texte="Puces, huggies et grimpantes à porter du matin au soir : légères, faciles à associer, jamais banales.",
         matieres="Acier inoxydable doré, perles et zircons", long=OLD["collections"][0]["long"]),
    dict(id="eclatantes", nom="Les Éclatantes", accroche="Le zircon en pleine lumière",
         texte="Le zircon capte chaque reflet. Des pièces qui scintillent sans en faire trop, pour les soirs où l'on veut briller.",
         matieres="Zircon, montures dorées ou argentées", long=OLD["collections"][1]["long"]),
    dict(id="precieuses", nom="Les Précieuses", accroche="Argent, plaqué or 14 k, plaqué or rose 14 k",
         texte="Argent 925, argent plaqué or 14 carats ou plaqué or rose 14 carats : des bijoux au toucher noble, faits pour durer et pour s'offrir.",
         matieres="Argent 925, argent plaqué or 14 k, argent plaqué or rose 14 k", long=OLD["collections"][2]["long"]),
    dict(id="audacieuses", nom="Les Audacieuses", accroche="Celles qui osent",
         texte="Volumes sculptés, dorures franches, ajours graphiques : les pièces les plus affirmées, pour celles qui aiment qu'on se retourne sur elles.",
         matieres="Laiton doré, perles, cristaux",
         long=["Les Audacieuses sont les boucles d’oreilles qui ne passent pas inaperçues : croissants sculptés, sphères ajourées, éventails, ailes de filigrane, cônes texturés, dômes spiralés. Des volumes affirmés, des dorures mates ou brillantes, pour celles qui aiment les bijoux qui prennent la parole.",
               "Elles se portent avec une tenue très simple pour faire toute la différence — soirée, événement, grande occasion. Chaque création porte un prénom de femme et se livre dans son écrin MAGALAÏ ; en cas de dernière minute, la livraison Express arrive le jour même."]),
    dict(id="nomades", nom="Les Nomades", accroche="Pièces d'inspiration africaine",
         texte="Des volumes sculptés, des ajours, des dorures mates : des pièces qui voyagent et racontent d'où l'on vient.",
         matieres="Laiton doré, perles, cristaux", long=OLD["collections"][3]["long"]),
]

# --- images : on prépare tout dans un dossier temporaire puis on remplace produits/
stage = f"{IMG}.__stage"; shutil.rmtree(stage, ignore_errors=True); os.makedirs(stage)
def save_webp(im, path, maxside, q=88):
    im = im.copy(); im.thumbnail((maxside, maxside), Image.LANCZOS); im.save(path, "WEBP", quality=q, method=6, exact=True)
def build_images(slug, src, mode):
    d = f"{stage}/{slug}"; os.makedirs(d)
    s = f"{IMG}/{src}"
    if mode == "ens":
        for f in ("ensemble.webp", "mini.webp", "vue-1.webp", "vue-2.webp"):
            if os.path.exists(f"{s}/{f}"): shutil.copy(f"{s}/{f}", f"{d}/{f}")
        imgs = [dict(id="ensemble", label="Vue d'ensemble", src=f"assets/img/produits/{slug}/ensemble.webp")]
        for k in (1, 2):
            if os.path.exists(f"{d}/vue-{k}.webp"): imgs.append(dict(id=f"vue-{k}", label=f"Vue {k}", src=f"assets/img/produits/{slug}/vue-{k}.webp"))
        return imgs
    one, other = ("vue-1.webp", "vue-2.webp") if mode == "v1" else ("vue-2.webp", "vue-1.webp")
    im = Image.open(f"{s}/{one}").convert("RGBA")
    save_webp(im, f"{d}/ensemble.webp", 1100); save_webp(im, f"{d}/mini.webp", 520, 84)
    imgs = [dict(id="ensemble", label="Vue d'ensemble", src=f"assets/img/produits/{slug}/ensemble.webp")]
    return imgs

produits = []; src_lines = []; ordre = 0
for n in names:
    nom, col = n["nom"], n["col"]; slug = slugify(nom); src, mode = PLAN[nom]; demo = DEMO[src]
    ordre += 1
    imgs = build_images(slug, src, mode)
    lo, hi = PRIX[col or "essentielles"]; prix = lo + (h(nom) % (hi - lo + 1))
    stock = STOCK_FIXE.get(nom, 4 + h(nom) % 9)
    produits.append(dict(
        ref=f"MG-{ordre:03d}", slug=slug, nom=nom, nomSource=n["raw"].strip(), collection=col or "essentielles", type=demo["type"],
        prix=prix, stock=stock, nouveau=nom in NOUVEAU, vedette=VEDETTE.get(col) == nom, actif=col is not None, provisoire=True,
        matiere=demo["matiere"], pierre=demo["pierre"], couleurs=demo["couleurs"], occasions=demo["occasions"],
        description=demo["description"], personnalite=PERSO[col or "essentielles"][h(nom) % len(PERSO[col or "essentielles"])],
        dimensions=None, poids=None, fermoir=None, images=imgs,
    ))
    src_lines.append(f"{nom:12s} ({col or 'SANS CATÉGORIE — masqué':26s}) <- photo provisoire : démo « {src} » ({'ensemble' if mode == 'ens' else 'un seul modèle'})  | liste d'origine : {n['raw'].strip()}")

shutil.rmtree(IMG); os.rename(stage, IMG)
open(f"{IMG}/SOURCES.txt", "w", encoding="utf-8").write(
    "Photos PROVISOIRES des 48 pièces (démonstration).\n"
    "- Pascaline et Reyhan : tes vraies photos (IMG_0603, IMG_0606) détourées — à rattacher aux bons prénoms.\n"
    "- Les autres : images du dossier « publier 250108 » (moodboard, visuels de marques tierces) détourées.\n"
    "  À REMPLACER par tes propres photos avant toute mise en ligne (admin → Modifier → photos).\n\n" + "\n".join(src_lines) + "\n")
data = dict(devise="CHF", collections=COLLECTIONS, produits=produits,
            _comment="Prénoms et catégories : ta liste (Liste et nom boucles_d_oreilles.xlsx). Prix, stocks, textes et photos : provisoires.")
json.dump(data, open(f"{P}/data/catalogue.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
json.dump([dict(raw=n["raw"], nom=n["nom"], collection=n["col"]) for n in names], open(f"{P}/data/liste-source.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
from collections import Counter
print(Counter(p["collection"] for p in produits if p["actif"]), "| masqués :", [p["nom"] for p in produits if not p["actif"]])
