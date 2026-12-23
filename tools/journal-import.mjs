// Journal MAGALAÏ : lit le cahier des charges « 15 articles » (Markdown) et fabrique data/journal/articles.json.
// Ce fichier est ensuite importé en BROUILLONS dans la base au démarrage du serveur (server/journal.mjs, idempotent par slug).
//   Usage : node tools/journal-import.mjs "/chemin/vers/MAGALAI_ClaudeCode_Magazine_SEO_15_articles_CTA.md"
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
if (!src) { console.error('Indiquez le fichier Markdown des articles.'); process.exit(1); }
const md = readFileSync(src, 'utf8');
const cat = JSON.parse(readFileSync(path.join(root, 'data/catalogue.json'), 'utf8'));

// ---- catégories (ordre d'affichage) ; « Portraits » et « Autour du monde » restent inactives tant qu'aucun article n'y est publié
export const CATEGORIES = [
  ['art-de-porter', 'L’art de porter ses boucles d’oreilles'],
  ['secrets-du-bijou', 'Les secrets du bijou'],
  ['chaque-occasion', 'À chaque occasion, son allure'],
  ['tendances', 'Tendances & Inspirations'],
  ['autour-du-monde', 'Les boucles d’oreilles à travers le monde'],
  ['portraits', 'Portraits & Histoires de femmes'],
];
const catId = (nom) => (CATEGORIES.find(([, n]) => n === nom) || [])[0];

// ---- par article : photo de couverture (photos MAGALAÏ réelles, jamais de visuel tiers), destination du CTA (vérifiée sur le catalogue),
//      filtres de la sélection de pièces, articles associés. Tout est modifiable ensuite dans /admin → Journal.
const IV = (s) => `assets/img/ivoire/${s}/porte-1.webp`;
const PLAN = {
  'boucles-oreilles-forme-visage': { cover: [IV('alana'), 'Profil d’une femme aux cheveux courts portant des boucles d’oreilles Alana, un anneau rose et doré'], cta: '/boutique/essentielles', sel: ['collection=essentielles', 'collection=audacieuses'], assoc: ['types-boucles-oreilles'] },
  'boucles-oreilles-mariage': { cover: [IV('camila'), 'Profil d’une femme coiffée d’un chignon bas portant des boucles d’oreilles Camila, une goutte ornée de pierres'], cta: '/boutique/eclatantes', sel: ['collection=eclatantes', 'collection=precieuses'], assoc: ['boucles-oreilles-chignon', 'offrir-boucles-oreilles'] },
  'argent-925-ou-acier-inoxydable': { cover: [IV('vale'), 'Profil d’une femme aux cheveux blonds platine portant des boucles d’oreilles argentées rectangulaires'], cta: ['/boutique?matiere=argent%20925', '/boutique/precieuses'], sel: ['matiere=argent 925', 'matiere=acier'], assoc: ['nettoyer-entretenir-boucles-oreilles', 'laiton-ou-acier-inoxydable'] },
  'nettoyer-entretenir-boucles-oreilles': { cover: ['assets/img/packaging/pochette-velours.webp', 'Pochette en velours bordeaux MAGALAÏ, pour ranger ses boucles d’oreilles'], cta: '/boutique', sel: [], assoc: ['argent-925-ou-acier-inoxydable', 'laiton-ou-acier-inoxydable'] },
  'boucles-oreilles-cheveux-courts': { cover: [IV('lucie'), 'Profil d’une femme aux cheveux courts blond platine portant une petite boucle d’oreilles Lucie, violette'], cta: '/boutique/audacieuses', sel: ['collection=audacieuses', 'collection=essentielles'], assoc: ['boucles-oreilles-forme-visage', 'comment-porter-creoles'] },
  'boucles-oreilles-avec-lunettes': { cover: [IV('pascaline'), 'Profil d’une femme aux cheveux courts blond platine portant de petites boucles d’oreilles Pascaline'], cta: '/boutique/essentielles', sel: ['collection=essentielles', 'collection=audacieuses'], assoc: ['boucles-oreilles-cheveux-courts', 'boucles-oreilles-forme-visage'] },
  'boucles-oreilles-dorees-ou-argentees': { cover: [IV('daniela'), 'Profil d’une femme aux cheveux courts portant de grandes boucles d’oreilles dorées Daniela, en forme de spirale'], cta: '/boutique?couleur=or,argent', sel: ['couleur=or', 'couleur=argent'], assoc: ['argent-925-ou-acier-inoxydable'] },
  'tendances-boucles-oreilles-2027': { cover: [IV('christel'), 'Gros plan d’une oreille portant les boucles d’oreilles Christel, un grand soleil doré sculptural'], cta: '/boutique/audacieuses', sel: ['collection=audacieuses', 'collection=eclatantes', 'collection=nomades', 'collection=essentielles'], assoc: ['comment-porter-creoles'] },
  'boucles-oreilles-robe-noire': { cover: [IV('hermes'), 'Profil d’une femme coiffée d’un chignon portant de grandes boucles d’oreilles argentées Hermèsa, faites d’anneaux entrelacés'], cta: '/boutique/audacieuses', sel: ['collection=audacieuses', 'collection=eclatantes', 'collection=essentielles'], assoc: ['boucles-oreilles-dorees-ou-argentees', 'boucles-oreilles-chignon'] },
  'offrir-boucles-oreilles': { cover: ['assets/img/packaging/sac-cadeau.webp', 'Sac cadeau MAGALAÏ bordeaux et doré'], cta: '/boutique?occasion=cadeau', sel: ['occasion=cadeau'], assoc: ['types-boucles-oreilles'] },
  'types-boucles-oreilles': { cover: [IV('anais'), 'Profil d’une femme en chignon bas portant une petite créole dorée Patricia'], cta: '/boutique', sel: ['type=puces', 'type=creoles', 'type=pendantes'], assoc: ['boucles-oreilles-forme-visage', 'comment-porter-creoles', 'offrir-boucles-oreilles'] },
  'comment-porter-creoles': { cover: [IV('malaika'), 'Profil d’une femme aux cheveux bouclés portant une grande créole ornée de cauris, Malaïka'], cta: '/boutique?type=creoles', sel: ['type=creoles'], assoc: ['types-boucles-oreilles', 'boucles-oreilles-cheveux-courts'] },
  'boucles-oreilles-chignon': { cover: [IV('sofia'), 'Profil d’une femme coiffée d’un chignon flou portant une petite créole rose et colorée, Sofia'], cta: '/boutique/eclatantes', sel: ['collection=eclatantes', 'collection=audacieuses', 'collection=precieuses'], assoc: ['boucles-oreilles-mariage', 'boucles-oreilles-robe-noire'] },
  'laiton-ou-acier-inoxydable': { cover: [IV('ramatou'), 'Profil d’une femme aux cheveux bouclés portant de grandes boucles d’oreilles dorées Ramatou, en forme de disque martelé'], cta: '/boutique?matiere=laiton', sel: ['matiere=laiton', 'matiere=acier'], assoc: ['nettoyer-entretenir-boucles-oreilles', 'argent-925-ou-acier-inoxydable'] },
  'porter-bijoux-boheme-chic': { cover: [IV('cleopatre'), 'Profil d’une femme aux longs cheveux blonds portant de longues boucles d’oreilles ornées de cauris, Cléopâtre'], cta: '/boutique/nomades', sel: ['collection=nomades', 'collection=audacieuses', 'collection=essentielles'], assoc: ['comment-porter-creoles', 'boucles-oreilles-robe-noire'] },
};

// ---- vérification de la destination du CTA sur le catalogue réel (filtre sans résultat → destination de secours)
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const matchFacet = (p, f, v) => {
  const mat = norm(p.matiere);
  switch (f) {
    case 'collection': return p.collection === v;
    case 'type': return p.type === v;
    case 'couleur': return (p.couleurs || []).includes(v);
    case 'occasion': return (p.occasions || []).includes(v);
    case 'matiere': return v === 'or rose' ? /or rose/.test(mat) : v === 'plaque or' ? /plaque or(?! rose)/.test(mat) : mat.includes(v.split(' ')[0]);
    default: return true;
  }
};
const actifs = cat.produits.filter((p) => p.actif !== false);
function destOk(d) {
  const u = new URL(d, 'https://x'); const m = /^\/boutique\/([a-z-]+)$/.exec(u.pathname);
  if (m) return cat.collections.some((c) => c.id === m[1]);
  if (u.pathname !== '/boutique') return false;
  if (![...u.searchParams].length) return true;
  return [...u.searchParams].every(([k, v]) => v.split(',').some((x) => actifs.some((p) => matchFacet(p, k, x))));
}

// ---- lecture du Markdown
const blocs = md.split(/^## Article (\d+) — /m); const articles = [];
for (let i = 1; i < blocs.length; i += 2) {
  const num = Number(blocs[i]); const reste = blocs[i + 1];
  const [titreLigne, ...lignes] = reste.split('\n'); const titre = titreLigne.trim();
  const meta = {}; let k = 0;
  for (; k < lignes.length; k++) {
    const l = lignes[k]; if (l.startsWith('**Chapeau')) break;
    const m = /^- ([^:]+?) : (.*)$/.exec(l); if (m) meta[m[1].replace(/ \(bouton visible\)/, '')] = m[2].trim();
  }
  const chapeau = lignes[k].replace(/^\*\*Chapeau :\*\*\s*/, '').trim();
  const corps = lignes.slice(k + 1).join('\n').replace(/\n---\s*$/m, '').replace(/\n+---\s*\n*$/g, '').trim();
  const slug = meta['Slug']; const plan = PLAN[slug]; if (!plan) throw new Error('Article sans plan : ' + slug);
  const cta = /^« (.+?) » — destination : (.*)$/.exec(meta['CTA']);
  const dests = [].concat(plan.cta); const dest = dests.find(destOk) || '/boutique';
  if (!dests.includes(dest)) console.warn(`⚠ ${slug} : destination de secours ${dest}`);
  const [coverSrc, coverAlt] = plan.cover;
  articles.push({
    ordre: num, slug, categorie: catId(meta['Catégorie']), titre, seoTitre: meta['Title'], seoDescription: meta['Meta description'], motCle: meta['Mot-clé'] || meta['Mot-clé principal'],
    chapeau, corps, coverSrc, coverAlt, visuelsNote: meta['Visuels'], integrationNote: meta['Intégration'] + (meta['Note'] ? ' — NOTE : ' + meta['Note'] : ''),
    ctaLabel: cta[1], ctaDest: dest, ctaConsigne: cta[2], selection: plan.sel, associes: plan.assoc,
  });
}
if (articles.length !== 15) throw new Error(`15 articles attendus, ${articles.length} trouvés`);
const orphelins = articles.flatMap((a) => a.associes).filter((s) => !articles.some((a) => a.slug === s));
if (orphelins.length) throw new Error('Articles associés inconnus : ' + orphelins.join(', '));
writeFileSync(path.join(root, 'data/journal/articles.json'), JSON.stringify({ categories: CATEGORIES.map(([id, nom]) => ({ id, nom })), articles }, null, 1) + '\n');
console.log(`${articles.length} articles écrits dans data/journal/articles.json`);
for (const a of articles) console.log(`${String(a.ordre).padStart(2)} ${a.slug.padEnd(40)} ${a.categorie.padEnd(16)} CTA ${a.ctaDest}`);
