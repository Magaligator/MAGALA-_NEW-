# Photo « trio » de l'accueil : netteté + lumière sur les boucles d'oreilles, puis webp sRGB sans EXIF en 4 tailles.
# Source : version nette fournie le 16/12 à 17h10. On ne peut pas inventer de détails absents de la source : on agrandit proprement (Lanczos),
# on affine (netteté douce) et on ajoute de la lumière (éclat doré) uniquement sur les trois boucles d'oreilles.
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
import os
SRC = '/Users/magalitshikudi/Downloads/MAGALAI_Un_prenom_une_allure_v4.webp'
OUT = 'public/assets/img/photos'
S = 1.5                                                    # agrandissement de travail
im = Image.open(SRC).convert('RGB')
W0, H0 = im.size
base = im.resize((round(W0 * S), round(H0 * S)), Image.LANCZOS)
base = base.filter(ImageFilter.UnsharpMask(radius=1.7, percent=62, threshold=2))       # netteté douce
base = ImageEnhance.Contrast(base).enhance(1.045)
base = ImageEnhance.Color(base).enhance(1.05)

# (centre x, centre y, demi-largeur, demi-hauteur) en pixels de la source
BOUCLES = [(737, 232, 31, 34), (1045, 229, 30, 30), (1479, 205, 21, 40)]
def masque(cx, cy, rx, ry, k, flou):
    m = Image.new('L', base.size, 0)
    ImageDraw.Draw(m).ellipse([(cx - rx * k) * S, (cy - ry * k) * S, (cx + rx * k) * S, (cy + ry * k) * S], fill=255)
    return m.filter(ImageFilter.GaussianBlur(flou * S))

for cx, cy, rx, ry in BOUCLES:
    # 1) la boucle elle-même : un peu plus lumineuse, contrastée, saturée
    m = masque(cx, cy, rx, ry, 1.05, 4)
    lift = ImageEnhance.Brightness(base).enhance(1.07); lift = ImageEnhance.Contrast(lift).enhance(1.10); lift = ImageEnhance.Color(lift).enhance(1.05)
    base = Image.composite(lift, base, m)
    # 2) éclat : les hautes lumières de la boucle débordent en un halo doré (blend « écran »)
    haut = base.point(lambda v: 0 if v < 190 else min(255, int((v - 190) * 3.0)))
    haut = Image.composite(haut, Image.new('RGB', base.size, 0), masque(cx, cy, rx, ry, 1.1, 3))
    haut = haut.filter(ImageFilter.GaussianBlur(5 * S))
    base = Image.blend(base, ImageChops.screen(base, haut), 0.45)
    # 3) lueur chaude très douce autour de la boucle
    halo = Image.new('RGB', base.size, (255, 238, 200))
    base = Image.composite(ImageChops.screen(base, Image.composite(halo, Image.new('RGB', base.size, 0), Image.new('L', base.size, 22))), base,
                           masque(cx, cy, rx, ry, 2.1, 16))

for w, q in ((800, 76), (1200, 78), (1672, 80), (2400, 80)):
    h = round(base.size[1] * w / base.size[0])
    r = base.resize((w, h), Image.LANCZOS)
    f = f'{OUT}/trio-magalai-boucles-oreilles-v3-{w}.webp'
    r.save(f, 'WEBP', quality=q, method=6)
    print(f, r.size, round(os.path.getsize(f) / 1024), 'Ko')
