// Génère les images de partage (Open Graph 1200×630), le logo carré et les icônes à partir du catalogue.
//   - public/assets/img/og/default.jpg, collection-<id>.jpg, <slug>.jpg
//   - public/assets/img/logo/logo-square.png, icon-192.png, icon-512.png, apple-touch-icon.png, favicon-48.png
// Nécessite Google Chrome et le paquet « puppeteer-core » (outil de fabrication uniquement — pas utilisé par le site).
//   Usage : node tools/build_og.mjs            (tout)   |   node tools/build_og.mjs produits   |   node tools/build_og.mjs icones
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { layoutName } from '../server/brown-sugar.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const cat = JSON.parse(readFileSync(path.join(root, 'data', 'catalogue.json'), 'utf8'));
const only = process.argv[2] || 'tout';
const F = (p) => pathToFileURL(path.join(pub, p)).href;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(path.join(pub, 'assets/img/og'), { recursive: true });
const tmp = path.join(root, 'tools', '.tmp'); mkdirSync(tmp, { recursive: true });

const svg = (text, fill, h, opts = {}) => { const r = layoutName(text, opts); if (opts.maxW && (h * r.w) / r.h > opts.maxW) h = (opts.maxW * r.h) / r.w;   /* 23/12 : un long prénom ou nom d'univers se réduit au lieu de passer sous la photo */
  return `<svg viewBox="0 0 ${r.w} ${r.h}" style="height:${h}px;width:auto;display:block;overflow:visible"><path fill="${fill}" d="${r.d}"/></svg>`; };
const FONTS = `
@font-face{font-family:'Cormorant Garamond';src:url('${F('assets/fonts/cormorant-garamond-latin-wght-normal.woff2')}');font-weight:300 700}
@font-face{font-family:'Cormorant Garamond';src:url('${F('assets/fonts/cormorant-garamond-latin-wght-italic.woff2')}');font-weight:300 700;font-style:italic}
@font-face{font-family:'Josefin Slab';src:url('${F('assets/fonts/josefin-slab-latin-wght-normal.woff2')}');font-weight:100 700}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;position:relative;font-family:'Josefin Slab',serif}`;
const VELVET = `background:linear-gradient(180deg,rgba(61,10,19,.25),rgba(61,10,19,.55)),url('${F('assets/img/textures/velours-large.jpg')}') center/cover,#6E1423`;

const tplDefault = () => `<style>${FONTS} body{${VELVET}} .l{position:absolute;left:70px;top:178px;width:560px}
.t{margin-top:26px;font:italic 400 44px 'Cormorant Garamond';color:#F1D682}.s{margin-top:18px;font:600 20px 'Josefin Slab';letter-spacing:.26em;text-transform:uppercase;color:rgba(255,255,255,.88)}
.p{position:absolute;right:60px;bottom:-30px;height:640px;filter:drop-shadow(0 30px 40px rgba(0,0,0,.5))}</style>
<div class="l">${svg('MAGALAÏ', '#F1D682', 128)}<div class="t">Every earring tells her story</div><div class="s">Boucles d’oreilles fantaisies et précieuses</div></div><img class="p" src="${F('assets/img/packaging/groupe.webp')}">`;

// Accueil : la photo d'ouverture du site (Christel, « le soleil doré ») recadrée en 1200×630, avec l'étiquette du slider.
const tplAccueil = () => `<style>${FONTS} body{background:#2b1519} .ph{position:absolute;left:0;top:0;width:1200px;height:630px;object-fit:cover;object-position:50% 63%}
.lab{position:absolute;left:44px;bottom:44px;padding:20px 30px 22px;background:rgba(246,241,232,.95);border-left:3px solid #B8923A}.lab b{display:block;font:italic 400 52px/1.05 'Cormorant Garamond';color:#6E1423}
.lab em{display:block;margin-top:8px;font:700 17px 'Josefin Slab';letter-spacing:.22em;text-transform:uppercase;color:#8A6A1C}
.lg{position:absolute;left:44px;top:40px;padding:14px 26px 12px;background:rgba(110,20,35,.94);border-bottom:2px solid #B8923A}</style>
<img class="ph" src="${F('assets/img/ivoire/christel/porte-1.webp')}"><div class="lg">${svg('MAGALAÏ', '#F1D682', 44)}</div><div class="lab"><b>Christel</b><em>Le soleil doré</em></div>`;

const tplCollection = (c, p) => `<style>${FONTS} body{${VELVET}} .n{position:absolute;left:70px;top:200px}.k{margin-top:30px;max-width:580px;font:600 22px 'Josefin Slab';letter-spacing:.2em;text-transform:uppercase;color:#fff}
.m{position:absolute;left:70px;bottom:60px;opacity:.95}.a{position:absolute;right:90px;bottom:0;width:380px;height:560px;background:#F6EFE2;border-radius:190px 190px 0 0}.a::after{content:'';position:absolute;inset:-12px -12px 0;border:2px solid #F1D682;border-bottom:0;border-radius:200px 200px 0 0}
.a img{position:absolute;left:8%;top:18%;width:84%;height:66%;object-fit:contain;filter:drop-shadow(0 24px 22px rgba(61,10,19,.3))}</style>
<div class="n">${svg(c.nom, '#F1D682', 66, { maxW: 540 })}<div class="k">${c.accroche}</div></div><div class="m">${svg('MAGALAÏ', '#F1D682', 46)}</div><div class="a"><img src="${F(p.images[0].src)}"></div>`;

const tplProduct = (p, col) => `<style>${FONTS} body{background:radial-gradient(120% 100% at 68% 45%,#fff 0%,#fff 45%,#F6EFE2 100%)} .f{position:absolute;inset:22px;border:2px solid #B8923A;opacity:.55}
.k{position:absolute;left:80px;top:96px;font:600 21px 'Josefin Slab';letter-spacing:.26em;text-transform:uppercase;color:#8A6A1C}.n{position:absolute;left:80px;top:150px}
.pr{position:absolute;left:84px;top:380px;font:600 46px 'Josefin Slab';letter-spacing:.08em;color:#2B1519}.d{position:absolute;left:84px;top:450px;width:430px;font:italic 400 30px/1.25 'Cormorant Garamond';color:#6E1423}
.m{position:absolute;left:84px;bottom:50px}.i{position:absolute;right:70px;top:50px;width:560px;height:530px;object-fit:contain;filter:drop-shadow(0 30px 28px rgba(61,10,19,.28))}</style>
<div class="f"></div><div class="k">${col.nom}</div><div class="n">${svg(p.nom, '#6E1423', 128, { maxW: 440 })}</div><div class="pr">CHF ${Number.isInteger(p.prix) ? p.prix + '.–' : Number(p.prix).toFixed(2)}</div><div class="d">« ${p.personnalite} »</div><div class="m">${svg('MAGALAÏ', '#6E1423', 34)}</div><img class="i" src="${F(p.images[0].src)}">`;

const M = layoutName('M', { pad: 0 });
const tplIcon = (size, { full = true } = {}) => `<style>*{margin:0;box-sizing:border-box}body{width:${size}px;height:${size}px;background:#6E1423;display:grid;place-items:center;${full ? '' : 'border-radius:22%'}}svg{height:${Math.round(size * 0.5)}px;width:auto}</style>${svg('M', '#F1D682', Math.round(size * 0.5), { pad: 0 })}`;
const tplLogoSquare = () => `<style>*{margin:0}body{width:600px;height:600px;background:#6E1423;display:grid;place-items:center}</style><div style="width:430px">${svg('MAGALAÏ', '#F1D682', 100)}</div>`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage();
async function shot(html, out, w, h, type = 'jpeg') {
  const f = path.join(tmp, 'og.html'); writeFileSync(f, `<!doctype html><meta charset="utf-8">${html}`);
  await page.setViewport({ width: w, height: h });
  await page.goto(pathToFileURL(f).href, { waitUntil: 'load' });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); });
  await page.screenshot({ path: out, type, ...(type === 'jpeg' ? { quality: 84 } : {}), clip: { x: 0, y: 0, width: w, height: h } });
}
let n = 0;
if (only === 'tout') {   // repart d'un dossier propre (supprime les images de pièces qui n'existent plus)
  for (const f of readdirSync(path.join(pub, 'assets/img/og'))) if (f.endsWith('.jpg')) unlinkSync(path.join(pub, 'assets/img/og', f));
}
if (only === 'tout' || only === 'icones') {
  const L = path.join(pub, 'assets/img/logo');
  await shot(tplLogoSquare(), path.join(L, 'logo-square.png'), 600, 600, 'png');
  for (const [s, name] of [[192, 'icon-192'], [512, 'icon-512'], [180, 'apple-touch-icon'], [48, 'favicon-48']]) await shot(tplIcon(s), path.join(L, `${name}.png`), s, s, 'png');
  n += 5;
}
if (only === 'tout' || only === 'partage') {
  await shot(tplDefault(), path.join(pub, 'assets/img/og/default.jpg'), 1200, 630); n++;
  await shot(tplAccueil(), path.join(pub, 'assets/img/og/accueil.jpg'), 1200, 630); n++;
  for (const c of cat.collections) { const p = cat.produits.find((x) => x.collection === c.id && x.vedette) || cat.produits.find((x) => x.collection === c.id); if (p) { await shot(tplCollection(c, p), path.join(pub, `assets/img/og/collection-${c.id}.jpg`), 1200, 630); n++; } }
}
if (only === 'tout' || only === 'produits') {
  for (const p of cat.produits) { const col = cat.collections.find((c) => c.id === p.collection); if (!p.images?.[0] || p.actif === false) continue; await shot(tplProduct(p, col), path.join(pub, `assets/img/og/${p.slug}.jpg`), 1200, 630); n++; }
}
await browser.close(); rmSync(tmp, { recursive: true, force: true });
console.log(`${n} images générées`);
