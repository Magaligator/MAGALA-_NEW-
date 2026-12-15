"""16/12/2026 : nouvelle photo portée de Soraia (rouge) — remplace porte-1.
Usage : python3 tools/soraia-portee-1612.py "<chemin du .avif>" ; puis npm run build"""
import os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = os.path.join(ROOT, 'public', 'assets', 'img', 'ivoire', 'soraia')
im = Image.open(sys.argv[1]).convert('RGB'); w, h = im.size
nh = round(w / 0.8); y = round((h - nh) * .5); im = im.crop((0, y, w, y + nh))   # 4:5 comme les autres photos
im.resize((1000, 1250), Image.LANCZOS).save(os.path.join(D, 'porte-1.webp'), 'WEBP', quality=82, method=6)
im.resize((480, 600), Image.LANCZOS).save(os.path.join(D, 'porte-1-480.webp'), 'WEBP', quality=82, method=6)
