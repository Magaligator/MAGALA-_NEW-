# -*- coding: utf-8 -*-
"""
Détoure ton packaging (sac, écrin, pochette velours) sur la photo du fournisseur et exporte des WebP transparents.
Usage : python3 tools/build_packaging.py "<photo>.jpg"   (dépend de pillow, numpy, opencv)
La photo de départ : ~/Downloads/6380dd556497a6a4cc52c45c8071aa81.jpg (3024×4032, orientation EXIF).
"""
import os, sys
import cv2, numpy as np
from PIL import Image, ImageOps

SRC = sys.argv[1] if len(sys.argv) > 1 else "/Users/magalitshikudi/Downloads/6380dd556497a6a4cc52c45c8071aa81.jpg"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "assets", "img", "packaging")
os.makedirs(OUT, exist_ok=True)

src = ImageOps.exif_transpose(Image.open(SRC)).convert("RGB")
W0, H0 = 2016, 2688                                   # espace de travail du masque
work = np.array(src.resize((W0, H0), Image.LANCZOS))[:, :, ::-1].copy()   # BGR

# 1) masque « rouge » sur une version éclaircie (pour garder les zones d'ombre du sac)
g = ((work / 255.0) ** 0.55 * 255).astype(np.uint8)
h, s, v = cv2.split(cv2.cvtColor(g, cv2.COLOR_BGR2HSV))
red = (((h <= 14) | (h >= 163)) & (s >= 85) & (v >= 55)).astype(np.uint8) * 255
m = cv2.morphologyEx(red, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
mk = np.zeros_like(m)
for i in range(1, n):
    if st[i, cv2.CC_STAT_AREA] > 15000: mk[lab == i] = 255
# bouche les petits trous (dorure du logo), garde l'espace entre les anses
pad = cv2.copyMakeBorder(mk, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
inv = 255 - pad
nh, labh, sth, _ = cv2.connectedComponentsWithStats(inv, 4)
holes = np.zeros_like(inv)
for i in range(1, nh):
    x, y, w_, h_, a = sth[i]
    if not (x == 0 or y == 0 or x + w_ >= inv.shape[1] or y + h_ >= inv.shape[0]) and a < 30000:
        holes[labh == i] = 255
mk = mk | holes[1:-1, 1:-1]

# 2) GrabCut pour affiner les bords
gc = np.full(mk.shape, cv2.GC_BGD, np.uint8)
gc[cv2.dilate(mk, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))) > 0] = cv2.GC_PR_BGD
gc[mk > 0] = cv2.GC_PR_FGD
gc[cv2.erode(mk, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 0] = cv2.GC_FGD
small = cv2.resize(g, (W0 // 2, H0 // 2)); gcs = cv2.resize(gc, (W0 // 2, H0 // 2), interpolation=cv2.INTER_NEAREST)
cv2.grabCut(small, gcs, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
res = ((gcs == cv2.GC_FGD) | (gcs == cv2.GC_PR_FGD)).astype(np.uint8) * 255
res = cv2.resize(res, (W0, H0), interpolation=cv2.INTER_LINEAR)
mask = ((res > 127).astype(np.uint8) * 255)
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))

# 3) export (moitié de la résolution d'origine)
EW = 1512; EH = int(round(src.size[1] * EW / src.size[0]))
srcs = np.array(src.resize((EW, EH), Image.LANCZOS))
f = EW / W0
m = cv2.resize(mask, (EW, EH), interpolation=cv2.INTER_LINEAR)
n, lab, st, _ = cv2.connectedComponentsWithStats((m > 127).astype(np.uint8), 8)
pouch_id = max([i for i in range(1, n) if st[i, 1] > EH * 0.62], key=lambda i: st[i, 4])
pouch = (lab == pouch_id)
rest = (m > 127) & (~pouch)
# ligne de séparation sac / écrin (suit l'ombre entre les deux)
poly = np.array([(1262, 900), (1250, 1050), (1235, 1200), (1210, 1400), (1190, 1550), (1175, 1650),
                 (1140, 1800), (1090, 1900), (1060, 2000), (1000, 2200), (950, 2688)], np.float64) * f
yy, xx = np.mgrid[0:EH, 0:EW]
left = xx < np.interp(yy, poly[:, 1], poly[:, 0])
bag = rest & left & (yy < 2100 * f)
box = rest & (~left)

def biggest(b, open_px=0):
    u = b.astype(np.uint8) * 255
    if open_px: u = cv2.morphologyEx(u, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_px, open_px)))
    n2, l2, s2, _ = cv2.connectedComponentsWithStats(u, 8)
    if n2 < 2: return b
    k = 1 + int(np.argmax(s2[1:, cv2.CC_STAT_AREA]))
    return l2 == k

parts = {"sac-cadeau": biggest(bag, 9), "ecrin": biggest(box, 25), "pochette-velours": pouch, "groupe": (m > 127)}

def to_alpha(b):
    a = cv2.GaussianBlur(b.astype(np.float32), (0, 0), 1.1)
    return np.clip((a - 0.45) / 0.35, 0, 1)

def defringe(rgb, alpha):
    inner = cv2.erode((alpha > 0.98).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    band = cv2.dilate(inner, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))) - inner
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    inp = cv2.inpaint(bgr, (band > 0).astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
    out = bgr.copy(); sel = alpha < 0.995; out[sel] = inp[sel]
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB)

for name, b in parts.items():
    a = to_alpha(b)
    ys, xs = np.where(a > 0.02)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    p = 6
    x0, y0, x1, y1 = max(0, x0 - p), max(0, y0 - p), min(EW, x1 + p), min(EH, y1 + p)
    rgb = defringe(srcs[y0:y1, x0:x1], a[y0:y1, x0:x1])
    im = Image.fromarray(np.dstack([rgb, (a[y0:y1, x0:x1] * 255).astype(np.uint8)]), "RGBA")
    maxside = 1500 if name == "groupe" else 1100
    im.thumbnail((maxside, maxside), Image.LANCZOS)
    im.save(os.path.join(OUT, name + ".webp"), "WEBP", quality=90, method=6)
    print(name, im.size)
