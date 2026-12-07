// Facture PDF de la vente privée (07/12/2026) — écrite à la main, sans dépendance : une page A4, polices standard PDF
// (Helvetica, encodage WinAnsi : tous les accents français), logo MAGALAÏ vectoriel repris du fichier officiel (assets/img/logo).
// AUCUNE mention de TVA : l'entreprise n'est pas assujettie. Seules les informations légales déjà présentes dans le projet sont imprimées.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ------------------------------------------------------------------ texte WinAnsi
const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, ' ': 0x20, ' ': 0x20 };
function winAnsi(s) {
  const out = [];
  for (const ch of String(s ?? '')) {
    const c = ch.codePointAt(0);
    if (WIN[ch] != null) out.push(WIN[ch]);
    else if (c >= 0x20 && c <= 0x7e) out.push(c);
    else if (c >= 0xa0 && c <= 0xff) out.push(c);
    else out.push(0x3f);   // caractère absent de la police standard → « ? » (jamais de caractère cassé)
  }
  return out;
}
const pdfStr = (s) => '(' + Buffer.from(winAnsi(s)).toString('latin1').replace(/[\\()]/g, (m) => '\\' + m) + ')';

// Largeurs Helvetica / Helvetica-Bold (unités 1/1000) — alignements à droite et centrage ; lettres accentuées = lettre de base
const W_REG = { ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  '«': 556, '»': 556, '’': 222, '–': 556, '—': 1000, '·': 278, '°': 400, '×': 584, '…': 1000, '_': 556 };
const W_BOLD = { ...W_REG, '!': 333, '"': 474, "'": 238, ':': 333, ';': 333, '?': 611, '@': 975, A: 722, B: 722, J: 556, K: 722, L: 611,
  b: 611, d: 611, f: 333, g: 611, h: 611, i: 278, j: 278, k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, t: 333, u: 611, v: 556, w: 778, x: 556, y: 556, '’': 278 };
const base = (ch) => ch.normalize('NFD').replace(/[̀-ͯ]/g, '') || ch;
export function textWidth(s, size, bold = false) {
  const W = bold ? W_BOLD : W_REG; let w = 0;
  for (const ch of String(s ?? '')) w += W[ch] ?? W[base(ch)] ?? (/\d/.test(ch) ? 556 : 556);
  return (w * size) / 1000;
}

// ------------------------------------------------------------------ logo : chemin SVG (M, L, H, V, Q, Z) → opérateurs PDF
let LOGO = null;
function logoPath() {
  if (LOGO) return LOGO;
  const svg = readFileSync(path.join(ROOT, 'public/assets/img/logo/magalai-bordeaux.svg'), 'utf8');
  const [, vw, vh] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) || [0, 4091, 935];
  const ds = [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
  LOGO = { vw: Number(vw), vh: Number(vh), ds };
  return LOGO;
}
/** Dessine le logo à (x, yTop) en largeur `width` ; l'axe vertical du SVG est inversé pour le PDF */
function logoOps(x, yTop, width, color = [0.431, 0.078, 0.137]) {
  const { vw, vh, ds } = logoPath(); const k = width / vw; const X = (v) => (x + v * k).toFixed(2); const Y = (v) => (yTop - v * k).toFixed(2);
  const ops = [`${color.join(' ')} rg`];
  for (const d of ds) {
    const tok = d.match(/[MLHVQZmlhvqz]|-?\d*\.?\d+(?:e-?\d+)?/g) || []; let i = 0; let cx = 0; let cy = 0; let sx = 0; let sy = 0; let cmd = '';
    const num = () => Number(tok[i++]);
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
      switch (cmd) {
        case 'M': cx = num(); cy = num(); sx = cx; sy = cy; ops.push(`${X(cx)} ${Y(cy)} m`); cmd = 'L'; break;
        case 'L': cx = num(); cy = num(); ops.push(`${X(cx)} ${Y(cy)} l`); break;
        case 'H': cx = num(); ops.push(`${X(cx)} ${Y(cy)} l`); break;
        case 'V': cy = num(); ops.push(`${X(cx)} ${Y(cy)} l`); break;
        case 'Q': {   // quadratique → cubique
          const qx = num(); const qy = num(); const ex = num(); const ey = num();
          const c1x = cx + (2 / 3) * (qx - cx); const c1y = cy + (2 / 3) * (qy - cy); const c2x = ex + (2 / 3) * (qx - ex); const c2y = ey + (2 / 3) * (qy - ey);
          ops.push(`${X(c1x)} ${Y(c1y)} ${X(c2x)} ${Y(c2y)} ${X(ex)} ${Y(ey)} c`); cx = ex; cy = ey; break;
        }
        case 'Z': case 'z': ops.push('h'); cx = sx; cy = sy; cmd = ''; break;
        default: i++;   // commande inattendue : ignorée (le fichier officiel n'en contient pas)
      }
    }
  }
  ops.push('f');   // remplissage, règle non nulle (comme le SVG)
  return { ops: ops.join('\n'), height: vh * k };
}

// ------------------------------------------------------------------ mise en page
const A4 = [595.28, 841.89];
const BORDEAUX = '0.431 0.078 0.137'; const OR = '0.545 0.416 0.110'; const GRIS = '0.42 0.37 0.38'; const ENCRE = '0.17 0.08 0.10'; const LIGNE = '0.918 0.875 0.796';

/** @param {object} f — { vendeur:{nom,adresse,email,tel,site,ide}, number, orderRef, date, client:{nom,email,tel}, lignes:[{designation,sku,qty,unitCents,totalCents}], totalCents, methode, paiement:{confirmeLe, reference}, piedDePage } */
export function invoicePdf(f) {
  const chf = (c) => `CHF ${(Number(c) / 100).toFixed(2)}`;
  const ops = [];
  const text = (x, y, s, { size = 10, bold = false, color = ENCRE, align = 'left' } = {}) => {
    const w = textWidth(s, size, bold); const xx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg ${xx.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(s)} Tj ET`);
  };
  const rect = (x, y, w, h, color) => ops.push(`${color} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const hline = (x1, x2, y, color = LIGNE, wdt = 0.8) => ops.push(`${color} RG ${wdt} w ${x1.toFixed(2)} ${y.toFixed(2)} m ${x2.toFixed(2)} ${y.toFixed(2)} l S`);
  const M = 50; const R = A4[0] - M; let y = A4[1] - 56;

  // en-tête : logo + coordonnées de la maison
  const lg = logoOps(M, y + 8, 190); ops.push(lg.ops);
  text(M, y - lg.height - 6, 'EVERY EARRING TELLS HER STORY', { size: 7.5, color: OR });
  const v = f.vendeur; let yy = y;
  for (const [s, b] of [[v.nom, true], [v.adresse], [v.email], [v.tel], [v.site], ...(v.ide ? [[`IDE ${v.ide}`]] : [])]) { if (!s) continue; text(R, yy, s, { size: 9, bold: !!b, color: b ? BORDEAUX : ENCRE, align: 'right' }); yy -= 12.5; }
  y = Math.min(y - lg.height - 30, yy - 14);
  hline(M, R, y, OR, 1.2); y -= 34;

  // titre + numéros
  text(M, y, 'FACTURE', { size: 22, bold: true, color: BORDEAUX });
  text(R, y + 8, `Facture n° ${f.number}`, { size: 10.5, bold: true, align: 'right' });
  text(R, y - 6, `Commande n° ${f.orderRef}`, { size: 9.5, align: 'right' });
  text(R, y - 20, `Date : ${f.date}`, { size: 9.5, align: 'right' });
  y -= 50;

  // client
  text(M, y, 'FACTURÉ À', { size: 8, bold: true, color: OR }); y -= 15;
  text(M, y, f.client.nom, { size: 11, bold: true }); y -= 13.5;
  if (f.client.email) { text(M, y, f.client.email, { size: 9.5 }); y -= 13; }
  if (f.client.tel) { text(M, y, f.client.tel, { size: 9.5 }); y -= 13; }
  y -= 18;

  // lignes
  const cQ = R - 200; const cU = R - 95; const cT = R;
  rect(M, y - 6, R - M, 22, '0.969 0.945 0.902');
  text(M + 8, y + 1, 'DÉSIGNATION', { size: 8, bold: true, color: BORDEAUX });
  text(cQ, y + 1, 'QTÉ', { size: 8, bold: true, color: BORDEAUX, align: 'center' });
  text(cU, y + 1, 'PRIX UNITAIRE', { size: 8, bold: true, color: BORDEAUX, align: 'right' });
  text(cT - 8, y + 1, 'TOTAL', { size: 8, bold: true, color: BORDEAUX, align: 'right' });
  y -= 26;
  for (const l of f.lignes) {
    text(M + 8, y, `Boucles d’oreilles ${l.designation}`, { size: 10, bold: true });
    text(M + 8, y - 12, `Réf. ${l.sku}`, { size: 8, color: GRIS });
    text(cQ, y, String(l.qty), { size: 10, align: 'center' });
    text(cU, y, chf(l.unitCents), { size: 10, align: 'right' });
    text(cT - 8, y, chf(l.totalCents), { size: 10, align: 'right' });
    y -= 22; hline(M, R, y + 4); y -= 10;
    if (y < 190) break;   // une page suffit pour une soirée (20 lignes au plus par commande)
  }
  y -= 6;
  rect(R - 220, y - 10, 220, 30, '0.431 0.078 0.137');
  text(R - 208, y + 1, 'TOTAL', { size: 10, bold: true, color: '1 1 1' });
  text(R - 12, y + 1, chf(f.totalCents), { size: 13, bold: true, color: '1 1 1', align: 'right' });
  y -= 46;

  // paiement
  text(M, y, 'PAIEMENT', { size: 8, bold: true, color: OR }); y -= 15;
  text(M, y, `Moyen de paiement : ${f.methode}`, { size: 10 }); y -= 13.5;
  text(M, y, `Paiement confirmé le ${f.paiement.confirmeLe}${f.paiement.reference ? ` · référence ${f.paiement.reference}` : ''}`, { size: 10 }); y -= 13.5;
  text(M, y, `Montant réglé : ${chf(f.totalCents)} — facture acquittée`, { size: 10, bold: true, color: '0.149 0.314 0.227' });

  // pied de page
  hline(M, R, 92, LIGNE);
  for (const [k, s] of (f.piedDePage || []).entries()) text(A4[0] / 2, 76 - k * 12, s, { size: 8.5, color: GRIS, align: 'center' });

  return buildPdf(ops.join('\n'), { title: `Facture ${f.number} — ${v.nom}` });
}

/** Assemble les objets PDF (catalogue, page, polices, contenu) avec une table des références exacte */
function buildPdf(content, { title = 'Facture' } = {}) {
  const stream = Buffer.from(content, 'latin1');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    null,   // contenu (flux)
    `<< /Title ${pdfStr(title)} /Producer (MAGALAI) /Creator (MAGALAI vente privee) >>`,
  ];
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')]; const offsets = []; let pos = parts[0].length;
  objs.forEach((o, i) => {
    const body = o === null
      ? Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<< /Length ${stream.length} >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream\nendobj\n', 'latin1')])
      : Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1');
    offsets.push(pos); parts.push(body); pos += body.length;
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${pos}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}
