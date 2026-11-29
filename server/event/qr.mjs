// QR codes : généré avec la bibliothèque « qrcode-generator » (MIT, éprouvée), rendu SVG et PNG sans dépendance.
// Marge silencieuse de 4 modules (norme), noir sur blanc pour une lecture fiable sur iOS et Android.
import { deflateSync } from 'node:zlib';
import qrcode from '../../public/assets/vendor/qrcode/qrcode.mjs';

export function qrMatrix(text, ecl = 'Q') {
  const q = qrcode(0, ecl); q.addData(String(text)); q.make();
  const n = q.getModuleCount(); const rows = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); rows.push(row); }
  return rows;
}
export function qrSvg(text, { ecl = 'Q', quiet = 4, dark = '#000000', light = '#FFFFFF' } = {}) {
  const m = qrMatrix(text, ecl); const n = m.length; const N = n + quiet * 2; let d = '';
  for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (!m[r][c]) { c++; continue; } let e = c; while (e < n && m[r][e]) e++; d += `M${c + quiet} ${r + quiet}h${e - c}v1h-${e - c}z`; c = e; } }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${N}" height="${N}" fill="${light}"/><path fill="${dark}" d="${d}"/></svg>`;
}

// --- PNG minimal (niveaux de gris 8 bits)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
/** PNG haute résolution : `minSize` pixels de côté au minimum (chaque module = nombre entier de pixels) */
export function qrPng(text, { ecl = 'Q', quiet = 4, minSize = 2000 } = {}) {
  const m = qrMatrix(text, ecl); const n = m.length; const N = n + quiet * 2; const scale = Math.max(1, Math.ceil(minSize / N)); const size = N * scale;
  const raw = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) {
    const row = y * (size + 1); raw[row] = 0; const my = Math.floor(y / scale) - quiet;
    if (my < 0 || my >= n) continue;
    for (let x = 0; x < size; x++) { const mx = Math.floor(x / scale) - quiet; if (mx >= 0 && mx < n && m[my][mx]) raw[row + 1 + x] = 0; }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
