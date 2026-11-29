# -*- coding: utf-8 -*-
"""
Ajoute des lettres de la police Brown Sugar au site à partir d'un PDF exporté depuis Canva.

  1. Dans Canva : un texte en police « Brown Sugar » contenant les lettres voulues, par exemple
        ABCDEFGHIJKLMNOPQRSTUVWXYZ  ÀÂÄÇÈÉÊËÎÏÔÖÙÛÜ  0123456789
     -> Télécharger -> PDF (standard).
  2. python3 tools/ajouter_lettres.py "mon-export.pdf"
  3. node tools/build_public.mjs   (puis relancer le serveur)

Les lettres déjà connues ne sont pas modifiées. Aucun fichier de police n'est créé ni publié :
seuls les contours des lettres sont conservés (data/private/), pour dessiner les prénoms en SVG.
Dépendances : pymupdf, fonttools   (pip install pymupdf fonttools)
"""
import io
import json
import os
import sys

import pymupdf
from fontTools.agl import toUnicode
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.path.join(ROOT, "data", "private", "brown-sugar-glyphs.json")


def main(pdf):
    store = json.load(open(STORE, encoding="utf-8"))
    glyphs = store["glyphs"]
    added = []
    doc = pymupdf.open(pdf)
    seen = set()
    for page in doc:
        for fo in page.get_fonts(full=True):
            if "brown" not in fo[3].lower() or fo[0] in seen:
                continue
            seen.add(fo[0])
            _, _, _, content = doc.extract_font(fo[0])
            if not content:
                continue
            tt = TTFont(io.BytesIO(content))
            gs = tt.getGlyphSet()
            hmtx = tt["hmtx"]
            glyf = tt["glyf"]
            if tt["head"].unitsPerEm != store["upm"]:
                print("  ! unitsPerEm différent, police ignorée")
                continue
            cmap = {v: chr(k) for k, v in (tt.getBestCmap() or {}).items()}
            for g in tt.getGlyphOrder():
                if g in (".notdef", "space") or glyf[g].numberOfContours == 0:
                    continue
                ch = cmap.get(g) or toUnicode(g)
                if not ch or len(ch) != 1:
                    continue
                ch = ch.upper() if ch.isalpha() else ch
                if ch in glyphs:
                    continue
                pen = SVGPathPen(gs)
                gs[g].draw(pen)
                bp = BoundsPen(gs)
                gs[g].draw(bp)
                glyphs[ch] = {"d": pen.getCommands(), "adv": hmtx[g][0], "b": [round(x, 1) for x in bp.bounds]}
                added.append(ch)
    json.dump(store, open(STORE, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("Lettres ajoutées :", " ".join(sorted(added)) or "aucune (déjà connues)")
    print("Lettres disponibles :", " ".join(sorted(glyphs)))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])
