// QR : le PNG et le SVG produits (pass et QR public) doivent être lisibles par un décodeur INDÉPENDANT (jsQR), marge silencieuse incluse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { qrPng, qrSvg, qrMatrix } from '../server/event/qr.mjs';
// jsQR (build UMD) chargé comme module CommonJS : le projet est en « type: module », on l'évalue donc explicitement
const mod = { exports: {} }; new Function('module', 'exports', readFileSync(new URL('../public/assets/vendor/jsqr/jsQR.js', import.meta.url), 'utf8'))(mod, mod.exports);
const jsQR = mod.exports;

function decodePng(buf) {                         // décodeur minimal : notre PNG est en niveaux de gris 8 bits, filtre 0
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20); assert.equal(buf[24], 8); assert.equal(buf[25], 0);
  let p = 8; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p); const type = buf.toString('ascii', p + 4, p + 8); if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat)); const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) { assert.equal(raw[y * (w + 1)], 0); for (let x = 0; x < w; x++) { const v = raw[y * (w + 1) + 1 + x]; const o = (y * w + x) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255; } }
  return { w, h, rgba };
}
const PAYLOADS = ['https://exemple.test/event', `https://www.magalai.ch/event/pass#${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v'}`, 'https://exemple.test/event?source=qr-public&salle=faguillon'];

test('PNG : décodable par jsQR, ≥ 2000 px, marge silencieuse de 4 modules', () => {
  for (const text of PAYLOADS) {
    const img = decodePng(qrPng(text, { minSize: 2000 })); assert.ok(img.w >= 2000 && img.w === img.h);
    const r = jsQR(img.rgba, img.w, img.h); assert.ok(r, `non décodé : ${text}`); assert.equal(r.data, text);
    const n = qrMatrix(text).length; const scale = img.w / (n + 8); assert.ok(Number.isInteger(scale));   // modules entiers en pixels
    for (let x = 0; x < img.w; x++) { assert.equal(img.rgba[(Math.floor(scale * 2) * img.w + x) * 4], 255); }   // la marge est blanche
  }
});
test('SVG : structure valide, même matrice que le PNG, décodable après rasterisation', () => {
  for (const text of PAYLOADS) {
    const svg = qrSvg(text); const n = qrMatrix(text).length; assert.match(svg, new RegExp(`viewBox="0 0 ${n + 8} ${n + 8}"`)); assert.match(svg, /shape-rendering="crispEdges"/);
    // rasterisation à la main du SVG : chaque « M x y h w v1 h-w z » est un segment sombre
    const S = 10, N = n + 8, W = N * S; const gray = new Uint8ClampedArray(W * W * 4).fill(255);
    for (const m of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) { const [x, y, len] = [+m[1], +m[2], +m[3]]; for (let yy = y * S; yy < (y + 1) * S; yy++) for (let xx = x * S; xx < (x + len) * S; xx++) { const o = (yy * W + xx) * 4; gray[o] = gray[o + 1] = gray[o + 2] = 0; } }
    const r = jsQR(gray, W, W); assert.ok(r); assert.equal(r.data, text);
  }
});
test('niveau de correction Q : tolère une dégradation du code (impression, écran rayé)', () => {
  const text = PAYLOADS[1]; const img = decodePng(qrPng(text, { minSize: 800 }));
  const n = qrMatrix(text).length; const scale = img.w / (n + 8);
  // on efface 4 modules au centre (hors motifs de repérage) : la correction d'erreur doit rattraper
  const c = Math.floor((n + 8) / 2); for (let y = (c - 1) * scale; y < (c + 1) * scale; y++) for (let x = (c - 1) * scale; x < (c + 1) * scale; x++) { const o = (y * img.w + x) * 4; const inv = img.rgba[o] === 0 ? 255 : 0; img.rgba[o] = img.rgba[o + 1] = img.rgba[o + 2] = inv; }
  assert.equal(jsQR(img.rgba, img.w, img.h)?.data, text);
});
