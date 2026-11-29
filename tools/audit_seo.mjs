// Audit SEO automatique du site en marche.   Usage : node tools/audit_seo.mjs [http://127.0.0.1:8800]
// Vérifie : titres, descriptions, H1, canonical, robots, Open Graph, JSON-LD, images (alt, taille), liens internes, sitemap, redirections, 404.
const BASE = (process.argv[2] || 'http://127.0.0.1:8800').replace(/\/$/, '');
let fails = 0, warns = 0; const out = [];
const ok = (m) => out.push(`  ✓ ${m}`); const ko = (m) => { fails++; out.push(`  ✗ ${m}`); }; const wn = (m) => { warns++; out.push(`  ! ${m}`); };
const get = async (p, opt = {}) => { const r = await fetch(BASE + p, { redirect: 'manual', ...opt }); return { r, status: r.status, text: r.status < 300 || r.status === 404 ? await r.text() : '' }; };
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

async function page(path, { indexable = true, expectJsonLd = [], h1Min = 3 } = {}) {
  out.push(`\n${path}`);
  const { status, text: html, r } = await get(path);
  if (status !== 200) { ko(`statut ${status}`); return; }
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1]?.replace(/&#39;|&amp;/g, (m) => (m === '&amp;' ? '&' : "'")) || '';
  (!indexable || (title.length >= 25 && title.length <= 68) ? ok : wn)(`title (${title.length} car.) : ${title}`);
  if ((html.match(/<title>/g) || []).length !== 1) ko('plusieurs <title>');
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] || '';
  (!indexable || (desc.length >= 70 && desc.length <= 160) ? ok : wn)(`description (${desc.length} car.)`);
  if ((html.match(/<meta name="description"/g) || []).length !== 1) ko('description absente ou en double');
  const canon = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
  if (!canon) ko('canonical absent'); else if (!canon.startsWith('https://')) ko('canonical non absolu'); else ok(`canonical ${canon}`);
  if ((html.match(/rel="canonical"/g) || []).length > 1) ko('canonical en double');
  const robots = /<meta name="robots" content="([^"]*)"/.exec(html)?.[1] || '';
  if (indexable ? /noindex/.test(robots) : !/noindex/.test(robots)) ko(`robots inattendu : ${robots}`); else ok(`robots : ${robots}`);
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => strip(m[1]));
  if (h1s.length !== 1) ko(`${h1s.length} balises h1`); else if (h1s[0].length < 3) ko('h1 vide'); else ok(`h1 : « ${h1s[0].slice(0, 70)} »`);
  for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'og:locale']) if (!new RegExp(`property="${k}"`).test(html)) ko(`${k} manquant`);
  if (!/name="twitter:card"/.test(html)) ko('twitter:card manquant');
  if (!/<html lang="fr-CH"/.test(html)) ko('lang absent');
  if (!/<meta name="viewport"/.test(html)) ko('viewport absent');
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const types = [];
  for (const m of ld) { try { const j = JSON.parse(m[1]); types.push(j['@type']); } catch { ko('JSON-LD invalide'); } }
  for (const t of expectJsonLd) (types.includes(t) ? ok : ko)(`JSON-LD ${t}`);
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  const noAlt = imgs.filter((i) => !/\balt=/.test(i)); if (noAlt.length) ko(`${noAlt.length} image(s) sans attribut alt`); else ok(`${imgs.length} image(s) avec alt`);
  const noSize = imgs.filter((i) => !/\bwidth=/.test(i) && !/aria-hidden/.test(i)); if (noSize.length) wn(`${noSize.length} image(s) sans width/height (risque de décalage de mise en page)`);
  const text = strip(html); (text.length > 300 ? ok : wn)(`contenu textuel dans le HTML initial : ${text.length} caractères`);
  ok(`poids HTML : ${(html.length / 1024).toFixed(0)} Ko`);
  const hs = [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]); let prev = 0; for (const h of hs) { if (prev && h > prev + 1) { wn(`saut de niveau de titre h${prev} → h${h}`); break; } prev = h; }
  return html;
}

const site = await page('/', { expectJsonLd: ['OnlineStore', 'WebSite'] });
await page('/boutique', { expectJsonLd: ['CollectionPage', 'BreadcrumbList'] });
for (const c of ['essentielles', 'eclatantes', 'precieuses', 'nomades']) await page(`/boutique/${c}`, { expectJsonLd: ['CollectionPage', 'BreadcrumbList'] });
const sm = await get('/sitemap.xml'); const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
await page(locs.find((l) => l.startsWith('/produit/')), { expectJsonLd: ['Product', 'BreadcrumbList'] });
await page('/occasions', { expectJsonLd: ['BreadcrumbList'] }); await page('/livraison', { expectJsonLd: ['FAQPage'] });
await page('/histoire', { expectJsonLd: ['AboutPage'] }); await page('/contact', { expectJsonLd: ['ContactPage'] }); await page('/infos');
await page('/commande', { indexable: false }); await page('/merci', { indexable: false });
await page('/boutique?q=zircon&tri=prix-asc', { indexable: false });

out.push('\nsitemap.xml, robots.txt, redirections, 404');
(sm.status === 200 ? ok : ko)(`sitemap.xml : ${locs.length} URL`);
const bad = []; for (const l of locs) { const r = await get(l); if (r.status !== 200) bad.push(`${l} → ${r.status}`); else { const c = /<link rel="canonical" href="https:\/\/[^/]+([^"]*)"/.exec(r.text)?.[1]; if (c !== l) bad.push(`${l} canonical=${c}`); if (/noindex/.test(r.text)) bad.push(`${l} noindex dans le sitemap`); } }
(bad.length ? ko : ok)(bad.length ? `URL du sitemap en erreur : ${bad.slice(0, 5).join(' ; ')}` : 'toutes les URL du sitemap répondent 200, sont canoniques et indexables');
const rb = await get('/robots.txt'); (/Sitemap: https:\/\//.test(rb.text) && /Disallow: \/admin/.test(rb.text) ? ok : ko)('robots.txt (Sitemap + Disallow /admin)');
for (const [p, label] of [['/llms.txt', 'llms.txt'], ['/site.webmanifest', 'manifest'], ['/favicon.ico', 'favicon.ico'], ['/assets/img/og/default.jpg', 'image Open Graph par défaut'], ['/assets/img/logo/logo-square.png', 'logo carré']]) { const r = await get(p); (r.status === 200 ? ok : ko)(`${label} → ${r.status}`); }
for (const [from, to] of [['/index.html', '/'], ['/boutique.html', '/boutique'], ['/boutique/', '/boutique'], ['/produit.html?p=nala', '/produit/nala']]) { const r = await get(from); (r.status === 301 && r.r.headers.get('location') === to ? ok : ko)(`${from} → 301 ${to} (obtenu ${r.status} ${r.r.headers.get('location') || ''})`); }
for (const p of ['/produit/inconnu', '/boutique/inconnue', '/page-qui-n-existe-pas']) { const r = await get(p); (r.status === 404 ? ok : ko)(`${p} → 404 (obtenu ${r.status})`); }
const adm = await get('/api/catalogue'); (/noindex/.test(adm.r.headers.get('x-robots-tag') || '') ? ok : ko)('API : X-Robots-Tag noindex');
const hdr = (await get('/')).r.headers; (hdr.get('content-encoding') || /br|gzip/.test(hdr.get('content-encoding') || '') ? ok : wn)(`compression : ${hdr.get('content-encoding') || 'aucune (non demandée par fetch)'}`);

// liens internes du site (échantillon : accueil)
const links = [...new Set([...(site || '').matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]))].filter((l) => !/\.(css|js|png|jpg|webp|svg|woff2|ico)$/.test(l));
const dead = []; for (const l of links) { const r = await get(l); if (![200, 301].includes(r.status)) dead.push(`${l} → ${r.status}`); }
(dead.length ? ko : ok)(dead.length ? `liens morts sur l’accueil : ${dead.join(', ')}` : `${links.length} liens internes de l’accueil valides`);

console.log(out.join('\n')); console.log(`\n${fails ? '✗' : '✓'} ${fails} erreur(s), ${warns} avertissement(s)`); process.exit(fails ? 1 : 0);
