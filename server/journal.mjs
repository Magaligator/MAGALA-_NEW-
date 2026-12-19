// Le Journal MAGALAÏ — magazine digital : articles (SQLite), rendu serveur (HTML indexable), sélection de pièces, sitemap.
//   Les articles du cahier des charges sont importés EN BROUILLONS (data/journal/articles.json) ; Magali les publie depuis /admin → Journal.
//   Aucune dépendance : un petit rendu Markdown (intertitres, listes, tableaux, images, liens) suffit pour ces textes.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.mjs';
import { getDb } from './db.mjs';
import { guidePaireBoutique } from '../public/assets/js/guide-paire.js';
import { esc, abs, trunc, carteHtml, breadcrumbLd, colNomHtml, ssrCollectionsHome } from './seo.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED = path.join(ROOT, 'data/journal/articles.json');
export const STATUTS = ['brouillon', 'programme', 'publie'];
export const CATEGORIES = [
  ['art-de-porter', 'L’art de porter ses boucles d’oreilles'], ['secrets-du-bijou', 'Les secrets du bijou'], ['chaque-occasion', 'À chaque occasion, son allure'],
  ['tendances', 'Tendances & Inspirations'], ['autour-du-monde', 'Les boucles d’oreilles à travers le monde'], ['portraits', 'Portraits & Histoires de femmes'],
].map(([id, nom]) => ({ id, nom }));
const catNom = (id) => CATEGORIES.find((c) => c.id === id)?.nom || id;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const J = (s, d = []) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : d; } catch { return d; } };

// ------------------------------------------------------------------ base de données
const COLS = ['slug', 'ordre', 'categorie', 'titre', 'seo_titre', 'seo_description', 'mot_cle', 'chapeau', 'corps', 'auteur', 'cover_src', 'cover_alt', 'cta_label', 'cta_dest', 'selection', 'produits', 'associes', 'notes', 'statut', 'publie_le', 'modifie_le', 'cree_le'];
function rowTo(r) {
  if (!r) return null;
  return { slug: r.slug, ordre: r.ordre, categorie: r.categorie, titre: r.titre, seoTitre: r.seo_titre || '', seoDescription: r.seo_description || '', motCle: r.mot_cle || '', chapeau: r.chapeau, corps: r.corps,
    auteur: r.auteur || 'MAGALAÏ', coverSrc: r.cover_src || '', coverAlt: r.cover_alt || '', ctaLabel: r.cta_label || '', ctaDest: r.cta_dest || '', selection: J(r.selection), produits: J(r.produits), associes: J(r.associes),
    notes: r.notes || '', statut: r.statut, publieLe: r.publie_le || null, modifieLe: r.modifie_le || null, creeLe: r.cree_le };
}
/** Publié = statut « publie », ou « programme » dont la date est passée (aucune tâche planifiée : le calcul se fait à chaque lecture). */
export const estPublic = (a, now = Date.now()) => !!a && (a.statut === 'publie' || (a.statut === 'programme' && !!a.publieLe && Date.parse(a.publieLe) <= now));

/** Importe les articles du cahier des charges en brouillons. Idempotent : un article déjà présent (même slug) n'est JAMAIS modifié. */
/** Date de publication des 15 articles du cahier des charges (décision de Magali, 18/12/2026) */
export const PUBLICATION_INITIALE = '2026-12-18T12:00:00.000Z';
export function seedJournal() {
  if (!existsSync(SEED)) return 0;
  const db = getDb(); const data = JSON.parse(readFileSync(SEED, 'utf8')); let n = 0;
  const ins = db.prepare(`INSERT OR IGNORE INTO journal_articles (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`);
  const now = new Date().toISOString();
  for (const a of data.articles) {
    const r = ins.run(a.slug, a.ordre, a.categorie, a.titre, a.seoTitre, a.seoDescription, a.motCle, a.chapeau, a.corps, 'MAGALAÏ', a.coverSrc || null, a.coverAlt || null, a.ctaLabel, a.ctaDest,
      JSON.stringify(a.selection || []), '[]', JSON.stringify(a.associes || []), [a.visuelsNote && `Visuels prévus : ${a.visuelsNote}`, a.integrationNote && `Intégration : ${a.integrationNote}`, a.ctaConsigne && `Consigne du CTA : ${a.ctaConsigne}`].filter(Boolean).join('\n'),
      'publie', PUBLICATION_INITIALE, null, now);   // 18/12/2026 : Magali demande la publication des 15 articles (même date : ils se classent par ordre)
    n += Number(r.changes);
  }
  return n;
}
export const listeAdmin = () => getDb().prepare('SELECT * FROM journal_articles ORDER BY ordre, rowid').all().map(rowTo);
export const getArticle = (slug) => rowTo(getDb().prepare('SELECT * FROM journal_articles WHERE slug = ?').get(String(slug)));
/** Articles visibles par les lectrices, du plus récent au plus ancien. */
export function listePublique(now = Date.now()) {
  return listeAdmin().filter((a) => estPublic(a, now)).sort((a, b) => Date.parse(b.publieLe) - Date.parse(a.publieLe) || a.ordre - b.ordre);
}
/** Catégories ayant au moins un article publié (les autres n'apparaissent nulle part). */
export const categoriesActives = (pub) => CATEGORIES.filter((c) => pub.some((a) => a.categorie === c.id));

export class JournalError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
const txt = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const listeSlugs = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/)).map((x) => String(x).trim()).filter(Boolean);
/** Destination interne d'un bouton : un chemin du site (jamais un site externe, jamais une ancre seule). */
export function destinationValide(d) {
  d = String(d || '').trim();
  if (!/^\/(?!\/)[A-Za-z0-9/_\-.%?=&,+]*$/.test(d)) return false;
  return !/^\/(admin|api|event)(\/|$|\?)/.test(d);
}
/** Enregistre un article (création ou modification) ; renvoie l'article. */
export function enregistrer(b, { now = Date.now() } = {}) {
  const db = getDb(); const slug = txt(b.slug, 120); const ancien = b.ancienSlug ? getArticle(String(b.ancienSlug)) : null;
  if (!SLUG_RE.test(slug)) throw new JournalError('Adresse (slug) invalide : lettres minuscules, chiffres et tirets seulement.');
  const titre = txt(b.titre, 200); if (!titre) throw new JournalError('Le titre est obligatoire.');
  if (!CATEGORIES.some((c) => c.id === b.categorie)) throw new JournalError('Catégorie inconnue.');
  const statut = STATUTS.includes(b.statut) ? b.statut : 'brouillon';
  let publieLe = b.publieLe ? new Date(b.publieLe).toISOString() : null;
  if (b.publieLe && Number.isNaN(Date.parse(b.publieLe))) throw new JournalError('Date de publication invalide.');
  if (statut === 'programme' && !publieLe) throw new JournalError('Indiquez la date et l’heure de publication programmée.');
  if (statut === 'publie' && !publieLe) publieLe = new Date(now).toISOString();   // publication immédiate : date réelle du jour, jamais rétroactive
  if (statut === 'brouillon') publieLe = ancien?.publieLe && ancien.statut === 'publie' ? null : publieLe;
  const ctaDest = txt(b.ctaDest, 300); const ctaLabel = txt(b.ctaLabel, 120);
  if (ctaDest && !destinationValide(ctaDest)) throw new JournalError('Destination du bouton : indiquez une adresse interne du site, par exemple /boutique/eclatantes (ni lien externe, ni ancre seule).');
  if (statut !== 'brouillon') {
    if (!txt(b.chapeau, 600)) throw new JournalError('Publier demande un chapeau.');
    if (!txt(b.corps, 60_000)) throw new JournalError('Publier demande un texte.');
    if (!ctaLabel || !ctaDest) throw new JournalError('Publier demande un bouton (libellé et destination) : chaque article conduit à la boutique.');
    if (b.coverSrc && !txt(b.coverAlt, 300)) throw new JournalError('La photo de couverture demande un texte alternatif (ALT) qui décrit la photo.');
  }
  const assoc = listeSlugs(b.associes).filter((s) => s !== slug);
  const vals = [slug, Number(b.ordre) || ancien?.ordre || 99, b.categorie, titre, txt(b.seoTitre, 120), txt(b.seoDescription, 300), txt(b.motCle, 120), txt(b.chapeau, 600), txt(b.corps, 60_000), txt(b.auteur, 80) || 'MAGALAÏ',
    txt(b.coverSrc, 300).replace(/^\//, '') || null, txt(b.coverAlt, 300) || null, ctaLabel || null, ctaDest || null, JSON.stringify(listeSlugs(b.selection)), JSON.stringify(listeSlugs(b.produits)), JSON.stringify(assoc), txt(b.notes, 4000) || null, statut, publieLe,
    new Date(now).toISOString()];
  const cree = ancien?.creeLe || new Date(now).toISOString();
  if (ancien && ancien.slug !== slug && getArticle(slug)) throw new JournalError('Cette adresse est déjà utilisée par un autre article.', 409);
  if (!ancien && getArticle(slug)) throw new JournalError('Cette adresse est déjà utilisée par un autre article.', 409);
  db.exec('BEGIN');
  try {
    if (ancien) db.prepare('DELETE FROM journal_articles WHERE slug = ?').run(ancien.slug);
    db.prepare(`INSERT INTO journal_articles (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`).run(...vals, cree);
    if (ancien && ancien.slug !== slug) for (const o of listeAdmin()) if (o.associes.includes(ancien.slug)) db.prepare('UPDATE journal_articles SET associes = ? WHERE slug = ?').run(JSON.stringify(o.associes.map((s) => (s === ancien.slug ? slug : s))), o.slug);
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch { /* */ } throw e; }
  return getArticle(slug);
}
export function supprimer(slug) { const a = getArticle(slug); if (!a) throw new JournalError('Article introuvable.', 404); if (estPublic(a)) throw new JournalError('Un article publié ne se supprime pas : repassez-le d’abord en brouillon.', 409); getDb().prepare('DELETE FROM journal_articles WHERE slug = ?').run(a.slug); return true; }

// ------------------------------------------------------------------ rendu du texte (Markdown simplifié)
export const motsDe = (s) => (String(s || '').match(/[\p{L}\p{N}’'-]+/gu) || []).length;
export const tempsLecture = (a) => Math.max(1, Math.ceil(motsDe(`${a.titre} ${a.chapeau} ${a.corps}`) / 200));
const slugTitre = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const lienOk = (u) => /^(\/(?!\/)|https:\/\/|mailto:|tel:)/.test(u);
function inline(s, { collections = [] } = {}) {
  let h = esc(s);
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => { const url = u.replace(/&amp;/g, '&'); return lienOk(url) ? `<a href="${esc(url)}"${/^https:/.test(url) ? ' rel="noopener" target="_blank"' : ''}>${t}</a>` : t; });
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(«])\*([^*\s][^*]*?)\*(?=[\s).,;:!?»]|$)/g, '$1<em>$2</em>');
  for (const c of collections) { const n = esc(c.nom); const re = new RegExp(`(?<![>\\w/])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![^<]*</a>)`); h = h.replace(re, `<a href="/boutique/${c.id}">${n}</a>`); }
  return h;
}
const cellule = (c, tag) => `<${tag}>${inline(c.trim())}</${tag}>`;
/** Renvoie { html: [blocs], h2: [{id, titre}] } ; `blocs` est découpé par intertitre pour y glisser la sélection de pièces. */
export function renderCorps(corps, { collections = [] } = {}) {
  const lignes = String(corps || '').replace(/\r/g, '').split('\n'); const sections = [[]]; const h2 = []; const ids = new Set();
  const out = () => sections[sections.length - 1];
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (!l.trim()) continue;
    let m;
    if ((m = /^###\s+(.+)$/.exec(l))) { let id = slugTitre(m[1]) || 'section'; let k = 2; const base = id; while (ids.has(id)) id = `${base}-${k++}`; ids.add(id); h2.push({ id, titre: m[1].trim() }); sections.push([`<h2 id="${id}">${inline(m[1].trim())}</h2>`]); continue; }
    if ((m = /^####\s+(.+)$/.exec(l))) { out().push(`<h3>${inline(m[1].trim())}</h3>`); continue; }
    if ((m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(l.trim()))) { const src = m[2].replace(/^\//, ''); if (/^assets\/[A-Za-z0-9/_.-]+$/.test(src)) out().push(`<figure class="jr-fig"><img src="/${esc(src)}" alt="${esc(m[1])}" loading="lazy" decoding="async">${m[3] ? `<figcaption>${esc(m[3])}</figcaption>` : ''}</figure>`); continue; }
    if (l.trim().startsWith('|')) {   // tableau : en-tête, séparateur, lignes
      const rows = []; while (i < lignes.length && lignes[i].trim().startsWith('|')) rows.push(lignes[i++]); i--;
      const cut = (r) => r.trim().replace(/^\||\|$/g, '').split('|');
      const [tete, , ...corpsT] = rows;
      out().push(`<div class="jr-tableau" tabindex="0" role="region" aria-label="Tableau comparatif"><table><thead><tr>${cut(tete).map((c) => cellule(c, 'th')).join('')}</tr></thead><tbody>${corpsT.map((r) => `<tr>${cut(r).map((c, j) => (j === 0 ? `<th scope="row">${inline(c.trim())}</th>` : cellule(c, 'td'))).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^[-*]\s+/.test(l)) { const it = []; while (i < lignes.length && /^[-*]\s+/.test(lignes[i])) it.push(lignes[i++].replace(/^[-*]\s+/, '')); i--; out().push(`<ul>${it.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`); continue; }
    // paragraphe (les lignes consécutives forment un seul paragraphe)
    const para = [l.trim()]; while (i + 1 < lignes.length && lignes[i + 1].trim() && !/^(###|####|\||[-*]\s|!\[)/.test(lignes[i + 1])) para.push(lignes[++i].trim());
    const texte = para.join(' '); const dec = /^\*\*À découvrir/.test(texte);
    out().push(`<p${dec ? ' class="jr-decouvrir"' : ''}>${inline(texte, dec ? { collections } : {})}</p>`);
  }
  return { sections, h2 };
}

// ------------------------------------------------------------------ pièces associées (sélection « La sélection MAGALAÏ »)
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function matchFiltre(p, filtre) {   // mêmes règles que les filtres de la boutique (public/assets/js/search.js)
  const i = filtre.indexOf('='); const f = filtre.slice(0, i); const v = filtre.slice(i + 1); const mat = norm(p.matiere);
  switch (f) {
    case 'collection': return p.collection === v;
    case 'type': return p.type === v;
    case 'couleur': return (p.couleurs || []).includes(v);
    case 'occasion': return (p.occasions || []).includes(v);
    case 'matiere': return v === 'or rose' ? /or rose/.test(mat) : v === 'plaque or' ? /plaque or(?! rose)/.test(mat) : mat.includes(norm(v).split(' ')[0]);
    default: return false;
  }
}
/** Jusqu'à 3 pièces réellement disponibles (en stock, visibles, avec photo). Choix manuel d'abord, sinon un tour de table sur les filtres. Aucune pièce = aucun bloc. */
export function selectionPieces(a, cat, max = 3) {
  const dispo = cat.produits.filter((p) => p.actif !== false && p.stock > 0 && p.images?.[0]?.src);
  const manuel = a.produits.map((s) => dispo.find((p) => p.slug === s)).filter(Boolean);
  if (a.produits.length) return manuel.slice(0, max);
  const groupes = a.selection.map((f) => dispo.filter((p) => matchFiltre(p, f)).sort((x, y) => (y.vedette ? 1 : 0) - (x.vedette ? 1 : 0)));
  const out = []; const vus = new Set();
  for (let r = 0; out.length < max && r < 12; r++) for (const g of groupes) { const p = g.filter((x) => !vus.has(x.slug))[0]; if (p && out.length < max) { out.push(p); vus.add(p.slug); } }
  return out;
}

// ------------------------------------------------------------------ images
const imgPath = (src) => '/' + String(src).replace(/^\//, '');
function srcset(src) {
  const s = String(src).replace(/^\//, ''); const petit = s.replace(/\.webp$/, '-480.webp');
  if (petit !== s && existsSync(path.join(config.publicDir, petit))) return { src: `/${petit}`, srcset: `/${petit} 480w, /${s} 1000w` };
  return { src: `/${s}`, srcset: '' };
}
function couvertureImg(a, { eager = false, sizes = '(max-width: 720px) 92vw, 480px' } = {}) {
  if (!a.coverSrc) return `<span class="jr-vide" role="img" aria-label="Photo à venir"><b>${esc(catNom(a.categorie))}</b></span>`;
  const s = srcset(a.coverSrc);
  return `<img src="${esc(s.src)}"${s.srcset ? ` srcset="${esc(s.srcset)}" sizes="${esc(sizes)}"` : ''} alt="${esc(a.coverAlt || '')}" width="1000" height="1250" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}
const dateLongue = (iso) => (iso ? new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' }).format(new Date(iso)) : '');
const carteArticle = (a, { grand = false, eager = false } = {}) => `<article class="jr-carte${grand ? ' jr-grand' : ''}"><a class="jr-carte-visuel" href="/journal/${a.slug}" tabindex="-1" aria-hidden="true">${couvertureImg(a, { eager })}</a>
<div class="jr-carte-txt"><p class="jr-cat">${esc(catNom(a.categorie))}</p><h3><a href="/journal/${a.slug}">${esc(a.titre)}</a></h3><p class="jr-extrait">${esc(trunc(a.chapeau, grand ? 190 : 120))}</p><p class="jr-meta">${tempsLecture(a)} min de lecture</p></div></article>`;

// ------------------------------------------------------------------ pages
const filArianne = (...rest) => `<nav class="fil" aria-label="Fil d’Ariane"><a href="/">Accueil</a><span>/</span>${rest.map((r, i) => (i === rest.length - 1 ? `<span class="fil-fin">${r}</span>` : r)).join('<span>/</span>')}</nav>`;
const bandeauBoutique = (cls = '') => `<a class="jr-boutique ${cls}" href="/boutique">Découvrir la boutique <span aria-hidden="true">→</span></a>`;

/** Page /journal. `categorie` : filtre optionnel (page non indexée : la page de référence reste /journal). */
export function pageIndex(cat, { categorie = '', now = Date.now() } = {}) {
  const pub = listePublique(now); const actives = categoriesActives(pub);
  const filtre = actives.find((c) => c.id === categorie)?.id || '';
  const liste = filtre ? pub.filter((a) => a.categorie === filtre) : pub;
  const vedette = liste[0]; const reste = liste.slice(1);
  const nav = actives.length > 1 ? `<nav class="jr-cats" aria-label="Catégories du Journal"><a href="/journal"${!filtre ? ' aria-current="true"' : ''}>Tous</a>${actives.map((c) => `<a href="/journal?categorie=${c.id}"${filtre === c.id ? ' aria-current="true"' : ''}>${esc(c.nom)}</a>`).join('')}</nav>` : '';
  let corps;
  if (!vedette) corps = `<p class="jr-vide-page">Les premiers articles arrivent très bientôt. En attendant, <a href="/boutique">découvrez la boutique</a>.</p>`;
  else corps = `${reste.length ? `<h2 class="sr-only">Tous les articles</h2><div class="jr-mosaique">${reste.map((a) => carteArticle(a)).join('')}</div>` : ''}`;
  // même présentation que l'accueil (arches dorées, accroche, description) : mêmes classes, même fabrique (seo.ssrCollectionsHome), mêmes règles CSS (#collections)
  const univers = `<section class="section" id="collections" aria-labelledby="t-collections"><div class="wrap"><header class="section-tete rev"><span class="kicker centre">Nos univers</span><h2 id="t-collections">Une boucle d’oreilles <em>pour chacune</em></h2><p class="chapo">Du quotidien aux grandes soirées, des pièces d’argent aux créations audacieuses : trouvez celle qui vous ressemble.</p></header></div>
<div class="car"><div class="car-track" id="grille-collections" tabindex="0" role="region" aria-label="Nos univers — faites défiler">${ssrCollectionsHome(cat)}</div></div>
<div class="wrap section-bouton" style="text-align:center;margin-top:clamp(1.6rem,3vw,2.6rem)"><a class="btn" href="/boutique">Voir toute la collection</a></div></section>`;
  const hero = vedette
    ? `<section class="jr-hero" data-header="sombre" aria-labelledby="jr-h1"><div class="jr-hero-txt">${filArianne('Le Journal')}<p class="jr-kick">Conseils, inspirations, histoires</p><h1 id="jr-h1">Le Journal <em>MAGALAÏ</em></h1><p class="jr-hero-p">L’art de porter ses boucles d’oreilles : des conseils, des inspirations et des histoires pour révéler chaque allure.</p><div class="jr-hero-cta"><a class="jr-btn-or" href="/journal/${vedette.slug}">Lire l’article à la une</a><a class="jr-lien-or" href="/boutique">Découvrir la boutique <span aria-hidden="true">→</span></a></div></div>
<a class="jr-hero-fig" href="/journal/${vedette.slug}" aria-label="${esc(vedette.titre)}">${couvertureImg(vedette, { eager: true, sizes: '(max-width: 900px) 100vw, 54vw' })}<span class="jr-hero-carte"><small>À la une · ${esc(catNom(vedette.categorie))}</small><b>${esc(vedette.titre)}</b><i>${tempsLecture(vedette)} min de lecture</i></span></a></section>`
    : `<section class="jr-hero jr-hero-seul" data-header="sombre"><div class="jr-hero-txt">${filArianne('Le Journal')}<h1 id="jr-h1">Le Journal <em>MAGALAÏ</em></h1><p class="jr-hero-p">L’art de porter ses boucles d’oreilles : des conseils, des inspirations et des histoires pour révéler chaque allure.</p></div></section>`;
  // 19/12/2026 : guide « Quelle paire pour quelle envie ? » (même source que la page Histoire) : ici, pas dans la boutique. Page de référence seulement, pas sur les filtres.
  const guide = filtre ? '' : `<section class="wrap jr-guide" aria-label="Choisir sa paire">${guidePaireBoutique(cat.produits, { url: (s) => `/produit/${s}`, img: (src) => '/' + src })}</section>`;
  const html = `${hero}
<section class="wrap jr-corps">${nav}${corps}</section>${guide}${univers}`;
  const ld = [breadcrumbLd([['Accueil', '/'], ['Le Journal', null]]), { '@context': 'https://schema.org', '@type': 'Blog', name: 'Le Journal MAGALAÏ', url: abs('/journal'), inLanguage: 'fr-CH', description: 'Conseils, inspirations et histoires autour des boucles d’oreilles.', publisher: { '@id': abs('/#organization') },
    blogPost: pub.slice(0, 20).map((a) => ({ '@type': 'BlogPosting', headline: a.titre, url: abs(`/journal/${a.slug}`), datePublished: a.publieLe })) }];
  return { html, meta: { path: '/journal', title: 'Le Journal MAGALAÏ : conseils et inspirations boucles d’oreilles', description: 'L’art de porter ses boucles d’oreilles : conseils de style, guides matières et inspirations pour révéler chaque allure. Le Journal MAGALAÏ, Genève.',
    robots: filtre ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1', ogType: 'website', ogImage: vedette?.coverSrc ? abs('/' + vedette.coverSrc) : abs('/assets/img/og/accueil.jpg'), ogDims: vedette?.coverSrc ? [1000, 1250] : [1200, 630], ld, journal: true } };
}

/** Page /journal/{slug}. Renvoie null si l'article n'existe pas ou n'est pas public (sauf aperçu administratrice). */
export function pageArticle(slug, cat, { apercu = false, now = Date.now() } = {}) {
  const a = getArticle(slug); if (!a) return null;
  const publie = estPublic(a, now); if (!publie && !apercu) return null;
  const pub = listePublique(now);
  const { sections, h2 } = renderCorps(a.corps, { collections: cat.collections });
  const pieces = selectionPieces(a, cat);
  const bloc = pieces.length ? `<aside class="jr-selection" aria-labelledby="jr-sel-t"><h2 id="jr-sel-t">La sélection MAGALAÏ</h2><div class="grille jr-sel-grille">${pieces.map((p) => carteHtml(p, cat)).join('')}</div></aside>` : '';
  const pos = sections.length > 3 ? 3 : Math.max(1, sections.length - 1);   // après le 2ᵉ intertitre ; sinon avant le dernier
  const flux = sections.map((s, i) => (i === pos && bloc ? bloc : '') + s.join('\n')).join('\n') + (bloc && pos >= sections.length ? bloc : '');
  const toc = h2.length >= 5 ? `<nav class="jr-toc" aria-label="Sommaire"><b>Dans cet article</b><ol>${h2.map((h) => `<li><a href="#${h.id}">${esc(h.titre)}</a></li>`).join('')}</ol></nav>` : '';
  const assoc = [...a.associes.map((s) => pub.find((x) => x.slug === s)).filter(Boolean)];
  for (const x of pub) { if (assoc.length >= 3) break; if (x.slug !== a.slug && !assoc.includes(x) && x.categorie === a.categorie) assoc.push(x); }
  for (const x of pub) { if (assoc.length >= 3) break; if (x.slug !== a.slug && !assoc.includes(x)) assoc.push(x); }
  const cta = a.ctaLabel && a.ctaDest && destinationValide(a.ctaDest) ? a.ctaDest : '/boutique'; const ctaTxt = a.ctaLabel || 'Découvrir la boutique';
  const typeDest = /^\/boutique\/[a-z-]+$/.test(cta.split('?')[0]) ? 'collection' : /^\/produit\//.test(cta) ? 'produit' : cta.includes('?') ? 'filtre' : 'boutique';
  const html = `${apercu && !publie ? `<div class="jr-apercu" role="note"><b>Aperçu — ${a.statut === 'programme' ? `programmé pour le ${esc(dateLongue(a.publieLe))}` : 'brouillon non publié'}.</b> Seule l’administration voit cette page ; elle n’est pas indexée.</div>` : ''}
<article class="jr-article" itemscope itemtype="https://schema.org/BlogPosting">
<header class="page-tete jr-art-tete"><div class="wrap jr-etroit">${filArianne('<a href="/journal">Le Journal</a>', esc(a.titre))}<p class="jr-cat"><a href="/journal?categorie=${a.categorie}" rel="nofollow">${esc(catNom(a.categorie))}</a></p><h1 itemprop="headline">${esc(a.titre)}</h1><p class="chapo" itemprop="description">${esc(a.chapeau)}</p>
<p class="jr-meta">Par <span itemprop="author">${esc(a.auteur)}</span>${a.publieLe && publie ? ` · <time datetime="${esc(a.publieLe)}" itemprop="datePublished">${esc(dateLongue(a.publieLe))}</time>` : ''} · ${tempsLecture(a)} min de lecture</p>${bandeauBoutique()}</div></header>
${a.coverSrc ? `<figure class="jr-couv"><div class="wrap jr-couv-in">${couvertureImg(a, { eager: true, sizes: '(max-width: 900px) 92vw, 640px' })}</div></figure>` : ''}
<div class="wrap jr-etroit jr-texte" itemprop="articleBody">${toc}${flux}</div>
<section class="jr-cta" aria-label="Pour aller plus loin"><div class="wrap jr-etroit"><a class="btn jr-cta-btn" href="${esc(cta)}" data-cta data-slug="${a.slug}" data-dest="${typeDest}">${esc(ctaTxt)}</a></div></section>
</article>
${assoc.length ? `<section class="jr-assoc" aria-labelledby="jr-assoc-t"><div class="wrap"><h2 id="jr-assoc-t">À lire <em>aussi</em></h2><div class="jr-assoc-grille">${assoc.slice(0, 3).map((x) => carteArticle(x)).join('')}</div></div></section>` : ''}`;
  const titre = a.seoTitre || `${a.titre} | MAGALAÏ`; const desc = a.seoDescription || trunc(a.chapeau, 158);
  const img = a.coverSrc ? abs('/' + a.coverSrc) : abs('/assets/img/og/accueil.jpg');
  const ld = [breadcrumbLd([['Accueil', '/'], ['Le Journal', '/journal'], [a.titre, null]]), {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: trunc(a.titre, 110), description: desc, url: abs(`/journal/${a.slug}`), mainEntityOfPage: abs(`/journal/${a.slug}`), inLanguage: 'fr-CH', image: [img],
    ...(a.publieLe ? { datePublished: a.publieLe, dateModified: a.modifieLe || a.publieLe } : {}), author: a.auteur === 'MAGALAÏ' ? { '@type': 'Organization', name: 'MAGALAÏ', url: abs('/') } : { '@type': 'Person', name: a.auteur },
    publisher: { '@id': abs('/#organization') }, isPartOf: { '@type': 'Blog', name: 'Le Journal MAGALAÏ', url: abs('/journal') }, ...(a.motCle ? { keywords: a.motCle } : {}), articleSection: catNom(a.categorie), wordCount: motsDe(a.corps),
  }];
  return { html, article: a, meta: { path: `/journal/${a.slug}`, title: titre, description: desc, robots: publie ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, nofollow', ogType: 'article', ogImage: img, ogDims: a.coverSrc ? [1000, 1250] : [1200, 630], ld, journal: true } };
}

/** Mention discrète du Journal sur l'accueil (19/12/2026 : plus de grandes photos d'articles) : un titre, une phrase, un lien vers le Journal et le dernier article en texte.
 *  Rien du tout tant qu'aucun article n'est publié : aucune section vide. */
export function ssrJournalHome(now = Date.now()) {
  const a = listePublique(now)[0]; if (!a) return '';
  return `<section class="section jr-accueil jr-accueil-mini" aria-labelledby="jr-acc-t"><div class="wrap"><span class="kicker centre">Le Journal</span><h2 id="jr-acc-t">Découvrez le Journal <em>MAGALAÏ</em></h2>
<p class="jr-acc-phrase">Conseils, inspirations et histoires pour porter ses boucles d’oreilles.</p>
<p class="jr-acc-lien"><a class="lien" href="/journal">Entrer dans le Journal</a></p>
<p class="jr-acc-lire">À lire : <a href="/journal/${esc(a.slug)}">${esc(a.titre)}</a></p></div></section>`;
}
/** Entrées du plan du site : articles publiés seulement (jamais les brouillons ni les aperçus). */
export function sitemapJournal(now = Date.now()) {
  const pub = listePublique(now); if (!pub.length) return [];
  const lm = (iso) => (iso || '').slice(0, 10) || new Date(now).toISOString().slice(0, 10);
  return [{ loc: abs('/journal'), lastmod: lm(pub[0].modifieLe || pub[0].publieLe), prio: '0.6', freq: 'weekly' },
    ...pub.map((a) => ({ loc: abs(`/journal/${a.slug}`), lastmod: lm(a.modifieLe || a.publieLe), prio: '0.6', freq: 'monthly', image: a.coverSrc ? { loc: abs('/' + a.coverSrc), title: a.coverAlt || a.titre } : null }))];
}
