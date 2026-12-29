// MAGALAÏ — serveur de la boutique (Node ≥ 22.13, aucune dépendance npm)
//   Lancer : node server/server.mjs      (ou double-clic sur lancer.command)
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.mjs';
import { startNotifier } from './event/notify.mjs';
import { openDb, seedIfEmpty, seedGalerieIfEmpty, listProductsPublic as listProducts, getProductPublic as getProduct, getCollections } from './db.mjs';
import { handleApi } from './api.mjs';
import { sendFile, resolveSafe } from './static.mjs';
import { flush } from './mail.mjs';
import { publicProduct, nomSvg, OCCASIONS } from './catalogue.mjs';
import * as seo from './seo.mjs';
import * as journal from './journal.mjs';
import { isAdmin } from './api.mjs';
import { translateHtml } from './i18n.mjs';
import { habillerNom } from './marque.mjs';
import { splitLang, withLang } from '../public/assets/js/i18n-core.js';
import { handleEventApi } from './event/api.mjs';
import { ensureDefaultEvent, expireDue, eventBySlug } from './event/domain.mjs';
import { purgeExpiredSessions } from './event/auth.mjs';
import { guestOf } from './event/guest.mjs';
import { getDb, annulerImpayeesStripe } from './db.mjs';
import { demarrerSauvegardeAuto } from './sauvegarde.mjs';

// ---- vente privée : pages privées (jamais indexées, jamais mises en cache, référent supprimé, pas de ressource externe)
//   /event (ou /event/<slug>, cible du QR) = porte d'entrée OBLIGATOIRE ; /event/boutique et /event/selection exigent une invitée identifiée.
const EVENT_PAGES = {
  '/event': 'event/index.html', '/event/boutique': 'event/boutique.html', '/event/selection': 'event/selection.html', '/event/pass': 'event/pass.html',
  '/event/staff': 'event/staff/index.html', '/event/staff/preparation': 'event/staff/preparation.html', '/event/staff/caisse': 'event/staff/caisse.html', '/event/staff/vente': 'event/staff/vente.html', '/event/admin': 'event/admin.html',
  '/event/live': 'event/live.html',
};
const GUEST_ONLY = new Set(['/event/boutique', '/event/selection']);
const ALIASES = { '/staff': '/event/staff', '/staff/preparation': '/event/staff/preparation', '/staff/caisse': '/event/staff/caisse', '/staff/vente': '/event/staff/vente', '/vente': '/event/staff/vente', '/live': '/event/live' };
const noStoreRedirect = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
const EVENT_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const eventEnabled = () => process.env.EVENT_ENABLED !== '0';

const SECURITY = {
  'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Content-Type-Options': 'nosniff',
};
const PAGES = new Set(['boutique', 'occasions', 'livraison', 'histoire', 'contact', 'vente-privee', 'infos', 'commande', 'merci', 'retour']);

/** Catalogue public (même forme que /api/catalogue) pour le rendu serveur */
function catalogue() {
  return { collections: getCollections().map((c) => ({ ...c, nomSvg: nomSvg(c.nom) })), produits: listProducts().map(publicProduct), occasions: OCCASIONS };
}

/** Lit un gabarit HTML, y injecte <head> SEO + contenu rendu côté serveur (SSR) */
function renderPage(file, meta, ssr = {}, { base = false } = {}) {
  const lang = meta.lang || 'fr';
  let html = readFileSync(path.join(config.publicDir, file), 'utf8');
  html = seo.injectHead(html, meta, { base: base || lang !== 'fr' });   // en /en et /de, les liens relatifs partent toujours de la racine
  for (const [k, v] of Object.entries(ssr)) html = html.replace(`<!--SSR:${k}-->`, () => v);   // fonction : un « $ » du texte ne doit jamais être interprété
  return habillerNom(translateHtml(html, lang));   // le nom MAGALAÏ en écriture Brown Sugar
}

/** Pièces renommées par Magali (07/12/2026) : l'ancienne adresse renvoie vers la nouvelle (301). */
export const PRENOMS_RENOMMES = Object.freeze({ nat: 'seli', fifi: 'christiane', 'cleopatre-et-nefertiti': 'cleopatre', agnie: 'annie', vale: 'valeria', hermes: 'hermesa', mystere: 'iyao', anais: 'patricia' });   // 19/12 : « Mystère » a trouvé son nom : Iyao   // 15/12 : Cléopâtre et Néfertiti séparées   // 10/12 : Fifi = Christiane
function redirect(res, to, code = 301) { res.writeHead(code, { Location: to, 'Cache-Control': 'public, max-age=3600' }); res.end(); }
/** Site de DÉMONSTRATION (Render, SITE_DEMO=1) : jamais indexé, bandeau visible sur chaque page, page des liens /demo. */
const SITE_DEMO = process.env.SITE_DEMO === '1';
const BANDEAU_DEMO = '<div role="note" data-demo style="position:fixed;left:8px;bottom:8px;z-index:2147483647;pointer-events:none;background:rgba(42,26,29,.9);color:#F1D682;font:600 11px/1.4 system-ui,sans-serif;letter-spacing:.03em;padding:5px 11px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.25)">Site de démonstration · aucune commande ni paiement réel</div>';
function sendHtml(req, res, html, status = 200, extra = {}) {
  if (SITE_DEMO && typeof html === 'string') html = html.replace(/<\/body>/i, BANDEAU_DEMO + '</body>');
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...extra });
  res.end(req.method === 'HEAD' ? undefined : html);
}
function sendText(req, res, body, type, extra = {}) {
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', ...extra }); res.end(req.method === 'HEAD' ? undefined : body);
}

export function createServer() {
  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
    if (SITE_DEMO) res.setHeader('X-Robots-Tag', 'noindex, nofollow');   // démonstration : aucune page dans Google
    if (!config.dev && config.siteUrl.startsWith('https://')) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    try {
      const url = new URL(req.url, 'http://localhost');
      let p = url.pathname;
      // Validation du certificat Let's Encrypt d'Infomaniak : sur un site Node.js, toutes les requêtes arrivent
      // ici ; on renvoie le défi vers leur serveur de validation (comme le fait leur Apache sur l'hébergement classique).
      let ac;
      if ((ac = /^\/\.well-known\/acme-challenge\/([A-Za-z0-9_-]{1,128})$/.exec(p))) {
        res.writeHead(302, { Location: 'https://ssl-challenges.infomaniak.com/acme-challenge/' + ac[1], 'Cache-Control': 'no-store' });
        return res.end();
      }
      // contrôle de santé pour l'hébergeur / un moniteur : répond 200 si le serveur ET la base répondent (aucune donnée personnelle)
      if (p === '/healthz') {
        let ok = true; try { listProducts(); } catch { ok = false; }
        res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
        return res.end(JSON.stringify({ ok, mode: config.dev ? 'dev' : 'production', at: new Date().toISOString() }));
      }
      if (p.startsWith('/api/')) { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return await handleApi(req, res, url); }
      if (p === '/event' || p.startsWith('/event/')) {
        if (!eventEnabled()) return notFound(req, res);
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
        if (p.startsWith('/event/api/')) return await handleEventApi(req, res, url);
        const clean = p.length > 1 ? p.replace(/\/+$/, '') : p;
        let page = EVENT_PAGES[clean];
        if (!page && /^\/event\/[a-z0-9][a-z0-9-]{2,79}$/.test(clean) && eventBySlug(getDb(), clean.slice(7))) page = 'event/index.html';   // lien de l'événement (QR) : même porte d'entrée
        if (page === 'event/index.html') { const s = guestOf(req); if (s && (clean === '/event' || eventBySlug(getDb(), clean.slice(7))?.id === s.event_id)) return noStoreRedirect(res, '/event/boutique'); }   // déjà identifiée : directement au catalogue
        if (GUEST_ONLY.has(clean) && !guestOf(req)) return noStoreRedirect(res, '/event');   // aucun accès au catalogue avant l'identification (y compris par lien direct)
        if (page) {
          res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Content-Security-Policy', EVENT_CSP);
          if (['/event/staff/caisse', '/event/staff/vente'].includes(p.replace(/\/+$/, ''))) res.setHeader('Permissions-Policy', 'camera=(self)');   // scan des QR : caméra autorisée à la caisse et à l'écran des vendeuses seulement
          return sendHtml(req, res, readFileSync(path.join(config.publicDir, page), 'utf8'), 200, { 'Cache-Control': 'no-store' });
        }
      }
      if (ALIASES[p.replace(/\/+$/, '')] && eventEnabled()) return noStoreRedirect(res, ALIASES[p.replace(/\/+$/, '')]);   // adresses courtes du cahier (/staff…)
      if (p.startsWith('/admin')) res.setHeader('X-Robots-Tag', 'noindex, nofollow');

      // ---- site d'Abidjan (public/abidjan) : les adresses habituelles suivies de /abidjan, en français, prix en F CFA ; stock lu en direct sur /api/catalogue
      if (/\/abidjan\/*$/.test(p) || p.startsWith('/abidjan/')) return serveAbidjan(req, res, p);

      // ---- langues : /en/… et /de/… (anglais, allemand) ; le français reste à la racine
      if (/^\/(en|de)\/$/.test(p)) return redirect(res, p.slice(0, -1) + url.search);
      const L = splitLang(p); const lang = L.lang; req.lang = lang; p = L.path;
      const wl = (to) => withLang(to, lang);
      // ---- adresses canoniques : une seule URL par page (301)
      if (p === '/index.html') return redirect(res, wl('/') + url.search);
      let m;
      if ((m = /^\/(boutique|occasions|livraison|histoire|contact|infos|commande|merci|retour)\.html$/.exec(p))) return redirect(res, wl('/' + m[1]) + url.search);
      if (p === '/visite' || p === '/visite.html') return redirect(res, wl('/') + url.search);   // la visite 3D a été retirée du site
      if (p === '/produit.html' && url.searchParams.get('p')) return redirect(res, wl('/produit/' + encodeURIComponent(url.searchParams.get('p'))));
      if (p.length > 1 && p.endsWith('/') && !p.startsWith('/admin')) return redirect(res, wl(p.replace(/\/+$/, '')) + url.search);

      // ---- fichiers générés (hors pages, rien n'existe sous /en ou /de)
      if (lang !== 'fr' && !(p === '/' || p === '/index' || /^\/(produit|boutique)\//.test(p) || p === '/boutique' || (/^\/([a-z-]+)$/.exec(p) && PAGES.has(/^\/([a-z-]+)$/.exec(p)[1])))) return notFound(req, res);
      // ---- fichiers générés
      if (p === '/sitemap.xml') { const cat = catalogue(); return sendText(req, res, seo.sitemapXml(cat, { extra: journal.sitemapJournal() }), 'application/xml; charset=utf-8'); }
      if (p === '/robots.txt') return sendText(req, res, SITE_DEMO ? 'User-agent: *\nAllow: /\n# Site de démonstration : chaque page répond « noindex ».\n' : seo.robotsTxt(), 'text/plain; charset=utf-8');
      if (SITE_DEMO && p === '/demo' && process.env.DEMO_HUB_FILE && existsSync(process.env.DEMO_HUB_FILE)) return sendHtml(req, res, readFileSync(process.env.DEMO_HUB_FILE, 'utf8'), 200, { 'Cache-Control': 'no-store' });
      if (p === '/llms.txt') return sendText(req, res, seo.llmsTxt(catalogue(), journal.listePublique()), 'text/plain; charset=utf-8');
      if (p === '/site.webmanifest') return sendText(req, res, seo.manifestJson(), 'application/manifest+json; charset=utf-8');
      if (p === '/favicon.ico') return sendFile(req, res, path.join(config.publicDir, 'favicon.ico'), { dev: config.dev }) || notFound(req, res);

      // ---- pages rendues côté serveur
      if (p === '/' || p === '/index') {
        const cat = catalogue();
        return sendHtml(req, res, renderPage('index.html', seo.metaFor({ page: 'home' }, { cat, lang }), { collections: seo.ssrCollectionsHome(cat), modes: seo.ssrModesHome(), journal: lang === 'fr' ? journal.ssrJournalHome() : '' }));
      }
      // ---- Le Journal (magazine) : français seulement ; brouillons visibles en aperçu par l'administration uniquement
      if (p === '/journal' || (m = /^\/journal\/([a-z0-9-]+)$/.exec(p))) {
        const cat = catalogue();
        const r = m ? journal.pageArticle(m[1], cat, { apercu: isAdmin(req) }) : journal.pageIndex(cat, { categorie: url.searchParams.get('categorie') || '' });
        if (!r) return notFound(req, res);
        const apercu = r.article && !journal.estPublic(r.article);
        return sendHtml(req, res, renderPage('journal.html', { ...r.meta, lang: 'fr', basePath: undefined }, { contenu: r.html }, { base: true }), 200, apercu ? { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } : {});
      }
      if ((m = /^\/produit\/([a-z0-9-]+)$/.exec(p))) {
        if (PRENOMS_RENOMMES[m[1]]) return redirect(res, wl('/produit/' + PRENOMS_RENOMMES[m[1]]));   // anciens liens (partages, favoris, Google)
        const prod = getProduct(m[1]);
        if (!prod || !prod.actif) return notFound(req, res);
        const cat = catalogue(); const pp = publicProduct(prod);
        return sendHtml(req, res, renderPage('produit.html', seo.metaFor({ page: 'produit', product: pp }, { cat, lang }), { fiche: seo.ssrProduit(pp, cat) }, { base: true }));
      }
      if (p === '/boutique' || (m = /^\/boutique\/([a-z0-9-]+)$/.exec(p))) {
        const cat = catalogue(); const col = m ? cat.collections.find((c) => c.id === m[1]) : null;
        if (m && !col) return notFound(req, res);
        const meta = seo.metaFor(col ? { page: 'collection', collection: col } : { page: 'boutique' }, { cat, query: url.searchParams, lang });
        return sendHtml(req, res, renderPage('boutique.html', meta, { tete: seo.ssrBoutiqueHead(cat, col), grille: seo.ssrGrille(cat, col), seotexte: seo.ssrSeoText(col, cat) }, { base: !!col }));
      }
      if ((m = /^\/([a-z-]+)$/.exec(p)) && PAGES.has(m[1])) {
        const cat = catalogue();
        return sendHtml(req, res, renderPage(m[1] + '.html', seo.metaFor({ page: m[1] }, { cat, lang })));
      }
      // ---- maquettes de présentation (jamais indexées) : « Les Alcôves » (3D) et la page de comparaison
      if (p === '/suspendues') { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return sendHtml(req, res, readFileSync(path.join(config.publicDir, 'suspendues', 'index.html'), 'utf8')); }
      if (p === '/histoires') { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return sendHtml(req, res, readFileSync(path.join(config.publicDir, 'histoires', 'index.html'), 'utf8')); }
      if (p === '/atelier') { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return sendHtml(req, res, readFileSync(path.join(config.publicDir, 'atelier', 'index.html'), 'utf8')); }
      if (p === '/maquettes') {
        if (!(config.dev || process.env.HUB_ENABLED === '1')) return notFound(req, res);
        res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return sendHtml(req, res, readFileSync(path.join(config.publicDir, 'maquettes', 'index.html'), 'utf8'), 200, { 'Cache-Control': 'no-store' });
      }
      if (p === '/admin') return sendFile(req, res, path.join(config.publicDir, 'admin', 'index.html'), { dev: true });
      if (p === '/admin/') return redirect(res, '/admin', 302);

      // ---- fichiers statiques
      const file = resolveSafe(config.publicDir, p);
      if (!file) { res.writeHead(400); return res.end('Bad request'); }
      if (p.includes('/private/') || /\.(html|mjs)$/.test(p) && !p.startsWith('/assets/')) return notFound(req, res);
      const ext = path.extname(file).toLowerCase();
      const long = ['.woff2', '.woff'].includes(ext) || p.startsWith('/assets/vendor/');
      const evAsset = p.startsWith('/assets/js/event/') || p === '/assets/css/event.css';   // vente privée : toujours revalider (correctif le soir même)
      if (sendFile(req, res, file, { dev: config.dev, headers: evAsset ? { 'Cache-Control': 'no-cache' } : !config.dev && long ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {} })) return;
      return notFound(req, res);
    } catch (e) {
      console.error('[serveur]', e);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Erreur interne');
    }
  });
}

/** Pages de public/abidjan ; images, styles et scripts inchangés : ceux du site principal (pas de copie en double) */
function serveAbidjan(req, res, p) {
  if (p.endsWith('/')) return redirect(res, p.replace(/\/+$/, '').replace(/^\/+/, '/'), 302);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const root = path.join(config.publicDir, 'abidjan');
  if (/^\/abidjan\/(assets\/|magalai-bijoux\/|favicon\.ico$)/.test(p)) {
    const rel = p.slice('/abidjan'.length);
    for (const dir of [root, config.publicDir]) {
      const f = resolveSafe(dir, rel);
      if (f && sendFile(req, res, f, { dev: config.dev })) return;
    }
    return notFound(req, res);
  }
  const rel = p.slice(0, -'/abidjan'.length);
  const page = resolveSafe(root, (rel || '/index') + '.html');
  return (page && sendFile(req, res, page)) || notFound(req, res);
}

function notFound(req, res) {
  const cat = catalogue();
  const meta = seo.metaFor({ page: '404' }, { cat, lang: req.lang || 'fr' });
  const f = path.join(config.publicDir, '404.html');
  if (existsSync(f)) return sendHtml(req, res, renderPage('404.html', meta, {}, { base: true }), 404, { 'X-Robots-Tag': 'noindex' });
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Introuvable');
}

export async function start({ port = config.port, host = config.host, quiet = false } = {}) {
  if (!config.dev && eventEnabled() && config.sessionSecret === 'dev-secret-change-me') {
    throw new Error('SESSION_SECRET doit être défini (valeur longue et secrète) en production : il signe les sessions du personnel et dérive les jetons des pass. Voir README-EVENEMENT.md.');
  }
  if (!config.dev && config.adminPassword === 'magalai-demo') {
    throw new Error('ADMIN_PASSWORD doit être changé en production : « magalai-demo » est le mot de passe de démonstration, connu de tous. Voir DEPLOIEMENT.md.');
  }
  if (!config.dev && config.paymentMode === 'demo' && process.env.ALLOW_DEMO_PAYMENT !== '1') {
    throw new Error('PAYMENT_MODE=demo est interdit en production : les commandes en ligne seraient « payées » sans aucun paiement. Utilisez PAYMENT_MODE=twint-manuel (voir DEPLOIEMENT.md).');
  }
  openDb();
  const sauvegardeTimer = process.env.BACKUP_AUTO === '0' ? null : demarrerSauvegardeAuto(getDb());   // copie de la base au démarrage puis toutes les 6 h
  const seeded = seedIfEmpty(); seedGalerieIfEmpty(); startNotifier();
  try { const n = journal.seedJournal(); if (n && !quiet) console.log(`  Journal : ${n} article(s) importé(s) en brouillon`); } catch (e) { console.error('[journal] import impossible :', e.message); }   // messages automatiques de la vente privée (« paquet prêt » à 10 min)
  ensureDefaultEvent();
  const server = createServer();
  // expiration des réservations calculée par le serveur (même navigateur fermé) + contrôle transactionnel à chaque opération
  const everyMs = Math.max(5, Number(process.env.EVENT_EXPIRY_INTERVAL_SECONDS) || 15) * 1000;
  const timer = setInterval(() => { try { expireDue(); purgeExpiredSessions(); } catch (e) { console.error('[expiration]', e); } }, everyMs); timer.unref();
  // 19/12/2026 : un paiement Stripe jamais terminé est annulé après 2 h (pièces remises en vente, ligne masquée dans l'admin) ; contrôle au démarrage puis toutes les 5 minutes
  const nettoyerImpayees = () => { try { const n = annulerImpayeesStripe(120); if (n && !quiet) console.log(`  ${n} paiement(s) Stripe jamais terminé(s) annulé(s), pièces remises en vente`); } catch (e) { console.error('[impayees]', e.message); } };
  nettoyerImpayees();
  const timerImpayees = setInterval(nettoyerImpayees, 5 * 60_000); timerImpayees.unref();
  server.on('close', () => { clearInterval(timer); clearInterval(timerImpayees); if (sauvegardeTimer) clearInterval(sauvegardeTimer); });
  await new Promise((r) => server.listen(port, host, r));
  const addr = server.address();
  flush().catch(() => {});   // envoie les e-mails restés en attente (ex. boîte activée entre-temps)
  if (!quiet) {
    console.log(`\n  MAGALAÏ — boutique en ligne\n  ➜ http://${host === '0.0.0.0' ? 'localhost' : host}:${addr.port}`);
    if (seeded) console.log(`  (${seeded} pièces de démonstration chargées)`);
    console.log(`  e-mails : ${config.mailMode === 'smtp' ? 'envoi SMTP' : 'mode « outbox » (rangés dans le dossier outbox/ tant que la boîte ' + config.ownerEmail + ' n’est pas configurée)'}`);
    console.log(`  admin : /admin  (mot de passe : ${config.adminPassword === 'magalai-demo' ? 'magalai-demo — À CHANGER' : '••••'})\n`);
  }
  return { server, port: addr.port };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((e) => { console.error(e); process.exit(1); });
}
