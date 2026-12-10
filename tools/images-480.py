"""Versions légères (480×600) des photos studio pour les vignettes et les cartes : <vue>-480.webp à côté de <vue>.webp.
Les grandes photos (1000×1250) ne sont pas touchées (qualité gardée). Relançable : ne refait que les vignettes manquantes ou périmées.
Une grande photo au-dessus de 200 Ko est réenregistrée un cran plus léger (qualité 80) depuis elle-même."""
import json, os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(os.path.join(ROOT, 'data', 'catalogue.json'), encoding='utf8'))
n = 0
for p in cat['produits']:
    for im in p.get('images', []):
        src = os.path.join(ROOT, 'public', im['src'])
        if '/img/ivoire/' not in im['src'] or not src.endswith('.webp') or not os.path.exists(src): continue
        if os.path.getsize(src) > 200 * 1024:
            Image.open(src).convert('RGB').save(src, 'WEBP', quality=80, method=6); print('allégée :', im['src'], os.path.getsize(src) // 1024, 'Ko')
        dst = src[:-5] + '-480.webp'
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src): continue
        Image.open(src).convert('RGB').resize((480, 600), Image.LANCZOS).save(dst, 'WEBP', quality=82, method=6); n += 1
print(n, 'vignette(s) 480 px écrite(s)')
