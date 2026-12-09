"""Favicon MAGALAÏ (09/12/2026) : le M or sur carré bordeaux, M réduit (≈ 46 % de la hauteur au lieu de 83 %).
Régénère favicon.svg, favicon.ico (16/32/48), favicon-48, apple-touch-icon (180), icon-192, icon-512.
Usage : python3 tools/favicon.py   (Pillow requis ; aucun autre outil)"""
import re, os, sys
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
LOGO = os.path.join(ROOT, 'public', 'assets', 'img', 'logo')
BORDEAUX, OR = '#6E1423', '#F1D682'
# tracé du M (contours Brown Sugar), boîte : x 120→726, y 120→826
M = 'M726 120V826H650V144Q600 165 564.5 210.5Q529 256 505 317.5Q481 379 467 448.5Q453 518 446 587.5Q439 657 436.5 718.5Q434 780 434 826H424L154 204L126 138V826H120V120H203L431 647Q437 578 449 504.5Q461 431 482 362.5Q503 294 536 239Q569 184 615.5 152Q662 120 726 120Z'
BOX = (120, 120, 726, 826)
HAUTEUR = 0.46          # part de la hauteur de l'icône occupée par le M

def polygones(d):
    toks = re.findall(r'[MLHVQZ]|-?\d+(?:\.\d+)?', d); i = 0; cmd = None; x = y = 0; cur = []; out = []
    def num():
        nonlocal i; v = float(toks[i]); i += 1; return v
    while i < len(toks):
        t = toks[i]
        if re.match(r'[MLHVQZ]', t): cmd = t; i += 1
        if cmd == 'M': x, y = num(), num(); cur = [(x, y)]
        elif cmd == 'L': x, y = num(), num(); cur.append((x, y))
        elif cmd == 'H': x = num(); cur.append((x, y))
        elif cmd == 'V': y = num(); cur.append((x, y))
        elif cmd == 'Q':
            cx, cy, ex, ey = num(), num(), num(), num()
            for k in range(1, 13):
                s = k / 12; cur.append(((1 - s) ** 2 * x + 2 * (1 - s) * s * cx + s * s * ex, (1 - s) ** 2 * y + 2 * (1 - s) * s * cy + s * s * ey))
            x, y = ex, ey
        elif cmd == 'Z': out.append(cur); cur = []
    return out

def geometrie(taille):
    w, h = BOX[2] - BOX[0], BOX[3] - BOX[1]; k = taille * HAUTEUR / h
    ox = (taille - w * k) / 2 - BOX[0] * k; oy = (taille - h * k) / 2 - BOX[1] * k
    return k, ox, oy

def icone(taille, arrondi=0.0):
    S = 4; T = taille * S
    im = Image.new('RGBA', (T, T), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    if arrondi: dr.rounded_rectangle((0, 0, T - 1, T - 1), radius=int(T * arrondi), fill=BORDEAUX)
    else: dr.rectangle((0, 0, T, T), fill=BORDEAUX)
    k, ox, oy = geometrie(T)
    for poly in polygones(M): dr.polygon([(px * k + ox, py * k + oy) for px, py in poly], fill=OR)
    return im.resize((taille, taille), Image.LANCZOS)

def main():
    for taille, nom, arr in [(48, 'favicon-48', .22), (180, 'apple-touch-icon', 0), (192, 'icon-192', 0), (512, 'icon-512', 0)]:
        icone(taille, arr).save(os.path.join(LOGO, f'{nom}.png'))
    icone(256, .22).save(os.path.join(ROOT, 'public', 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    k, ox, oy = geometrie(846)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 846 846"><rect width="846" height="846" rx="186" fill="{BORDEAUX}"/>'
           f'<g transform="translate({ox:.1f} {oy:.1f}) scale({k:.4f})"><path fill="{OR}" d="{M}"/></g></svg>\n')
    open(os.path.join(LOGO, 'favicon.svg'), 'w').write(svg)
    print('icônes écrites : favicon.svg, favicon.ico, favicon-48, apple-touch-icon, icon-192, icon-512')

if __name__ == '__main__': main()
