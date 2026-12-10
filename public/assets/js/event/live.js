// /event/live — MAGALAÏ Live : la soirée en direct pour la fondatrice (rôle administration).
// Lecture d'un instantané calculé par le serveur (aucun calcul de chiffre ici) ; actions limitées et journalisées :
// prolonger (avec motif), note interne / signalement à l'équipe, renvoi d'un e-mail. Jamais de modification de panier ni de relance automatique.
import { boot, api, ApiError, syncClock, connectLive, watchHors, esc, $, chf, heure, handle401, serverNow, mmss } from './staff-common.js';

const root = $('#contenu');
let S = null; let tab = 'soiree'; let message = ''; let info = ''; let filtre = ''; let ouvert = null; let majA = 0; let enAttente = false; let busy = false;
const ONGLETS = [['soiree', 'Ma soirée'], ['invitees', 'Invitées'], ['paniers', 'Paniers'], ['commandes', 'Commandes'], ['alertes', 'Alertes'], ['stats', 'Stats']];
const STATUT = { sans_selection: 'Sans sélection', selection: 'Sélection en cours', panier_inactif: 'Panier inactif', reservee: 'Réservée', preparation: 'En préparation', prete: 'Prête, non payée', deballer: 'Délai passé — à déballer', encaissement: 'Encaissement', payee: 'Payée', remise: 'Remise', expiree: 'Expirée', annulee: 'Annulée', remboursee: 'Remboursée' };
const TON = { selection: 'or', panier_inactif: 'gris', reservee: 'bord', preparation: 'bord', prete: 'vert', deballer: 'rouge', encaissement: 'or', payee: 'vert', remise: 'vert', expiree: 'rouge', annulee: 'gris', remboursee: 'gris', sans_selection: '' };
const METH = { card: 'Carte', twint: 'TWINT', cash: 'Espèces' };
const qui = (a) => `${esc(a.ref || '')}${a.firstName ? ' · ' + esc(a.firstName) : ''}`;
const ALERTE = {
  prep_long: (a) => `${qui(a)} — attend la préparation depuis ${a.minutes} min`,
  echeance: (a) => `${qui(a)} — échéance dans ${a.minutes} min (prête, non payée)`,
  whatsapp_a_envoyer: (a) => `${qui(a)} — WhatsApp « prête » pas encore envoyé (${a.minutes} min)`,
  encaissement_long: (a) => `${qui(a)} — encaissement en cours depuis ${a.minutes} min`,
  a_deballer: (a) => `${qui(a)} — paquet à déballer / remettre en stock`,
  envoi_echoue: (a) => `${qui(a)} — échec d’envoi (${a.channel === 'email' ? 'e-mail' : 'WhatsApp'})`,
  stock_epuise_convoite: (a) => `${esc(a.name)} — épuisée, encore dans ${a.carts} panier(s)`,
  stock_convoite: (a) => `${esc(a.name)} — ${a.available} disponible(s) pour ${a.carts} panier(s)`,
  file_longue: (a) => `${a.n} commandes attendent la préparation`,
};
const chipL = (txt, ton = '') => `<span class="st-chip ${ton}">${esc(txt)}</span>`;
const depuis = (ms) => { if (!ms) return '—'; const m = Math.max(0, Math.round((serverNow() - ms) / 60000)); return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const tuile = (titre, valeur, sous = '', cls = '') => `<div class="lv-tuile ${cls}"><small>${titre}</small><b>${valeur}</b>${sous ? `<span>${sous}</span>` : ''}</div>`;

// ------------------------------------------------------------------ onglets
function soiree() {
  const c = S.counters; const al = S.alerts.filter((a) => a.level !== 'info');
  return `<div class="lv-kpis">
    ${tuile('CA encaissé', chf(c.revenue.caCents), c.revenue.refundedCents ? `dont remboursé : ${chf(c.revenue.refundedCents)} (déjà déduit)` : 'paiements confirmés à la caisse', 'or large')}
    ${tuile('Commandes payées', c.revenue.paidOrders, c.revenue.averageCents != null ? `panier moyen ${chf(c.revenue.averageCents)}` : 'panier moyen : —')}
    ${tuile('Conversion', c.conversion.pct != null ? `${c.conversion.pct} %` : '—', `${c.conversion.paidGuests} invitée(s) ayant payé sur ${c.conversion.identified} identifiée(s)`)}
    ${tuile('Invitées identifiées', c.guests.identified, `${c.guests.active} active(s) (${S.settings.cartInactiveMinutes} min) · ${c.guests.withoutSelection} sans sélection`)}
    ${tuile('Paniers ouverts', c.carts.open, `${c.carts.pairs} paire(s) · ${chf(c.carts.valueCents)} non encaissés · ${c.carts.inactive} inactif(s)`)}
    ${tuile('Paires', `${c.pairs.sold} vendue(s)`, `${c.pairs.reserved} réservée(s), pas encore payées`)}
  </div>
  <section class="lv-bloc"><h3>Commandes en cours</h3><div class="lv-etapes">
    ${[['reservee', 'À préparer'], ['preparation', 'En préparation'], ['prete', 'Prêtes, non payées'], ['encaissement', 'À la caisse'], ['payee', 'Payées'], ['remise', 'Remises']].map(([k, l]) => `<button type="button" class="lv-etape ${TON[k]}" data-statut="${k}"><b>${c.orders[k]}</b><small>${l}</small></button>`).join('')}
  </div>${c.orders.expiree || c.orders.annulee ? `<p class="lv-note">${c.orders.expiree} expirée(s) · ${c.orders.annulee} annulée(s)${c.orders.remboursee ? ` · ${c.orders.remboursee} remboursée(s)` : ''}</p>` : ''}</section>
  <section class="lv-bloc"><h3>À surveiller ${al.length ? `<span class="lv-badge">${al.length}</span>` : ''}</h3>${al.length ? `<ul class="lv-alertes">${al.slice(0, 4).map(alerteLi).join('')}</ul>${al.length > 4 ? '<button type="button" class="st-lien" data-tab="alertes">Voir toutes les alertes</button>' : ''}` : '<p class="st-vide">Rien d’urgent. Profitez de la soirée.</p>'}</section>`;
}
function invitees() {
  const f = filtre.trim().toLowerCase(); const list = S.guests.filter((g) => !f || `${g.firstName} ${g.lastName} ${g.orders.map((o) => o.ref).join(' ')}`.toLowerCase().includes(f));
  return `${recherche('Prénom, nom ou numéro de commande')}
    <p class="lv-note">${S.guests.length} invitée(s) identifiée(s) — adresses e-mail masquées.</p>
    <ul class="lv-liste">${list.map((g) => `<li class="lv-ligne"><div class="lv-l1"><b>${esc(g.firstName)} ${esc(g.lastName)}</b>${chipL(STATUT[g.status] || g.status, TON[g.status])}</div>
      <div class="lv-l2"><span>${esc(g.email)}</span><span>${g.active ? 'active' : 'inactive'} · ${depuis(g.lastActivityAt)}</span></div>
      ${g.cartPairs ? `<div class="lv-l2"><span>Panier : ${g.cartPairs} paire(s) · ${chf(g.cartCents)}</span></div>` : ''}
      ${g.orders.length ? `<div class="lv-l2">${g.orders.map((o) => `<button type="button" class="lv-ref" data-ouvrir="${o.id}">${esc(o.ref)} · ${esc(STATUT[o.status] || o.status)}</button>`).join('')}${g.paidCents ? `<span>payé ${chf(g.paidCents)}</span>` : ''}</div>` : ''}</li>`).join('') || '<li class="st-vide">Aucune invitée pour le moment.</li>'}</ul>`;
}
function paniers() {
  return `<p class="lv-note">Un panier ne réserve rien : seule la validation réserve. Valeur affichée à part du CA. Inactif = sans changement depuis ${S.settings.cartInactiveMinutes} min.</p>
    <ul class="lv-liste">${S.carts.map((c) => `<li class="lv-ligne${c.inactive ? ' inactif' : ''}"><div class="lv-l1"><b>${esc(c.guest)}</b>${c.inactive ? chipL('Inactif', 'gris') : chipL('En cours', 'or')}</div>
      <ul class="lv-articles">${c.items.map((i) => `<li><span>${esc(i.name)} × ${i.qty}</span><span>${chf(i.qty * i.unitCents)}${i.available < i.qty ? ` <em class="lv-manque">${i.available ? `${i.available} dispo.` : 'épuisée'}</em>` : ''}</span></li>`).join('')}</ul>
      <div class="lv-l2"><span>${c.pairs} paire(s) · <b>${chf(c.valueCents)}</b></span><span>modifié ${depuis(c.updatedAt)}</span></div></li>`).join('') || '<li class="st-vide">Aucun panier ouvert.</li>'}</ul>`;
}
function commandes() {
  const f = filtre.trim().toLowerCase();
  const list = S.orders.filter((o) => (!f || `${o.firstName} ${o.lastName} ${o.ref} ${STATUT[o.status]}`.toLowerCase().includes(f)));
  return `${recherche('Prénom, nom, numéro ou statut (ex. : prête)')}<ul class="lv-liste">${list.map(commande).join('') || '<li class="st-vide">Aucune commande.</li>'}</ul>`;
}
function notifLigne(o) {
  const n = o.notifications || {}; const out = [];
  if (n.email) out.push(`E-mail ${n.email.status === 'sent' ? (n.email.error ? 'simulé (non reçu)' : 'envoyé') : n.email.status === 'failed' ? 'en échec' : n.email.status === 'queued' ? 'en file' : esc(n.email.status)}`);
  if (o.notifyPref === 'whatsapp') out.push(`WhatsApp ${!n.whatsapp ? 'à venir' : { queued: n.whatsapp.automatic ? 'en cours d’envoi' : 'à envoyer', opened: 'ouvert, envoi à confirmer', sent: n.whatsapp.deliveredAt ? 'livré' : n.whatsapp.by === 'WhatsApp Cloud' ? 'accepté par WhatsApp' : 'envoyé', failed: 'impossible', skipped: 'annulé' }[n.whatsapp.status] || esc(n.whatsapp.status)}`);
  return out.join(' · ');
}
function commande(o) {
  const open = ouvert === o.id; const peutProlonger = o.status === 'prete' && o.extendedCount < o.maxExtensions;
  const temps = o.status === 'prete' && o.expiresAt ? `<span class="lv-temps${o.expiresAt - serverNow() < S.settings.expiryWarnMinutes * 60000 ? ' court' : ''}" data-expire="${o.expiresAt}">${mmss(o.expiresAt - serverNow())}</span>` : ['reservee', 'preparation'].includes(o.status) ? `<span class="lv-temps attente">${depuis(o.createdAt).replace('il y a ', '')}</span>` : '';
  return `<li class="lv-ligne commande${open ? ' ouverte' : ''}" id="cmd-${o.id}"><button type="button" class="lv-tete" data-ouvrir="${o.id}" aria-expanded="${open}">
      <span class="lv-l1"><b>${esc(o.ref)} · ${esc(o.firstName)} ${esc(o.lastName)}</b>${chipL(STATUT[o.status] || o.status, TON[o.status])}</span>
      <span class="lv-l2"><span>${o.pairs} paire(s) · ${chf(o.totalCents)}</span>${temps}</span></button>
    ${open ? `<div class="lv-detail">
      <ul class="lv-articles">${o.items.map((i) => `<li><span>${esc(i.name)} × ${i.qty}</span></li>`).join('')}</ul>
      <p class="lv-note">Validée ${heure(o.createdAt)}${o.claimedByName ? ` · préparée par ${esc(o.claimedByName)}` : ''}${o.readyAt ? ` · prête ${heure(o.readyAt)}` : ''}${o.expiresAt && o.status === 'prete' ? ` · à récupérer avant ${heure(o.expiresAt)}${o.extendedCount ? ' (prolongée)' : ''}` : ''}${o.paidAt ? ` · payée ${heure(o.paidAt)}` : ''}</p>
      ${notifLigne(o) ? `<p class="lv-note">Messages : ${notifLigne(o)}</p>` : ''}
      <label class="st-motif"><span>Note pour l’équipe (visible en préparation et à la caisse, jamais par la cliente)</span><textarea id="note-${o.id}" rows="2" maxlength="300">${esc(o.internalNote)}</textarea></label>
      <div class="st-ligne-btn"><button type="button" class="st-btn contour" data-act="note" data-id="${o.id}" ${busy ? 'disabled' : ''}>Enregistrer la note</button>
        ${['reservee', 'preparation', 'prete', 'expiree'].includes(o.status) ? `<button type="button" class="st-btn contour" data-act="resend" data-id="${o.id}" ${busy ? 'disabled' : ''}>Renvoyer le dernier e-mail</button>` : ''}</div>
      ${peutProlonger ? `<label class="st-motif"><span>Motif de la prolongation (journalisé)</span><input id="motif-${o.id}" maxlength="120" autocomplete="off" placeholder="Ex. : la cliente est au discours"></label>
        <button type="button" class="st-btn plein" data-act="extend" data-id="${o.id}" ${busy ? 'disabled' : ''}>Prolonger de ${S.settings.extensionMinutes} min (une seule fois)</button>` : ''}
    </div>` : ''}</li>`;
}
const alerteLi = (a) => `<li class="lv-alerte ${a.level}">${a.id ? `<button type="button" data-ouvrir="${a.id}">` : '<span>'}${(ALERTE[a.type] || ((x) => esc(x.type)))(a)}${a.id ? '</button>' : '</span>'}</li>`;
function alertes() {
  return S.alerts.length ? `<ul class="lv-alertes">${S.alerts.map(alerteLi).join('')}</ul><p class="lv-note">Seuils : préparation ${S.settings.prepAlertMinutes} puis ${S.settings.prepMaxMinutes} min · échéance à moins de ${S.settings.expiryWarnMinutes} min.</p>` : '<p class="st-vide">Aucune alerte.</p>';
}
function barres(list, val, lib) {
  const max = Math.max(1, ...list.map(val));
  return `<ul class="lv-barres">${list.map((x) => `<li><span>${lib(x)}</span><i style="--w:${Math.round((val(x) / max) * 100)}%"></i></li>`).join('')}</ul>`;
}
function stats() {
  const s = S.stats; const top = (t, l) => `<section class="lv-bloc"><h3>${t}</h3>${l.length ? barres(l, (x) => x.qty, (x) => `${esc(x.name)} <b>${x.qty}</b>`) : '<p class="st-vide">—</p>'}</section>`;
  return `<section class="lv-bloc"><h3>CA par collection (encaissé)</h3>${s.byCollection.length ? barres(s.byCollection, (x) => x.cents, (x) => `${esc(x.name)} <b>${chf(x.cents)}</b> · ${x.pairs} paire(s)`) : '<p class="st-vide">Aucune vente encaissée.</p>'}</section>
    ${top('Les plus sélectionnées (paniers ouverts)', s.topSelected)}${top('Les plus réservées (non payées)', s.topReserved)}${top('Les plus vendues', s.topSold)}
    <section class="lv-bloc"><h3>Délais moyens</h3><div class="lv-kpis">${tuile('Validation → prête', s.prepAvgMinutes != null ? `${s.prepAvgMinutes} min` : '—')}${tuile('Prête → payée', s.pickupAvgMinutes != null ? `${s.pickupAvgMinutes} min` : '—')}</div></section>
    <section class="lv-bloc"><h3>Moyens de paiement</h3>${s.methods.length ? `<ul class="lv-articles">${s.methods.map((m) => `<li><span>${METH[m.method] || esc(m.method)} · ${m.n}</span><span>${chf(m.cents)}</span></li>`).join('')}</ul>` : '<p class="st-vide">Aucun paiement.</p>'}</section>
    <p><a class="st-btn contour plein" href="/event/api/live/export/invitees.csv">Exporter les invitées (CSV)</a></p>`;
}
const recherche = (ph) => `<div class="st-champ lv-recherche"><label for="filtre" class="sr-only">Rechercher</label><input id="filtre" type="search" value="${esc(filtre)}" placeholder="${esc(ph)}" autocomplete="off"></div>`;

// ------------------------------------------------------------------ rendu
function render() {
  if (!S) return;
  const act = document.activeElement; if (act && root.contains(act) && ['TEXTAREA', 'INPUT'].includes(act.tagName) && act.id !== 'filtre') { enAttente = true; return; }   // on ne coupe pas une saisie en cours
  enAttente = false;
  const nCrit = S.alerts.filter((a) => a.level === 'critique').length; const nAl = S.alerts.filter((a) => a.level !== 'info').length;
  const corps = { soiree, invitees, paniers, commandes, alertes, stats }[tab]();
  const caret = act?.id === 'filtre' ? act.selectionStart : null;
  root.innerHTML = `<div class="lv-entete"><div><h2>${esc(S.event?.name || 'MAGALAÏ Live')}</h2><small>${S.event?.rehearsal ? 'Répétition · ' : ''}${esc(S.event?.venue || '')}</small></div><small class="lv-maj">mis à jour à ${new Date(majA).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Zurich' })}</small></div>
    <nav class="lv-onglets" role="tablist" aria-label="Rubriques">${ONGLETS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}${k === 'alertes' && nAl ? `<span class="lv-badge${nCrit ? ' crit' : ''}">${nAl}</span>` : ''}</button>`).join('')}</nav>
    ${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}${info ? `<p class="st-succes" role="status">${esc(info)}</p>` : ''}
    <div class="lv-corps" role="tabpanel">${corps}</div>`;
  if (caret != null) { const i = $('#filtre'); i?.focus(); i?.setSelectionRange(caret, caret); }
  document.title = `${nCrit ? `(${nCrit}) ` : ''}MAGALAÏ Live`;
}
async function refresh() {
  try { S = await api('live/snapshot'); syncClock(S.serverNow); majA = S.serverNow; if (!S.counters) message = 'Aucune vente privée en cours.'; else if (message === 'Réseau indisponible : chiffres figés.') message = ''; render(); }
  catch (e) { if (handle401(e)) return; message = e instanceof ApiError && e.code === 'network' ? 'Réseau indisponible : chiffres figés.' : e.message; render(); }
}
async function action(kind, id) {
  if (busy) return; busy = true; message = ''; info = '';
  try {
    if (kind === 'note') { await api('staff/note', { method: 'POST', body: { id, note: $(`#note-${id}`)?.value || '' }, staff: true }); info = 'Note enregistrée : l’équipe la voit sur la commande.'; }
    else if (kind === 'resend') { await api('staff/notify/resend', { method: 'POST', body: { id }, staff: true }); info = 'E-mail remis en file d’envoi (journalisé).'; }
    else if (kind === 'extend') { await api('staff/extend', { method: 'POST', body: { id, reason: ($(`#motif-${id}`)?.value || '').trim() || 'prolongée depuis Live' }, staff: true }); info = 'Prolongation accordée ; la cliente est prévenue de la nouvelle heure.'; }
  } catch (e) { if (handle401(e)) return; message = e.message; }
  busy = false; document.activeElement?.blur?.(); await refresh();
}

root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; filtre = ''; info = ''; render(); scrollTo(0, 0); }
  else if (b.dataset.statut) { tab = 'commandes'; filtre = STATUT[b.dataset.statut]; render(); }
  else if (b.dataset.ouvrir) { const id = Number(b.dataset.ouvrir); ouvert = ouvert === id && tab === 'commandes' ? null : id; if (tab !== 'commandes') { tab = 'commandes'; filtre = ''; } render(); document.getElementById(`cmd-${id}`)?.scrollIntoView({ block: 'start' }); }
  else if (b.dataset.act) action(b.dataset.act, Number(b.dataset.id));
});
root.addEventListener('input', (e) => { if (e.target.id === 'filtre') { filtre = e.target.value; render(); } });
root.addEventListener('focusout', () => { setTimeout(() => { if (enAttente && !root.contains(document.activeElement)) render(); }, 0); });

(async () => {
  await boot({ roles: ['administration'], titre: 'Live', active: 'live' });
  watchHors('Hors ligne — les chiffres ne sont plus actualisés.');
  connectLive({ onRefresh: refresh, pollMs: 5000 });
  setInterval(() => { if (!document.hidden) refresh(); }, 15000);                                   // états liés au temps (inactivité, échéances)
  setInterval(() => { for (const el of root.querySelectorAll('[data-expire]')) el.textContent = mmss(Number(el.dataset.expire) - serverNow()); }, 1000);
  refresh();
})();
