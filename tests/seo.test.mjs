import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as seo from '../server/seo.mjs';
import { publicCatalogue } from '../server/catalogue.mjs';
const raw = JSON.parse(readFileSync(new URL('../data/catalogue.json', import.meta.url), 'utf8'));
const cat = publicCatalogue(raw);

test('chaque produit : title ≤ 68, description ≤ 160, canonical absolu, JSON-LD Product complet', () => {
  for (const p of cat.produits) {
    const m = seo.metaFor({ page: 'produit', product: p }, { cat });
    assert.ok(m.title.length <= 68, `${p.slug} title ${m.title.length}`); assert.ok(m.description.length <= 160, `${p.slug} desc ${m.description.length}`);
    const ld = m.ld.find((x) => x['@type'] === 'Product' || x['@type'] === 'ProductGroup');
    const offres = ld['@type'] === 'ProductGroup' ? ld.hasVariant.map((v) => v.offers) : [ld.offers];   // 17/12 : couleur épuisée affichée → ProductGroup, une offre par couleur
    for (const o of offres) { assert.equal(o.priceCurrency, 'CHF'); assert.match(o.availability, /InStock|OutOfStock/); assert.ok(o.shippingDetails.length === 3); assert.ok(o.hasMerchantReturnPolicy.merchantReturnDays > 0); }
    assert.ok(seo.headTags(m).includes(`<link rel="canonical" href="https://www.magalai.ch/produit/${p.slug}">`));
  }
});
test('JSON-LD : tout est sérialisable et ne casse pas le HTML', () => { const h = seo.headTags(seo.metaFor({ page: 'produit', product: { ...cat.produits[0], description: '</script><b>' } }, { cat })); assert.ok(!/<\/script><b>/.test(h)); });
test('pages filtrées / recherche : noindex,follow ; pages de checkout : noindex,nofollow', () => {
  assert.match(seo.metaFor({ page: 'boutique' }, { cat, query: new URLSearchParams('q=zircon') }).robots, /^noindex/);
  assert.match(seo.metaFor({ page: 'boutique' }, { cat, query: new URLSearchParams('') }).robots, /^index/);
  assert.equal(seo.metaFor({ page: 'commande' }, { cat }).robots, 'noindex, nofollow');
});
test('sitemap : toutes les pièces et collections, images, pas de pages noindex', () => {
  const x = seo.sitemapXml(cat);
  for (const p of cat.produits) assert.ok(x.includes(`/produit/${p.slug}</loc>`));
  for (const c of cat.collections) assert.ok(x.includes(`/boutique/${c.id}</loc>`));
  assert.ok(x.includes('<image:loc>')); assert.ok(!x.includes('/commande') && !x.includes('/admin'));
});
test('robots.txt, llms.txt et manifest', () => { assert.match(seo.robotsTxt(), /Sitemap: https:\/\/www\.magalai\.ch\/sitemap\.xml/); assert.match(seo.llmsTxt(cat), /^# MAGALAÏ/); assert.equal(JSON.parse(seo.manifestJson()).theme_color, '#6E1423'); });
test('rendu serveur : h1 avec texte, prénom en SVG, liens internes', () => {
  const html = seo.ssrProduit(cat.produits[0], cat); const p0 = cat.produits[0]; assert.match(html, new RegExp(`<h1 class="nom-xl">.*<span class="sr-only">${p0.nom} — boucles d’oreilles`, 's')); assert.match(html, new RegExp(`href="/boutique/${p0.collection}"`));
  const g = seo.ssrGrille(cat, cat.collections[0]); assert.equal((g.match(/<article class="carte/g) || []).length, raw.produits.filter((p) => p.collection === 'essentielles' && p.actif).length);
});
