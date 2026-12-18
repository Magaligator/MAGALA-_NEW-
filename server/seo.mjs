// MAGALAÏ — SEO : balises <head> par page, données structurées (JSON-LD), rendu serveur du contenu clé,
// sitemap.xml, robots.txt, llms.txt, manifest. Tout est généré à partir du catalogue (aucune saisie à refaire).
import { config, SHOP } from './config.mjs';
import { nomSvg, matierePublique } from './catalogue.mjs';
import { teintes, cleEpuisees } from '../public/assets/js/teintes.js';
import { translatorFor, withLang, LANGS } from './i18n.mjs';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Soirée de lancement (11/12/2026) : photos de la page « Occasions spéciales » (écrites par tools/soiree-lancement-1612.py)
const soireeLancement = () => { try { const f = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'soiree-lancement.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; } };
const soireeLd = () => { const d = soireeLancement(); if (!d) return null; return { '@context': 'https://schema.org', '@type': 'ImageGallery', name: 'Soirée de lancement MAGALAÏ — 11 décembre 2026', description: 'Photos de la soirée de lancement de MAGALAÏ, boucles d’oreilles : créations, équipe et invitées.', url: abs('/occasions') + '#soiree-lancement', dateCreated: d.date, creator: { '@id': ORG_ID() }, image: d.photos.map((p) => ({ '@type': 'ImageObject', contentUrl: abs(`/${d.dossier}/${p.base}-1400.webp`), thumbnailUrl: abs(`/${d.dossier}/${p.base}-480.webp`), name: p.legende, caption: p.legende, description: p.alt, width: 1400, height: p.dims['1400'][1], encodingFormat: 'image/webp', uploadDate: d.date, creditText: 'MAGALAÏ', copyrightNotice: '© MAGALAÏ' })) }; };
const soireeSitemap = () => { const d = soireeLancement(); return d ? d.photos.map((p) => `<image:image><image:loc>${esc(abs(`/${d.dossier}/${p.base}-1400.webp`))}</image:loc><image:title>${esc(p.legende)}</image:title><image:caption>${esc(p.alt)}</image:caption></image:image>`).join('') : ''; };

// ------------------------------------------------------------------ utilitaires
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const abs = (p = '/') => config.siteUrl + (String(p).startsWith('/') ? p : '/' + p);
export const trunc = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n - 1); return cut.slice(0, cut.lastIndexOf(' ') > n * 0.6 ? cut.lastIndexOf(' ') : cut.length).replace(/[,;:.\s]+$/, '') + '…'; };
const money = (n) => { const v = Number(n); return `CHF ${Number.isInteger(v) ? v + '.–' : v.toFixed(2)}`; };
const jsonld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const ORG_ID = () => abs('/#organization');
const SITE_ID = () => abs('/#website');
const colName = (cat, id) => cat.collections.find((c) => c.id === id)?.nom || id;

// mots-clés par collection (titres / descriptions) — modifiables dans data/catalogue.json (champs seoTitre, seoDescription)
const COL_SEO = {
  essentielles: { kw: 'boucles d’oreilles du quotidien', desc: 'Boucles d’oreilles faciles à porter au quotidien, petites ou grandes, du travail aux sorties : Les Essentielles MAGALAÏ. Express le jour même.' },
  eclatantes: { kw: 'boucles d’oreilles zircon', desc: 'Boucles d’oreilles ornées de zircons et de pierres scintillantes pour briller en soirée : Les Éclatantes MAGALAÏ. Écrin cadeau, Express le jour même.' },
  precieuses: { kw: 'boucles d’oreilles argent & or', desc: 'Boucles d’oreilles en argent, plaqué or 14 k, plaqué or rose 14 k ou rhodié : la gamme Précieuses MAGALAÏ, pour une élégance raffinée. Écrin cadeau en option.' },
  audacieuses: { kw: 'boucles d’oreilles audacieuses', desc: 'Boucles d’oreilles audacieuses : volumes sculptés, ajours, dorures franches. Les Audacieuses MAGALAÏ, pour celles qui osent. Express le jour même.' },
  nomades: { kw: 'boucles d’oreilles africaines', desc: 'Boucles d’oreilles aux influences africaines, bohèmes ou venues d’ailleurs, sophistiquées et décontractées : la collection Nomades MAGALAÏ raconte d’où l’on vient.' },
};

const FAQ = [
  ['Jusqu’à quelle heure puis-je commander en Express ?', 'L’heure limite est indiquée sur chaque fiche produit et dans le panier : passé ce moment, votre commande part le jour ouvré suivant.'],
  ['L’Express est-il disponible partout ?', 'L’Express est assuré par coursier ; la zone desservie est précisée au moment de la commande. Hors zone, choisissez Rapide ou Standard.'],
  ['Puis-je offrir sans que le destinataire voie le prix ?', 'Oui : cochez « C’est pour offrir » à l’étape Cadeau. Nous glissons un mot de votre main et aucun prix dans le colis.'],
  ['Une pièce est épuisée : que faire ?', 'Sur sa fiche, laissez votre e-mail avec « Me prévenir » : nous vous écrivons dès qu’elle est de retour.'],
];

// ------------------------------------------------------------------ données structurées
export function organizationLd() {
  const c = SHOP.contact;
  return {
    '@context': 'https://schema.org', '@type': 'OnlineStore', '@id': ORG_ID(), name: 'MAGALAÏ', alternateName: 'Magalaï',
    url: abs('/'), logo: abs('/assets/img/logo/logo-square.png'), image: abs('/assets/img/og/default.jpg'),
    slogan: 'Every earring tells her story', description: 'Boutique de boucles d’oreilles fantaisies et précieuses : Essentielles, Éclatantes (zircon), Précieuses (argent, plaqué or 14 k), Audacieuses et Nomades (pièces africaines).',
    email: c.email, telephone: c.tel.replace(/\s/g, ''), priceRange: 'CHF 25 – CHF 140', currenciesAccepted: 'CHF', areaServed: [{ '@type': 'Country', name: 'Suisse' }, { '@type': 'City', name: 'Genève' }], address: { '@type': 'PostalAddress', addressLocality: 'Genève', addressRegion: 'GE', addressCountry: 'CH' },
    sameAs: [`https://www.instagram.com/${c.instagram}`],
    contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer service', email: c.email, telephone: c.tel.replace(/\s/g, ''), availableLanguage: ['fr', 'en'], areaServed: 'CH' }],
  };
}
export const websiteLd = () => ({
  '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE_ID(), url: abs('/'), name: 'MAGALAÏ', inLanguage: 'fr-CH', publisher: { '@id': ORG_ID() },
  potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: abs('/boutique?q={search_term_string}') }, 'query-input': 'required name=search_term_string' },
});
export const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(path ? { item: abs(path) } : {}) })),
});
const shippingDetails = () => SHOP.livraison.map((m) => {
  const nums = (m.delai.match(/\d+/g) || []).map(Number);
  const same = /jour même/i.test(m.delai);
  return {
    '@type': 'OfferShippingDetails', name: `Livraison ${m.nom}`,
    shippingRate: { '@type': 'MonetaryAmount', value: Number(m.prix).toFixed(2), currency: 'CHF' },
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CH' },
    deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: same ? 0 : 1, unitCode: 'DAY' },
      transitTime: { '@type': 'QuantitativeValue', minValue: same ? 0 : (nums[0] ?? 1), maxValue: same ? 0 : (nums[1] ?? nums[0] ?? 2), unitCode: 'DAY' } },
  };
});
const returnPolicy = () => ({ '@type': 'MerchantReturnPolicy', applicableCountry: 'CH', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: SHOP.retours.jours, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility' });
export function productLd(p, cat, ogImage) {
  const url = abs(`/produit/${p.slug}`);
  const images = [...(p.images || []).map((i) => abs('/' + i.src)), ...(ogImage ? [ogImage] : [])];
  const until = new Date(); until.setFullYear(until.getFullYear() + 1);
  const T = cleEpuisees(p).length ? teintes(p) : [];   // 17/12/2026 : une couleur épuisée reste affichée → ProductGroup + variantes (la couleur épuisée en OutOfStock, les autres selon le stock)
  const offre = (u, dispo) => ({
    '@type': 'Offer', url: u, priceCurrency: 'CHF', price: Number(p.prix).toFixed(2), priceValidUntil: until.toISOString().slice(0, 10),
    itemCondition: 'https://schema.org/NewCondition', availability: dispo ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: { '@id': ORG_ID() }, shippingDetails: shippingDetails(), hasMerchantReturnPolicy: returnPolicy(),
  });
  if (T.length > 1) {
    const src = (im) => abs('/' + im.src);
    return {
      '@context': 'https://schema.org', '@type': 'ProductGroup', '@id': url + '#product', name: `${p.nom} — boucles d’oreilles`, url, productGroupID: p.ref, variesBy: 'https://schema.org/color',
      description: `${p.description} ${p.personnalite || ''}`.trim(), image: images, category: 'Boucles d’oreilles', brand: { '@type': 'Brand', name: 'MAGALAÏ' },
      ...(matierePublique(p.matiere) ? { material: matierePublique(p.matiere) } : {}),
      isPartOf: { '@type': 'CollectionPage', name: colName(cat, p.collection), url: abs(`/boutique/${p.collection}`) },
      hasVariant: T.map((t) => {
        const ims = [...t.vues, ...(t.porte ? [t.porte] : [])].map(src);
        return { '@type': 'Product', '@id': `${url}#couleur-${t.cle}`, name: `${p.nom} — boucles d’oreilles, ${t.nom.toLowerCase()}`, url: `${url}#couleur=${t.cle}`, sku: `${p.ref}-${t.cle}`, mpn: `${p.ref}-${t.cle}`, color: t.nom, ...(ims.length ? { image: ims } : {}), brand: { '@type': 'Brand', name: 'MAGALAÏ' }, offers: offre(`${url}#couleur=${t.cle}`, !t.epuisee && p.stock > 0) };
      }),
    };
  }
  return {
    '@context': 'https://schema.org', '@type': 'Product', '@id': url + '#product', name: `${p.nom} — boucles d’oreilles`, url, sku: p.ref, mpn: p.ref,
    description: `${p.description} ${p.personnalite || ''}`.trim(), image: images, category: 'Boucles d’oreilles', brand: { '@type': 'Brand', name: 'MAGALAÏ' },
    ...(matierePublique(p.matiere) ? { material: matierePublique(p.matiere) } : {}), ...(p.couleurs?.length ? { color: p.couleurs.join(', ') } : {}),
    isPartOf: { '@type': 'CollectionPage', name: colName(cat, p.collection), url: abs(`/boutique/${p.collection}`) },
    offers: {
      '@type': 'Offer', url, priceCurrency: 'CHF', price: Number(p.prix).toFixed(2), priceValidUntil: until.toISOString().slice(0, 10),
      itemCondition: 'https://schema.org/NewCondition', availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@id': ORG_ID() }, shippingDetails: shippingDetails(), hasMerchantReturnPolicy: returnPolicy(),
    },
  };
}
export function collectionLd(name, path, description, products) {
  return {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: abs(path), description, inLanguage: 'fr-CH', isPartOf: { '@id': SITE_ID() },
    mainEntity: { '@type': 'ItemList', numberOfItems: products.length, itemListElement: products.slice(0, 60).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(`/produit/${p.slug}`), name: `${p.nom} — boucles d’oreilles`, ...(p.images?.[0] ? { image: abs('/' + p.images[0].src) } : {}) })) },
  };
}
export const faqLd = () => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });

// ------------------------------------------------------------------ métadonnées par page
const NOINDEX_PARAMS = ['q', 'tri', 'type', 'couleur', 'matiere', 'occasion', 'max', 'dispo', 'favoris', 'collection'];
export function ogImageFor(kind, id, product) {
  if (kind === 'produit') return abs(`/assets/img/og/${id}.jpg`);
  if (kind === 'collection') return abs(`/assets/img/og/collection-${id}.jpg`);
  if (kind === 'accueil') return abs('/assets/img/og/accueil.jpg');   // la photo d'ouverture du site (Christel, le soleil doré)
  return abs('/assets/img/og/default.jpg');
}

/** Retourne { title, description, path, robots, ogImage, ogType, ld:[], ssr:{} } pour une route */
function metaForFr(route, ctx) {
  const { cat, query = new URLSearchParams() } = ctx;
  const filtered = NOINDEX_PARAMS.some((k) => query.has(k));
  const base = { robots: 'index, follow, max-image-preview:large, max-snippet:-1', ogType: 'website', ld: [] };
  const crumbs = (...rest) => breadcrumbLd([['Accueil', '/'], ...rest]);
  switch (route.page) {
    case 'home':
      return { ...base, path: '/', title: 'MAGALAÏ | Boucles d’oreilles design et idées cadeaux',
        description: 'Belles boucles d’oreilles au design unique, en matières hypoallergéniques. Le cadeau idéal pour les femmes de votre vie, livré le jour même à Genève.',
        ogImage: ogImageFor('accueil'), ld: [organizationLd(), websiteLd()] };
    case 'boutique': {
      const ps = cat.produits;
      return { ...base, path: '/boutique', robots: filtered ? 'noindex, follow' : base.robots, title: 'Boucles d’oreilles : toute la boutique | MAGALAÏ',
        description: `${ps.length} boucles d’oreilles MAGALAÏ : zircon, argent, plaqué or, pièces africaines. Chacune porte un prénom et une histoire. Écrin cadeau 2.90 CHF.`,
        ogImage: ogImageFor('default'), ld: [crumbs(['Boutique', null]), collectionLd('La boutique MAGALAÏ', '/boutique', 'Toutes les boucles d’oreilles MAGALAÏ', ps)] };
    }
    case 'collection': {
      const c = route.collection; const ps = cat.produits.filter((p) => p.collection === c.id); const k = COL_SEO[c.id] || {};
      const title = c.seoTitre || `${c.nom} : ${k.kw || 'boucles d’oreilles'} | MAGALAÏ`;
      const description = c.seoDescription || k.desc || trunc(c.texte, 155);
      return { ...base, path: `/boutique/${c.id}`, robots: filtered ? 'noindex, follow' : base.robots, title, description, ogImage: ogImageFor('collection', c.id),
        ld: [crumbs(['Boutique', '/boutique'], [c.nom, null]), collectionLd(c.nom, `/boutique/${c.id}`, description, ps)] };
    }
    case 'produit': {
      const p = route.product; const mat = matierePublique(p.matiere).split(',')[0].trim().toLowerCase();
      let title = `${p.nom} : boucles d’oreilles${mat ? ' ' + mat : ''} | MAGALAÏ`;
      if (title.length > 62) title = `${p.nom} : boucles d’oreilles | MAGALAÏ`;   // matière trop longue (ex. argent plaqué or 14 k ou or rose 14 k) : on l’omet plutôt que de tronquer
      const suffix = ` ${money(p.prix)} · ${colName(cat, p.collection)}. Livraison Express.`;
      const desc = trunc(`${p.description} ${p.personnalite || ''}`.trim(), 158 - suffix.length) + suffix;
      const og = ogImageFor('produit', p.slug);
      return { ...base, path: `/produit/${p.slug}`, ogType: 'product', title, description: desc, ogImage: og,
        ld: [productLd(p, cat, og), crumbs(['Boutique', '/boutique'], [colName(cat, p.collection), `/boutique/${p.collection}`], [p.nom, null])],
        price: { amount: Number(p.prix).toFixed(2), currency: 'CHF', availability: p.stock > 0 ? 'instock' : 'out of stock' }, preloadImg: p.images?.[0] ? '/' + p.images[0].src : null };
    }
    case 'occasions':
      return { ...base, path: '/occasions', title: 'Occasions spéciales et soirée de lancement | MAGALAÏ', description: 'Les boucles d’oreilles MAGALAÏ portées pour de vrai : revivez en photos la soirée de lancement du 11 décembre 2026.', ogImage: ogImageFor('default'), ld: [crumbs(['Occasions spéciales', null]), soireeLd()].filter(Boolean) };
    case 'livraison':
      return { ...base, path: '/livraison', title: 'Livraison Express le jour même, Rapide, Standard | MAGALAÏ', description: 'Trois modes de livraison pour vos boucles d’oreilles : Express le jour même, Rapide en 1 à 2 jours, Standard en 3 à 5 jours. Suivi, écrin et échanges.', ogImage: ogImageFor('default'), ld: [crumbs(['Livraison', null]), faqLd()] };
    case 'histoire':
      return { ...base, path: '/histoire', title: 'Notre histoire : chaque boucle d’oreilles a un prénom | MAGALAÏ', description: 'MAGALAÏ est un surnom d’adolescence devenu signature : des boucles d’oreilles qui portent chacune un prénom de femme et racontent une histoire.', ogImage: ogImageFor('default'),
        ld: [crumbs(['Histoire', null]), { '@context': 'https://schema.org', '@type': 'AboutPage', name: 'Notre histoire', url: abs('/histoire'), isPartOf: { '@id': SITE_ID() }, about: { '@id': ORG_ID() } }] };
    case 'contact':
      return { ...base, path: '/contact', title: 'Contact | MAGALAÏ — boucles d’oreilles', description: 'Une question sur une pièce, une commande ou un cadeau ? Écrivez à MAGALAÏ : info@magalai.ch, +41 79 851 00 79 ou Instagram.', ogImage: ogImageFor('default'),
        ld: [crumbs(['Contact', null]), { '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact MAGALAÏ', url: abs('/contact'), isPartOf: { '@id': SITE_ID() } }] };
    case 'vente-privee':
      return { ...base, path: '/vente-privee', robots: 'noindex, follow', title: 'Vente privée | MAGALAÏ', description: 'La vente privée MAGALAÏ se déroule sur invitation. Une question ? info@magalai.ch ou +41 79 851 00 79.', ogImage: ogImageFor('default') };
    case 'infos':
      return { ...base, path: '/infos', title: 'Informations légales et conditions de vente | MAGALAÏ', description: 'Mentions légales, conditions de vente, livraison, retours et protection des données de la boutique MAGALAÏ.', ogImage: ogImageFor('default'), ld: [crumbs(['Informations légales', null])] };
    case 'commande':
      return { ...base, path: '/commande', robots: 'noindex, nofollow', title: 'Ma commande | MAGALAÏ', description: 'Finalisez votre commande MAGALAÏ.', ogImage: ogImageFor('default') };
    case 'retour':
      return { ...base, path: '/retour', robots: 'noindex, follow', title: 'Demande de retour | MAGALAÏ', description: 'Retourner un article MAGALAÏ dans les 3 jours suivant la réception : retrouvez votre commande, choisissez les articles, expliquez-nous.', ogImage: ogImageFor('default') };
    case 'merci':
      return { ...base, path: '/merci', robots: 'noindex, nofollow', title: 'Merci pour votre commande | MAGALAÏ', description: 'Votre commande MAGALAÏ est enregistrée.', ogImage: ogImageFor('default') };
    default:
      return { ...base, path: '/', robots: 'noindex, follow', title: 'Page introuvable | MAGALAÏ', description: 'Cette page n’existe pas.', ogImage: ogImageFor('default') };
  }
}

/** Balises <head> à injecter */
/** hreflang : chaque page existe en français (x-default), anglais et allemand */
function alternates(m, url) {
  if (!m.basePath || m.robots?.startsWith('noindex')) return `<link rel="alternate" hreflang="${m.lang === 'en' ? 'en' : m.lang === 'de' ? 'de' : 'fr-CH'}" href="${esc(url)}">`;
  return LANGS.map((l) => `<link rel="alternate" hreflang="${l === 'fr' ? 'fr-CH' : l}" href="${esc(abs(withLang(m.basePath, l)))}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${esc(abs(m.basePath))}">`;
}
export function headTags(m) {
  const url = abs(m.path);
  const t = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    `<meta name="robots" content="${esc(m.robots)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    alternates(m, url),
    `<meta property="og:site_name" content="MAGALAÏ"><meta property="og:locale" content="${{ en: 'en_US', de: 'de_CH' }[m.lang] || 'fr_CH'}"><meta property="og:type" content="${m.ogType}">`,
    `<meta property="og:title" content="${esc(m.title)}"><meta property="og:description" content="${esc(m.description)}"><meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(m.ogImage)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(m.title)}">`,
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(m.title)}"><meta name="twitter:description" content="${esc(m.description)}"><meta name="twitter:image" content="${esc(m.ogImage)}">`,
  ];
  t.push('<meta name="theme-color" content="#6E1423">', '<link rel="icon" href="/favicon.ico" sizes="48x48">', '<link rel="icon" href="/assets/img/logo/favicon.svg" type="image/svg+xml">',
    '<link rel="apple-touch-icon" href="/assets/img/logo/apple-touch-icon.png">', '<link rel="manifest" href="/site.webmanifest">');
  if (m.price) t.push(`<meta property="product:price:amount" content="${m.price.amount}"><meta property="product:price:currency" content="${m.price.currency}"><meta property="product:availability" content="${m.price.availability}"><meta property="product:brand" content="MAGALAÏ">`);
  if (m.preloadImg) t.push(`<link rel="preload" as="image" href="${esc(m.preloadImg)}" fetchpriority="high">`);
  if (config.gscVerification) t.push(`<meta name="google-site-verification" content="${esc(config.gscVerification)}">`);
  if (config.bingVerification) t.push(`<meta name="msvalidate.01" content="${esc(config.bingVerification)}">`);
  for (const l of m.ld || []) t.push(jsonld(l));
  return t.join('\n');
}

/** Remplace les balises SEO du gabarit HTML par celles de la page (évite tout doublon) */
export function injectHead(html, m, { base = false } = {}) {
  let out = html
    .replace(/<title>[^<]*<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:[^"]*"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="icon"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="theme-color"[^>]*>\s*/gi, '')
    .replace(/<html lang="[^"]*"/i, `<html lang="${m.lang && m.lang !== 'fr' ? m.lang : 'fr-CH'}"`);
  return out.replace('<!--HEAD-->', (base ? '<base href="/">\n' : '') + headTags(m));
}

// ------------------------------------------------------------------ langues (anglais, allemand)
const LD_TEXTE = new Set(['name', 'description', 'headline', 'caption', 'text', 'slogan', 'alternateName']);
function ldUrl(v, lang) {
  try { const u = new URL(v); if (/^\/(assets|api)\b/.test(u.pathname)) return v; return abs(withLang(u.pathname, lang)) + u.search + u.hash; } catch { return v; }
}
function localizeLd(o, tr, lang) {
  if (Array.isArray(o)) return o.map((x) => localizeLd(x, tr, lang));
  if (!o || typeof o !== 'object') return o;
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') r[k] = LD_TEXTE.has(k) ? tr(v) : (k === 'url' || k === 'item') && v.startsWith(config.siteUrl) ? ldUrl(v, lang) : v;
    else r[k] = localizeLd(v, tr, lang);
  }
  if (r['@type'] === 'WebSite' || r['@type'] === 'OnlineStore') r.inLanguage = lang;
  return r;
}
/** Balises de tête d'une page dans la langue demandée (« fr » par défaut) : titre, description, adresse canonique de la langue, alternatives hreflang */
export function metaFor(route, ctx) {
  const lang = ctx.lang || 'fr';
  const m = metaForFr(route, ctx); m.basePath = m.path; m.lang = lang;
  if (lang === 'fr') return m;
  const tr = translatorFor(lang);
  const out = { ...m, path: withLang(m.path, lang), title: tr(m.title), description: tr(m.description), ld: (m.ld || []).filter(Boolean).map((l) => localizeLd(l, tr, lang)) };
  if (route.page === 'produit') {
    const p = route.product; const { cat } = ctx;
    const suffix = ` ${money(p.prix)} · ${colName(cat, p.collection)}. ${lang === 'de' ? 'Express-Lieferung.' : 'Express delivery.'}`;
    out.description = trunc(`${tr(p.description)} ${tr(p.personnalite || '')}`.trim(), 158 - suffix.length) + suffix;
  }
  return out;
}

// ------------------------------------------------------------------ rendu serveur du contenu clé
const nomHtml = (p, size) => {
  const n = p.nomSvg || nomSvg(p.nom);
  const st = size ? ` style="font-size:${size}"` : '';
  if (n?.d && !(n.missing && n.missing.length)) {
    const drop = (n.h - n.baseline) / 1000;
    return `<span class="nom"${st}><span class="sr-only">${esc(p.nom)}</span><svg width="${n.w / 1000}em" height="${n.h / 1000}em" viewBox="0 0 ${n.w} ${n.h}" style="vertical-align:${-drop}em" aria-hidden="true" focusable="false"><path d="${n.d}"/></svg></span>`;
  }
  return `<span class="nom-repli"${st}>${esc(p.nom)}</span>`;
};
export const colNomHtml = (c, size) => {
  const n = c.nomSvg || nomSvg(c.nom);
  const st = size ? ` style="font-size:${size}"` : '';
  if (n?.d && !(n.missing && n.missing.length)) return `<span class="nom"${st}><span class="sr-only">${esc(c.nom)}</span><svg width="${n.w / 1000}em" height="${n.h / 1000}em" viewBox="0 0 ${n.w} ${n.h}" style="vertical-align:${-(n.h - n.baseline) / 1000}em" aria-hidden="true" focusable="false"><path d="${n.d}"/></svg></span>`;
  return `<span class="nom-repli"${st}>${esc(c.nom)}</span>`;
};

/** Texte alternatif descriptif des photos (même règle que le site : prénom, collection, détails, couleur) — 10/12/2026 */
export function altPhoto(p, cat, label) {
  const col = colName(cat, p.collection); const det = p.details ? String(p.details).replace(/\.$/, '') : '';
  const lab = label && !/^(vue d.ensemble|vue \d+)$/i.test(label) ? String(label).toLowerCase() : '';
  return `Boucles d’oreilles ${p.nom}${col ? ', ' + col : ''}${det ? ' — ' + det.charAt(0).toLowerCase() + det.slice(1) : ''}${lab ? ', ' + lab : ''}`;
}
export function carteHtml(p, cat, { eager = false } = {}) {
  const bas = p.stock > 0 && p.stock <= 3; const b = p.images?.find((im) => /^porte/.test(im.id || '')) || p.images?.[1];   // survol : une photo portée si elle existe, sinon la 2ᵉ vue
  const mini = p.images?.[0]?.src?.replace('ensemble.webp', 'mini.webp') || '';
  return `<article class="carte${p.stock === 0 ? ' epuise' : ''}" data-slug="${p.slug}"><a class="carte-visuel" href="/produit/${p.slug}" aria-label="${esc(p.nom)}"><img class="a${b ? ' avec-b' : ''}" src="/${mini}" alt="${esc(altPhoto(p, cat, p.images?.[0]?.label))}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="480" height="600"><span class="pastilles">${p.stock === 0 ? '<i class="epuise">Épuisée</i>' : ''}${p.nouveau && p.stock > 0 ? '<i>Nouveau</i>' : ''}${bas ? `<i class="bas">Plus que ${p.stock}</i>` : ''}</span></a><div class="carte-bas"><h3 class="carte-titre"><a href="/produit/${p.slug}">${nomHtml(p, '1.55rem')}</a></h3><span class="carte-meta">${esc(colName(cat, p.collection))}</span><span class="carte-prix">${money(p.prix)}</span></div></article>`;
}

export function ssrBoutiqueHead(cat, col) {
  if (col) return `<nav class="fil" aria-label="Fil d’Ariane"><a href="/">Accueil</a><span>/</span><a href="/boutique">Boutique</a><span>/</span>${esc(col.nom)}</nav><h1 class="nom-xl">${colNomHtml(col, 'clamp(2.6rem,6.4vw,5.4rem)')}<span class="sr-only"> — ${esc((COL_SEO[col.id] || {}).kw || 'boucles d’oreilles')}</span></h1><p class="kicker centre" style="margin-top:1rem">${esc(col.accroche)}</p><p class="chapo">${esc(col.texte)}</p>`;
  return `<nav class="fil" aria-label="Fil d’Ariane"><a href="/">Accueil</a><span>/</span>Boutique</nav><h1>La <em>boutique</em></h1><p class="chapo">Une seule signature : chaque boucle d’oreilles porte un prénom et raconte une histoire.</p>`;
}
export function ssrGrille(cat, col) {
  const ps = cat.produits.filter((p) => !col || p.collection === col.id).sort(col ? (a, b) => a.nom.localeCompare(b.nom, 'fr') : (a, b) => (b.stock > 0) - (a.stock > 0) || b.vedette - a.vedette || b.nouveau - a.nouveau);   // page d'un univers : A–Z (16/12)
  return `<h2 class="sr-only">${col ? esc(col.nom) + ' : les pièces' : 'Toutes les pièces'}</h2>` + ps.map((p, i) => carteHtml(p, cat, { eager: i < 4 })).join('');
}
// 17/12/2026 : sur la page Boutique (sans univers), guide « Choisir sa paire » (mêmes textes que la page Histoire)
const GUIDE_PAIRE = `<div class="univers-texte seo-texte"><div class="ut-tete"><span class="kicker">Choisir sa paire</span><h2>Quelle paire pour <em>quelle envie ?</em></h2></div><div class="ut-corps"><h3>Créoles</h3><p>Elles encadrent le visage et se portent du matin au soir : le geste libre et facile.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/yara"><img src="/assets/img/ivoire/yara/mini.webp" alt="Boucles d’oreilles Yara" width="72" height="90" loading="lazy" decoding="async"><b>Yara</b></a></p><h3>Puces</h3><p>Légères et discrètes, elles suivent toutes les tenues et s’associent à d’autres bijoux.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/christel"><img src="/assets/img/ivoire/christel/mini.webp" alt="Boucles d’oreilles Christel" width="72" height="90" loading="lazy" decoding="async"><b>Christel</b></a></p><h3>Pendantes</h3><p>Elles bougent avec vous, allongent le cou et donnent du mouvement à la silhouette.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/natalia"><img src="/assets/img/ivoire/natalia/mini.webp" alt="Boucles d’oreilles Natalia" width="72" height="90" loading="lazy" decoding="async"><b>Natalia</b></a></p><h3>Statement</h3><p>La pièce qui s’impose : une seule suffit à faire la tenue.</p><p class="modeles"><span>Nos modèles :</span> <a class="mod" href="/produit/cleopatre"><img src="/assets/img/ivoire/cleopatre/mini.webp" alt="Boucles d’oreilles Cléopâtre" width="72" height="90" loading="lazy" decoding="async"><b>Cléopâtre</b></a> <span class="ou"></span> <a class="mod" href="/produit/soraia"><img src="/assets/img/ivoire/soraia/mini.webp" alt="Boucles d’oreilles Soraia" width="72" height="90" loading="lazy" decoding="async"><b>Soraia</b></a></p></div></div>`;
export function ssrSeoText(col) {
  if (!col) return GUIDE_PAIRE;
  if (!col.long) return '';
  return `<div class="univers-texte seo-texte"><div class="ut-tete"><span class="kicker">Notre univers</span><h2>${esc(col.nom)}</h2></div><div class="ut-corps">${col.long.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>`;
}
/** Livraison, écrin et échanges : texte lisible par les moteurs de recherche (les mêmes chiffres que le panier : un seul endroit, config.mjs) */
function ssrLivraison(cat) {
  const L = cat.livraison || SHOP.livraison || []; if (!L.length) return '';
  const chf = (n) => 'CHF ' + Number(n).toFixed(2).replace(/\.00$/, '.–');
  const li = L.map((m) => `<li><b>${esc(m.nom)}</b> · ${esc(m.delai)} · ${m.gratuitDes ? `${chf(m.prix)}, offerte dès ${chf(m.gratuitDes)}` : chf(m.prix)}</li>`).join('');
  return `<section class="liv-ssr" aria-labelledby="liv-ssr-t" style="margin-top:1.4rem"><h2 id="liv-ssr-t" style="font-size:1.05rem;letter-spacing:.14em;text-transform:uppercase">Livraison en Suisse</h2><ul>${li}</ul><p>Écrin cadeau en option : ${chf((cat.ecrinCadeau || SHOP.ecrinCadeau || {}).prix ?? 2.9)} la pièce. Échanges acceptés sous ${(cat.retours || SHOP.retours || {}).jours ?? 3} jours.</p></section>`;
}
export function ssrProduit(p, cat) {
  const col = cat.collections.find((c) => c.id === p.collection);
  const im = p.images?.[0];
  const mat = matierePublique(p.matiere).split(',')[0].trim().toLowerCase();
  return `<nav class="fil" aria-label="Fil d’Ariane" style="justify-content:flex-start"><a href="/">Accueil</a><span>/</span><a href="/boutique">Boutique</a><span>/</span><a href="/boutique/${p.collection}">${esc(col?.nom || '')}</a><span>/</span>${esc(p.nom)}</nav>
<div class="fiche"><div class="fg"><div class="fg-piste">${im ? `<figure class="fg-vue premiere${/\/ivoire\/|magalai-bijoux/.test(im.src) ? ' plein' : ''}"><img src="/${im.src}" alt="${esc(altPhoto(p, cat, im.label))}" width="1000" height="1250" fetchpriority="high"></figure>` : '<div class="fg-vide">Photo à venir</div>'}</div></div>
<div class="infos"><a class="kicker" href="/boutique/${p.collection}">${esc(col?.nom || '')}</a>
<h1 class="nom-xl">${nomHtml({ ...p, nomSvg: p.nomSvg || nomSvg(p.nom) }, 'clamp(3rem,6.4vw,5.2rem)').replace('<span class="sr-only">' + esc(p.nom) + '</span>', `<span class="sr-only">${esc(p.nom)} — boucles d’oreilles${mat ? ' ' + esc(mat) : ''}</span>`)}</h1>
<p class="prix-xl">${money(p.prix)}</p><p class="desc">${esc(p.description)}</p>${p.personnalite ? `<p class="personnalite">« ${esc(p.personnalite)} »</p>` : ''}
<ul class="attributs">${matierePublique(p.matiere) ? `<li>${esc(matierePublique(p.matiere))}</li>` : ''}${p.pierre ? `<li>${esc(p.pierre)}</li>` : ''}<li>${esc(col?.accroche || '')}</li></ul>
<p class="stock-ligne ${p.stock === 0 ? 'epuise' : p.stock <= 3 ? 'bas' : ''}"><i></i>${p.stock === 0 ? 'Envolée, elle a déjà trouvé sa paire d’oreilles.' : p.stock <= 3 ? `Plus que ${p.stock} exemplaire${p.stock > 1 ? 's' : ''}` : 'En stock — prête à partir'}</p>${ssrLivraison(cat)}</div></div>`;
}
export function ssrCollectionsHome(cat) {
  return cat.collections.map((c) => {
    const p = cat.produits.find((x) => x.collection === c.id && x.vedette) || cat.produits.find((x) => x.collection === c.id);
    return `<a class="col-carte" href="/boutique/${c.id}"><div class="arche">${p ? `<img src="/${p.images[0].src}" alt="Boucles d’oreilles ${esc(p.nom)} — ${esc(c.nom)}" loading="lazy" width="520" height="520">` : ''}</div><div>${colNomHtml(c, 'clamp(1.8rem,2.6vw,2.5rem)')}<small>${esc(c.accroche)}</small></div><p>${esc(c.texte)}</p></a>`;
  }).join('');
}
export const ssrModesHome = () => SHOP.livraison.map((m) => `<div class="mode${m.vedette ? ' vedette' : ''}"><div><b>${esc(m.nom)}</b><small>${esc(m.delai)}</small></div><span class="px">${money(m.prix)}</span></div>`).join('');

// ------------------------------------------------------------------ sitemap, robots, llms, manifest
export function sitemapXml(cat, { lastmod = {} } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const alt = (path) => LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l === 'fr' ? 'fr-CH' : l}" href="${esc(abs(withLang(path, l)))}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(abs(path))}"/>`;
  const u = (path, prio, freq, extra = '', lm) => LANGS.map((l) => `<url><loc>${esc(abs(withLang(path, l)))}</loc><lastmod>${lm || lastmod[path] || today}</lastmod><changefreq>${freq}</changefreq><priority>${prio}</priority>${alt(path)}${l === 'fr' ? extra : ''}</url>`).join('\n');
  const rows = [
    u('/', '1.0', 'weekly'), u('/boutique', '0.9', 'daily'),
    ...cat.collections.map((c) => u(`/boutique/${c.id}`, '0.8', 'weekly')),
    ...cat.produits.map((p) => u(`/produit/${p.slug}`, '0.7', 'weekly', (p.images || []).map((i) => `<image:image><image:loc>${esc(abs('/' + i.src))}</image:loc><image:title>${esc(altPhoto(p, cat, i.label))}</image:title></image:image>`).join(''), p.updatedAt?.slice(0, 10))),
    u('/occasions', '0.7', 'monthly', soireeSitemap()), u('/livraison', '0.5', 'monthly'), u('/histoire', '0.5', 'monthly'), u('/contact', '0.4', 'yearly'), u('/infos', '0.2', 'yearly'),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.join('\n')}\n</urlset>\n`;
}
export const robotsTxt = () => `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /event\nDisallow: /commande\nDisallow: /merci\n\nSitemap: ${abs('/sitemap.xml')}\n`;
export function llmsTxt(cat) {
  return `# MAGALAÏ\n\n> Boutique suisse de boucles d’oreilles fantaisies et précieuses (« Every earring tells her story »). Chaque pièce porte un prénom de femme. Livraison Express le jour même, Rapide (1 à 2 jours) ou Standard (3 à 5 jours). Prix en CHF.\n\n## Collections\n${cat.collections.map((c) => `- [${c.nom}](${abs('/boutique/' + c.id)}) : ${c.texte}`).join('\n')}\n\n## Pages utiles\n- [Boutique](${abs('/boutique')})\n- [Occasions : cadeaux, soirées, événements](${abs('/occasions')})\n- [Livraison et retours](${abs('/livraison')})\n- [Notre histoire](${abs('/histoire')})\n- [Contact](${abs('/contact')})\n\n## Produits\n${cat.produits.map((p) => `- [${p.nom}](${abs('/produit/' + p.slug)}) : ${p.description} ${money(p.prix)}`).join('\n')}\n`;
}
export const manifestJson = () => JSON.stringify({
  name: 'MAGALAÏ — boucles d’oreilles', short_name: 'MAGALAÏ', description: 'Every earring tells her story', lang: 'fr-CH', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#F6F1E8', theme_color: '#6E1423',
  icons: [{ src: '/assets/img/logo/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/img/logo/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
}, null, 1);
