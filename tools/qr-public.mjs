#!/usr/bin/env node
// QR code PUBLIC de la vente privée (celui qui ouvre la boutique événementielle) — SVG + PNG haute résolution, marge silencieuse de 4 modules.
//   node tools/qr-public.mjs https://adresse-définitive/event [dossier-de-sortie]
// L'adresse définitive n'est pas encore connue : ne rien imprimer avant de l'avoir testée sur iPhone ET Android (appareil photo + application).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { qrSvg, qrPng } from '../server/event/qr.mjs';

const [url, out = 'qr-public'] = process.argv.slice(2);
if (!url || !/^https:\/\/[^\s]+$/.test(url)) { console.error('Usage : node tools/qr-public.mjs https://adresse-définitive/event [dossier]\nL’adresse doit être une URL HTTPS complète (elle n’est pas inventée par ce projet).'); process.exit(1); }
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'magalai-qr-public.svg'), qrSvg(url));
writeFileSync(path.join(out, 'magalai-qr-public.png'), qrPng(url, { minSize: 2400 }));
console.log(`QR public généré dans ${out}/ (SVG + PNG 2400 px+)\n  contenu : ${url}\nAvant impression : scanner avec iPhone (appareil photo) et Android (appareil photo / Google Lens), imprimer en noir sur blanc, ≥ 3 cm de côté, marge blanche conservée.`);
