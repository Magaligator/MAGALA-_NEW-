"""16/12/2026 17h36 : nouvelles photos de Yara (MG-048), versions Photoroom (@2x), au format 4:5.
  IMG_1412 (Embellisseur) → vue d'ensemble · IMG_1400 (Embellisseur) → vue 1 · IMG_1412 (Mannequins IA) → portée.
  Les bijoux ne sont jamais coupés : recadrage quand ils tiennent dans un 4:5, sinon le fond uni est prolongé (haut et bas).
Usage : python3 tools/yara-photoroom-1612.py ~/Downloads/Photoroom ; puis npm run build"""
import os, sys
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DL = sys.argv[1]
D = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire', 'yara')
op = lambda n: Image.open(os.path.join(DL, n)).convert('RGB')

def crop45(im, cx):
    w, h = im.size; nw = round(h * .8); x = min(max(round(w * cx - nw / 2), 0), w - nw); return im.crop((x, 0, x + nw, h))
def pad45(im, haut=.5, fondu_haut=140, fondu_bas=300):
    """Prolonge le fond uni en haut et en bas ; la jonction est fondue dans une version très floue (aucun bord visible)."""
    w, h = im.size; th = round(w / .8); pad = th - h; pt = round(pad * haut); pb = pad - pt
    def bande(y0, y1, n):
        return im.crop((0, y0, w, y1)).resize((w, 1), Image.BOX).resize((w, n), Image.NEAREST)
    base = Image.new('RGB', (w, th)); base.paste(bande(0, 10, pt), (0, 0)); base.paste(im, (0, pt)); base.paste(bande(h - 10, h, pb), (0, pt + h))
    flou = base.filter(ImageFilter.GaussianBlur(110))
    m = Image.new('L', (w, th), 0); m.paste(255, (0, pt, w, pt + h))
    for i in range(fondu_haut): m.paste(int(255 * i / fondu_haut), (0, pt + i, w, pt + i + 1))
    for i in range(fondu_bas): m.paste(int(255 * i / fondu_bas), (0, pt + h - 1 - i, w, pt + h - i))
    return Image.composite(base, flou, m)
def save(im, nom):
    im.resize((1000, 1250), Image.LANCZOS).save(os.path.join(D, nom + '.webp'), 'WEBP', quality=84, method=6)
    im.resize((480, 600), Image.LANCZOS).save(os.path.join(D, nom + '-480.webp'), 'WEBP', quality=84, method=6)
    return im
ens = save(crop45(op('IMG_1412 (Embellisseur de produit)@2x.avif'), .505), 'ensemble')
ens.resize((480, 600), Image.LANCZOS).save(os.path.join(D, 'mini.webp'), 'WEBP', quality=84, method=6)
save(pad45(op('IMG_1400 (Embellisseur de produit)@2x.avif'), .42), 'vue-1')
save(crop45(op('IMG_1412 (Mannequins IA)@2x.avif'), .52), 'porte-1')
