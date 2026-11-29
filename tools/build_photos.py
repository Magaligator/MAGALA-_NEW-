# -*- coding: utf-8 -*-
"""Photos d'ambiance provisoires (portraits du dossier « publier 250108 ») → public/assets/img/photos/*.webp
À remplacer par tes propres photos (même nom de fichier)."""
import os, glob, sys
from PIL import Image
SRC = "/Users/magalitshikudi/Documents/Projet/Maïda/Boucles d'oreilles/publier 250108"
OUT = os.path.join(os.environ["PROJECT"], "public/assets/img/photos"); os.makedirs(OUT, exist_ok=True)
files = sorted(f for f in glob.glob(SRC + "/*") if f.lower().endswith((".webp", ".jpg", ".jpeg", ".png")))
PICKS = {   # nom exporté : (index dans le dossier, largeur max, recadrage portrait 4:5 ou None)
    "soiree": (34, 1100, "4:5"), "evenement": (39, 1100, "4:5"), "quotidien": (45, 1100, "4:5"),
    "histoire": (42, 1200, "4:5"), "nomades": (74, 1100, "4:5"), "cadeau": (37, 1100, "4:5"),
}
log = []
for name, (i, w, ratio) in PICKS.items():
    im = Image.open(files[i]).convert("RGB")
    if ratio == "4:5":
        tw, th = im.width, int(im.width * 5 / 4)
        if th > im.height: tw, th = int(im.height * 4 / 5), im.height
        x0 = (im.width - tw) // 2; y0 = 0
        im = im.crop((x0, y0, x0 + tw, y0 + th))
    im.thumbnail((w, int(w * 1.3)), Image.LANCZOS)
    im.save(f"{OUT}/{name}.webp", "WEBP", quality=84, method=6)
    log.append(f"{name}.webp  <-  {os.path.basename(files[i])}")
open(OUT + "/SOURCES.txt", "w", encoding="utf-8").write("Photos d'ambiance provisoires (moodboard « publier 250108 », visuels de marques tierces).\nÀ REMPLACER par tes propres photos avant mise en ligne.\n\n" + "\n".join(log) + "\n")
print("\n".join(log))
