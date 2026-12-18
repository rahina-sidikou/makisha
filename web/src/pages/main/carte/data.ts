import { COULEURS } from "@/components/shared/carte/couches";
import type {
  CommercialCarte,
  EtatRevendeur,
  RevendeurCarte,
  Visite,
} from "@/lib/terrain";

export const TOUS = "tous";

/** Ancienneté de la dernière position d'un commercial. */
export type Fraicheur = "recente" | "heures" | "ancienne" | "horsJournee";

export const FRAICHEURS: readonly Fraicheur[] = ["recente", "heures", "ancienne", "horsJournee"];
export const ETATS: readonly EtatRevendeur[] = ["normal", "retard", "inactif", "suspendu"];

export const COULEUR_FRAICHEUR: Record<Fraicheur, string> = {
  recente: COULEURS.recente,
  heures: COULEURS.heures,
  ancienne: COULEURS.ancienne,
  horsJournee: COULEURS.horsJournee,
};

export const COULEUR_ETAT: Record<EtatRevendeur, string> = {
  normal: COULEURS.normal,
  retard: COULEURS.retard,
  inactif: COULEURS.inactif,
  suspendu: COULEURS.suspendu,
};

const jourNiamey = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Niamey" }).format(
    new Date(iso),
  );

/**
 * Moins de 30 minutes, moins de 2 heures, plus ancien ; « journée non
 * démarrée » quand la dernière position n'est pas d'aujourd'hui.
 */
export function fraicheur(
  commercial: CommercialCarte,
  maintenant: number,
  aujourdhui: string,
): Fraicheur {
  const position = commercial.position;
  if (!position || jourNiamey(position.capture_le) !== aujourdhui) return "horsJournee";

  const minutes = (maintenant - Date.parse(position.capture_le)) / 60_000;
  if (minutes < 30) return "recente";
  if (minutes < 120) return "heures";
  return "ancienne";
}

export type Selection =
  | { type: "commercial"; id: string }
  | { type: "revendeur"; id: string }
  | { type: "entrepot"; id: string };

export interface Filtres {
  region: string;
  departement: string;
  commercial: string;
  niveau: string;
  statut: string;
}

export const FILTRES_VIDES: Filtres = {
  region: TOUS,
  departement: TOUS,
  commercial: TOUS,
  niveau: TOUS,
  statut: TOUS,
};

export interface Couches {
  commerciaux: boolean;
  revendeurs: boolean;
  entrepots: boolean;
}

export const garderRevendeur = (revendeur: RevendeurCarte, filtres: Filtres) =>
  (filtres.region === TOUS || revendeur.region_id === filtres.region) &&
  (filtres.departement === TOUS || revendeur.departement_id === filtres.departement) &&
  (filtres.commercial === TOUS || revendeur.commercial_id === filtres.commercial) &&
  (filtres.niveau === TOUS || revendeur.niveau === filtres.niveau) &&
  (filtres.statut === TOUS || revendeur.statut === filtres.statut);

export const garderCommercial = (commercial: CommercialCarte, filtres: Filtres) =>
  (filtres.region === TOUS || commercial.region_id === filtres.region) &&
  (filtres.commercial === TOUS || commercial.id === filtres.commercial);

/** Passage du jour chez chaque revendeur : celui de la dernière visite. */
export function passagesDuJour(visites: Visite[]) {
  const passages = new Map<string, "confirmee" | "non_confirmee">();
  for (const visite of visites) {
    passages.set(
      visite.revendeur_id,
      visite.passage_confirme ? "confirmee" : "non_confirmee",
    );
  }
  return passages;
}

/** Un point placé sur la carte. */
export const estPlace = <T extends { latitude: number | null; longitude: number | null }>(
  element: T,
): element is T & { latitude: number; longitude: number } =>
  element.latitude !== null && element.longitude !== null;
