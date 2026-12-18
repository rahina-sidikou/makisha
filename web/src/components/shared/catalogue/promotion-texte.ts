import type { Translator } from "@/i18n";
import type { Promotion } from "@/lib/catalogue";
import { formatDate, formatMontant, formatNombre, uniteAccordee } from "@/utils/format";

/**
 * Une promotion en mots simples, pour le siège comme pour le commercial :
 * « −10 % », « −500 FCFA par sac », « Prix spécial : 4 000 FCFA »,
 * « 10 achetés, 1 offert ». `t` lit les textes de « promotions.textes ».
 */
export function texteAvantage(promotion: Promotion, t: Translator) {
  const unite = promotion.produit_unite ?? t("unite");
  switch (promotion.type) {
    case "remise_pourcentage":
      return t("pourcentage", { valeur: formatNombre(promotion.valeur) });
    case "remise_montant":
      return t("montant", { montant: formatMontant(promotion.valeur), unite });
    case "prix_special":
      return t("prixSpecial", { montant: formatMontant(promotion.valeur), unite });
    case "gratuite":
      return t("gratuite", {
        achetes: formatNombre(promotion.quantite_min),
        offerts: promotion.quantite_offerte,
        unite: uniteAccordee(unite, promotion.quantite_min),
      });
  }
}

/** À qui elle s'applique : produit ou catégorie, niveau, zone, quantité minimale. */
export function texteConditions(promotion: Promotion, t: Translator) {
  return [
    promotion.produit_nom ?? t("categorie", { nom: promotion.categorie_nom ?? "—" }),
    promotion.niveau && t(`niveaux.${promotion.niveau}`),
    promotion.zone_nom && t("zone", { zone: promotion.zone_nom }),
    promotion.type !== "gratuite" &&
      promotion.quantite_min > 1 &&
      t("quantiteMin", { quantite: formatNombre(promotion.quantite_min) }),
  ]
    .filter(Boolean)
    .join(" · ");
}

export const textePeriode = (promotion: Pick<Promotion, "date_debut" | "date_fin">, t: Translator) =>
  t("periode", { debut: formatDate(promotion.date_debut), fin: formatDate(promotion.date_fin) });
