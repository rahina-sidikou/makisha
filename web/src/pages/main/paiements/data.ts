import type { Paiement } from "@/lib/paiements";
import { matchesSearch } from "@/utils/search";

export { debutPeriode, PERIODES, type Periode } from "../commandes/data";

export const TOUS = "tous";
export const BUREAU = "bureau";

/** Les chiffres du haut servent aussi de filtres rapides ; « espèces » montre ce que les commerciaux doivent reverser. */
export type Vue = "tous" | "aValider" | "confirmes" | "rejetes" | "especes";
export const VUES_PAIEMENTS: readonly Exclude<Vue, "especes">[] = ["tous", "aValider", "confirmes", "rejetes"];

export interface Filtres {
  mode: string;
  par: string;
}
export const FILTRES_VIDES: Filtres = { mode: TOUS, par: TOUS };

export const estDansLaVue = (p: Paiement, vue: Vue) =>
  vue === "tous" ||
  (vue === "aValider" && p.statut === "en_attente") ||
  (vue === "confirmes" && p.statut === "confirme") ||
  (vue === "rejetes" && p.statut === "rejete");

export const garder = (p: Paiement, filtres: Filtres, search: string, depuis: string) =>
  matchesSearch(search, [p.numero, p.revendeur_nom, p.revendeur_code, p.reference_transaction], p.revendeur_telephone) &&
  (depuis === "" || p.encaisse_le.slice(0, 10) >= depuis) &&
  (filtres.mode === TOUS || p.mode_code === filtres.mode) &&
  (filtres.par === TOUS || (filtres.par === BUREAU ? !p.par_commercial : p.encaisse_par === filtres.par));
