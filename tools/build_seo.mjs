// Écrit sitemap.xml, robots.txt, llms.txt et site.webmanifest dans public/ (pour un hébergement statique ou un contrôle à la main).
// Le serveur Node les génère déjà à la volée ; ce script sert si le site est publié sans serveur.   Usage : node tools/build_seo.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicCatalogue } from '../server/catalogue.mjs';
import * as seo from '../server/seo.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = publicCatalogue(JSON.parse(readFileSync(path.join(root, 'data', 'catalogue.json'), 'utf8')));
for (const [f, c] of [['sitemap.xml', seo.sitemapXml(cat)], ['robots.txt', seo.robotsTxt()], ['llms.txt', seo.llmsTxt(cat)], ['site.webmanifest', seo.manifestJson()]]) writeFileSync(path.join(root, 'public', f), c);
console.log('sitemap.xml, robots.txt, llms.txt, site.webmanifest écrits dans public/');
