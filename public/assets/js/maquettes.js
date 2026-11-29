// Page « maquettes » : état de l'événement + stock partagé en direct (chiffres seulement, aucune donnée de personne).
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jour = (ms) => new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Zurich' }).format(new Date(ms));
const PHASES = { draft: 'brouillon (pas encore ouvert)', scheduled: 'programmé', open: 'ouvert', live: 'en cours', closed: 'terminé', none: 'aucun événement' };

let prev = new Map(); let data = null; let timer = 0;
const box = $('#hub-lignes'); const etat = $('#hub-etat'); const check = $('#hub-mouvement'); const note = $('#hub-event');

function render() {
  if (!data) return;
  const ev = data.event; const ouvert = ev && ev.status === 'open'; const lie = ouvert && ev.stockMode === 'shared';
  etat.className = 'hub-etat ' + (lie ? 'live' : ev ? 'draft' : '');
  etat.textContent = !ev ? 'Aucun événement' : lie ? `Stock lié actif · ${ev.mode === 'rehearsal' ? 'répétition' : 'vente réelle'}` : ouvert ? `Événement ouvert · stock isolé (${ev.mode === 'rehearsal' ? 'répétition' : 'allocation'})` : `Événement : ${PHASES[ev.phase] || ev.status} · le stock lié s’active à l’ouverture`;
  if (ev) { note.className = 'hub-note ' + (lie ? 'ok' : ''); note.innerHTML = `<b>${esc(ev.name)}</b> — ${esc(jour(ev.startsAt))}. ${lie ? 'Les réservations et les ventes de la soirée sont retirées du site en direct.' : ouvert ? 'Cet événement travaille sur une allocation séparée (répétition ou choix de l’administration) : le site n’est pas touché.' : 'Tant que l’événement n’est pas ouvert, le site vend normalement.'}`; }
  else { note.textContent = 'Aucun événement n’existe pour le moment.'; }
  const rows = data.items.filter((r) => !check.checked || r.retenu > 0 || r.vendu > 0);
  box.innerHTML = rows.length ? rows.map((r) => {
    const mv = r.retenu > 0 || r.vendu > 0; const p = prev.get(r.sku); const changed = p && (p.stock !== r.stock || p.retenu !== r.retenu || p.vendu !== r.vendu);
    const z = (n) => (n === 0 ? ' zero' : '');
    return `<tr class="${mv ? 'mvt' : ''}${changed ? ' flash' : ''}"><td>${esc(r.nom)}</td><td class="n${z(r.stock)}">${r.stock}</td><td class="n${z(r.retenu)}">${r.retenu}</td><td class="n${z(r.vendu)}">${r.vendu}</td><td class="n${z(r.siteDisponible)}">${r.siteDisponible}</td><td class="n${z(r.eventDisponible ?? 0)}">${r.eventDisponible == null ? '—' : r.eventDisponible}</td></tr>`;
  }).join('') : '<tr><td colspan="6">Aucune pièce en mouvement pour le moment.</td></tr>';
  prev = new Map(data.items.map((r) => [r.sku, { stock: r.stock, retenu: r.retenu, vendu: r.vendu }]));
}
async function load() {
  try {
    const r = await fetch('/api/stock-live', { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    data = await r.json(); render();
  } catch {
    clearInterval(timer); etat.className = 'hub-etat'; etat.textContent = 'Suivi en direct indisponible';
    box.innerHTML = '<tr><td colspan="6">Le suivi en direct est désactivé sur ce serveur. Pour l’activer : variable <code>HUB_ENABLED=1</code> (il est actif par défaut en mode développement).</td></tr>';
    note.textContent = '';
  }
}
check.addEventListener('change', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
load(); timer = setInterval(() => { if (!document.hidden) load(); }, 4000);
