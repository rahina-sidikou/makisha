import type { Produit } from "@/lib/catalogue";
import { matchesSearch } from "@/utils/search";
import { TOUS } from "./schema";

export type StatutFiltre = "actifs" | "desactives" | "tous" | "corbeille";

export const garderProduit = (produit: Produit, search: string, categorie: string, statut: StatutFiltre) =>
  matchesSearch(search, [produit.nom, produit.code, produit.traductions.ha ?? null, produit.traductions.dje ?? null]) &&
  (categorie === TOUS || produit.categorie_id === categorie) &&
  (statut === "corbeille"
    ? produit.deleted_at !== null
    : produit.deleted_at === null &&
      (statut === "tous" || (statut === "actifs" ? produit.actif : !produit.actif)));

export type ProduitActionType = "edit" | "activer" | "desactiver" | "corbeille" | "restaurer";

export type ProduitAction =
  | { type: "create" }
  | { type: "import" }
  | { type: "categories" }
  | { type: ProduitActionType; produit: Produit };
