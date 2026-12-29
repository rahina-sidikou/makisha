import i18n from "@/i18n";
import { formatHeure, formatMontant, formatTelephone } from "@/lib/format";
import type { CommandeDetail, Encaissement, Entreprise, LivraisonAFaire } from "@/lib/vente";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/**
 * Documents PDF (cahier, 6.2) : devis, bon de livraison, facture, reçu de
 * paiement et bilan de journée, créés sur le téléphone même hors ligne puis
 * partagés (WhatsApp…). Ils sont rédigés en français, langue des documents
 * de l'entreprise, quelle que soit la langue de l'application.
 */

const t = i18n.getFixedT("fr", null, "pdf");

const echapper = (v: string | null | undefined) =>
  (v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const date = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
const quantite = (q: number, unite: string) => `${String(q).replace(".", ",")} ${echapper(unite)}`;

const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Helvetica, Arial, sans-serif; color: #1D2939; font-size: 12px; margin: 28px; }
  .entete { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #465FFF; padding-bottom: 12px; }
  .entete img { max-height: 56px; max-width: 160px; }
  .entreprise { font-size: 11px; color: #475467; line-height: 1.5; }
  .entreprise strong { font-size: 15px; color: #1D2939; }
  h1 { font-size: 20px; margin: 0; text-align: right; }
  .numero { text-align: right; color: #475467; margin-top: 4px; }
  .blocs { display: flex; gap: 24px; margin: 18px 0; }
  .bloc { flex: 1; background: #F9FAFB; border-radius: 6px; padding: 10px 12px; line-height: 1.5; }
  .bloc .titre { font-size: 10px; text-transform: uppercase; color: #667085; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { background: #ECF3FF; text-align: left; padding: 7px 8px; font-size: 11px; }
  td { padding: 7px 8px; border-bottom: 1px solid #E4E7EC; vertical-align: top; }
  .d { text-align: right; white-space: nowrap; }
  .promo { color: #039855; font-size: 10px; }
  .totaux { margin-left: auto; width: 55%; margin-top: 12px; }
  .totaux td { border: none; padding: 4px 8px; }
  .totaux .grand td { font-size: 15px; font-weight: bold; border-top: 2px solid #1D2939; }
  .signatures { display: flex; gap: 16px; margin-top: 36px; }
  .signature { flex: 1; border: 1px solid #D0D5DD; border-radius: 6px; height: 110px; padding: 8px; font-size: 11px; color: #475467; }
  .signature img { max-height: 70px; max-width: 100%; display: block; margin-top: 4px; }
  .note { margin-top: 24px; font-size: 10px; color: #667085; }
`;

function page(e: Entreprise, titre: string, numero: string, corps: string) {
  const coordonnees = [e.adresse, e.telephone ? `Tél. ${formatTelephone(e.telephone)}` : "", e.identifiant].filter(Boolean).map(echapper).join("<br>");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${STYLE}</style></head><body>
    <div class="entete">
      <div>${e.logo.startsWith("data:image/") ? `<img src="${e.logo}" alt=""><br>` : ""}<div class="entreprise"><strong>${echapper(e.nom)}</strong><br>${coordonnees}</div></div>
      <div><h1>${echapper(titre)}</h1><div class="numero">${echapper(numero)}</div></div>
    </div>${corps}
    <p class="note">${echapper(t("prixToutCompris"))}</p>
  </body></html>`;
}

const blocRevendeur = (nom: string, telephone?: string | null) =>
  `<div class="bloc"><div class="titre">${t("revendeur")}</div><strong>${echapper(nom)}</strong>${telephone ? `<br>${formatTelephone(telephone)}` : ""}</div>`;

function lignesCommande(c: CommandeDetail) {
  const lignes = c.lignes
    .map(
      (l) => `<tr><td>${echapper(l.produit_nom)}${l.promotion_nom ? `<div class="promo">${echapper(l.promotion_nom)}</div>` : ""}</td>
        <td class="d">${quantite(l.quantite, l.unite)}${l.quantite_gratuite > 0 ? `<div class="promo">+ ${quantite(l.quantite_gratuite, l.unite)} ${t("offerts")}</div>` : ""}</td>
        <td class="d">${formatMontant(l.prix_unitaire)}</td><td class="d">${l.remise > 0 ? `− ${formatMontant(l.remise)}` : ""}</td><td class="d">${formatMontant(l.montant)}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr><th>${t("produit")}</th><th class="d">${t("quantite")}</th><th class="d">${t("prixUnitaire")}</th><th class="d">${t("remise")}</th><th class="d">${t("montant")}</th></tr></thead><tbody>${lignes}</tbody></table>`;
}

function totaux(c: CommandeDetail, avecPaiement: boolean) {
  const reste = c.montant_total - c.montant_paye;
  return `<table class="totaux">
    <tr><td>${t("brut")}</td><td class="d">${formatMontant(c.montant_brut)}</td></tr>
    ${c.montant_remise > 0 ? `<tr><td>${t("remises")}</td><td class="d">− ${formatMontant(c.montant_remise)}</td></tr>` : ""}
    <tr class="grand"><td>${t("total")}</td><td class="d">${formatMontant(c.montant_total)}</td></tr>
    ${avecPaiement ? `<tr><td>${t("paye")}</td><td class="d">${formatMontant(c.montant_paye)}</td></tr><tr><td><strong>${t("resteDu")}</strong></td><td class="d"><strong>${formatMontant(reste)}</strong></td></tr>` : ""}
    ${avecPaiement && reste > 0 && c.date_echeance ? `<tr><td>${t("echeance")}</td><td class="d">${date(c.date_echeance)}</td></tr>` : ""}
  </table>`;
}

export function devis(e: Entreprise, c: CommandeDetail) {
  return page(
    e,
    t("devis"),
    c.numero,
    `<div class="blocs">${blocRevendeur(c.revendeur_nom)}<div class="bloc"><div class="titre">${t("date")}</div>${date(c.date_commande)}<br>${echapper(t("sansEngagement"))}</div></div>
     ${lignesCommande(c)}${totaux(c, false)}`,
  );
}

export function facture(e: Entreprise, c: CommandeDetail) {
  return page(
    e,
    t("facture"),
    c.numero,
    `<div class="blocs">${blocRevendeur(c.revendeur_nom)}<div class="bloc"><div class="titre">${t("date")}</div>${date(c.date_commande)}<br>${echapper(t(c.type === "vente_directe" ? "venteDirecte" : "prevente"))}</div></div>
     ${lignesCommande(c)}${totaux(c, true)}`,
  );
}

/**
 * Bon de livraison : à imprimer et faire signer (cahier : signé sur papier
 * par plusieurs personnes). La signature prise sur l'écran y figure.
 */
export function bonLivraison(
  e: Entreprise,
  b: { numero: string; revendeur_nom: string; revendeur_telephone?: string | null; date: string; lignes: { produit_nom: string; unite: string; quantite: number }[]; receptionnaire: string | null; signaturePng?: string | null },
) {
  const lignes = b.lignes.map((l) => `<tr><td>${echapper(l.produit_nom)}</td><td class="d">${quantite(l.quantite, l.unite)}</td></tr>`).join("");
  return page(
    e,
    t("bonLivraison"),
    b.numero,
    `<div class="blocs">${blocRevendeur(b.revendeur_nom, b.revendeur_telephone)}<div class="bloc"><div class="titre">${t("date")}</div>${date(b.date)} · ${formatHeure(b.date)}</div></div>
     <table><thead><tr><th>${t("produit")}</th><th class="d">${t("quantiteRemise")}</th></tr></thead><tbody>${lignes}</tbody></table>
     <div class="signatures">
       <div class="signature">${t("magasinier")}</div>
       <div class="signature">${t("livreur")}</div>
       <div class="signature">${t("receptionnaire")}${b.receptionnaire ? ` : <strong>${echapper(b.receptionnaire)}</strong>` : ""}${b.signaturePng ? `<img src="data:image/png;base64,${b.signaturePng}" alt="">` : ""}</div>
     </div>`,
  );
}

export const bonDeCommande = (e: Entreprise, c: CommandeDetail, signaturePng?: string | null) =>
  bonLivraison(e, {
    numero: c.numero,
    revendeur_nom: c.revendeur_nom,
    date: new Date().toISOString(),
    lignes: c.lignes.map((l) => ({ produit_nom: l.produit_nom, unite: l.unite, quantite: l.quantite + l.quantite_gratuite })),
    receptionnaire: c.receptionnaire ?? null,
    signaturePng,
  });

export const bonDeLivraison = (e: Entreprise, l: LivraisonAFaire, quantites: Record<string, number>, receptionnaire: string | null, signaturePng: string | null) =>
  bonLivraison(e, {
    numero: l.commande_numero,
    revendeur_nom: l.revendeur_nom,
    revendeur_telephone: l.revendeur_telephone,
    date: new Date().toISOString(),
    lignes: l.lignes.map((x) => ({ produit_nom: x.produit_nom, unite: x.unite, quantite: quantites[x.id] ?? x.reste_a_livrer })).filter((x) => x.quantite > 0),
    receptionnaire,
    signaturePng,
  });

export function recu(e: Entreprise, p: Encaissement) {
  const parts = p.repartition.map((r) => `<tr><td>${echapper(r.numero)}</td><td class="d">${formatMontant(r.montant)}</td></tr>`).join("");
  return page(
    e,
    t("recu"),
    p.numero,
    `<div class="blocs">${blocRevendeur(p.revendeur_nom)}<div class="bloc"><div class="titre">${t("date")}</div>${date(p.encaisse_le)} · ${formatHeure(p.encaisse_le)}</div></div>
     <table class="totaux" style="width:100%"><tr class="grand"><td>${t("montantRecu")}</td><td class="d">${formatMontant(p.montant)}</td></tr>
       <tr><td>${t("mode")}</td><td class="d">${echapper(p.mode_libelle)}</td></tr>
       ${p.reference ? `<tr><td>${t("reference")}</td><td class="d">${echapper(p.reference)}</td></tr>` : ""}</table>
     ${parts ? `<table><thead><tr><th>${t("commandesReglees")}</th><th class="d">${t("montant")}</th></tr></thead><tbody>${parts}</tbody></table>` : ""}
     <p class="note">${echapper(t("recuEnAttente"))}</p>`,
  );
}

export function bilan(
  e: Entreprise,
  b: { agent: string; jour: string; lignes: { libelle: string; valeur: string }[] },
) {
  const lignes = b.lignes.map((l) => `<tr><td>${echapper(l.libelle)}</td><td class="d">${echapper(l.valeur)}</td></tr>`).join("");
  return page(e, t("bilan"), `${b.agent} · ${date(b.jour)}`, `<table style="margin-top:18px"><tbody>${lignes}</tbody></table>`);
}

/** Crée le PDF et ouvre le partage (WhatsApp, e-mail…) ; dans le navigateur, l'impression. */
export async function partagerPdf(html: string, titre: string) {
  if (Platform.OS === "web") {
    // Le navigateur imprime la page entière : on imprime le document dans un cadre à part.
    const cadre = document.createElement("iframe");
    cadre.style.cssText = "position:fixed;width:0;height:0;border:0";
    cadre.title = titre;
    cadre.srcdoc = html;
    cadre.onload = () => {
      cadre.contentWindow?.print();
      setTimeout(() => cadre.remove(), 60_000);
    };
    document.body.appendChild(cadre);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: titre, UTI: "com.adobe.pdf" });
  }
}
