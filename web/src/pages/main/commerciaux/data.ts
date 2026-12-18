import {
  BoxIcon,
  CartIcon,
  DollarIcon,
  TruckDeliveryIcon,
} from "@/icons";
import type { Commercial } from "@/lib/comptes";
import type { ComponentType } from "react";

/** Ce que l'on peut faire sur un commercial depuis la liste ou sa fiche. */
export type CommercialActionType =
  | "edit"
  | "objectifs"
  | "reattribuer"
  | "motDePasse"
  | "statut"
  | "corbeille";

export type CommercialAction =
  | { type: "create" }
  | { type: CommercialActionType; commercial: Commercial };

/** Part de l'objectif déjà réalisée, en % ; null tant qu'aucun objectif n'est fixé. */
export const avancement = (fait: number, objectif: number | null) =>
  objectif && objectif > 0 ? Math.round((fait / objectif) * 100) : null;

/** « 75 % », avec l'espace insécable d'usage en français. */
export const formatPourcentage = (value: number) => `${value}\u00a0%`;

// ---------------------------------------------------------------------------
// Tri de la liste
// ---------------------------------------------------------------------------

export type SortKey = "nom" | "activite" | "ca" | "objectif";

export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Sens proposé au premier clic : le nom de A à Z, les chiffres du plus grand au plus petit. */
export const defaultSort = (key: SortKey): Sort => ({
  key,
  descending: key !== "nom",
});

export const comparateurs: Record<
  SortKey,
  (a: Commercial, b: Commercial) => number
> = {
  nom: (a, b) => a.nom_complet.localeCompare(b.nom_complet, "fr"),
  activite: (a, b) =>
    (a.derniere_activite ?? "").localeCompare(b.derniere_activite ?? ""),
  ca: (a, b) => a.ca_mois - b.ca_mois,
  objectif: (a, b) =>
    (avancement(a.ca_mois, a.objectif_ca) ?? -1) -
    (avancement(b.ca_mois, b.objectif_ca) ?? -1),
};

// ---------------------------------------------------------------------------
// Onglets de la fiche remplis par les modules suivants
// ---------------------------------------------------------------------------

export interface OngletAVenir {
  /** Clé du titre (fiche.tabs) et de la description (fiche.soonDetails). */
  key: "commandes" | "paiements" | "stock" | "tournees";
  /** Numéro du module qui remplira l'onglet (cahier des charges, section 8). */
  module: number;
  icon: ComponentType<{ className?: string }>;
}

export const ongletsAVenir: Record<OngletAVenir["key"], OngletAVenir> = {
  commandes: { key: "commandes", module: 6, icon: CartIcon },
  paiements: { key: "paiements", module: 9, icon: DollarIcon },
  stock: { key: "stock", module: 7, icon: BoxIcon },
  tournees: { key: "tournees", module: 8, icon: TruckDeliveryIcon },
};
