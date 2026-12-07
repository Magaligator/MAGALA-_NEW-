// Facture de la vente privée : en-tête MAGALAÏ, client, lignes, total, moyen de paiement. Même HTML pour l'écran du personnel et pour l'e-mail du client ;
// les mêmes données produisent la facture PDF (pdf.mjs). Aucune mention de TVA : l'entreprise n'est pas assujettie (07/12/2026).
import { config, SHOP } from '../config.mjs';
import { invoicePdf } from './pdf.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const chfC = (c) => `CHF ${(Number(c) / 100).toFixed(2)}`;
export const METHOD_LABEL = { cash: 'Espèces', twint: 'TWINT', card: 'Carte' };
const dateCourte = (ms) => new Date(ms).toLocaleString('fr-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).replace(',', ' à');
const dateFr = (ms) => new Date(ms).toLocaleString('fr-CH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Zurich' });

export const invoiceNumber = (r) => `F-${new Date(r.paid_at || r.created_at).getFullYear()}-${String(r.id).padStart(4, '0')}`;

/** @param r réservation (ligne SQL) · items [{sku,name,unit_cents,qty}] · pay {method, amount_cents, confirmed_at, reference} | null · ev événement */
export function buildInvoice({ r, items, pay, ev }) {
  const number = r.invoice_no || invoiceNumber(r); const when = pay?.confirmed_at || r.paid_at || Date.now();
  const vendeur = { nom: config.invoice.nom, adresse: config.invoice.adresse, email: SHOP.contact.email, tel: config.invoice.tel || SHOP.contact.tel, site: SHOP.contact.site, ide: config.invoice.ide };
  const client = { nom: `${r.first_name} ${r.last_name || ''}`.trim(), email: r.email || '', tel: r.phone || '' };
  const total = items.reduce((s, i) => s + i.unit_cents * i.qty, 0);
  const lignes = items.map((i) => ({ designation: i.name, sku: i.sku, qty: i.qty, unitCents: i.unit_cents, totalCents: i.unit_cents * i.qty }));
  const methode = METHOD_LABEL[pay?.method] || '—';
  const lieu = [ev?.name, ev?.venue].filter(Boolean).join(' · ');

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(number)} — ${esc(vendeur.nom)}</title></head><body style="margin:0;background:#f7f1e6;font-family:Arial,Helvetica,sans-serif;color:#2b1519">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f1e6;padding:20px 10px"><tr><td align="center"><table width="640" cellpadding="0" cellspacing="0" style="max-width:640px;background:#fff;border:1px solid #eadfcb">
<tr><td style="background:#6e1423;padding:22px 26px"><table width="100%"><tr><td><span style="font:300 28px Georgia,serif;letter-spacing:.3em;color:#f1d682">${esc(vendeur.nom)}</span><br><span style="font-size:11px;letter-spacing:.18em;color:#f1d682;text-transform:uppercase">Every earring tells her story</span></td>
<td align="right" style="color:#fff;font-size:12px;line-height:1.6">${esc(vendeur.adresse)}<br>${esc(vendeur.email)}<br>${esc(vendeur.tel)}<br>${esc(vendeur.site)}${vendeur.ide ? `<br>IDE ${esc(vendeur.ide)}` : ''}</td></tr></table></td></tr>
<tr><td style="padding:24px 26px"><table width="100%"><tr><td valign="top"><div style="font:400 24px Georgia,serif;color:#6e1423">FACTURE</div><div style="font-size:13px;color:#7a6b6b">n° ${esc(number)} · commande ${esc(r.ref)}</div></td>
<td align="right" valign="top" style="font-size:13px;line-height:1.6"><b>Date</b> : ${esc(dateFr(when))}${lieu ? `<br>${esc(lieu)}` : ''}</td></tr></table>
<table width="100%" style="margin:18px 0 8px"><tr><td style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8a6a1c">Facturé à</td></tr><tr><td style="font-size:14px;line-height:1.6"><b>${esc(client.nom)}</b>${client.email ? `<br>${esc(client.email)}` : ''}${client.tel ? `<br>${esc(client.tel)}` : ''}</td></tr></table>
<table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin-top:10px"><tr style="background:#f7f1e6;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#6e1423"><td>Désignation</td><td align="center">Qté</td><td align="right">Prix</td><td align="right">Total</td></tr>
${lignes.map((l) => `<tr style="border-bottom:1px solid #eadfcb"><td>Boucles d’oreilles <b>${esc(l.designation)}</b><br><span style="font-size:11px;color:#7a6b6b">réf. ${esc(l.sku)}</span></td><td align="center">${l.qty}</td><td align="right">${chfC(l.unitCents)}</td><td align="right">${chfC(l.totalCents)}</td></tr>`).join('')}
<tr><td colspan="3" align="right" style="padding-top:14px;font-size:15px"><b>Total</b></td><td align="right" style="padding-top:14px;font-size:16px;color:#6e1423"><b>${chfC(total)}</b></td></tr></table>
<p style="font-size:13px;margin:16px 0 4px"><b>Payé</b> : ${esc(methode)}${pay?.reference ? ` (réf. ${esc(pay.reference)})` : ''}</p>
<p style="font-size:12px;color:#7a6b6b;margin:0">Prix en francs suisses (CHF). Échanges acceptés sous ${SHOP.retours.jours} jours (pièces intactes, non portées, dans leur emballage d’origine).</p></td></tr>
<tr><td style="padding:14px 26px;border-top:1px solid #eadfcb;font-size:12px;color:#7a6b6b;text-align:center">Merci pour votre achat · ${esc(vendeur.nom)} · ${esc(vendeur.email)} · ${esc(vendeur.tel)}</td></tr></table></td></tr></table></body></html>`;

  const text = `${vendeur.nom} — FACTURE n° ${number} (commande ${r.ref})\n${vendeur.adresse} · ${vendeur.email} · ${vendeur.tel} · ${vendeur.site}\nDate : ${dateFr(when)}${lieu ? ` — ${lieu}` : ''}\n\nFacturé à : ${client.nom}${client.email ? ` · ${client.email}` : ''}${client.tel ? ` · ${client.tel}` : ''}\n\n`
    + lignes.map((l) => `  - ${l.designation} (réf. ${l.sku}) × ${l.qty} : ${chfC(l.totalCents)}`).join('\n') + `\n\nTOTAL : ${chfC(total)}\nPayé : ${methode}${pay?.reference ? ` (réf. ${pay.reference})` : ''}\n\nÉchanges acceptés sous ${SHOP.retours.jours} jours. Merci pour votre achat.\n`;
  const pdf = () => invoicePdf({ vendeur, number, orderRef: r.ref, date: dateCourte(when), client, lignes, totalCents: total, methode,
    paiement: { confirmeLe: dateCourte(when), reference: pay?.reference || '' },
    piedDePage: [`Prix en francs suisses (CHF). Échanges acceptés sous ${SHOP.retours.jours} jours (pièces intactes, non portées, dans leur emballage d’origine).`, `Merci pour votre achat · ${vendeur.nom} · ${vendeur.email} · ${vendeur.tel} · ${vendeur.site}`] });
  return { number, ref: r.ref, totalCents: total, methode, client, html, text, pdf, subject: `Votre facture MAGALAÏ n° ${number} — commande ${r.ref}` };
}
