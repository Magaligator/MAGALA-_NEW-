// /event/staff/preparation — file des commandes en temps réel (07/12/2026) :
//  · « À préparer » : une commande par ligne, bouton « Préparer la commande » sur la ligne et dans le détail (clic sur la ligne) ;
//  · « En préparation » : liste défilante, clic = commande en grand, puis « Commande prête » (message automatique à la cliente) ;
//  · « À déballer » : délai de retrait passé → la commande reste RÉSERVÉE ; « Remettre en stock » seulement après le déballage réel ;
//  · plus de zones de retrait à l'écran (emplacement unique par défaut côté serveur).
import { boot, api, ApiError, syncClock, connectLive, watchHors, son, esc, $, chf, heure, articlesHtml, chipsHtml, tempsHtml, tickTemps, chip, handle401, reste, notifHtml, notifAction, NOTIF_ACTS, mmss, serverNow } from './staff-common.js';

const root = $('#contenu');
let Q = { event: null, reservations: [] };
let tab = 'a-preparer'; let message = ''; let info = ''; let unseen = 0; const busy = new Set(); let ME = null;
let ouvert = null;   // commande affichée en grand (id)
// « Commande prête » n'est possible qu'après avoir ouvert la commande au moins une fois (09/12/2026) — mémorisé sur cet appareil
const CLE_VUES = 'mg.prep.consultees';
const consultees = (() => { try { return new Set(JSON.parse(localStorage.getItem(CLE_VUES) || '[]')); } catch { return new Set(); } })();
// clé = numéro + heure de création : une commande d'une autre soirée (ou d'une démo relancée) qui reprend le même numéro reste grise (10/12/2026)
const cleVue = (id) => { const r = Q.reservations.find((x) => x.id === id); return r ? `${r.id}:${r.createdAt}` : String(id); };
function marquerConsultee(id) { const k = cleVue(id); if (consultees.has(k)) return; consultees.add(k); try { localStorage.setItem(CLE_VUES, JSON.stringify([...consultees].slice(-300))); } catch { /* navigation privée */ } }
const estConsultee = (id) => consultees.has(cleVue(id));
const pretBloque = (r) => !estConsultee(r.id);
const AIDE_CONSULTER = 'Ouvrez d’abord la commande pour vérifier les articles';

const groupes = () => ({
  'a-deballer': Q.reservations.filter((r) => r.prepState === 'return_required'),
  'a-preparer': Q.reservations.filter((r) => r.prepState === 'pending' && ['active', 'consumed'].includes(r.state)),
  'en-preparation': Q.reservations.filter((r) => r.prepState === 'preparing' && ['active', 'consumed'].includes(r.state)),
  prets: Q.reservations.filter((r) => r.prepState === 'ready' && ['active', 'consumed'].includes(r.state)),
});
const LIBELLES = { 'a-deballer': 'À déballer', 'a-preparer': 'À préparer', 'en-preparation': 'En préparation', prets: 'Commandes prêtes' };
const nbArticles = (r) => r.items.reduce((n, i) => n + i.qty, 0);
const dis = (r) => (busy.has(r.id) ? 'disabled' : '');

/** Boutons d'une commande, selon son étape (mêmes boutons sur la ligne et dans le détail) */
function actions(r, { compact = false } = {}) {
  const retour = r.prepState === 'return_required';
  if (retour) {
    const enCaisse = r.payState === 'in_progress'; const paye = r.payState === 'paid';
    const pourquoi = r.unpackAt ? `Délai de retrait passé : la cliente a été prévenue (10 minutes pour venir régler). Les pièces restent <b>réservées</b> tant que vous n’avez pas déballé le paquet.`
      : r.state === 'cancelled' ? 'La commande a été annulée.' : r.payState === 'refunded' ? 'La commande a été remboursée.' : 'La réservation est terminée.';
    return `<div class="st-bandeau rouge">${pourquoi}</div>
      ${enCaisse ? '<div class="st-bandeau or">Paiement en cours à la caisse : ne pas déballer.</div>' : ''}
      <button type="button" class="st-btn danger plein" data-act="return" data-id="${r.id}" ${dis(r)} ${enCaisse || paye ? 'disabled' : ''}>Remettre en stock</button>
      <small class="pr-aide">À toucher seulement une fois le paquet déballé et les pièces rangées : elles redeviennent alors disponibles.</small>`;
  }
  if (r.prepState === 'pending') return `<button type="button" class="st-btn plein" data-act="claim" data-id="${r.id}" ${dis(r)}>Préparer la commande</button>`;
  if (r.prepState === 'preparing') {
    return `${compact ? '' : `<div class="st-bandeau or">En préparation${r.claimedByName ? ` — ${esc(r.claimedByName)}` : ''} : vérifier chaque article, emballage MAGALAÏ, étiquette amovible <b>${esc(r.firstName)} · ${esc(r.ref)}</b>.</div>`}
      <button type="button" class="st-btn ok plein" data-act="ready" data-id="${r.id}" ${dis(r)} ${pretBloque(r) ? `disabled title="${AIDE_CONSULTER}"` : ''}>Commande prête</button>
      ${!compact && ME && (r.claimedBy === ME.id || ME.roles.includes('administration')) ? `<button type="button" class="st-btn contour petit" data-act="release" data-id="${r.id}" ${dis(r)}>Rendre la commande (un collègue la reprendra)</button>` : ''}`;
  }
  if (r.prepState === 'ready') {
    return `${r.payState === 'unpaid' ? `<small class="pr-aide">La cliente est prévenue automatiquement${r.notifyPref === 'whatsapp' && r.waAuto ? ' sur WhatsApp' : ' par e-mail'} : « Bonne nouvelle ! Votre sélection MAGALAÏ est prête… »</small>` : ''}
      ${notifHtml(r)}
      ${r.handoverState === 'handed_over' || compact ? '' : `<button type="button" class="st-btn contour petit" data-act="unready" data-id="${r.id}">Annuler « prête »</button>`}`;
  }
  return '';
}

/** Une commande en grand (détail) */
function detail(r) {
  const paye = r.payState === 'paid';
  return `<article class="st-carte pr-grand ${r.prepState === 'return_required' ? 'retour' : r.prepState}${paye ? ' paid' : ''}" data-id="${r.id}">
    <div class="st-tete-carte"><div><h3 class="st-prenom">${esc(r.firstName)} ${esc(r.lastName || '')}</h3><span class="st-ref" aria-label="Numéro de commande">${esc(r.ref)}</span>${r.sellerName ? `<small class="pr-vendeuse">Vendeuse : ${esc(r.sellerName)}</small>` : ''}</div><img class="st-qr-mini" src="/event/api/staff/order-qr.svg?id=${r.id}" width="72" height="72" alt="QR du numéro de commande ${esc(r.ref)}">${tempsHtml(r, { alerteMin: Q.event?.prepAlertMinutes, maxMin: Q.event?.prepMaxMinutes })}</div>
    ${chipsHtml(r)}
    ${r.internalNote ? `<div class="st-bandeau or" role="note">Note : ${esc(r.internalNote)}</div>` : ''}
    ${r.helpRequested ? '<div class="st-bandeau rouge">Demande d’aide : la cliente est attendue à l’espace Caisse MAGALAÏ (aucun déplacement vers elle).</div>' : ''}
    ${r.items.length > 2 ? articlesHtml(r.items).replace('class="st-articles"', 'class="st-articles defile" tabindex="0" aria-label="Articles de la commande (faire défiler)"') + `<p class="pr-defile-aide">${r.items.length} articles · faites défiler la liste pour tous les voir</p>` : articlesHtml(r.items)}
    <div class="st-total"><span>${nbArticles(r)} article(s) · ${paye ? 'payée' : 'à régler'}</span><b>${chf(r.totalCents)}</b></div>
    ${actions(r)}</article>`;
}

/** Une ligne de la liste : toute la ligne ouvre le détail ; le bouton agit directement */
function ligne(r) {
  const urgent = r.state === 'active' && r.payState === 'unpaid' && r.expiresAt && reste(r) < 300000;
  const noms = r.items.map((i) => `${esc(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ''}`).join(', ');
  const bouton = r.prepState === 'pending' ? `<button type="button" class="st-btn plein" data-act="claim" data-id="${r.id}" ${dis(r)}>Préparer la commande</button>`
    : r.prepState === 'preparing' ? (pretBloque(r) ? `<button type="button" class="st-btn gris plein pr-a-ouvrir" data-ouvrir="${r.id}" title="${AIDE_CONSULTER}">Commande prête<small>ouvrez d’abord la commande</small></button>` : `<button type="button" class="st-btn ok plein" data-act="ready" data-id="${r.id}" ${dis(r)}>Commande prête</button>`)
    : r.prepState === 'return_required' ? `<button type="button" class="st-btn danger plein" data-act="return" data-id="${r.id}" ${dis(r)} ${['in_progress', 'paid'].includes(r.payState) ? 'disabled' : ''}>Remettre en stock</button>` : '';
  const temps = r.prepState === 'return_required' && r.unpackAt && r.state === 'active' ? `<span class="pr-temps" data-expire-l="${r.expiresAt}">${mmss(r.expiresAt - serverNow())}</span>`
    : r.prepState === 'ready' && r.expiresAt && r.state === 'active' ? `<span class="pr-temps" data-expire-l="${r.expiresAt}">${mmss(r.expiresAt - serverNow())}</span>`
    : `<span class="pr-temps doux" data-depuis-l="${r.createdAt}">${mmss(serverNow() - r.createdAt)}</span>`;
  return `<li class="pr-ligne${urgent ? ' urgent' : ''}${r.prepState === 'return_required' ? ' retour' : ''}">
    <button type="button" class="pr-ouvrir" data-ouvrir="${r.id}" aria-label="Voir la commande ${esc(r.ref)} de ${esc(r.firstName)} en grand">
      <span class="pr-ref">${esc(r.ref)}</span><span class="pr-nom">${esc(r.firstName)} ${esc(r.lastName || '')}${r.helpRequested ? ' <i class="pr-aide-i">aide</i>' : ''}</span>
      <span class="pr-art">${nbArticles(r)} article(s) · ${noms}</span><span class="pr-prix">${chf(r.totalCents)}</span>${temps}
    </button>${bouton}</li>`;
}

function render() {
  const g = groupes(); const liste = g[tab]; const scrollListe = root.querySelector('.pr-liste')?.scrollTop || 0;
  const onglets = Object.keys(LIBELLES).map((k) => `<button type="button" role="tab" class="st-onglet${k === 'a-deballer' && g[k].length ? ' alerte' : ''}" aria-selected="${tab === k}" data-tab="${k}">${LIBELLES[k]}<span class="n">${g[k].length}</span></button>`).join('');
  const vide = tab === 'a-preparer' ? 'Aucune commande à préparer pour le moment.' : tab === 'a-deballer' ? 'Aucun paquet à déballer.' : tab === 'en-preparation' ? 'Aucune commande en préparation.' : 'Aucune commande prête.';
  const corps = !liste.length ? `<p class="st-vide">${vide}</p>`
    : tab === 'prets' ? `<div class="st-liste deux">${liste.map(detail).join('')}</div>`
    : `<ul class="pr-liste" aria-label="${LIBELLES[tab]}">${liste.map(ligne).join('')}</ul>`;
  const r = ouvert != null ? Q.reservations.find((x) => x.id === ouvert) : null;
  if (ouvert != null && !r) ouvert = null;
  root.innerHTML = `<div class="st-titre"><h2>Préparation</h2><div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap">${unseen ? chip(`${unseen} nouvelle(s)`, 'or') : ''}<button type="button" class="st-btn contour petit" id="son" aria-pressed="${son.actif}">${son.voulu ? (son.actif ? 'Son activé' : 'Son : touchez pour activer') : 'Activer le son'}</button></div></div>
    ${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}${info ? `<p class="st-succes" role="status">${esc(info)}</p>` : ''}
    ${Q.event && Q.event.phase === 'closed' ? '<p class="st-bandeau or">L’événement est clôturé.</p>' : ''}
    <div class="st-onglets grille" role="tablist" aria-label="Files">${onglets}</div>
    <div role="tabpanel">${corps}</div>
    ${r ? `<div class="pr-voile" data-fermer="1"><div class="pr-fenetre" role="dialog" aria-modal="true" aria-label="Commande ${esc(r.ref)}"><button type="button" class="pr-fermer" data-fermer="1" aria-label="Fermer">×</button>${detail(r)}</div></div>` : ''}`;
  const l = root.querySelector('.pr-liste'); if (l) l.scrollTop = scrollListe;
  // on ne bloque le défilement de la page que si la fenêtre est bien PAR-DESSUS (styles chargés) : sinon la page resterait figée (11/12/2026)
  const voile = root.querySelector('.pr-voile');
  document.documentElement.style.overflow = voile && getComputedStyle(voile).position === 'fixed' ? 'hidden' : '';
  document.title = `${unseen ? `(${unseen}) ` : ''}${g['a-deballer'].length ? '⚠ ' : ''}Préparation — MAGALAÏ`;
}

async function refresh() {
  try {
    const q = await api('staff/queue'); Q = q; syncClock(q.event?.serverNow); message = '';
    if (tab === 'a-preparer' && !document.hidden) unseen = 0;
    render();
  } catch (e) { if (handle401(e)) return; message = e instanceof ApiError && e.code === 'network' ? 'Réseau indisponible : la file n’est plus actualisée.' : e.message; render(); }
}
async function act(kind, id) {
  if (kind === 'ready' && !estConsultee(id)) { message = AIDE_CONSULTER + ', puis touchez « Commande prête ».'; ouvert = id; marquerConsultee(id); render(); return; }
  busy.add(id); message = ''; info = ''; render();
  try {
    if (NOTIF_ACTS.includes(kind)) info = await notifAction(kind, id);
    else if (kind === 'release') { await api('staff/release', { method: 'POST', body: { id }, staff: true }); ouvert = null; tab = 'a-preparer'; info = 'Commande rendue : elle attend à nouveau dans « À préparer ».'; }
    else if (kind === 'claim') { await api('staff/claim', { method: 'POST', body: { id }, staff: true }); ouvert = null; tab = 'en-preparation'; info = 'Commande passée « En préparation ».'; }
    else if (kind === 'ready') { await api('staff/ready', { method: 'POST', body: { id }, staff: true }); ouvert = null; tab = 'prets'; info = `Commande prête : la cliente est prévenue automatiquement${Q.reservations.find((x) => x.id === id)?.notifyPref === 'whatsapp' && Q.reservations.find((x) => x.id === id)?.waAuto ? ' sur WhatsApp' : ''}.`; }
    else if (kind === 'unready') await api('staff/unready', { method: 'POST', body: { id }, staff: true });
    else if (kind === 'return') { await api('staff/return', { method: 'POST', body: { id }, staff: true }); ouvert = null; info = 'Remis en stock : les pièces sont de nouveau disponibles.'; }
  } catch (e) { if (handle401(e)) return; message = e.message; }
  busy.delete(id); await refresh();
}

root.addEventListener('click', async (e) => {
  if (e.target.dataset?.fermer) { ouvert = null; render(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fermer) { ouvert = null; render(); }
  else if (b.dataset.ouvrir) { ouvert = Number(b.dataset.ouvrir); marquerConsultee(ouvert); render(); root.querySelector('.pr-fermer')?.focus(); }
  else if (b.dataset.tab) { tab = b.dataset.tab; ouvert = null; if (tab === 'a-preparer') unseen = 0; render(); }
  else if (b.dataset.act) act(b.dataset.act, Number(b.dataset.id));
  else if (b.id === 'son') { await son.basculer(); render(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ouvert != null) { ouvert = null; render(); } });

function tickLignes() {
  tickTemps(root);
  for (const el of root.querySelectorAll('[data-expire-l]')) el.textContent = mmss(Number(el.dataset.expireL) - serverNow());
  for (const el of root.querySelectorAll('[data-depuis-l]')) el.textContent = mmss(serverNow() - Number(el.dataset.depuisL));
}

(async () => {
  ME = (await boot({ roles: ['preparation'], titre: 'Préparation', active: 'preparation' })).user;
  watchHors('Hors ligne — la file n’est plus actualisée. Ne vous fiez pas à l’écran tant que la connexion n’est pas revenue.');
  connectLive({
    onRaw: (s) => { if (s.kind === 'new_reservation') { if (tab !== 'a-preparer' || document.hidden) unseen++; son.bip(); } else if (s.kind === 'return_required') son.bip(true); },
    onRefresh: refresh,
  });
  setInterval(tickLignes, 1000);
  refresh();
})();
