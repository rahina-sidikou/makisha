import type { Mouvement, TypeMouvement } from "@/lib/stock";
import { matchesSearch } from "@/utils/search";

export const TOUS = "tous";

/** Les chiffres cliquables : d'où vient et où va la marchandise. */
export const GROUPES = ["tous", "entrees", "circulation", "livraisons", "sorties"] as const;
export type Groupe = (typeof GROUPES)[number];

const TYPES_DU_GROUPE: Record<Exclude<Groupe, "tous">, TypeMouvement[]> = {
  entrees: ["reception", "retour"],
  circulation: ["transfert", "chargement", "dechargement"],
  livraisons: ["livraison"],
  sorties: ["perte", "peremption", "ajustement"],
};

export const estDansLeGroupe = (mouvement: Mouvement, groupe: Groupe) =>
  groupe === "tous" || TYPES_DU_GROUPE[groupe].includes(mouvement.type);

export const PERIODES = ["aujourdhui", "semaine", "mois", "tout"] as const;
export type Periode = (typeof PERIODES)[number];

export interface Filtres {
  type: string;
  endroit: string;
  produit: string;
}

export const FILTRES_VIDES: Filtres = { type: TOUS, endroit: TOUS, produit: TOUS };

/** Premier jour de la période (AAAA-MM-JJ), ou "" pour toutes les dates. */
export const debutPeriode = (periode: Periode, aujourdhui: string) => {
  if (periode === "tout") return "";
  if (periode === "aujourdhui") return aujourdhui;
  if (periode === "mois") return `${aujourdhui.slice(0, 8)}01`;
  const jour = new Date(`${aujourdhui}T12:00:00Z`);
  jour.setUTCDate(jour.getUTCDate() - 6);
  return jour.toISOString().slice(0, 10);
};

// Le Niger est à UTC+1 toute l'année.
const jourNiamey = (iso: string) => new Date(new Date(iso).getTime() + 3_600_000).toISOString().slice(0, 10);

export const garder = (m: Mouvement, filtres: Filtres, search: string, depuis: string) =>
  matchesSearch(search, [m.produit_nom, m.produit_code, m.numero_lot, m.source_nom, m.destination_nom, m.motif, m.commande_numero]) &&
  (depuis === "" || jourNiamey(m.effectue_le) >= depuis) &&
  (filtres.type === TOUS || m.type === filtres.type) &&
  (filtres.endroit === TOUS || m.source_id === filtres.endroit || m.destination_id === filtres.endroit) &&
  (filtres.produit === TOUS || m.produit_id === filtres.produit);
