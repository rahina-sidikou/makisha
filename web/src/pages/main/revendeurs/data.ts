import type { Revendeur } from "@/lib/revendeurs";
import { matchesSearch } from "@/utils/search";

export const TOUS = "tous";

/** Les chiffres du haut de la liste servent aussi de filtres rapides. */
export type Vue = "tous" | "retard" | "inactif" | "sansPosition";
export const VUES: readonly Vue[] = ["tous", "retard", "inactif", "sansPosition"];

export const SANS_COMMANDE_JOURS = ["15", "30", "60", "90"] as const;

export interface Filtres {
  region: string;
  departement: string;
  commercial: string;
  type: string;
  niveau: string;
  statut: string;
  /** Sans commande depuis au moins ce nombre de jours. */
  sansCommande: string;
}

export const FILTRES_VIDES: Filtres = {
  region: TOUS,
  departement: TOUS,
  commercial: TOUS,
  type: TOUS,
  niveau: TOUS,
  statut: TOUS,
  sansCommande: TOUS,
};

/** Filtres rangés derrière le bouton « Filtres » (la région reste visible). */
export const FILTRES_SECONDAIRES = [
  "departement",
  "commercial",
  "type",
  "niveau",
  "statut",
  "sansCommande",
] as const;

export const estDansLaVue = (revendeur: Revendeur, vue: Vue) =>
  vue === "tous" ||
  (vue === "retard" && revendeur.en_retard > 0) ||
  (vue === "inactif" && revendeur.etat === "inactif") ||
  (vue === "sansPosition" && (revendeur.latitude === null || revendeur.longitude === null));

export const garder = (revendeur: Revendeur, filtres: Filtres, search: string) =>
  matchesSearch(
    search,
    [revendeur.nom, revendeur.code, revendeur.nom_gerant],
    revendeur.telephone,
  ) &&
  (filtres.region === TOUS || revendeur.region_id === filtres.region) &&
  (filtres.departement === TOUS || revendeur.departement_id === filtres.departement) &&
  (filtres.commercial === TOUS || revendeur.commercial_id === filtres.commercial) &&
  (filtres.type === TOUS || revendeur.type_pdv === filtres.type) &&
  (filtres.niveau === TOUS || revendeur.niveau === filtres.niveau) &&
  (filtres.statut === TOUS || revendeur.statut === filtres.statut) &&
  (filtres.sansCommande === TOUS || revendeur.jours_sans_commande >= Number(filtres.sansCommande));

export type SortKey = "nom" | "encours" | "derniereCommande";

export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Les montants et les dates se lisent du plus grand au plus petit. */
export const defaultSort = (key: SortKey): Sort => ({ key, descending: key !== "nom" });

export const comparateurs: Record<SortKey, (a: Revendeur, b: Revendeur) => number> = {
  nom: (a, b) => a.nom.localeCompare(b.nom, "fr"),
  encours: (a, b) => a.encours - b.encours,
  derniereCommande: (a, b) =>
    (a.derniere_commande_le ?? "").localeCompare(b.derniere_commande_le ?? ""),
};

export type RevendeurActionType =
  | "edit"
  | "position"
  | "consultation"
  | "suspendre"
  | "lever"
  | "corbeille"
  | "restaurer";

export type RevendeurAction =
  | { type: "create" }
  | { type: "import" }
  | { type: RevendeurActionType; revendeur: Revendeur };
