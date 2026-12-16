// /event/admin — pilotage de la vente privée : événement, stock, réservations, paiements, exports, journal, comptes, QR public
import '../oeil.js';   // œil « afficher le mot de passe » (09/12/2026)
import { boot, api, ApiError, syncClock, connectLive, watchHors, esc, $, chf, heure, METHODE, ETAT_PREP, ETAT_PAIE, ETAT_RESA, ROLES, chip, chipsHtml, articlesHtml, handle401 } from './staff-common.js';
import { qrSvgMarkup } from './common.js';

const root = $('#contenu');
const dlg = $('#dialogue'); const dlgIn = $('#dialogue-in');
let O = null; let users = []; let journal = []; let tab = 'vue'; let message = ''; let succes = ''; let filtre = 'toutes'; let q = ''; let alloc = {}; let qrUrl = '';
let me = null; let factures = [];

const TABS = { vue: 'Vue d’ensemble', stock: 'Stock', resa: 'Réservations', paie: 'Paiements & exports', journal: 'Journal', comptes: 'Comptes', event: 'Événement', outils: 'Outils & secours' };

// ------------------------------------------------------------------ fuseau Europe/Zurich pour les dates de l'événement
const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const parts = (ms) => Object.fromEntries(tzFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
const tzOffset = (ms) => { const p = parts(ms); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms; };
const msToLocal = (ms) => { const p = parts(ms); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const localToMs = (s) => { const [d, t] = s.split('T'); const [Y, M, D] = d.split('-').map(Number); const [h, m] = t.split(':').map(Number); const base = Date.UTC(Y, M - 1, D, h, m); let g = base; for (let i = 0; i < 3; i++) g = base - tzOffset(g); return g; };
const dh = (ms) => new Intl.DateTimeFormat('fr-CH', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).format(new Date(ms));

// ------------------------------------------------------------------ chargement
async function load(withJournal = false) {
  try {
    O = await api('admin/overview'); syncClock(O.event?.serverNow);
    if (tab === 'comptes' || !users.length) users = (await api('admin/users')).users;
    if (tab === 'journal' || withJournal) journal = (await api('admin/journal')).journal;
    if (tab === 'paie') factures = (await api('admin/invoices')).invoices;
    message = '';
  } catch (e) { if (handle401(e)) return; message = e instanceof ApiError && e.code === 'network' ? 'Réseau indisponible.' : e.message; }
  render();
}
let couleursOuvertes = new Set();   // 16/12/2026 : pièces dont le détail « vendues par couleur » est déplié
let ligneSku = null;   // 15/12/2026 : ligne du tableau Stock qui vient d'être modifiée (message affiché sur la ligne)
async function act(path, body = {}, ok = '', { reload = true } = {}) {
  message = ''; succes = '';
  try { const r = await api(path, { method: 'POST', body, staff: true }); succes = ok; if (reload) await load(tab === 'journal'); else render(); return r; }
  catch (e) { if (handle401(e)) return; message = e.message + (e.details?.min != null ? ` (minimum : ${e.details.min})` : ''); render(); }
}

// ------------------------------------------------------------------ rendu
const kpi = (l, v, sub = '') => `<div class="st-kpi"><small>${l}</small><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
const statusFr = { draft: 'Brouillon', open: 'Ouvert', closed: 'Clôturé' };

// ---- parcours de vente (09/12/2026) : identifiées → sélection → panier validé → en attente de paiement / payées (et par qui)
const STATUT_CMD = { reservee: 'Validée — à préparer', preparation: 'En préparation', prete: 'Prête', deballer: 'Délai passé — à régler', encaissement: 'À la caisse' };
const duree = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
function parcoursHtml(P) {
  if (!P) return '';
  const pct = (n) => (P.identifiees ? ` · ${Math.round((n / P.identifiees) * 100)} %` : '');
  return `<section class="st-section"><h3>Parcours de vente</h3>
    <div class="st-grille-kpi pc-entonnoir">${kpi('1 · Infos personnelles', P.identifiees, `${P.sansSelection} sans sélection pour l’instant`)}${kpi('2 · Au moins une sélection', P.avecSelection, `${P.selectionsEnCours.length} en cours${P.selectionDureeMoyenneMin != null ? ` · depuis ${P.selectionDureeMoyenneMin} min en moyenne` : ''}${pct(P.avecSelection)}`)}${kpi('3 · Paniers validés', P.paniersValides, `${P.annulees} annulé(s) · ${P.expirees} expiré(s)${pct(P.paniersValides)}`)}${kpi('4 · En attente de paiement', P.attente.length, chf(P.attenteCents))}${kpi('5 · Payées', P.payees.length, chf(P.payeesCents))}</div>
    <div class="pc-colonnes">
      <div><h4>Sélections en cours (pas encore validées)</h4>${P.selectionsEnCours.length ? `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Personne</th><th class="num">Pièces</th><th>Depuis</th><th>Dernier geste</th></tr></thead><tbody>${P.selectionsEnCours.map((s) => `<tr><td>${esc(s.nom)}</td><td class="num">${s.pieces}</td><td>${duree(s.depuisMs)}</td><td>il y a ${duree(s.inactifMs)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="st-vide" style="padding:.6rem">Aucune sélection en cours.</p>'}</div>
      <div><h4>En attente de paiement</h4>${P.attente.length ? `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Commande</th><th>Cliente</th><th>Étape</th><th>Validée il y a</th><th class="num">Total</th></tr></thead><tbody>${P.attente.map((a) => `<tr><td class="st-mini"><b>${esc(a.ref)}</b></td><td>${esc(a.nom)}${a.vendeuse ? `<br><small>avec ${esc(a.vendeuse)}</small>` : ''}</td><td>${esc(STATUT_CMD[a.statut] || a.statut)}</td><td>${duree(a.depuisMs)}</td><td class="num">${chf(a.totalCents)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="st-vide" style="padding:.6rem">Aucune commande en attente de paiement.</p>'}</div>
      <div><h4>Payées — par qui</h4>${P.payees.length ? `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Commande</th><th>Cliente</th><th>Moyen</th><th>Encaissé par</th><th>Heure</th><th class="num">Total</th></tr></thead><tbody>${P.payees.map((p) => `<tr><td class="st-mini"><b>${esc(p.ref)}</b></td><td>${esc(p.nom)}${p.remise ? ' ' + chip('remise', 'vert') : ''}</td><td>${esc(METHODE[p.methode] || '—')}</td><td>${esc(p.encaissePar || '—')}</td><td>${p.at ? heure(p.at) : '—'}</td><td class="num">${chf(p.totalCents)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="st-vide" style="padding:.6rem">Aucune commande payée pour l’instant.</p>'}</div>
    </div></section>`;
}
function vueHtml() {
  const c = O.counts || {}; const rev = O.revenue || { byMethod: [], totalCents: 0, refunded: { cents: 0, n: 0 } };
  const physTot = O.stock.reduce((s, x) => s + x.physical, 0); const dispo = O.stock.reduce((s, x) => s + x.available, 0); const resv = O.stock.reduce((s, x) => s + x.reserved, 0);
  return `${parcoursHtml(O.parcours)}<div class="st-grille-kpi">${kpi('CA encaissé', chf(rev.totalCents), `${rev.byMethod.reduce((n, m) => n + m.n, 0)} paiement(s)`)}${kpi('Réservations actives', c.active || 0, `${c.consumed || 0} payées · ${c.expired || 0} expirées · ${c.cancelled || 0} annulées`)}${kpi('Unités réservées', resv, `${physTot} en stock physique`)}${kpi('Unités disponibles', dispo)}</div>
    ${shopHtml()}
    <section class="st-section"><h3>Alertes</h3>${O.alerts.length ? `<div class="st-alerte-liste">${O.alerts.map(alerteHtml).join('')}</div>` : '<p class="st-vide" style="padding:.6rem">Aucune alerte.</p>'}</section>
    <section class="st-section"><h3>Chiffre d’affaires encaissé par moyen</h3>${revenueTable(rev)}</section>`;
}
const SHOP_STATUT = { en_attente_paiement: 'À payer', payee: 'Payée', preparation: 'En préparation', expediee: 'Expédiée', livree: 'Livrée', annulee: 'Annulée' };
const dtShop = (iso) => (iso ? new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).format(new Date(iso)) : '—');
/** Vue d'ensemble de la boutique en ligne (commandes + stock) : lecture seule, les corrections se font dans /admin */
function shopHtml() {
  const s = O.shop; if (!s) return '';
  const k = s.counts || {}; const aTraiter = (k.payee || 0) + (k.preparation || 0);
  const st = s.stock;
  return `<section class="st-section"><h3>Boutique en ligne — commandes &amp; stock <a class="st-lien" style="font-size:.8rem;margin-left:.6rem" href="/admin">gérer dans /admin</a></h3>
    <div class="st-grille-kpi">${kpi('Commandes du site', Object.values(k).reduce((n, x) => n + x, 0), `${k.en_attente_paiement || 0} à payer · ${k.annulee || 0} annulées`)}${kpi('À traiter', aTraiter, `${k.payee || 0} payée(s) · ${k.preparation || 0} en préparation`)}${kpi('CA du site', chf(Math.round((s.revenue || 0) * 100)), `${(k.expediee || 0) + (k.livree || 0)} expédiées / livrées`)}${kpi('Stock boutique', `${st.units} pièce(s)`, `${st.references} références · ${st.out.length} épuisée(s) · ${st.low.length} bientôt épuisée(s)`)}</div>
    ${st.out.length || st.low.length ? `<p class="aide" style="margin:.2rem 0 .8rem;color:var(--gris)">${st.out.length ? `<b>Épuisées :</b> ${st.out.map(esc).join(', ')}. ` : ''}${st.low.length ? `<b>Plus que 1 ou 2 :</b> ${st.low.slice(0, 8).map((p) => `${esc(p.nom)} (${p.stock})`).join(', ')}${st.low.length > 8 ? ` et ${st.low.length - 8} autres (voir l’onglet Stock)` : ''}.` : ''}</p>` : ''}
    <div class="st-table-wrap"><table class="st-table"><thead><tr><th>N°</th><th>Date</th><th>Cliente</th><th class="num">Pièces</th><th class="num">Total</th><th>Statut</th></tr></thead><tbody>
    ${s.orders.slice(0, 15).map((o) => `<tr><td><b>${esc(o.numero)}</b></td><td>${esc(dtShop(o.createdAt))}</td><td>${esc(o.client || '—')}</td><td class="num">${o.pieces}</td><td class="num">${chf(Math.round(o.total * 100))}</td><td>${esc(SHOP_STATUT[o.statut] || o.statut)}</td></tr>`).join('') || '<tr><td colspan="6" class="st-vide">Aucune commande sur le site pour le moment.</td></tr>'}</tbody></table></div></section>`;
}
function alerteHtml(a) {
  if (a.type === 'cashin_long') return `<div class="st-bandeau or">Encaissement en cours depuis ${a.minutes} min — ${esc(a.firstName)} (${esc(a.ref)}). Vérifiez le terminal / TWINT / les espèces, puis confirmez ou annulez à la caisse. <button class="st-btn petit contour" data-open="${a.id}">Voir</button></div>`;
  if (a.type === 'return_required') return `<div class="st-bandeau rouge">À déballer / remettre en stock — ${esc(a.firstName)} (${esc(a.ref)}). <button class="st-btn petit contour" data-open="${a.id}">Voir</button></div>`;
  if (a.type === 'restock_pending') return `<div class="st-bandeau or">Remboursement : contrôle physique à faire avant la remise en stock — ${esc(a.firstName)} (${esc(a.ref)}). <button class="st-btn petit" data-act="restock" data-id="${a.id}">Remettre en stock (contrôlé)</button> <button class="st-btn petit contour" data-open="${a.id}">Écart constaté…</button></div>`;
  return '';
}
function revenueTable(rev) {
  return `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Moyen</th><th class="num">Paiements</th><th class="num">Montant</th></tr></thead><tbody>
    ${['card', 'twint', 'cash'].map((m) => { const x = rev.byMethod.find((y) => y.method === m); return `<tr><td>${METHODE[m]}</td><td class="num">${x?.n || 0}</td><td class="num">${chf(x?.cents || 0)}</td></tr>`; }).join('')}
    <tr><td><b>Total encaissé</b></td><td class="num"><b>${rev.byMethod.reduce((n, m) => n + m.n, 0)}</b></td><td class="num"><b>${chf(rev.totalCents)}</b></td></tr>
    ${rev.refunded.n ? `<tr><td>Remboursé</td><td class="num">${rev.refunded.n}</td><td class="num">${chf(rev.refunded.cents)}</td></tr>` : ''}</tbody></table></div>`;
}

const prixVente = (c) => (c == null ? '—' : chf(c));   // colonne « Prix de vente » (prix de la boutique, celui facturé en soirée)
/** 16/12/2026 : colonnes SKU · Création · Prix de vente (modifiable) · Boutique (modifiable) · Vendues (modifiable) · Disponibles */
const prixInput = (s) => (s.priceCents == null ? '—' : `<span class="st-prix">CHF <input type="number" min="0.05" step="0.05" value="${(s.priceCents / 100).toFixed(2)}" data-prix="${esc(s.sku)}" aria-label="Prix de vente de ${esc(s.name)}"></span>${s.priceChangedAt ? `<br><span class="st-prix-ok" title="Prix modifié le ${new Date(s.priceChangedAt).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })}">✓ modifié le ${new Date(s.priceChangedAt).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' })}</span>` : ''}`);
function stockRows(edit) {
  // 15/12/2026 : à sa demande, les pièces retenues (commandes en cours) ne sont plus affichées ni déduites ici : Disponibles = Boutique − Vendues
  return O.stock.map((s) => { const dispo = Math.max(0, s.allocated - s.sold); return `<tr class="${dispo === 0 ? 'zero' : dispo === 1 ? 'bas' : ''}"><td class="st-mini">${esc(s.sku)}</td><td>${esc(s.name)}${s.couleurs?.length ? `<br><button type="button" class="st-btn petit contour" style="margin-top:.3rem" data-act="couleurs-toggle" data-sku="${esc(s.sku)}" aria-expanded="${couleursOuvertes.has(s.sku)}">${couleursOuvertes.has(s.sku) ? 'Masquer' : 'Vendues par couleur'} ${couleursOuvertes.has(s.sku) ? '▴' : '▾'}</button>` : ''}</td>
    <td class="num">${prixInput(s)}</td>
    <td class="num">${edit ? `<input type="number" min="${s.sold}" value="${s.allocated}" data-boutique="${esc(s.sku)}" aria-label="Boutique ${esc(s.name)}">` : s.allocated}</td>
    <td class="num">${edit ? `<input type="number" min="0" value="${s.sold}" data-vendues="${esc(s.sku)}" aria-label="Vendues ${esc(s.name)}">` : s.sold}</td>
    <td class="num"><b>${dispo}</b>${s.reserved > dispo ? `<br><small class="st-ligne-msg err" title="Cette commande ne pourra pas être encaissée tant que le stock ne suffit pas">⚠ ${s.reserved} en commande, pas assez en stock</small>` : ''}${s.sku === ligneSku && (message || succes) ? `<br><small class="st-ligne-msg ${message ? 'err' : 'ok'}" role="${message ? 'alert' : 'status'}">${message ? esc(message) : '✓ enregistré'}</small>` : ''}</td></tr>${s.couleurs?.length && couleursOuvertes.has(s.sku) ? couleursRow(s, edit) : ''}`; }).join('');
}
/** 16/12/2026 : détail « vendues par couleur » d'une pièce proposée en plusieurs couleurs (le total « Vendues » = la somme, donc le stock de la boutique suit) */
function couleursRow(s, edit) {
  const pastille = (fond) => `<span aria-hidden="true" style="display:inline-block;width:1rem;height:1rem;border-radius:50%;background:${esc(fond || '#ccc')};border:1px solid rgba(0,0,0,.25);vertical-align:-.2rem;margin-right:.45rem"></span>`;
  const champs = s.couleurs.map((c) => `<label style="display:flex;align-items:center;gap:.5rem;justify-content:space-between;min-width:11rem;padding:.35rem .6rem;border:1px solid #e6dcc9;border-radius:6px;background:#fff"><span>${pastille(c.fond)}${esc(c.nom)}</span>${edit ? `<input type="number" min="0" value="${c.vendues}" data-vcol="${esc(c.nom)}" style="width:4.5rem" aria-label="Vendues en ${esc(c.nom)} : ${esc(s.name)}">` : `<b>${c.vendues}</b>`}</label>`).join('');
  return `<tr class="st-couleurs"><td></td><td colspan="5" style="background:#faf6ee"><p style="margin:.3rem 0 .5rem"><b>${esc(s.name)} — pièces vendues, couleur par couleur</b></p>
    <div style="display:flex;flex-wrap:wrap;gap:.5rem">${champs}</div>
    <p class="aide" style="margin:.5rem 0;color:var(--gris)">Le total « Vendues » de la pièce est la somme des couleurs${s.sansCouleur ? ` + <b>${s.sansCouleur}</b> vendue(s) sans couleur précisée` : ''}. Le stock de la boutique en ligne suit aussitôt (une pièce vendue en moins = une pièce de plus en stock).</p>
    ${edit ? `<button type="button" class="st-btn petit" data-act="couleurs-save" data-sku="${esc(s.sku)}">Enregistrer par couleur</button>` : ''}</td></tr>`;
}
const STOCK_HEAD = '<tr><th>SKU</th><th>Création</th><th class="num">Prix de vente</th><th class="num">Boutique</th><th class="num">Vendues</th><th class="num">Disponibles</th></tr>';
const STOCK_AIDE = (edit) => `<p class="aide" style="margin:.2rem 0 .8rem;color:var(--gris)"><b>Boutique</b> = pièces mises en vente pour la soirée (vendues comprises) · <b>Disponibles</b> = Boutique − Vendues. ${edit ? 'Les chiffres se corrigent directement dans le tableau. Corriger « Vendues » (jusqu’à 0) ne crée ni n’annule <b>aucun paiement</b> : c’est votre saisie qui fait foi (pour une vente payée hors plateforme : Outils &amp; secours → vente de secours).' : 'Les corrections de stock sont possibles quand l’événement est ouvert.'} Le <b>prix de vente</b> est celui de la boutique en ligne et de la vente privée : le modifier ici le change partout (les commandes déjà validées gardent leur prix).</p>`;
function stockLieHtml() {
  const edit = O.settings?.status === 'open'; const rows = stockRows(edit);
  return `<section class="st-section"><h3>Stock <span style="font-size:.9rem;color:var(--gris)">— lié à la boutique en ligne</span> ${chip('stock partagé', 'vert')}</h3>
    <p class="aide" style="margin:.2rem 0 .8rem;color:var(--gris)">Une seule source de vérité : <b>le stock de la boutique</b>. Une vente ici baisse aussitôt le stock du site ; une commande sur le site baisse aussitôt celui de l’événement ; une réservation de ${O.settings?.holdMinutes ?? 45} min retient la pièce des deux côtés.
      Aucune allocation à gérer.</p>${STOCK_AIDE(edit)}
    <div class="st-table-wrap"><table class="st-table"><thead>${STOCK_HEAD}</thead><tbody>${rows}</tbody></table></div></section>`;
}
function stockHtml() {
  if (O.settings?.stockMode === 'shared') return stockLieHtml();
  const open = O.settings?.status === 'open'; const draft = O.settings?.status === 'draft';
  const rows = draft
    ? O.products.map((p) => { const v = alloc[p.sku] ?? p.webStock; return `<tr class="${p.webStock === 0 ? 'zero' : ''}"><td class="st-mini">${esc(p.sku)}</td><td>${esc(p.name)}${p.provisoire ? ' ' + chip('photo provisoire', 'gris') : ''}</td><td class="num">${prixInput({ ...p, priceCents: p.priceCents })}</td><td class="num">${p.webStock}</td><td class="num"><input type="number" min="0" max="${p.webStock}" value="${v}" data-alloc="${esc(p.sku)}" aria-label="Allocation ${esc(p.name)}"></td></tr>`; }).join('')
    : stockRows(open);
  const head = draft ? '<tr><th>SKU</th><th>Création</th><th class="num">Prix de vente</th><th class="num">Stock boutique</th><th class="num">À allouer à l’événement</th></tr>' : STOCK_HEAD;
  const nbEcarts = open ? O.stock.filter((s) => s.webStock !== Math.max(0, s.allocated - s.sold)).length : 0;
  const lier = open && O.settings?.mode === 'rehearsal' ? `<div class="st-bandeau or" style="margin:.2rem 0 .8rem">Cette répétition a son <b>propre stock</b> : il n’est <b>pas</b> celui de la boutique en ligne. ${nbEcarts ? `${nbEcarts} pièce(s) ont un stock différent.` : 'Les chiffres sont identiques pour l’instant.'} <button class="st-btn petit" data-act="link-stock">Lier le stock à la boutique</button></div>` : '';
  return `<section class="st-section"><h3>Stock de l’événement ${O.settings?.mode === 'rehearsal' ? chip('répétition', 'or') : ''}</h3>${lier}
    ${draft ? '<p class="aide" style="margin:.2rem 0 .8rem;color:var(--gris)">À l’ouverture (mode réel), les unités allouées sont <b>retirées du stock de la boutique en ligne</b> et rendues à la clôture.</p>' : STOCK_AIDE(open)}
    ${draft ? `<div class="st-ligne-btn" style="margin-bottom:.8rem"><button class="st-btn petit contour" data-act="alloc-all">Tout allouer (stock boutique)</button><button class="st-btn petit contour" data-act="alloc-none">Tout à zéro</button></div>` : ''}
    <div class="st-table-wrap"><table class="st-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div></section>`;
}

function resaFiltrees() {
  const ql = q.trim().toLowerCase();
  return O.reservations.filter((r) => (filtre === 'toutes' || (filtre === 'actives' && r.state === 'active') || (filtre === 'payees' && r.payState === 'paid') || (filtre === 'expirees' && r.state === 'expired') || (filtre === 'annulees' && r.state === 'cancelled') || (filtre === 'remises' && r.handoverState === 'handed_over') || (filtre === 'attention' && (r.prepState === 'return_required' || r.restockPending || r.payState === 'in_progress')))
    && (!ql || r.firstName.toLowerCase().includes(ql) || r.ref.toLowerCase().includes(ql)));
}
function resaHtml() {
  const rows = resaFiltrees();
  return `<section class="st-section"><h3>Réservations <span style="font-size:.9rem;color:var(--gris)">(${rows.length}/${O.reservations.length})</span></h3>
    <div class="st-ligne-btn" style="margin-bottom:.8rem">${[['toutes', 'Toutes'], ['actives', 'Actives'], ['payees', 'Payées'], ['remises', 'Remises'], ['expirees', 'Expirées'], ['annulees', 'Annulées'], ['attention', 'À traiter']].map(([k, l]) => `<button class="st-btn petit ${filtre === k ? '' : 'contour'}" data-filtre="${k}">${l}</button>`).join('')}</div>
    <div class="st-champ"><label for="rq" class="sr-only">Rechercher</label><input id="rq" value="${esc(q)}" placeholder="Prénom ou référence" autocomplete="off"></div>
    <div class="st-table-wrap"><table class="st-table"><thead><tr><th>Réf.</th><th>Prénom</th><th>Créée</th><th>Limite</th><th>Réservation</th><th>Préparation</th><th>Paiement</th><th>Remise</th><th class="num">Total</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="st-mini"><b>${esc(r.ref)}</b></td><td>${esc(r.firstName)}${r.source === 'manual_backup' ? ' ' + chip('secours', 'gris') : ''}</td><td>${heure(r.createdAt)}</td><td>${r.expiresAt ? heure(r.expiresAt) : '—'}</td><td>${esc(ETAT_RESA[r.state])}</td><td>${esc(ETAT_PREP[r.prepState])}</td><td>${esc(ETAT_PAIE[r.payState])}</td><td>${r.handoverState === 'handed_over' ? 'Remise' : '—'}</td><td class="num">${chf(r.totalCents)}</td><td><button class="st-btn petit contour" data-open="${r.id}">Détail</button></td></tr>`).join('') || '<tr><td colspan="10" class="st-vide">Aucune réservation.</td></tr>'}</tbody></table></div></section>`;
}
function paieHtml() {
  return `<section class="st-section"><h3>Chiffre d’affaires encaissé</h3>${revenueTable(O.revenue)}</section>${facturesHtml()}
    <section class="st-section"><h3>Exports CSV</h3><div class="st-ligne-btn">
      <a class="st-btn contour" href="/event/api/admin/export/reservations.csv">Réservations</a><a class="st-btn contour" href="/event/api/admin/export/paiements.csv">Paiements</a><a class="st-btn contour" href="/event/api/admin/export/stock.csv">Stock</a><a class="st-btn contour" href="/event/api/admin/export/journal.csv">Journal d’audit</a><a class="st-btn contour" href="/event/api/live/export/invitees.csv">Invitées (prénom, nom, e-mail)</a></div>
      <p class="aide" style="color:var(--gris);margin:.8rem 0 0">Les exports contiennent des prénoms : conservez-les en lieu sûr et supprimez-les selon votre politique de conservation. Aucun chiffre de TVA n’est calculé : la configuration fiscale réelle de la boutique s’applique.</p></section>`;
}
function facturesHtml() {
  return `<section class="st-section"><h3>Factures (${factures.length})</h3>
    <p class="aide" style="color:var(--gris);margin:0 0 .6rem">Chaque facture est créée automatiquement à l’approbation du paiement et envoyée par e-mail (PDF joint + lien sécurisé). « Renvoyer » réexpédie la même facture, sans en créer une nouvelle.</p>
    ${factures.length ? `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Facture</th><th>Commande</th><th>Cliente</th><th>Total</th><th>Envois</th><th></th></tr></thead><tbody>
    ${factures.map((f) => `<tr><td class="st-mini">${esc(f.number)}<br>${dh(f.createdAt)}</td><td>${esc(f.ref)}</td><td>${esc(f.firstName)} ${esc(f.lastName || '')}<br><span class="st-mini">${esc(f.email || '—')}</span></td><td>${chf(f.total_cents)}</td>
      <td class="st-mini">${f.emailedAt ? `E-mail ${dh(f.emailedAt)} (${f.sends}×)` : 'E-mail non envoyé'}${f.whatsappAt ? `<br>WhatsApp ${dh(f.whatsappAt)}` : ''}</td>
      <td><div class="st-ligne-btn" style="margin:0"><a class="st-btn petit contour" href="/event/api/staff/invoice.pdf?id=${f.reservationId}" target="_blank" rel="noopener">PDF</a>${f.email ? `<button class="st-btn petit contour" data-act="inv-resend" data-id="${f.reservationId}">Renvoyer</button>` : ''}<button class="st-btn petit contour" data-act="inv-wa" data-id="${f.reservationId}">WhatsApp</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="st-vide">Aucune facture pour l’instant.</p>'}</section>`;
}
function journalHtml() {
  return `<section class="st-section"><h3>Journal d’audit <button class="st-btn petit contour" data-act="reload-journal">Actualiser</button></h3><ul class="st-journal">${journal.map((j) => `<li><time>${heure(j.at)}</time><span><b>${esc(j.action)}</b> — ${esc(j.actor_name || j.actor_type)}${j.entity ? ` · ${esc(j.entity)} ${j.entity_id ?? ''}` : ''}${j.details ? ` <span class="st-mini" style="color:var(--gris)">${esc(j.details).slice(0, 220)}</span>` : ''}</span></li>`).join('') || '<li>Aucune entrée.</li>'}</ul></section>`;
}
function comptesHtml() {
  return `<section class="st-section"><h3>Comptes de l’équipe</h3><div class="st-table-wrap"><table class="st-table"><thead><tr><th>Identifiant</th><th>Nom affiché</th><th>Rôles</th><th>État</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
    ${users.map((u) => `<tr><td class="st-mini">${esc(u.username)}</td><td>${esc(u.displayName)}</td><td>${u.roles.map((r) => ROLES[r]).join(', ')}</td><td>${u.active ? 'Actif' : chip('Désactivé', 'gris')}</td><td>${u.lastLoginAt ? dh(u.lastLoginAt) : '—'}</td><td><button class="st-btn petit contour" data-edituser="${u.id}">Modifier</button></td></tr>`).join('')}</tbody></table></div>
    <p style="margin-top:.8rem"><button class="st-btn" data-act="newuser">Créer un compte</button></p>
    <p class="aide" style="color:var(--gris)">Mot de passe : 6 caractères minimum. Chaque personne devrait avoir son propre compte (le journal d’audit enregistre l’opérateur de chaque action).</p></section>`;
}
function eventHtml() {
  const s = O.settings || {}; const ev = O.event; const open = s.status === 'open'; const draft = s.status === 'draft'; const closed = s.status === 'closed';
  const evList = `<div class="st-table-wrap"><table class="st-table"><thead><tr><th>Événement</th><th>Mode</th><th>État</th><th>Début</th><th></th></tr></thead><tbody>${O.events.map((e) => `<tr><td>${esc(e.name)}<br><span class="st-mini">${esc(e.slug)}</span></td><td>${e.mode === 'rehearsal' ? chip('répétition', 'or') : chip('réel', 'bord')}</td><td>${statusFr[e.status]}</td><td>${dh(e.startsAt)}</td><td>${e.status === 'draft' && !O.events.some((x) => x.status === 'open') ? `<button class="st-btn petit" data-act="open-event" data-id="${e.id}">Ouvrir</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  return `<section class="st-section"><h3>Événements</h3>${evList}<p style="margin-top:.8rem"><button class="st-btn contour" data-act="new-rehearsal">Créer une répétition générale</button></p>
      <p class="aide" style="color:var(--gris)">Une répétition utilise ses propres données : <b>elle ne touche jamais au stock réel de la boutique</b>. Un seul événement peut être ouvert à la fois.</p></section>
    <section class="st-section"><h3>Réglages de « ${esc(ev?.name || '')} » ${chip(statusFr[s.status] || '', open ? 'vert' : '')}</h3>
    ${closed ? '<p class="aide">Événement clôturé : réglages verrouillés.</p>' : `<form id="form-event" class="st-liste deux" novalidate>
      <div class="st-champ"><label for="e-name">Nom</label><input id="e-name" value="${esc(ev?.name || '')}"></div>
      <div class="st-champ"><label for="e-venue">Lieu</label><input id="e-venue" value="${esc(ev?.venue || '')}"></div>
      <div class="st-champ"><label for="e-start">Début (heure de Genève)</label><input id="e-start" type="datetime-local" value="${ev?.startsAt ? msToLocal(ev.startsAt) : ''}"></div>
      <div class="st-champ"><label for="e-end">Fin (heure de Genève)</label><input id="e-end" type="datetime-local" value="${ev?.endsAt ? msToLocal(ev.endsAt) : ''}"></div>
      <div class="st-champ"><label for="e-prep">Préparation visée (minutes, annoncée aux invitées)</label><input id="e-prep" type="number" min="1" value="${s.prepMinutes}"></div>
      <div class="st-champ"><label for="e-pickup">Délai pour récupérer après « prête » (minutes)</label><input id="e-pickup" type="number" min="5" value="${s.pickupMinutes}"></div>
      <div class="st-champ"><label for="e-pal">Alerte : préparation longue après (minutes)</label><input id="e-pal" type="number" min="1" value="${s.prepAlertMinutes}"></div>
      <div class="st-champ"><label for="e-pmax">Alerte : intervention nécessaire après (minutes)</label><input id="e-pmax" type="number" min="1" value="${s.prepMaxMinutes}"></div>
      <div class="st-champ"><label for="e-warn">Alerte : échéance proche (minutes avant)</label><input id="e-warn" type="number" min="1" value="${s.expiryWarnMinutes}"></div>
      <div class="st-champ"><label for="e-cart">Panier « inactif » après (minutes sans activité)</label><input id="e-cart" type="number" min="1" value="${s.cartInactiveMinutes}"></div>
      <div class="st-champ"><label for="e-ext">Prolongation manuelle (minutes)</label><input id="e-ext" type="number" min="0" value="${s.extensionMinutes}"></div>
      <div class="st-champ"><label for="e-maxext">Prolongations maximum par réservation</label><input id="e-maxext" type="number" min="0" value="${s.maxExtensions}"></div>
      <div class="st-champ"><label for="e-alert">Alerte d’encaissement long (minutes)</label><input id="e-alert" type="number" min="1" value="${s.cashinAlertMinutes}"></div>
      <input type="hidden" id="e-zones" value="${esc((s.pickupZones || []).join(', '))}"><!-- zones retirées des écrans le 07/12/2026 : valeur conservée telle quelle -->
      <div class="st-champ" style="grid-column:1/-1"><label for="e-stock">Stock de l’événement</label><select id="e-stock" ${draft && s.mode === 'live' ? '' : 'disabled'}>
        <option value="shared" ${s.stockMode === 'shared' ? 'selected' : ''}>Stock lié à la boutique en ligne (recommandé) — une seule source de vérité, en direct</option>
        <option value="isolated" ${s.stockMode === 'isolated' ? 'selected' : ''}>Lot séparé — des pièces sont mises de côté pour l’événement (allocation)</option></select>
        <span class="aide">${s.mode === 'rehearsal' ? (s.stockMode === 'shared' ? 'Cette répétition partage le stock de la boutique : corriger une pièce ici la corrige aussi dans la boutique, et inversement.' : 'Cette ancienne répétition utilise un lot séparé : le stock réel n’est pas touché. Clôturez-la et créez-en une nouvelle pour partager le stock de la boutique.') : draft ? 'Modifiable tant que l’événement n’est pas ouvert.' : 'Fixé à l’ouverture de l’événement.'}</span></div>
      <label class="st-coche" style="grid-column:1/-1"><input type="checkbox" id="e-help" ${s.helpOption ? 'checked' : ''}><span>Proposer l’option « J’ai besoin d’un accompagnement » (demande d’aide à la caisse, aucun déplacement vers la cliente)</span></label>
      <div style="grid-column:1/-1"><button type="submit" class="st-btn">Enregistrer les réglages</button></div></form>`}</section>
    <section class="st-section"><h3>Ouverture et clôture</h3>
      ${draft ? `<p>${s.stockMode === 'shared' ? 'Le stock est lié à la boutique : rien à préparer. Ouvrez l’événement le moment venu.' : 'Planifiez l’allocation dans l’onglet <b>Stock</b>, puis ouvrez l’événement.'}</p><button class="st-btn ok" data-act="open-event" data-id="${ev?.id}">Ouvrir l’événement${s.mode === 'rehearsal' ? ' (répétition)' : ''}</button>` : ''}
      ${open ? `<div class="st-ligne-btn"><button class="st-btn danger" data-act="close-event">Clôturer l’événement</button>${s.mode === 'rehearsal' ? '<button class="st-btn contour" data-act="reset-rehearsal">Effacer les données de la répétition</button>' : ''}</div>
        <p class="aide" style="color:var(--gris)">${s.stockMode === 'shared' ? 'Le stock est celui de la boutique : rien à rendre à la clôture.' : 'À la clôture, le stock non vendu est rendu à la boutique en ligne (mode réel).'} Les réservations encore actives doivent être traitées ou la clôture forcée.</p>` : ''}
      ${closed ? `<p>Événement clôturé${ev?.closedAt ? '' : ''}. Vous pouvez maintenant appliquer la politique de conservation des données :</p><div class="st-ligne-btn"><button class="st-btn contour" data-act="purge-tokens">Supprimer les jetons des pass</button><button class="st-btn contour" data-act="anonymize">Anonymiser les invitées (immédiatement)</button></div>
        <p class="aide" style="color:var(--gris)">Exportez d’abord les CSV dont vous avez besoin. La suppression des jetons rend tous les pass illisibles ; l’anonymisation efface les coordonnées des invitées — prénom remplacé par « Anonyme », nom, e-mail, téléphone, WhatsApp, notes et e-mails de la soirée effacés ; montants et pièces conservés (action irréversible).</p>` : ''}</section>`;
}
/** Le QR doit mener à la porte d'entrée de l'événement ouvert (/event/<slug>) ou à celle de l'événement en cours (/event) */
function qrAvertissement(url) {
  if (!/^https:\/\/\S+$/.test(url) || !O.event?.slug) return '';
  let p = ''; try { p = new URL(url).pathname.replace(/\/+$/, ''); } catch { return ''; }
  if (p === `/event/${O.event.slug}`) return '';
  if (p === '/event') return `<p class="st-bandeau or" role="note">Cette adresse ouvre l’événement en cours, quel qu’il soit. Pour un QR propre à « ${esc(O.event.name)} », terminez-la par /event/${esc(O.event.slug)}.</p>`;
  return `<p class="st-bandeau rouge" role="alert">Attention : cette adresse ne mène pas à la porte d’entrée de la vente privée (attendu : …/event/${esc(O.event.slug)}). Ne l’imprimez pas.</p>`;
}
function outilsHtml() {
  const skus = O.stock.length ? O.stock : O.products.map((p) => ({ sku: p.sku, name: p.name, available: 0 }));
  return `<section class="st-section"><h3>QR code public (accès à la boutique de l’événement)</h3>
    <p>Saisissez l’adresse HTTPS <b>définitive</b> de la boutique événementielle (par exemple celle qui s’ouvre quand on scanne le QR). Elle n’est pas encore connue : ne l’inventez pas, et ne faites rien imprimer avant de l’avoir testée sur iPhone et sur Android.</p>
    ${O.event?.slug ? `<p class="aide">Pour « ${esc(O.event.name)} », l’adresse doit se terminer par <b>/event/${esc(O.event.slug)}</b> (porte d’entrée de cet événement : prénom, nom, e-mail).</p>` : ''}
    <div class="st-champ"><label for="qr-url">Adresse HTTPS de la boutique événementielle</label><input id="qr-url" type="url" inputmode="url" placeholder="https://…/event${O.event?.slug ? '/' + esc(O.event.slug) : ''}" value="${esc(qrUrl || O.qrPublicUrl || '')}"></div>
    ${qrAvertissement(qrUrl || O.qrPublicUrl || '')}
    ${/^https:\/\/\S+$/.test(qrUrl || O.qrPublicUrl || '') ? `<div class="st-qr-apercu" aria-label="Aperçu du QR public">${qrSvgMarkup(qrUrl || O.qrPublicUrl, { label: 'QR public' })}</div>
      <div class="st-ligne-btn" style="margin-top:.8rem"><a class="st-btn contour" href="/event/api/admin/qr-public.svg?url=${encodeURIComponent(qrUrl || O.qrPublicUrl)}">Télécharger le SVG</a><a class="st-btn contour" href="/event/api/admin/qr-public.png?url=${encodeURIComponent(qrUrl || O.qrPublicUrl)}">Télécharger le PNG (haute résolution)</a></div>` : '<p class="aide" style="color:var(--gris)">Aucun aperçu tant que l’adresse n’est pas une URL HTTPS valide.</p>'}</section>
    <section class="st-section"><h3>Vente de secours (papier)</h3>
    <p class="aide" style="color:var(--gris)">À utiliser uniquement si le numérique est indisponible : saisissez ensuite sur feuille puis ici, <b>par une seule personne</b>, avant de reprendre le mode numérique (réconciliation du stock).</p>
    <form id="form-secours" novalidate class="st-liste deux"><div class="st-champ"><label for="s-sku">Création</label><select id="s-sku">${skus.map((s) => `<option value="${esc(s.sku)}">${esc(s.name)} — ${esc(s.sku)} (disp. ${s.available ?? 0})</option>`).join('')}</select></div>
      <div class="st-champ"><label for="s-qty">Quantité</label><input id="s-qty" type="number" min="1" value="1"></div>
      <div class="st-champ"><label>Moyen</label><div class="st-radios">${['card', 'twint', 'cash'].map((m, i) => `<label class="st-radio"><input type="radio" name="s-m" value="${m}" ${i === 2 ? 'checked' : ''}>${METHODE[m]}</label>`).join('')}</div></div>
      <div class="st-champ"><label for="s-name">Prénom (facultatif)</label><input id="s-name" maxlength="40"></div>
      <div class="st-champ" style="grid-column:1/-1"><label for="s-note">Note (n° de feuille de secours)</label><input id="s-note" maxlength="100"></div>
      <div style="grid-column:1/-1"><button type="submit" class="st-btn">Enregistrer la vente de secours</button></div></form></section>`;
}

function render() {
  if (!O) { root.innerHTML = '<p class="st-vide">Chargement…</p>'; return; }
  const scroll = window.scrollY; const focus = document.activeElement?.id; const caret = document.activeElement?.selectionStart;
  const alertes = O.alerts?.length || 0;
  const body = { vue: vueHtml, stock: stockHtml, resa: resaHtml, paie: paieHtml, journal: journalHtml, comptes: comptesHtml, event: eventHtml, outils: outilsHtml }[tab]();
  root.innerHTML = `<div class="st-titre"><h2>Administration</h2><span>${O.event?.rehearsal ? chip('RÉPÉTITION', 'or') : ''} ${chip(statusFr[O.settings?.status] || '—', O.settings?.status === 'open' ? 'vert' : '')}</span></div>
    ${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}${succes ? `<p class="st-succes" role="status">${esc(succes)}</p>` : ''}
    <div class="st-onglets" role="tablist">${Object.entries(TABS).map(([k, l]) => `<button class="st-onglet${k === 'vue' && alertes ? ' alerte' : ''}" role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}${k === 'vue' && alertes ? `<span class="n">${alertes}</span>` : ''}</button>`).join('')}</div>${body}`;
  window.scrollTo(0, scroll);
  if (focus && $(`#${focus}`)) { const el = $(`#${focus}`); el.focus(); if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch { /* */ } }
}

// ------------------------------------------------------------------ dialogue (détail, confirmations, formulaires)
function dialog(html) { dlgIn.innerHTML = html; dlg.hidden = false; (dlgIn.querySelector('input,select,button') || dlgIn).focus(); }
const close = () => { dlg.hidden = true; dlgIn.innerHTML = ''; };
dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dlg.hidden) close(); });

function detail(id) {
  const r = O.reservations.find((x) => x.id === id); if (!r) return;
  const peutAnnuler = r.state === 'active'; const peutRembourser = r.payState === 'paid'; const peutRemplacer = (r.payState === 'paid' || (r.state === 'active' && r.payState === 'unpaid')) && !r.restockPending && r.items?.some((i) => i.id); const peutProlonger = r.state === 'active' && r.payState === 'unpaid' && r.extendedCount < r.maxExtensions;
  dialog(`<h3>${esc(r.firstName)} · <span class="st-mini">${esc(r.ref)}</span></h3>${chipsHtml(r)}
    <p style="margin:0">Créée à ${heure(r.createdAt)} · ${r.expiresAt ? `à récupérer avant ${heure(r.expiresAt)}` : r.state === 'active' ? 'en préparation (pas d’échéance avant « prête »)' : ''}${r.extendedCount ? ' (prolongée)' : ''}</p>
    ${r.payment ? `<div class="st-bandeau vert">${r.payState === 'refunded' ? 'Remboursée' : 'Payée'} — ${chf(r.payment.amountCents)} · ${METHODE[r.payment.method]} · ${heure(r.payment.at)} · ${esc(r.payment.operator || '')}${r.payment.reference ? ' · réf. ' + esc(r.payment.reference) : ''}</div>` : ''}
    ${articlesHtml(r.items)}<div class="st-total"><span>Total</span><b>${chf(r.totalCents)}</b></div>
    ${peutAnnuler || peutRembourser || peutProlonger || r.restockPending ? '<div class="st-champ"><label for="motif">Motif (journalisé)</label><input id="motif" maxlength="100" placeholder="Obligatoire pour annuler ou rembourser"></div>' : ''}
    <div class="st-ligne-btn">${peutProlonger ? `<button class="st-btn contour" data-d="extend" data-id="${r.id}">Prolonger de ${r.extensionMinutes} min</button>` : ''}
      ${peutAnnuler ? `<button class="st-btn danger" data-d="cancel" data-id="${r.id}">${r.payState === 'in_progress' ? 'Annuler (forcer)' : 'Annuler la réservation'}</button>` : ''}
      ${peutRembourser ? `<button class="st-btn danger" data-d="refund" data-id="${r.id}">Rembourser (procédure distincte)</button>` : ''}
      ${peutRemplacer ? `<button class="st-btn contour" data-d="replace" data-id="${r.id}">Remplacer une pièce</button>` : ''}
      ${r.restockPending ? `<button class="st-btn" data-d="restock" data-id="${r.id}">Remettre en stock (après contrôle physique)</button><button class="st-btn danger" data-d="writeoff" data-id="${r.id}">Ne pas remettre en stock (écart constaté)</button>` : ''}
      <button class="st-btn contour" data-close>Fermer</button></div>
    ${peutRembourser ? '<p class="aide" style="color:var(--gris);margin:0">Le remboursement n’est pas versé par ce système : effectuez-le par le moyen d’origine. Le stock n’est <b>pas</b> remis automatiquement : contrôlez physiquement les articles, puis utilisez « Remettre en stock ».</p>' : ''}`);
}
/** 15/12/2026 : « Remplacer une pièce » dans une commande (vente privée) — pièce, prix de la ligne, quantité ; le stock et le total suivent */
function remplacerDialog(id) {
  const r = O.reservations.find((x) => x.id === id); if (!r) return;
  const pieces = (O.stock?.length ? O.stock : O.products || []).filter((p) => p.priceCents != null);
  const dispo = (p) => (p.available != null ? p.available : p.webStock);
  const items = r.items.filter((i) => i.id);
  dialog(`<h3>Remplacer une pièce · ${esc(r.firstName)} <span class="st-mini">${esc(r.ref)}</span></h3>
    <div class="st-champ"><label for="rp-item">Pièce à remplacer</label><select id="rp-item">${items.map((i) => `<option value="${i.id}" data-qty="${i.qty}">${esc(i.name)} × ${i.qty} — ${chf(i.unitCents)}</option>`).join('')}</select></div>
    <div class="st-champ"><label for="rp-sku">Nouvelle pièce</label><select id="rp-sku">${[...pieces].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((p) => `<option value="${esc(p.sku)}" data-prix="${(p.priceCents / 100).toFixed(2)}">${esc(p.name)} — ${chf(p.priceCents)} · ${dispo(p)} en stock</option>`).join('')}</select></div>
    <div class="st-champ"><label for="rp-prix">Prix de cette ligne (CHF, par pièce)</label><input id="rp-prix" inputmode="decimal" autocomplete="off"><small class="aide" style="color:var(--gris)">Ce prix ne vaut que pour cette commande : le prix de la boutique ne change pas.</small></div>
    <div class="st-champ"><label for="rp-qty">Nombre de pièces remplacées</label><input id="rp-qty" type="number" min="1" value="1"></div>
    <div class="st-champ"><label for="rp-motif">Motif (journalisé)</label><input id="rp-motif" maxlength="100" placeholder="Ex. la cliente a préféré les Hermesa"></div>
    <p class="aide" style="color:var(--gris);margin:0">${r.payState === 'paid' ? 'Commande payée : l’ancienne pièce est remise dans le stock de la boutique, la nouvelle en est retirée ; le total, le paiement enregistré et la facture sont mis à jour.' : 'Commande en cours : seuls les articles et le total changent (la pièce est retenue par la réservation).'}</p>
    <div class="st-ligne-btn"><button class="st-btn" data-d="replace-go" data-id="${id}">Remplacer</button><button class="st-btn contour" data-close>Annuler</button></div>`);
  const synchro = () => { const o = $('#rp-sku').selectedOptions[0]; $('#rp-prix').value = (o?.dataset.prix || '').replace('.', ','); const q = Number($('#rp-item').selectedOptions[0]?.dataset.qty || 1); $('#rp-qty').max = q; $('#rp-qty').value = q; };
  $('#rp-sku').addEventListener('change', () => { const o = $('#rp-sku').selectedOptions[0]; $('#rp-prix').value = (o?.dataset.prix || '').replace('.', ','); });
  $('#rp-item').addEventListener('change', () => { const q = Number($('#rp-item').selectedOptions[0]?.dataset.qty || 1); $('#rp-qty').max = q; $('#rp-qty').value = q; });
  synchro();
}
dlg.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-d]'); if (!b) return; const id = Number(b.dataset.id); const motif = ($('#motif')?.value || '').trim();
  if (b.dataset.d === 'extend') { close(); await act('staff/extend', { id }, 'Prolongation accordée (journalisée).'); }
  else if (b.dataset.d === 'cancel') { if (!motif) { $('#motif').focus(); return; } const r = O.reservations.find((x) => x.id === id); close(); await act('admin/cancel', { id, reason: motif, force: r?.payState === 'in_progress' }, 'Réservation annulée.'); }
  else if (b.dataset.d === 'refund') { if (!motif) { $('#motif').focus(); return; } close(); await act('admin/refund', { id, reason: motif }, 'Remboursement enregistré. Le stock reste à contrôler avant remise en vente.'); }
  else if (b.dataset.d === 'restock') { close(); await act('admin/restock', { id }, 'Articles remis en stock.'); }
  else if (b.dataset.d === 'replace') remplacerDialog(id);
  else if (b.dataset.d === 'replace-go') {
    const itemId = Number($('#rp-item').value); const sku = $('#rp-sku').value; const prix = $('#rp-prix').value.trim(); const qty = Number($('#rp-qty').value || 1);
    if (!prix) { $('#rp-prix').focus(); return; }
    close(); const out = await act('admin/replace-item', { id, itemId, sku, prix, qty, reason: ($('#rp-motif')?.value || '').trim() }, '');
    if (out) { const diff = out.totalTo - out.totalFrom; const payee = O.reservations.find((x) => x.id === id)?.payState === 'paid';
      succes = `Pièce remplacée. Total de la commande : ${chf(out.totalFrom)} → ${chf(out.totalTo)}${diff && payee ? (diff > 0 ? ` — à encaisser en plus : ${chf(diff)}` : ` — à rendre à la cliente : ${chf(-diff)}`) : ''}${out.invoiceRefreshed ? ' · facture mise à jour (même lien)' : ''}.`; render(); }
  }
  else if (b.dataset.d === 'writeoff') { if (!motif) { $('#motif').focus(); return; } close(); await act('admin/restock', { id, restock: false, note: motif }, 'Écart constaté : les articles ne sont pas remis en stock (journalisé).'); }
});

function formUser(u) {
  dialog(`<h3>${u ? 'Modifier le compte' : 'Créer un compte'}</h3><form id="form-user" novalidate>
    <div class="st-champ"><label for="u-name">Identifiant</label><input id="u-name" value="${esc(u?.username || '')}" ${u ? 'disabled' : ''} autocomplete="off" autocapitalize="none"></div>
    <div class="st-champ"><label for="u-disp">Nom affiché</label><input id="u-disp" value="${esc(u?.displayName || '')}" maxlength="40"></div>
    <fieldset class="st-champ"><legend>Rôles</legend>${Object.entries(ROLES).map(([k, l]) => `<label class="st-coche" style="margin:.2rem 0"><input type="checkbox" name="role" value="${k}" ${u?.roles.includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
    <div class="st-champ"><label for="u-pw">${u ? 'Nouveau mot de passe (laisser vide pour ne pas changer)' : 'Mot de passe (6 caractères minimum)'}</label><input id="u-pw" type="password" autocomplete="new-password"></div>
    ${u ? `<label class="st-coche"><input type="checkbox" id="u-active" ${u.active ? 'checked' : ''}><span>Compte actif</span></label>` : ''}
    <p class="st-erreur" id="u-err" role="alert"></p><div class="st-ligne-btn"><button type="submit" class="st-btn">Enregistrer</button><button type="button" class="st-btn contour" data-close>Annuler</button></div></form>`);
  $('#form-user').addEventListener('submit', async (e) => {
    e.preventDefault(); const roles = [...dlgIn.querySelectorAll('[name=role]:checked')].map((x) => x.value);
    const body = { displayName: $('#u-disp').value, roles, password: $('#u-pw').value || undefined };
    if (u) { body.id = u.id; body.active = $('#u-active').checked; } else body.username = $('#u-name').value;
    try { await api('admin/users', { method: 'POST', body, staff: true }); close(); succes = 'Compte enregistré.'; users = (await api('admin/users')).users; render(); } catch (err) { $('#u-err').textContent = err.message; }
  });
}
function confirmDialog(titre, texte, label, fn, { danger = true, extra = '' } = {}) {
  dialog(`<h3>${titre}</h3><p style="margin:0">${texte}</p>${extra}<div class="st-ligne-btn"><button class="st-btn ${danger ? 'danger' : 'ok'}" id="oui">${label}</button><button class="st-btn contour" data-close>Annuler</button></div>`);
  $('#oui').addEventListener('click', async () => { const f = $('#force')?.checked; close(); await fn(f); });
}

// ------------------------------------------------------------------ événements de l'interface
root.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; if (tab === 'journal') journal = (await api('admin/journal')).journal; if (tab === 'comptes') users = (await api('admin/users')).users; if (tab === 'paie') factures = (await api('admin/invoices')).invoices; render(); $('[role=tab][aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); return; }
  if (b.dataset.filtre) { filtre = b.dataset.filtre; render(); return; }
  if (b.dataset.open) { detail(Number(b.dataset.open)); return; }
  if (b.dataset.edituser) { formUser(users.find((u) => u.id === Number(b.dataset.edituser))); return; }
  const a = b.dataset.act; if (!a) return;
  if (a === 'couleurs-toggle') { const k = b.dataset.sku; if (couleursOuvertes.has(k)) couleursOuvertes.delete(k); else couleursOuvertes.add(k); render(); return; }
  if (a === 'couleurs-save') {
    const k = b.dataset.sku; const tr = b.closest('tr'); const couleurs = {}; tr.querySelectorAll('[data-vcol]').forEach((i) => { couleurs[i.dataset.vcol] = Number(i.value) || 0; });
    ligneSku = k; await act('admin/stock-couleurs', { sku: k, couleurs }, `${k} : ventes par couleur enregistrées — le stock de la boutique est à jour.`); return;
  }
  if (a === 'alloc-all') { alloc = Object.fromEntries(O.products.map((p) => [p.sku, p.webStock])); render(); }
  else if (a === 'alloc-none') { alloc = Object.fromEntries(O.products.map((p) => [p.sku, 0])); render(); }
  else if (a === 'newuser') formUser(null);
  else if (a === 'reload-journal') { journal = (await api('admin/journal')).journal; render(); }
  else if (a === 'inv-resend') await act('admin/invoice/resend', { id: Number(b.dataset.id) }, 'Facture renvoyée par e-mail (même numéro).');
  else if (a === 'inv-wa') { const r = await act('admin/invoice/whatsapp', { id: Number(b.dataset.id) }, '', { reload: false }); if (r?.link) dialog(`<h3>Facture ${esc(r.number)} par WhatsApp</h3><p style="margin:0">Le message contient le lien sécurisé vers la facture PDF. WhatsApp s’ouvre avec le message prêt : il reste à l’envoyer.</p><div class="st-ligne-btn"><a class="st-btn ok" href="${esc(r.link)}" target="_blank" rel="noopener" data-close>Ouvrir WhatsApp</a><button class="st-btn contour" data-close>Fermer</button></div>`); }
  else if (a === 'restock') await act('admin/restock', { id: Number(b.dataset.id) }, 'Articles remis en stock.');
  else if (a === 'link-stock') {
    const diff = O.stock.filter((s) => s.webStock !== Math.max(0, s.allocated - s.sold)); const n = diff.length;
    const liste = n ? `<ul style="margin:.8rem 0;padding:0;list-style:none;max-height:14rem;overflow:auto">${diff.map((s) => `<li style="display:flex;justify-content:space-between;gap:1rem;padding:.25rem 0;border-bottom:1px solid #e6dccb"><span>${esc(s.name)}</span><span>boutique en ligne ${s.webStock} → <b>${Math.max(0, s.allocated - s.sold)}</b></span></li>`).join('')}</ul>` : '';
    confirmDialog('Lier le stock à la boutique ?', `Le stock de cette répétition (« Boutique » − « Vendues ») devient le stock de la boutique en ligne${n ? ` : ${n} pièce(s) changent dans la boutique` : ''}. Ensuite, corriger le stock ici le corrige dans la boutique, et inversement. Les ventes d’essai baissent alors le vrai stock jusqu’à « Effacer les données de la répétition ».`, 'Lier le stock', async () => {
      const r = await act('admin/link-stock', { id: O.event.id }, ''); if (r) { succes = `Stock lié à la boutique${r.changed ? ` : ${r.changed} pièce(s) mises à jour dans la boutique en ligne` : ' (aucune différence à corriger)'}.`; render(); }
 }, { danger: false, extra: liste });
  }
  else if (a === 'new-rehearsal') {
    const now = Date.now(); const reel = O.events.find((e) => e.mode === 'live' && e.status !== 'closed');   // la répétition affiche la vraie date de l'événement (11 décembre), pas celle d'aujourd'hui
    await act('admin/event/create', { name: 'Répétition générale', slug: `repetition-${now}`, venue: reel?.venue || O.event?.venue || '', startsAt: reel?.startsAt ?? now, endsAt: reel?.endsAt ?? now + 6 * 3600000, mode: 'rehearsal', stockMode: 'shared' }, 'Répétition créée (brouillon) : son stock est celui de la boutique. Ouvrez-la.');
  }
  else if (a === 'open-event') {
    const id = Number(b.dataset.id); const cur = O.events.find((x) => x.id === id); const live = cur?.mode !== 'rehearsal';
    const allocation = O.settings.status === 'draft' && O.event && O.event.id === id ? Object.fromEntries(O.products.map((p) => [p.sku, Math.max(0, Math.min(p.webStock, Number(alloc[p.sku] ?? p.webStock)))])) : null;
    confirmDialog('Ouvrir l’événement ?', live ? (cur?.stockMode === 'shared' ? 'Le stock est <b>lié à la boutique en ligne</b> : aucune quantité n’est retirée du site. Chaque vente (ici ou en ligne) met à jour le même stock en direct, et une réservation validée retient la pièce des deux côtés, jusqu’au paiement (au plus 30 minutes après « commande prête »). Les invitées pourront réserver dès l’heure de début.' : 'Les quantités allouées vont être <b>retirées du stock de la boutique en ligne</b> pour la durée de l’événement. Les invitées pourront réserver dès l’heure de début.') : 'Mode répétition : le stock réel de la boutique n’est pas modifié.', 'Ouvrir', async () => { await act('admin/event/open', { id, allocation }, 'Événement ouvert.'); }, { danger: false });
  }
  else if (a === 'close-event') {
    const actives = O.counts.active || 0;
    confirmDialog('Clôturer l’événement ?', `${O.settings.stockMode === 'shared' ? 'Le stock est celui de la boutique : rien à rendre.' : 'Le stock non vendu sera rendu à la boutique (mode réel).'} ${actives ? `<b>${actives} réservation(s) active(s)</b> : traitez-les d’abord, ou forcez la clôture (elles seront annulées).` : 'Aucune réservation active.'}`, 'Clôturer', async (force) => { await act('admin/event/close', { id: O.event.id, force: !!force }, 'Événement clôturé.'); },
      { extra: actives ? '<label class="st-coche"><input type="checkbox" id="force"><span>Forcer la clôture (annule les réservations actives)</span></label>' : '' });
  }
  else if (a === 'reset-rehearsal') confirmDialog('Effacer la répétition ?', O.settings?.stockMode === 'shared' ? 'Toutes les réservations et ventes de test seront supprimées, et leurs pièces remises dans le stock de la boutique. Vos corrections de stock restent.' : 'Toutes les réservations et ventes de test seront supprimées (le stock réel n’a jamais été touché).', 'Effacer', async () => { await act('admin/event/reset-rehearsal', { id: O.event.id }, 'Données de la répétition effacées.'); });
  else if (a === 'purge-tokens') confirmDialog('Supprimer les jetons ?', 'Tous les pass de cet événement deviendront illisibles. Action irréversible.', 'Supprimer', async () => { const r = await act('admin/purge-tokens', { id: O.event.id }, '', { reload: false }); if (r) { succes = `${r.purged} jeton(s) supprimé(s).`; render(); } });
  else if (a === 'anonymize') confirmDialog('Anonymiser les invitées ?', 'Pour tous les événements clôturés : prénom remplacé par « Anonyme » ; nom, e-mail, téléphone, WhatsApp, notes internes et e-mails de la soirée effacés. Action irréversible : exportez d’abord ce dont vous avez besoin.', 'Anonymiser', async () => { const r = await act('admin/anonymize', { days: 0 }, '', { reload: false }); if (r) { succes = `${r.anonymized} commande(s) anonymisée(s).`; await load(); } });
});
root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.alloc) alloc[t.dataset.alloc] = Math.max(0, Math.floor(Number(t.value) || 0));
  else if (t.dataset.setalloc) await act('admin/allocate', { sku: t.dataset.setalloc, qty: Number(t.value) }, `Allocation de ${t.dataset.setalloc} mise à jour.`);
  else if (t.dataset.boutique || t.dataset.vendues || t.dataset.prix) ligneSku = t.dataset.boutique || t.dataset.vendues || t.dataset.prix;
  if (t.dataset.boutique) await act('admin/stock-soiree', { sku: t.dataset.boutique, boutique: Number(t.value) }, `${t.dataset.boutique} : « Boutique » corrigé.`);
  else if (t.dataset.vendues) await act('admin/stock-soiree', { sku: t.dataset.vendues, vendues: Number(t.value) }, `${t.dataset.vendues} : « Vendues » enregistré (aucun paiement créé).`);
  else if (t.dataset.prix) await act('admin/prix', { sku: t.dataset.prix, prix: t.value }, `${t.dataset.prix} : prix de vente mis à jour (boutique en ligne et vente privée).`);
  else if (t.id === 'qr-url') { qrUrl = t.value.trim(); render(); }
});
root.addEventListener('input', (e) => { if (e.target.id === 'rq') { q = e.target.value; render(); } });
root.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'form-event') {
    const g = (id) => $(`#${id}`).value;
    await act('admin/event/update', { id: O.event.id, name: g('e-name'), venue: g('e-venue'), startsAt: localToMs(g('e-start')), endsAt: localToMs(g('e-end')), readyMinutes: g('e-prep'), pickupMinutes: g('e-pickup'), prepAlertMinutes: g('e-pal'), prepMaxMinutes: g('e-pmax'), expiryWarnMinutes: g('e-warn'), cartInactiveMinutes: g('e-cart'), extensionMinutes: g('e-ext'), maxExtensions: g('e-maxext'), cashinAlertMinutes: g('e-alert'), pickupZones: g('e-zones').split(',').map((z) => z.trim()).filter(Boolean), helpOption: $('#e-help').checked, stockMode: $('#e-stock').value }, 'Réglages enregistrés.');
  } else if (e.target.id === 'form-secours') {
    await act('admin/manual-sale', { sku: $('#s-sku').value, qty: Number($('#s-qty').value), method: e.target.querySelector('[name="s-m"]:checked').value, firstName: $('#s-name').value, note: $('#s-note').value }, 'Vente de secours enregistrée (stock déduit, journalisée).');
  }
});

(async () => {
  me = await boot({ roles: ['administration'], titre: 'Administration', active: 'admin' });
  watchHors('Hors ligne — les données affichées ne sont plus à jour.');
  connectLive({ onRefresh: () => { if (dlg.hidden && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) load(tab === 'journal'); } });
  load(true);
})();
