// Écrit le guide « Quelle paire pour quelle envie ? » dans la section IV de public/histoire.html (entre <!--GUIDE--> et <!--/GUIDE-->),
// avec la même source que la page Boutique (public/assets/js/guide-paire.js). À relancer si un modèle du guide change.
import { readFileSync, writeFileSync } from 'node:fs';
import { guidePaireHistoire } from '../public/assets/js/guide-paire.js';
const cat = JSON.parse(readFileSync(new URL('../data/catalogue.json', import.meta.url), 'utf8'));
const f = new URL('../public/histoire.html', import.meta.url);
const html = readFileSync(f, 'utf8');
const bloc = guidePaireHistoire(cat.produits, { url: (s) => `/produit/${s}`, img: (src) => src });
const out = html.replace(/<!--GUIDE-->[\s\S]*?<!--\/GUIDE-->/, () => `<!--GUIDE-->${bloc}<!--/GUIDE-->`);
if (out === html && !html.includes(bloc)) throw new Error('repères <!--GUIDE--> introuvables dans histoire.html');
writeFileSync(f, out); console.log('histoire.html : guide à jour');
