// Génère les fichiers publics statiques à partir de data/catalogue.json :
//   - public/assets/data/catalogue.json  (catalogue + prénoms dessinés en Brown Sugar : champ `nomSvg`)
//   - public/assets/data/brand.json      (logo MAGALAÏ + libellés des collections dessinés en Brown Sugar)
//   - public/assets/img/logo/*.svg       (logo bordeaux / or / blanc)
// Usage : node tools/build_public.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutName } from '../server/brown-sugar.mjs';
import { publicCatalogue, brandData, OCCASIONS } from '../server/catalogue.mjs';
import { SHOP } from '../server/config.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(readFileSync(path.join(root, 'data', 'catalogue.json'), 'utf8'));
const pub = publicCatalogue(cat, { livraison: SHOP.livraison, ecrinCadeau: SHOP.ecrinCadeau, retours: SHOP.retours, occasions: OCCASIONS, contact: SHOP.contact, paiement: 'demo' });
mkdirSync(path.join(root, 'public/assets/data'), { recursive: true });
writeFileSync(path.join(root, 'public/assets/data/catalogue.json'), JSON.stringify(pub));
// galerie « Occasions spéciales » (aperçu sans serveur) : les photos de départ
const galerieSeed = JSON.parse(readFileSync(path.join(root, 'data', 'galerie-seed.json'), 'utf8'));
writeFileSync(path.join(root, 'public/assets/data/galerie.json'), JSON.stringify({ version: 'statique', items: galerieSeed.map((g, i) => ({ id: i + 1, ...g, date: '', boucle: null })) }));
const brand = brandData(cat);
writeFileSync(path.join(root, 'public/assets/data/brand.json'), JSON.stringify(brand));
writeFileSync(path.join(root, 'public/assets/js/brand.js'),
  '// Généré par tools/build_public.mjs — logo MAGALAÏ (contours Brown Sugar)\nexport const LOGO = ' + JSON.stringify(brand.logo) + ';\nexport const ECRIN = ' + JSON.stringify(brand.ecrin) + ';\n');

// logos SVG
mkdirSync(path.join(root, 'public/assets/img/logo'), { recursive: true });
const L = layoutName('MAGALAÏ');
const mk = (fill, name) => writeFileSync(path.join(root, `public/assets/img/logo/${name}.svg`),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.w} ${L.h}" role="img" aria-label="MAGALAÏ"><path fill="${fill}" d="${L.d}"/></svg>`);
mk('#6E1423', 'magalai-bordeaux'); mk('#F1D682', 'magalai-or'); mk('#FFFFFF', 'magalai-blanc');

// favicon : M doré sur fond bordeaux
const M = layoutName('M', { pad: 120 });
writeFileSync(path.join(root, 'public/assets/img/logo/favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${M.w} ${M.w}"><rect width="${M.w}" height="${M.w}" rx="${Math.round(M.w * 0.22)}" fill="#6E1423"/><g transform="translate(0 ${Math.round((M.w - M.h) / 2)})"><path fill="#F1D682" d="${M.d}"/></g></svg>`);

const missing = pub.produits.filter((p) => p.nomSvg?.missing?.length).map((p) => `${p.nom} (${p.nomSvg.missing.join('')})`);
console.log(`catalogue public : ${pub.produits.length} produits ; logo ${L.w}x${L.h}`);
if (missing.length) console.log('prénoms avec lettres manquantes (repli typographique) :', missing.join(', '));
