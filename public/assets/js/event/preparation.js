// /event/staff/preparation — file des réservations en temps réel : prendre en charge, préparer, « paquet prêt », remettre en stock
import { boot, api, ApiError, syncClock, connectLive, watchHors, son, esc, $, chf, heure, articlesHtml, chipsHtml, tempsHtml, tickTemps, chip, handle401, reste, notifHtml, notifAction, NOTIF_ACTS } from './staff-common.js';

const root = $('#contenu');
let Q = { event: null, zones: [], reservations: [] };
let tab = 'a-preparer'; let message = ''; let info = ''; let unseen = 0; let busy = new Set(); let ME = null;
const zoneChoisie = new Map(); const vus = new Set();
let derniereZone = (() => { try { return localStorage.getItem('mg.staff.zone') || ''; } catch { return ''; } })();

const groupes = () => ({
  'a-deballer': Q.reservations.filter((r) => r.prepState === 'return_required'),
  'a-preparer': Q.reservations.filter((r) => r.prepState === 'pending' && ['active', 'consumed'].includes(r.state)),
  'en-preparation': Q.reservations.filter((r) => r.prepState === 'preparing' && ['active', 'consumed'].includes(r.state)),
  prets: Q.reservations.filter((r) => r.prepState === 'ready' && ['active', 'consumed'].includes(r.state)),
});
const LIBELLES = { 'a-deballer': 'À déballer', 'a-preparer': 'À préparer', 'en-preparation': 'En préparation', prets: 'Paquets prêts' };

function carte(r) {
  const urgent = r.state === 'active' && r.payState === 'unpaid' && r.expiresAt && reste(r) < 300000;   // moins de 5 min (horloge serveur) ; l'échéance réelle reste décidée par le serveur
  const retour = r.prepState === 'return_required'; const paye = r.payState === 'paid';
  const zones = Q.zones.length ? Q.zones : ['Zone A'];
  const z = zoneChoisie.get(r.id) || r.pickupLocation || derniereZone || zones[0];
  let actions = '';
  if (retour) actions = `<div class="st-bandeau rouge">À déballer / remettre en stock — ${r.state === 'expired' ? 'la réservation a expiré' : 'la réservation a été annulée'}. Ne remettez pas ce paquet à la cliente sans nouvelle validation de disponibilité.</div>
    <button type="button" class="st-btn danger plein" data-act="return" data-id="${r.id}" ${busy.has(r.id) ? 'disabled' : ''}>Remettre en stock</button>`;
  else if (r.prepState === 'pending') actions = `<button type="button" class="st-btn plein" data-act="claim" data-id="${r.id}" ${busy.has(r.id) ? 'disabled' : ''}>Prendre en charge</button>`;
  else if (r.prepState === 'preparing') actions = `<div class="st-bandeau or">En préparation${r.claimedByName ? ` — ${esc(r.claimedByName)}` : ''} : vérifier chaque article, emballage Magalaï, étiquette amovible <b>${esc(r.firstName)} · ${esc(r.ref)}</b>.</div>
    <fieldset class="st-champ" style="border:0;padding:0;margin:.2rem 0"><legend>Zone de retrait</legend><div class="st-radios" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))">${zones.map((x) => `<label class="st-radio"><input type="radio" name="zone-${r.id}" value="${esc(x)}" data-zone="${r.id}" ${x === z ? 'checked' : ''}>${esc(x)}</label>`).join('')}</div></fieldset>
    <button type="button" class="st-btn ok plein" data-act="ready" data-id="${r.id}" ${busy.has(r.id) ? 'disabled' : ''}>Paquet prêt</button>
    ${ME && (r.claimedBy === ME.id || ME.roles.includes('administration')) ? `<button type="button" class="st-btn contour petit" data-act="release" data-id="${r.id}" ${busy.has(r.id) ? 'disabled' : ''}>Rendre la commande (un collègue la reprendra)</button>` : ''}`;
  else if (r.prepState === 'ready') actions = `<div class="st-lieu">Paquet prêt — emplacement : ${esc(r.pickupLocation || '—')}</div>
    ${notifHtml(r)}
    ${r.handoverState === 'handed_over' ? '' : `<button type="button" class="st-btn contour petit" data-act="unready" data-id="${r.id}">Annuler « prêt »</button>`}`;
  return `<article class="st-carte ${retour ? 'retour' : r.prepState}${paye ? ' paid' : ''}${urgent ? ' urgent' : ''}" data-id="${r.id}">
    <div class="st-tete-carte"><div><h3 class="st-prenom">${esc(r.firstName)} ${esc(r.lastName || '')}</h3><span class="st-ref" aria-label="Numéro de commande">${esc(r.ref)}</span></div><img class="st-qr-mini" src="/event/api/staff/order-qr.svg?id=${r.id}" width="64" height="64" alt="QR du numéro de commande ${esc(r.ref)}">${tempsHtml(r, { alerteMin: Q.event?.prepAlertMinutes, maxMin: Q.event?.prepMaxMinutes })}</div>
    ${chipsHtml(r)}
    ${r.internalNote ? `<div class="st-bandeau or" role="note">Note : ${esc(r.internalNote)}</div>` : ''}
    ${r.helpRequested ? '<div class="st-bandeau rouge">Demande d’aide : la cliente est attendue à l’espace Magalaï (aucun déplacement vers elle).</div>' : ''}
    ${articlesHtml(r.items)}
    <div class="st-total"><span>${r.items.reduce((n, i) => n + i.qty, 0)} article(s) · ${paye ? 'payée' : 'à régler'}</span><b>${chf(r.totalCents)}</b></div>
    ${actions}</article>`;
}

function render() {
  const g = groupes(); const scroll = window.scrollY;
  const onglets = Object.keys(LIBELLES).map((k) => `<button type="button" role="tab" class="st-onglet${k === 'a-deballer' && g[k].length ? ' alerte' : ''}" aria-selected="${tab === k}" data-tab="${k}">${LIBELLES[k]}<span class="n">${g[k].length}</span></button>`).join('');
  const liste = g[tab];
  root.innerHTML = `<div class="st-titre"><h2>Préparation</h2><div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap">${unseen ? chip(`${unseen} nouvelle(s)`, 'or') : ''}<button type="button" class="st-btn contour petit" id="son" aria-pressed="${son.actif}">${son.voulu ? (son.actif ? 'Son activé' : 'Son : touchez pour activer') : 'Activer le son'}</button></div></div>
    ${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}${info ? `<p class="st-succes" role="status">${esc(info)}</p>` : ''}
    ${Q.event && Q.event.phase === 'closed' ? '<p class="st-bandeau or">L’événement est clôturé.</p>' : ''}
    <div class="st-onglets grille" role="tablist" aria-label="Files">${onglets}</div>
    <div class="st-liste deux" role="tabpanel">${liste.length ? liste.map(carte).join('') : `<p class="st-vide">${tab === 'a-preparer' ? 'Aucune réservation à préparer pour le moment.' : tab === 'a-deballer' ? 'Aucun paquet à déballer.' : 'Rien ici pour le moment.'}</p>`}</div>`;
  window.scrollTo(0, scroll);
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
  busy.add(id); message = ''; info = ''; render();
  try {
    if (NOTIF_ACTS.includes(kind)) info = await notifAction(kind, id);
    else if (kind === 'release') { await api('staff/release', { method: 'POST', body: { id }, staff: true }); tab = 'a-preparer'; info = 'Commande rendue : elle attend à nouveau dans « À préparer ».'; }
    else if (kind === 'claim') { await api('staff/claim', { method: 'POST', body: { id }, staff: true }); tab = 'en-preparation'; }   // la carte suit l'étape : on bascule sur « En préparation »
    else if (kind === 'ready') { const loc = zoneChoisie.get(id) || derniereZone || Q.zones[0]; await api('staff/ready', { method: 'POST', body: { id, location: loc }, staff: true }); derniereZone = loc; try { localStorage.setItem('mg.staff.zone', loc); } catch { /* */ } tab = 'prets'; }
    else if (kind === 'unready') await api('staff/unready', { method: 'POST', body: { id }, staff: true });
    else if (kind === 'return') await api('staff/return', { method: 'POST', body: { id }, staff: true });
  } catch (e) { if (handle401(e)) return; message = e.message; }
  busy.delete(id); await refresh();
}

root.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; if (tab === 'a-preparer') unseen = 0; render(); }
  else if (b.dataset.act) act(b.dataset.act, Number(b.dataset.id));
  else if (b.id === 'son') { await son.basculer(); render(); }
});
root.addEventListener('change', (e) => { if (e.target.dataset.zone) zoneChoisie.set(Number(e.target.dataset.zone), e.target.value); });

(async () => {
  ME = (await boot({ roles: ['preparation'], titre: 'Préparation', active: 'preparation' })).user;
  watchHors('Hors ligne — la file n’est plus actualisée. Ne vous fiez pas à l’écran tant que la connexion n’est pas revenue.');
  connectLive({
    onRaw: (s) => { if (s.kind === 'new_reservation') { if (tab !== 'a-preparer' || document.hidden) unseen++; son.bip(); } else if (s.kind === 'return_required') son.bip(true); },
    onRefresh: refresh,
  });
  setInterval(() => tickTemps(root), 1000);
  refresh();
})();
