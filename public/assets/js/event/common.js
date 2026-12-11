// Briques communes de la vente privée : API, horloge serveur, sélection locale, en-tête, bandeau hors ligne, QR
import { LOGO } from '../brand.js';
import { icon } from '../icons.js';
import { nom, esc, $, $$ } from '../ui.js';
import qrcode from '../../vendor/qrcode/qrcode.mjs';
import { T, heure } from './textes.js';

export { esc, $, $$, icon, nom };
const BASE = '/event';

// ------------------------------------------------------------------ API
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'network', details = null } = {}) { super(message); this.status = status; this.code = code; this.details = details; }
}
export async function api(path, { method = 'GET', body = null, staff = false, signal } = {}) {
  let r;
  try {
    r = await fetch(`${BASE}/api/${path}`, {
      method, cache: 'no-store', credentials: 'same-origin', signal,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? (staff ? { 'X-MG-Staff': '1' } : { 'X-MG-Guest': '1' }) : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw new ApiError('Réseau indisponible', { code: 'network' }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (!staff && r.status === 401 && data.code === 'identification_required') location.assign(BASE);   // session terminée : retour à la porte d'entrée
    throw new ApiError(data.erreur || 'Erreur', { status: r.status, code: data.code || 'error', details: data.details || null });
  }
  return data;
}

// ------------------------------------------------------------------ catalogue : chargé en entier une fois, puis simple mise à jour des disponibilités
/** Évite de retélécharger ~150 Ko toutes les 15 s sur un Wi-Fi partagé : on interroge /availability (≈ 1 Ko) et on ne recharge le catalogue que si sa « révision » change (liste, prix, photos, état de l'événement). */
export const catalog = {
  data: { products: [], collections: [], event: null, rev: null },
  async refresh({ force = false } = {}) {
    if (force || !this.data.rev) { const d = await api('catalogue'); this.data = d; syncClock(d.event?.serverNow); return this.data; }
    const a = await api('availability'); syncClock(a.event?.serverNow);
    if (a.rev !== this.data.rev) { const d = await api('catalogue'); this.data = d; syncClock(d.event?.serverNow); return this.data; }
    this.data.event = a.event; for (const p of this.data.products) p.available = a.available[p.sku] ?? 0;
    return this.data;
  },
  /** Signature de ce qui est affiché : on ne redessine la page que si elle change (pas de scintillement toutes les 15 s) */
  signature() { return JSON.stringify([this.data.rev, this.data.event?.phase, this.data.products.map((p) => p.available)]); },
};

// ------------------------------------------------------------------ horloge serveur (le compte à rebours est informatif, l'échéance est celle du serveur)
let offset = 0;
export const syncClock = (serverNow) => { if (Number.isFinite(serverNow)) offset = serverNow - Date.now(); };
export const serverNow = () => Date.now() + offset;
export const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------------ identifiants
/** Aléa cryptographique (fonctionne aussi hors contexte sécurisé, ex. répétition en http sur le réseau local) */
export function randomKey(bytes = 18) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ------------------------------------------------------------------ stockage local (même appareil) : pass et brouillon du formulaire seulement
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée saturée */ } },
};
const bus = new EventTarget();
const emit = () => bus.dispatchEvent(new Event('sel'));
export const onChange = (fn) => { bus.addEventListener('sel', fn); };

// ------------------------------------------------------------------ invitée identifiée + sélection tenue par le SERVEUR (visible par l'équipe ; ne bloque aucun stock)
export const guest = { data: null };
const cart = { items: [], version: 0 };
let pending = 0; let chain = Promise.resolve();
const applyCart = (c) => { if (!c) return; cart.items = (c.items || []).filter((i) => i?.sku && i.qty > 0).map((i) => ({ sku: i.sku, couleur: i.couleur || '', qty: i.qty })); cart.version = c.version || 0; };
const memeLigne = (i, sku, couleur) => i.sku === sku && (i.couleur || '') === (couleur || '');
/** Charge l'invitée et sa sélection ; sans identification, retour à la porte d'entrée */
export async function loadGuest() {
  const r = await api('guest/me');
  if (!r.guest) { location.replace(BASE); return null; }
  guest.data = r.guest; applyCart(r.cart); syncClock(r.event?.serverNow); emit();
  return r;
}
/** Les modifications partent dans l'ordre (une à la fois) ; l'écran est mis à jour tout de suite, puis aligné sur la réponse du serveur */
function enqueue(fn, { onError } = {}) {
  pending++;
  const p = chain.then(fn).then((c) => { pending--; if (!pending) { applyCart(c); emit(); } return c; },
    async (e) => { pending--; onError?.(e); if (!pending) { try { applyCart((await api('guest/cart')).cart); } catch { /* hors ligne */ } emit(); } throw e; });
  chain = p.catch(() => {});
  return p;
}
/** Brouillon du formulaire (téléphone, préférence) : reste sur cet appareil */
const FORM_KEY = 'mg.event.form';
export const sel = {
  read() { const f = LS.get(FORM_KEY, {}); return { items: cart.items.map((i) => ({ ...i })), version: cart.version, firstName: guest.data?.firstName || '', lastName: guest.data?.lastName || '', email: guest.data?.email || '', phone: f.phone || guest.data?.phone || '', whatsapp: f.whatsapp || '', sameNumber: f.sameNumber === true, mailNotif: f.mailNotif ?? null, notifyPref: f.notifyPref || '', attempt: f.attempt || null }; },
  /** quantité d'une ligne (création + couleur) ; sans couleur : toutes les couleurs de la création (le stock est commun) */
  qty(sku, couleur) { return couleur === undefined ? cart.items.filter((i) => i.sku === sku).reduce((n, i) => n + i.qty, 0) : cart.items.find((i) => memeLigne(i, sku, couleur))?.qty || 0; },
  count() { return cart.items.reduce((n, i) => n + i.qty, 0); },
  pending() { return pending > 0; },
  settled() { return chain; },
  set(sku, qty, { onError, couleur = '' } = {}) {
    const k = cart.items.findIndex((i) => memeLigne(i, sku, couleur));
    if (qty > 0) { if (k >= 0) cart.items[k].qty = qty; else cart.items.push({ sku, couleur, qty }); } else if (k >= 0) cart.items.splice(k, 1);
    emit();
    return enqueue(async () => (await api(`guest/cart/items/${encodeURIComponent(sku)}`, { method: 'PUT', body: { qty: Math.max(0, qty), couleur } })).cart, { onError }).catch(() => null);
  },
  async replace(items) { const r = await enqueue(async () => (await api('guest/cart', { method: 'PUT', body: { items } })).cart); return r; },
  async reload() { if (pending) return; try { applyCart((await api('guest/cart')).cart); emit(); } catch { /* hors ligne */ } },
  clear() { cart.items = []; emit(); },
  patch(p) { LS.set(FORM_KEY, { ...LS.get(FORM_KEY, {}), ...p }); },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && guest.data) sel.reload(); });   // autre onglet ou autre appareil de la même session
// panier PARTAGÉ avec la vendeuse (07/12/2026) : ce qu'elle ajoute apparaît ici en quelques secondes
setInterval(() => { if (!document.hidden && guest.data) sel.reload(); }, 8000);

// ------------------------------------------------------------------ « Mon QR » : référence individuelle de la cliente, toujours accessible
export function ouvrirMonQr() {
  if (!guest.data?.ref || document.querySelector('.ev-qr-fenetre')) return;
  const box = document.createElement('div'); box.className = 'ev-qr-fenetre'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', T.monQr);
  box.innerHTML = `<div class="ev-qr-carte"><button type="button" class="ev-qr-x" aria-label="${T.fermer}">×</button><p class="ev-qr-t">${esc(guest.data.firstName)} ${esc(guest.data.lastName || '')}</p>
    <img src="${BASE}/api/guest/qr.svg" width="240" height="240" alt="${esc(T.monQr)} ${esc(guest.data.ref)}"><p class="ev-qr-ref">${esc(guest.data.ref)}</p><p class="ev-qr-aide">${T.monQrAide}</p></div>`;
  const fermer = () => { box.replaceWith(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') fermer(); };
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('.ev-qr-x')) fermer(); });
  document.addEventListener('keydown', key); document.body.append(box); box.querySelector('.ev-qr-x').focus();
}
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-mon-qr]')) ouvrirMonQr(); });

/** Pass conservés sur cet appareil (le jeton n'est jamais envoyé ailleurs qu'à notre serveur) */
export const passes = {
  list() { return LS.get('mg.event.passes', []); },
  current() { return this.list()[0] || null; },
  add(token, firstName) { const l = this.list().filter((p) => p.token !== token); l.unshift({ token, firstName, at: Date.now() }); LS.set('mg.event.passes', l.slice(0, 8)); },
  promote(token) { const l = this.list(); const p = l.find((x) => x.token === token); if (p) LS.set('mg.event.passes', [p, ...l.filter((x) => x !== p)]); },
  drop(token) { LS.set('mg.event.passes', this.list().filter((p) => p.token !== token)); },
};

// ------------------------------------------------------------------ présentation
export const logoSvg = (cls = '') => `<svg class="${cls}" viewBox="0 0 ${LOGO.w} ${LOGO.h}" role="img" aria-label="MAGALAÏ"><path d="${LOGO.d}"/></svg>`;
export const nomHtml = (p, size) => nom({ nom: p.nom, nomSvg: p.nomSvg }, size);

/** En-tête commun : bandeau velours, logo, accès à la sélection et au pass */
export function renderHeader({ event = null, active = '' } = {}) {
  const n = sel.count(); const hasPass = !!passes.current();
  const el = $('#entete'); if (!el) return;
  el.innerHTML = `<div class="ev-entete-in">
    <a class="ev-logo" href="/" aria-label="${T.logoAria}" title="${T.siteAccueil}">${logoSvg()}</a>
    <nav class="ev-entete-nav" aria-label="Navigation">
      ${active && active !== 'entree' ? `<a class="ev-lien-nav" href="${BASE}/boutique">${T.evenement}</a>` : ''}
      ${guest.data?.ref && active !== 'entree' ? `<button type="button" class="ev-lien-nav ev-mon-qr" data-mon-qr aria-haspopup="dialog">${T.monQr}</button>` : ''}
      ${hasPass ? `<a class="ev-lien-nav${active === 'pass' ? ' actif' : ''}" href="${BASE}/pass">${T.monPass}</a>` : ''}
      ${active === 'entree' ? '' : `<a class="ev-coeurs ev-panier${active === 'selection' ? ' actif' : ''}" href="${BASE}/selection" aria-label="${T.panier}${n ? ` (${n})` : ''}" title="${T.panier}">${icon('bag')}<span class="ev-lien-txt">${T.panier}</span><span class="badge-n" ${n ? '' : 'hidden'}>${n}</span></a>`}
    </nav>
  </div>
  <div class="ev-entete-sous"><span>${T.evenement}</span><i class="sep"></i><span>${event?.startsAt ? esc(jourCourt(event.startsAt)) + ' · dès ' + esc(heureCourte(event.startsAt)) : 'Vendredi 11 décembre · dès 20 h'}</span><i class="sep ev-cache-m"></i><span class="ev-cache-m">${esc(event?.venue || 'Salle Faguillon, Cologny')}</span></div>
  <a class="ev-site" href="/"><span aria-hidden="true">←</span> ${T.siteAccueil}</a>`;
  mesurerEntete();
}
const heureCourte = (ms) => { const [h, m] = heure(ms).split(':'); return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`; };
const fmtJourCourt = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Zurich' });
const jourCourt = (ms) => fmtJourCourt.format(new Date(ms));
const mesurerEntete = () => { const h = $('#entete'); if (h) document.documentElement.style.setProperty('--ev-hd', h.offsetHeight + 'px'); };
addEventListener('resize', mesurerEntete);
const ICONES_ETAPES = ['heart', 'check', 'gift', 'bag', 'clock'];
/** Infographie « Comment réserver vos bijoux ? » : 5 étapes, frise verticale sur téléphone, en ligne sur grand écran */
export function etapesHtml({ prep = 10, retrait = 30, titre = true, compact = false } = {}) {
  return `<section class="ev-resa${compact ? ' compact' : ''}" aria-label="${T.etapesTitre}">${titre ? `<h2 class="ev-resa-titre">${T.etapesTitre}</h2>` : ''}
    <ol>${T.etapes(prep, retrait).map(([t, x], i) => `<li><span class="ev-resa-n" aria-hidden="true"><i>${i + 1}</i>${icon(ICONES_ETAPES[i])}</span><span class="ev-resa-txt"><b>${esc(t)}</b><span>${esc(x)}</span></span></li>`).join('')}</ol></section>`;
}
/** Redessine sans faire sauter la page : la position de lecture est conservée (09/12/2026) */
export function sansSaut(fn) {
  const y = window.scrollY; fn();
  if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
}
export function refreshBadge() {
  const n = sel.count(); const b = $('.ev-coeurs .badge-n'); if (b) { b.textContent = n; b.hidden = !n; }
}
onChange(refreshBadge);

/** Bandeau « hors ligne » : on n'affiche jamais de succès non vérifié */
export function watchOnline(cb = () => {}, message = T.horsLigne) {
  const bar = $('#hors-ligne'); const upd = () => { if (bar) { bar.hidden = navigator.onLine; bar.textContent = navigator.onLine ? '' : message; } cb(navigator.onLine); };
  addEventListener('online', upd); addEventListener('offline', upd); upd();
}

export function toast(html, { ms = 3600, lien = null } = {}) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = `<span>${html}</span>${lien ? `<a href="${lien.href}">${esc(lien.texte)}</a>` : ''}`; box.append(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 450); }, ms);
}

// ------------------------------------------------------------------ QR (véritable, généré localement avec une bibliothèque éprouvée — aucun service externe)
export function qrSvgMarkup(text, { label = 'QR code de votre pass' } = {}) {
  const q = qrcode(0, 'Q'); q.addData(String(text)); q.make();
  const n = q.getModuleCount(); const quiet = 4; const N = n + quiet * 2; let d = '';
  for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (!q.isDark(r, c)) { c++; continue; } let e = c; while (e < n && q.isDark(r, e)) e++; d += `M${c + quiet} ${r + quiet}h${e - c}v1h-${e - c}z`; c = e; } }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}"><rect width="${N}" height="${N}" fill="#fff"/><path fill="#000" d="${d}"/></svg>`;
}
/** Contenu du QR d'un pass : lien HTTPS privé, jeton dans le fragment (#) — il n'est donc jamais envoyé au serveur lors d'un simple chargement, ni dans un référent */
export const passUrl = (token) => `${location.origin}${BASE}/pass#${token}`;
export const tokenFromScan = (text) => { const m = /[#/]([A-Za-z0-9_-]{30,120})\s*$/.exec(String(text || '').trim()) || /^([A-Za-z0-9_-]{30,120})$/.exec(String(text || '').trim()); return m ? m[1] : null; };

export const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const lev = (a, b) => { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; };
