"""16/12/2026 : 3 photos de l'écrin cadeau MAGALAÏ (soirée de lancement) pour la section « Un écrin qui fait déjà le cadeau » de la page Histoire.
WebP 480 / 800 px de large, sans métadonnées. Usage : python3 tools/ecrin-histoire-1612.py "<dossier des photos>" """
import os, sys, io
from PIL import Image, ImageCms
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = sys.argv[1]
OUT = os.path.join(ROOT, 'public', 'assets', 'img', 'soiree-lancement'); SRGB = ImageCms.createProfile('sRGB')
for f, nom in [('DSC06130-89', 'ecrin-cadeau-magalai-ouvert-boucles'), ('DSC06223-123', 'sac-cadeau-rouge-magalai'), ('DSC05716-37', 'ecrin-cadeau-magalai-boucles-dorees')]:
    im = Image.open(os.path.join(SRC, f + '.jpg')); icc = im.info.get('icc_profile'); im = im.convert('RGB')
    if icc:
        try: im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), SRGB, outputMode='RGB')
        except Exception: pass
    W, H = im.size
    for lg, q in ((480, 68), (800, 72)):
        h = round(H * lg / W); im.resize((lg, h), Image.LANCZOS).save(os.path.join(OUT, f'{nom}-{lg}.webp'), 'WEBP', quality=q, method=6)
        print(nom, lg, h, os.path.getsize(os.path.join(OUT, f'{nom}-{lg}.webp')) // 1000, 'Ko')
