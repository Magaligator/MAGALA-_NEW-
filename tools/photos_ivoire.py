# -*- coding: utf-8 -*-
"""Photos de boucles → fond ivoire #EFE2D8 uni, sans ombre, cadrage 4:5 (1000 × 1250), WebP — même rendu que les photos ivoire du site.
Utilisé le 07/12/2026 (Kimia, Mété, Camila, Daniela, Eva, Jessica, Nat, Soraia).

Mode d'emploi (Python avec Pillow = /usr/bin/python3 ; masques par Apple Vision, sans rien installer) :
  1. copier les photos dans <dossier>/src/<prénom>-1.png, <prénom>-2.png… (-1 = vue principale)
  2. swift tools/cutout.swift <dossier>/cut <dossier>/src/*.png
  3. /usr/bin/python3 tools/photos_ivoire.py <dossier> [prénom…]   → <dossier>/out/*.webp
  4. vérifier les images, puis les ranger dans public/assets/img/ivoire/<prénom>/ (ensemble, vue-1…, mini 480 × 600)
     et mettre à jour data/catalogue.json, puis npm run build et npm test.
Les trous fermés du masque (ex. miroir d'Eva pris pour du fond) sont rebouchés seulement si leur couleur s'écarte du fond.
"""
import sys, os, glob
from PIL import Image, ImageMath, ImageFilter, ImageChops
BG = (239, 226, 216); W, H = 1000, 1250
def estimate_bg(im, a):
    f = 6; sw, sh = max(1, im.width // f), max(1, im.height // f)
    m = a.point(lambda v: 255 if v < 6 else 0).filter(ImageFilter.MinFilter(9))   # fond sûr (loin des bords du bijou)
    ims = im.resize((sw, sh), Image.BOX); ms = m.resize((sw, sh), Image.BOX)
    r = 25
    # moyenne pondérée locale (convolution normalisée) via flou sur image prémultipliée
    chans = ims.split(); mf = ms.convert('F')
    blur = lambda x: x.filter(ImageFilter.BoxBlur(r)).filter(ImageFilter.BoxBlur(r))
    den = blur(mf.convert('L')).convert('F')
    out = []
    for c in chans:
        prem = ImageMath.lambda_eval(lambda e: e['c'] * e['m'] / 255.0, c=c.convert('F'), m=mf)
        pb = blur(prem.convert('L')).convert('F')
        out.append(ImageMath.lambda_eval(lambda e: e['p'] * 255.0 / (e['d'] + 0.001), p=pb, d=den))
    return [o.resize(im.size, Image.BICUBIC) for o in out], den.resize(im.size, Image.BICUBIC)
def fill_holes(im, a, bgs, k=4, seuil=22.0):
    """Trous fermés du masque (ex. miroir d'Eva pris pour du fond) : rebouchés seulement si leur couleur
    s'écarte nettement du fond estimé. Les vrais jours (intérieur des créoles, spirales) restent ivoire."""
    from PIL import ImageDraw, ImageStat
    sw, sh = im.width // k, im.height // k
    m = a.resize((sw, sh), Image.BOX).point(lambda v: 255 if v > 100 else 0)
    lab = m.copy()
    edge = [(x, 0) for x in range(sw)] + [(x, sh - 1) for x in range(sw)] + [(0, y) for y in range(sh)] + [(sw - 1, y) for y in range(sh)]
    for p in edge:
        if lab.getpixel(p) == 0: ImageDraw.floodfill(lab, p, 128)
    # distance couleur image / fond estimé, en petit
    ims = im.resize((sw, sh), Image.BOX); bs = Image.merge('RGB', [b.convert('L') for b in bgs]).resize((sw, sh), Image.BOX)
    dist = ImageChops.difference(ims, bs).convert('L')
    add = Image.new('L', (sw, sh), 0); px = lab.load(); n = 0
    for y in range(sh):
        for x in range(sw):
            if px[x, y] == 0:
                ImageDraw.floodfill(lab, (x, y), 200)
                comp = lab.point(lambda v: 255 if v == 200 else 0)
                st = ImageStat.Stat(dist, comp)
                area = ImageStat.Stat(comp).mean[0] / 255 * sw * sh
                if st.mean[0] > seuil and area > 20:
                    add.paste(255, mask=comp); n += 1
                ImageDraw.floodfill(lab, (x, y), 100)
    if not n: return a
    add = add.filter(ImageFilter.MaxFilter(3)).resize(im.size, Image.BILINEAR).filter(ImageFilter.GaussianBlur(1.5))
    print('   trous rebouchés :', n)
    return ImageChops.lighter(a, add)
def process(src, cut, dst, fill_w=0.80, fill_h=0.86):
    im = Image.open(src).convert('RGB'); a = Image.open(cut).getchannel('A')
    if a.size != im.size: a = a.resize(im.size, Image.BICUBIC)
    bgs, den = estimate_bg(im, a)
    a = fill_holes(im, a, bgs)
    af = a.convert('F'); res = []
    for i, c in enumerate(im.split()):
        o = ImageMath.lambda_eval(lambda e: e['I'] + (1 - e['a'] / 255.0) * (BG[i] - e['B']), I=c.convert('F'), a=af, B=bgs[i])
        res.append(o.convert('L'))
    out = Image.merge('RGB', res)
    # pixels purement « fond » : exactement BG
    pure = a.point(lambda v: 255 if v < 2 else 0)
    out.paste(Image.new('RGB', out.size, BG), mask=pure)
    bb = a.point(lambda v: 255 if v > 110 else 0).getbbox()
    bw, bh = bb[2] - bb[0], bb[3] - bb[1]
    s = min(W * fill_w / bw, H * fill_h / bh)
    big = out.resize((round(out.width * s), round(out.height * s)), Image.LANCZOS)
    cx, cy = (bb[0] + bb[2]) / 2 * s, (bb[1] + bb[3]) / 2 * s
    canvas = Image.new('RGB', (W, H), BG); canvas.paste(big, (round(W / 2 - cx), round(H * 0.495 - cy)))
    canvas.save(dst, 'WEBP', quality=86, method=6)
    return s, bw, bh
if __name__ == '__main__':
    S = sys.argv[1]; sys.argv = sys.argv[1:]
    os.makedirs(S + '/out', exist_ok=True)
    for src in sorted(glob.glob(S + '/src/*.png')):
        n = os.path.splitext(os.path.basename(src))[0]
        if len(sys.argv) > 1 and not any(n.startswith(x) for x in sys.argv[1:]): continue
        s, bw, bh = process(src, f'{S}/cut/{n}.cut.png', f'{S}/out/{n}.webp')
        print(n, 'échelle %.2f' % s, os.path.getsize(f'{S}/out/{n}.webp') // 1024, 'Ko')
