// Maquette 4 « Suspendues » — outils partagés (données du catalogue, libellés, préférences de mouvement)
import * as S from '../store.js';

export const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const ROMAINS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export const OCC = [['quotidien', 'Au quotidien'], ['bureau', 'Au bureau'], ['soiree', 'Soirée'], ['evenement', 'Événement'], ['cadeau', 'Cadeau']];
export const TYPES = [['puces', 'Puces'], ['creoles', 'Créoles'], ['pendantes', 'Pendantes'], ['grimpantes', 'Grimpantes'], ['statement', 'Statement']];
export const COULS = [['or', 'Doré', ['or']], ['argent', 'Argent', ['argent']], ['perle', 'Perle', ['perle']], ['cuivre', 'Cuivré', ['cuivre']], ['couleur', 'En couleur', ['bleu', 'rouge', 'rose', 'vert', 'jaune', 'lilas', 'multicolore']]];
export const BUDGETS = [[40, 'jusqu’à 40'], [70, 'jusqu’à 70'], [100, 'jusqu’à 100']];

/** Pièces présentables : avec au moins une photo */
export const pieces = () => S.produits().filter((p) => p.images?.length);
export const enStock = (p) => p.stock > 0;
export const couleurOk = (p, id) => { const d = COULS.find((c) => c[0] === id); return !!d && (p.couleurs || []).some((c) => d[2].includes(c)); };
export const nomCol = (id) => S.collection(id)?.nom || '';
export const labelOcc = (id) => OCC.find((o) => o[0] === id)?.[1] || id;

/** Images : la photo d'ensemble (carte) et la vue d'une seule boucle (suspendue) */
export const vueUne = (p) => (p.images || []).find((i) => i.id === 'vue-1');

/** Heure de Zurich en secondes depuis minuit (l'heure limite Express est celle de la boutique) */
export function secondesZurich() {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Zurich' }).formatToParts(new Date());
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  return g('hour') * 3600 + g('minute') * 60 + g('second');
}
export function heureLimiteExpress() {
  const ex = S.livraisons().find((l) => l.id === 'express');
  const m = /(\d{1,2})\s*h/i.exec(ex?.note || ''); return m ? Number(m[1]) : 14;
}
