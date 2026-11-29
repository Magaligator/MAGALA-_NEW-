# -*- coding: utf-8 -*-
"""
Génère le catalogue de DÉMONSTRATION (data/catalogue.json) et les images des produits.

  - 37 pièces fictives (noms provisoires, prix et stocks de démo) réparties dans les 4 collections.
  - Images : photos du dossier « publier 250108 » (provisoires, empruntées) + tes vraies photos Nala / Amara,
    détourées (fond retiré) puis exportées en WebP transparent.
  - Pour remplacer par ta vraie collection : modifie data/catalogue.json (ou l'admin /admin) — ce script n'est
    utile que pour reconstruire la démo.

Dépendances (environnement de travail) : pillow, numpy, opencv. Les découpes (cut_out/*.cut.png + *.labels.png)
viennent de tools/cutout.swift (détection du sujet de macOS).
"""
import json, os, sys, glob
import numpy as np
from PIL import Image

SCRATCH = os.environ.get("SCRATCH")            # dossier contenant cut_in/ et cut_out/
PROJECT = os.environ.get("PROJECT")            # racine du projet
SRC_DIR = "/Users/magalitshikudi/Documents/Projet/Maïda/Boucles d'oreilles/publier 250108"

COLLECTIONS = [
    dict(id="essentielles", nom="Les Essentielles", accroche="Celles de tous les jours",
         texte="Puces, huggies et grimpantes à porter du matin au soir : légères, faciles à associer, jamais banales.",
         matieres="Acier inoxydable doré, perles et zircons"),
    dict(id="eclatantes", nom="Les Éclatantes", accroche="Le zircon en pleine lumière",
         texte="Le zircon capte chaque reflet. Des pièces qui scintillent sans en faire trop, pour les soirs où l'on veut briller.",
         matieres="Zircon, montures dorées ou argentées"),
    dict(id="precieuses", nom="Les Précieuses", accroche="Argent, plaqué or 14 k, plaqué or rose 14 k",
         texte="Argent 925, argent plaqué or 14 carats ou plaqué or rose 14 carats : des bijoux au toucher noble, faits pour durer et pour s'offrir.",
         matieres="Argent 925, argent plaqué or 14 k, argent plaqué or rose 14 k"),
    dict(id="nomades", nom="Les Nomades", accroche="Pièces d'inspiration africaine",
         texte="Des volumes sculptés, des ajours, des dorures mates : des pièces qui voyagent et racontent d'où l'on vient.",
         matieres="Laiton doré, perles, cristaux"),
]

# key = fichier de découpe (p<index du dossier 250108> ou real_<nom>)
# type: creoles | puces | pendantes | grimpantes | statement
P = []
def add(**k): P.append(k)

# ------------------------------------------------------------------ NOMADES
add(slug="nala", nom="Nala", col="nomades", type="statement", prix=98, stock=6, nouveau=True, vedette=True, src="real_nala",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["soiree","evenement","cadeau"],
    desc="Deux éventails plissés joints en S, aux reflets dorés éclatants.",
    perso="Nala assume : une silhouette audacieuse, tout en élégance.")
add(slug="amara", nom="Amara", col="nomades", type="pendantes", prix=92, stock=3, nouveau=True, src="real_amara",
    matiere="Laiton doré", couleurs=["or","rouge","bleu"], pierre="cristal", occ=["soiree","evenement","cadeau"],
    desc="Disques floraux ajourés coiffés d'un dôme miroir et de petits cristaux colorés.",
    perso="Amara ne passe jamais inaperçue : elle arrive, et la lumière la suit.")
add(slug="sira", nom="Sira", col="nomades", type="creoles", prix=59, stock=0, src="p31",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["quotidien","soiree"],
    desc="Croissants sculptés à la finition dorée mate, qui épousent le lobe.",
    perso="Sira avance doucement, mais on se retourne toujours sur elle.")
add(slug="oumou", nom="Oumou", col="nomades", type="pendantes", prix=72, stock=7, src="p33",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["soiree","evenement"],
    desc="Sphères de fil doré ajourées, légères comme des lanternes.",
    perso="Oumou voit grand : les yeux au loin, le rire toujours prêt.")
add(slug="imani", nom="Imani", col="nomades", type="puces", prix=66, stock=9, src="p36",
    matiere="Laiton doré, perles nacrées", couleurs=["or","perle"], pierre="perle", occ=["cadeau","evenement"],
    desc="Fleurs de métal doré cernées de petites perles nacrées.",
    perso="Imani garde de la douceur dans chaque geste, et du caractère derrière.")
add(slug="soline", nom="Soline", col="nomades", type="statement", prix=89, stock=2, src="p41",
    matiere="Laiton doré, perles", couleurs=["or","perle","blanc"], pierre="perle", occ=["soiree","evenement","cadeau"],
    desc="Soleil d'or et rayons de perles en gouttes, très graphique.",
    perso="Soline rayonne sans effort : on s'approche d'elle comme d'une fenêtre ouverte.")
add(slug="binta", nom="Binta", col="nomades", type="creoles", prix=64, stock=8, src="p43",
    matiere="Laiton cuivré", couleurs=["or","cuivre"], pierre=None, occ=["quotidien","soiree"],
    desc="Créoles ajourées à la texture de dentelle, finition cuivrée.",
    perso="Binta aime les détails que l'on découvre de près.")
add(slug="adama", nom="Adama", col="nomades", type="statement", prix=78, stock=5, src="p46",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["soiree","evenement"],
    desc="Coques filigranées en forme de feuille, ciselées de motifs fins.",
    perso="Adama porte les histoires de famille avec fierté.")
add(slug="rama", nom="Rama", col="nomades", type="creoles", prix=69, stock=10, src="p49",
    matiere="Laiton doré", couleurs=["or","cuivre"], pierre=None, occ=["quotidien","soiree"],
    desc="Anneaux ajourés en maille de métal, montés sur tige.",
    perso="Rama ne fait rien à moitié : un cercle parfait, une présence entière.")
add(slug="dalila", nom="Dalila", col="nomades", type="puces", prix=74, stock=6, src="p53",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["quotidien","soiree","cadeau"],
    desc="Dômes striés d'une spirale dorée, effet sculpture.",
    perso="Dalila tourne la tête et les conversations s'arrêtent.")
add(slug="naima", nom="Naïma", col="nomades", type="statement", prix=96, stock=4, nouveau=True, src="p55",
    matiere="Laiton doré, cristaux", couleurs=["or","blanc"], pierre="cristal", occ=["soiree","evenement"],
    desc="Éventail doré dont la cascade de cristaux épouse l'oreille.",
    perso="Naïma aime les soirées qui commencent tard et le rire qui éclate au milieu d'une phrase.")
add(slug="ramona", nom="Ramona", col="nomades", type="pendantes", prix=68, stock=7, src="p57",
    matiere="Laiton doré", couleurs=["or","cuivre"], pierre=None, occ=["soiree","cadeau"],
    desc="Carrés de métal ajourés, motif de cellules vivantes.",
    perso="Ramona dessine ses propres règles, droites et sans détour.")
add(slug="salimata", nom="Salimata", col="nomades", type="statement", prix=82, stock=3, src="p76",
    matiere="Laiton doré", couleurs=["or"], pierre=None, occ=["soiree","evenement"],
    desc="Ailes de feuilles ajourées en filigrane, légères et graphiques.",
    perso="Salimata danse sur les rythmes qu'elle choisit.")
add(slug="isatou", nom="Isatou", col="nomades", type="puces", prix=76, stock=5, src="p80",
    matiere="Laiton doré", couleurs=["or","cuivre"], pierre=None, occ=["quotidien","evenement"],
    desc="Cônes de métal à la texture grenée, très architecturaux.",
    perso="Isatou construit ce qu'elle imagine, pierre après pierre.")

# ------------------------------------------------------------------ ÉCLATANTES
add(slug="stella", nom="Stella", col="eclatantes", type="pendantes", prix=69, stock=2, nouveau=True, vedette=True, src="p09",
    matiere="Zircon, argent 925", couleurs=["argent","blanc"], pierre="zircon", occ=["soiree","evenement","cadeau"],
    desc="Étoiles de zircon suspendues à des huggies pavées.",
    perso="Stella ne cherche pas la lumière : elle l'emporte avec elle.")
add(slug="mila", nom="Mila", col="eclatantes", type="puces", prix=55, stock=9, src="p06",
    matiere="Zircon, argent 925", couleurs=["argent","blanc"], pierre="zircon", occ=["quotidien","soiree","cadeau"],
    desc="Puces papillon serties de zircons taille marquise.",
    perso="Mila est légère, vive, toujours en mouvement.")
add(slug="ilona", nom="Ilona", col="eclatantes", type="creoles", prix=62, stock=6, src="p00",
    matiere="Zircon, plaqué or", couleurs=["or","blanc"], pierre="zircon", occ=["soiree","cadeau"],
    desc="Huggies torsadées en infini, bandeau de zircons sertis.",
    perso="Ilona croit aux promesses qui durent.")
add(slug="oceane", nom="Océane", col="eclatantes", type="pendantes", prix=59, stock=8, src="p14",
    matiere="Zircon bleu, plaqué or", couleurs=["or","bleu"], pierre="zircon", occ=["soiree","cadeau","evenement"],
    desc="Huggies dorées et gouttes de zircon bleu, mobiles.",
    perso="Océane a la mer dans le regard et le calme qui va avec.")
add(slug="gaia", nom="Gaïa", col="eclatantes", type="pendantes", prix=79, stock=1, nouveau=True, src="p17",
    matiere="Zircon, plaqué or", couleurs=["or","blanc"], pierre="zircon", occ=["soiree","evenement"],
    desc="Créoles nouées pavées de zircons, au tombé effilé.",
    perso="Gaïa avance sûre d'elle, jusqu'au bout de la nuit.")
add(slug="iris", nom="Iris", col="eclatantes", type="creoles", prix=49, stock=11, src="p05",
    matiere="Zircons multicolores, plaqué or", couleurs=["or","multicolore","rose","vert","jaune","lilas"], pierre="zircon", occ=["quotidien","soiree","cadeau"],
    desc="Créoles fines ornées de zircons multicolores : rose, vert, jaune, lilas.",
    perso="Iris a toutes les couleurs dans son sac et dans ses idées.")
add(slug="rosa", nom="Rosa", col="eclatantes", type="creoles", prix=64, stock=5, src="p85",
    matiere="Zircon, argent 925", couleurs=["argent","blanc"], pierre="zircon", occ=["soiree","cadeau","evenement"],
    desc="Huggies fleur : un cœur de zircons entouré de pétales.",
    perso="Rosa fait fleurir ce qu'elle touche.")
add(slug="diane", nom="Diane", col="eclatantes", type="creoles", prix=58, stock=7, src="p91",
    matiere="Zircon, argent 925", couleurs=["argent","blanc"], pierre="zircon", occ=["soiree","cadeau"],
    desc="Huggies en triangle portant un zircon solitaire.",
    perso="Diane vise juste, toujours.")

# ------------------------------------------------------------------ ESSENTIELLES
add(slug="lucie", nom="Lucie", col="essentielles", type="puces", prix=39, stock=12, vedette=True, src="p04",
    matiere="Perle nacrée, acier inoxydable doré", couleurs=["or","perle","blanc"], pierre="perle", occ=["quotidien","bureau","cadeau"],
    desc="Puces perle nacrée, nichées dans une courbe dorée.",
    perso="Lucie, c'est la douceur qui ne se démode pas.")
add(slug="nina", nom="Nina", col="essentielles", type="grimpantes", prix=29, stock=10, src="p01",
    matiere="Zircon, acier inoxydable doré", couleurs=["or","blanc"], pierre="zircon", occ=["quotidien","bureau"],
    desc="Grimpantes à trois zircons, fermoir boule doré.",
    perso="Nina monte en lumière, une étoile après l'autre.")
add(slug="margot", nom="Margot", col="essentielles", type="puces", prix=35, stock=9, src="p56",
    matiere="Zircon, acier inoxydable doré", couleurs=["or","blanc"], pierre="zircon", occ=["quotidien","bureau","cadeau"],
    desc="Puces fleur de zircons sur tige dorée.",
    perso="Margot aime les petites choses qui font grand effet.")
add(slug="elia", nom="Elia", col="essentielles", type="grimpantes", prix=29, stock=8, src="p19",
    matiere="Zircon, acier inoxydable doré", couleurs=["or","blanc"], pierre="zircon", occ=["quotidien"],
    desc="Grimpante effilée de cinq zircons.",
    perso="Elia dessine l'oreille d'un trait de lumière.")
add(slug="tina", nom="Tina", col="essentielles", type="puces", prix=25, stock=14, src="p89",
    matiere="Zircon, acier inoxydable doré", couleurs=["or","blanc"], pierre="zircon", occ=["quotidien","bureau"],
    desc="Puce en goutte dorée, zircon au cœur.",
    perso="Tina porte la sienne depuis toujours et ne l'enlève jamais.")
add(slug="dina", nom="Dina", col="essentielles", type="creoles", prix=45, stock=6, src="p21",
    matiere="Acier inoxydable doré", couleurs=["or"], pierre=None, occ=["quotidien","bureau","cadeau"],
    desc="Huggies bombées à la finition dorée brillante.",
    perso="Dina n'a pas besoin d'en dire plus : le geste suffit.")
add(slug="alma", nom="Alma", col="essentielles", type="grimpantes", prix=32, stock=0, src="p08",
    matiere="Zircon, acier inoxydable doré", couleurs=["or","blanc"], pierre="zircon", occ=["quotidien","bureau"],
    desc="Grimpantes fines et lisses, une ligne d'or discrète.",
    perso="Alma, c'est l'élégance du quotidien, sans effort.")

# ------------------------------------------------------------------ PRÉCIEUSES
add(slug="cleo", nom="Cléo", col="precieuses", type="creoles", prix=89, stock=2, src="p60",
    matiere="Argent 925, zircons", couleurs=["argent","blanc"], pierre="zircon", occ=["quotidien","soiree","cadeau"],
    desc="Huggies croisées en argent 925, rail de zircons.",
    perso="Cléo aime les contrastes : l'éclat et la retenue.")
add(slug="laure", nom="Laure", col="precieuses", type="creoles", prix=99, stock=4, src="p83",
    matiere="Argent 925, zircons", couleurs=["argent","blanc"], pierre="zircon", occ=["cadeau","evenement"],
    desc="Huggies feuilles de laurier en argent 925, zircons.",
    perso="Laure collectionne les victoires discrètes.")
add(slug="clara", nom="Clara", col="precieuses", type="creoles", prix=109, stock=5, src="p50",
    matiere="Argent 925, zircons", couleurs=["argent","blanc"], pierre="zircon", occ=["soiree","cadeau","evenement"],
    desc="Huggies double rang en argent 925, solitaire de zircon.",
    perso="Clara a de la clarté partout : dans les idées comme dans le style.")
add(slug="aurelie", nom="Aurélie", col="precieuses", type="pendantes", prix=119, stock=6, vedette=True, src="p61",
    matiere="Argent plaqué or 14 k, zircons", couleurs=["or","blanc"], pierre="zircon", occ=["cadeau","evenement","soiree"],
    desc="Huggies argent plaqué or 14 carats, pendant ovale.",
    perso="Aurélie a l'élégance des matins dorés.")
add(slug="marine", nom="Marine", col="precieuses", type="pendantes", prix=129, stock=3, nouveau=True, src="p10",
    matiere="Argent plaqué or 14 k", couleurs=["or"], pierre=None, occ=["cadeau","quotidien"],
    desc="Étoile de mer texturée, argent plaqué or 14 carats.",
    perso="Marine garde le souvenir de chaque été.")
add(slug="lucia", nom="Lucia", col="precieuses", type="pendantes", prix=95, stock=7, src="p11",
    matiere="Argent plaqué or 14 k, zircon", couleurs=["or","blanc"], pierre="zircon", occ=["cadeau","quotidien"],
    desc="Trèfle à quatre feuilles serti d'un zircon, argent plaqué or 14 carats.",
    perso="Lucia a de la chance, et elle sait pourquoi.")
add(slug="sidonie", nom="Sidonie", col="precieuses", type="pendantes", prix=139, stock=2, src="p12",
    matiere="Pierre bleue, argent plaqué or 14 k, zircon", couleurs=["or","bleu"], pierre="zircon", occ=["cadeau","evenement","soiree"],
    desc="Pierre bleue sertie d'un zircon, argent plaqué or 14 carats.",
    perso="Sidonie fait de chaque détail une histoire.")
add(slug="cecile", nom="Cécile", col="precieuses", type="puces", prix=85, stock=8, src="p44",
    matiere="Argent 925, zircons", couleurs=["argent","blanc"], pierre="zircon", occ=["quotidien","cadeau","evenement"],
    desc="Puces croix étoilées en argent 925, zircons.",
    perso="Cécile marche en confiance, étoile après étoile.")

# ------------------------------------------------------------------ images
def key_to_source(key):
    if key.startswith("real_"):
        return {"real_nala": "Downloads/IMG_0603.jpeg (photo MAGALAÏ)", "real_amara": "Downloads/IMG_0606.jpeg (photo MAGALAÏ)"}[key]
    return "250108 #" + key[1:]

def export_webp(im, path, maxside, q=88):
    im = im.copy()
    im.thumbnail((maxside, maxside), Image.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=q, method=6, exact=True)
    return im.size

def crop_alpha(im, pad_ratio=0.05):
    a = im.getchannel("A").point(lambda v: 255 if v > 10 else 0)
    bb = a.getbbox()
    if not bb: return im
    x0, y0, x1, y1 = bb
    pw = int((x1 - x0) * pad_ratio) + 2; ph = int((y1 - y0) * pad_ratio) + 2
    return im.crop((max(0, x0 - pw), max(0, y0 - ph), min(im.width, x1 + pw), min(im.height, y1 + ph)))

def process(prod):
    key = prod["src"]
    cut = Image.open(f"{SCRATCH}/cut_out/{key}.cut.png").convert("RGBA")
    lab = Image.open(f"{SCRATCH}/cut_out/{key}.labels.png").convert("L")
    lab = np.array(lab.resize(cut.size, Image.NEAREST))
    out = f"{PROJECT}/public/assets/img/produits/{prod['slug']}"
    imgs = []
    # ensemble (tous les éléments)
    full = crop_alpha(cut)
    export_webp(full, f"{out}/ensemble.webp", 1100)
    export_webp(full, f"{out}/mini.webp", 520, q=84)
    imgs.append({"id": "ensemble", "label": "Vue d'ensemble", "src": f"assets/img/produits/{prod['slug']}/ensemble.webp"})
    n_inst = int(lab.max())
    if n_inst >= 2:
        a = np.array(cut.getchannel("A"))
        for k in range(1, min(n_inst, 2) + 1):
            m = (lab == k)
            m = np.array(Image.fromarray((m * 255).astype(np.uint8)).filter(__import__("PIL.ImageFilter", fromlist=["MaxFilter"]).MaxFilter(9))) > 0
            sub = np.array(cut).copy()
            sub[..., 3] = np.where(m, sub[..., 3], 0)
            part = crop_alpha(Image.fromarray(sub, "RGBA"), 0.08)
            if part.width < 40 or part.height < 40: continue
            export_webp(part, f"{out}/vue-{k}.webp", 1000)
            imgs.append({"id": f"vue-{k}", "label": f"Vue {k}", "src": f"assets/img/produits/{prod['slug']}/vue-{k}.webp"})
    return imgs

def main():
    out = []
    sources = []
    for i, pr in enumerate(P):
        imgs = process(pr)
        ref = f"MG-{i+1:03d}"
        item = dict(
            ref=ref, slug=pr["slug"], nom=pr["nom"], collection=pr["col"], type=pr["type"],
            prix=pr["prix"], stock=pr["stock"], nouveau=bool(pr.get("nouveau")), vedette=bool(pr.get("vedette")),
            matiere=pr["matiere"], pierre=pr["pierre"], couleurs=pr["couleurs"], occasions=pr["occ"],
            description=pr["desc"], personnalite=pr["perso"],
            dimensions=None, poids=None, fermoir=None,
            images=imgs,
        )
        out.append(item)
        sources.append(f"{pr['slug']:10s} <- {key_to_source(pr['src'])}")
    data = dict(
        devise="CHF", collections=COLLECTIONS, produits=out,
        _comment="Catalogue de démonstration : noms, prix, stocks et textes sont provisoires. Photos provisoires (voir SOURCES.txt).",
    )
    os.makedirs(f"{PROJECT}/data", exist_ok=True)
    json.dump(data, open(f"{PROJECT}/data/catalogue.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    open(f"{PROJECT}/public/assets/img/produits/SOURCES.txt", "w", encoding="utf-8").write(
        "Photos provisoires de la démonstration.\n"
        "- nala, amara : tes vraies photos (IMG_0603, IMG_0606) détourées.\n"
        "- les autres : images du dossier « publier 250108 » (moodboard, visuels de marques tierces) détourées.\n"
        "  À REMPLACER par tes propres photos avant toute mise en ligne.\n\n" + "\n".join(sources) + "\n")
    print(len(out), "produits écrits")

if __name__ == "__main__":
    main()
