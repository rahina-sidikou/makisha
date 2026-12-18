import type { CommandeALivrer, Livraison } from "@/lib/tournees";
import { matchesSearch } from "@/utils/search";

const UN_JOUR = 86_400_000;

/** Date (AAAA-MM-JJ) décalée de n jours. */
export const decaler = (jour: string, n: number) =>
  new Date(Date.parse(`${jour}T12:00:00Z`) + n * UN_JOUR).toISOString().slice(0, 10);

/** Lundi de la semaine du jour donné. */
export const lundi = (jour: string) => {
  const rang = (new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7;
  return decaler(jour, -rang);
};

export const semaine = (debut: string) => Array.from({ length: 7 }, (_, i) => decaler(debut, i));

/** Les chiffres cliquables de l'onglet Livraisons. */
export const VUES = ["aPlanifier", "planifiee", "en_cours", "echouee", "livree"] as const;
export type Vue = (typeof VUES)[number];

/**
 * « Échouées » : seulement celles qui attendent encore une nouvelle tentative
 * (`reprises` = livraisons déjà replanifiées).
 */
export const estDansLaVue = (livraison: Livraison, vue: Exclude<Vue, "aPlanifier">, reprises: Set<string>) =>
  vue === "livree"
    ? livraison.statut === "livree" || livraison.statut === "partielle"
    : vue === "echouee"
      ? livraison.statut === "echouee" && !reprises.has(livraison.id)
      : livraison.statut === vue;

export const trouverLivraison = (l: Livraison, search: string) =>
  matchesSearch(search, [l.commande_numero, l.revendeur_nom, l.revendeur_code, l.livreur_nom], l.revendeur_telephone);

export const trouverCommande = (c: CommandeALivrer, search: string) =>
  matchesSearch(search, [c.numero, c.revendeur_nom, c.revendeur_code, c.agent_nom]);
