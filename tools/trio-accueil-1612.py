# Photo « trio » de l'accueil (v5, 16/12 soir) : trois portraits en arche recadrés dans la même photo (un par femme).
# webp sRGB sans EXIF, 2 tailles (480 / 720 px de large). Aucun effet lumineux : recadrage + netteté douce seulement.
from PIL import Image, ImageFilter
import os
SRC = '/Users/magalitshikudi/Downloads/Trois femmes, trois éclats précieux.png'
OUT = 'public/assets/img/photos'
im = Image.open(SRC).convert('RGB')
# (nom, x0, y0, largeur, hauteur) dans la photo d'origine 1672 x 941 ; rapport 0,56
CROPS = [('christel', 365, 100, 470, 840), ('daniela', 805, 30, 470, 840), ('magali', 1190, 0, 470, 840)]
for nom, x, y, w, h in CROPS:
    c = im.crop((x, y, x + w, y + h)).resize((720, round(720 * h / w)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.4, percent=40, threshold=2))
    for lg, q in ((480, 78), (720, 80)):
        r = c.resize((lg, round(lg * h / w)), Image.LANCZOS)
        f = f'{OUT}/trio-{nom}-v5-{lg}.webp'; r.save(f, 'WEBP', quality=q, method=6); print(f, r.size, round(os.path.getsize(f) / 1024), 'Ko')
