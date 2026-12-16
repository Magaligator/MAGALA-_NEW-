// Coordonnées retenues sur cet appareil (navigateur seulement, jamais envoyées avant une commande ou un message) : pré-remplissent la commande, le contact, le retour.
const CLE = 'mg.profil';
const CHAMPS = ['email', 'prenom', 'nom', 'tel', 'rue', 'complement', 'npa', 'ville', 'pays'];
export function lire() { try { const o = JSON.parse(localStorage.getItem(CLE) || 'null'); return o && typeof o === 'object' ? o : null; } catch { return null; } }
export function enregistrer(p) { try { const o = {}; for (const k of CHAMPS) if (p[k]) o[k] = String(p[k]).slice(0, 200); localStorage.setItem(CLE, JSON.stringify(o)); } catch { /* stockage refusé : tant pis */ } }
export function oublier() { try { localStorage.removeItem(CLE); } catch { /* rien */ } }
/** met la valeur seulement si la case est vide (ne remplace jamais ce que la personne a déjà tapé) */
const mets = (id, v) => { const el = document.getElementById(id); if (el && v && !el.value) el.value = v; };
/** commande : tous les champs */
export function remplirCommande() {
  const p = lire(); if (!p) return false;
  for (const k of CHAMPS) mets(k, p[k]);
  return true;
}
/** contact, bas de page, retour : nom et e-mail */
export function remplirContacts() {
  const p = lire(); if (!p) return;
  const nom = [p.prenom, p.nom].filter(Boolean).join(' ');
  mets('c-nom', nom); mets('c-mail', p.email); mets('pc-nom', nom); mets('pc-mail', p.email); mets('rt-mail', p.email);
}
