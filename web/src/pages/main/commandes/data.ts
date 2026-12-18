import type { Commande } from "@/lib/commandes";
import { matchesSearch } from "@/utils/search";

export const TOUS = "tous";

/** Les chiffres du haut de la liste servent aussi de filtres rapides. */
export type Vue = "toutes" | "devis" | "aPreparer" | "enPreparation" | "retard";
export const VUES: readonly Vue[] = ["toutes", "devis", "aPreparer", "enPreparation", "retard"];

export type Periode = "aujourdhui" | "semaine" | "mois" | "tout";
export const PERIODES: readonly Periode[] = ["aujourdhui", "semaine", "mois", "tout"];

export interface Filtres {
  statut: string;
  paiement: string;
  commercial: string;
  region: string;
}
export const FILTRES_VIDES: Filtres = { statut: TOUS, paiement: TOUS, commercial: TOUS, region: TOUS };

export const estDansLaVue = (commande: Commande, vue: Vue) =>
  vue === "toutes" ||
  (vue === "devis" && commande.statut === "devis") ||
  (vue === "aPreparer" && commande.statut === "confirmee") ||
  (vue === "enPreparation" && commande.statut === "en_preparation") ||
  (vue === "retard" && commande.en_retard);

/** Premier jour de la période (AAAA-MM-JJ), à partir de la date du jour. */
export const debutPeriode = (periode: Periode, aujourdhui: string) => {
  if (periode === "tout") return "";
  if (periode === "aujourdhui") return aujourdhui;
  if (periode === "mois") return `${aujourdhui.slice(0, 8)}01`;
  const jour = new Date(`${aujourdhui}T12:00:00Z`);
  jour.setUTCDate(jour.getUTCDate() - 6);
  return jour.toISOString().slice(0, 10);
};

export const garder = (commande: Commande, filtres: Filtres, search: string, depuis: string) =>
  matchesSearch(search, [commande.numero, commande.revendeur_nom, commande.revendeur_code], commande.revendeur_telephone) &&
  (depuis === "" || commande.date_commande >= depuis) &&
  (filtres.statut === TOUS || commande.statut === filtres.statut) &&
  (filtres.paiement === TOUS ||
    (filtres.paiement === "retard" ? commande.en_retard : commande.statut_paiement === filtres.paiement)) &&
  (filtres.commercial === TOUS || commande.agent_id === filtres.commercial) &&
  (filtres.region === TOUS || commande.region_id === filtres.region);
