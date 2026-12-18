import { chargerZones, type Langue } from "@/lib/comptes";
import { supabase } from "@/lib/supabase";
import type { EtatRevendeur, Visite } from "@/lib/terrain";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Revendeurs (points de vente) : lecture et gestion depuis le tableau de
 * bord. Le code, le format des numéros et les droits (niveau, crédit,
 * corbeille) sont appliqués par la base.
 */

export const TYPES_PDV = [
  "boutique",
  "kiosque",
  "etal_marche",
  "demi_grossiste",
  "grossiste",
  "cooperative",
  "autre",
] as const;
export type TypePdv = (typeof TYPES_PDV)[number];

export const NIVEAUX = ["nouveau", "actif", "premium"] as const;
export type NiveauRevendeur = (typeof NIVEAUX)[number];

export const STATUTS = ["actif", "inactif", "suspendu"] as const;
export type StatutRevendeur = (typeof STATUTS)[number];

export interface Revendeur {
  id: string;
  code: string;
  nom: string;
  nom_gerant: string | null;
  telephone: string;
  telephone_2: string | null;
  type_pdv: TypePdv;
  adresse: string | null;
  latitude: number | null;
  longitude: number | null;
  zone_id: string | null;
  zone_nom: string | null;
  region_id: string | null;
  region_nom: string | null;
  departement_id: string | null;
  commercial_id: string | null;
  commercial_nom: string | null;
  code_agent: string | null;
  niveau: NiveauRevendeur;
  statut: StatutRevendeur;
  plafond_credit: number;
  delai_paiement_jours: number;
  langue: Langue;
  notes: string | null;
  cree_par_nom: string | null;
  created_at: string;
  deleted_at: string | null;
  encours: number;
  en_retard: number;
  jours_retard: number;
  prochaine_echeance: string | null;
  credit_disponible: number;
  derniere_commande_le: string | null;
  derniere_visite_le: string | null;
  nb_commandes_30j: number;
  ca_30j: number;
  jours_sans_commande: number;
  etat: EtatRevendeur;
}

/** Commercial à qui l'on peut confier un revendeur. */
export interface CommercialChoix {
  id: string;
  nom_complet: string;
  code_agent: string | null;
  actif: boolean;
}

export interface Echeance {
  echeance_id: string | null;
  commande_id: string;
  numero: string;
  date_echeance: string;
  montant: number;
  reste_du: number;
  jours_retard: number;
}

export interface RevendeurValues {
  nom: string;
  nomGerant: string;
  telephone: string;
  telephone2: string;
  typePdv: TypePdv;
  zoneId: string | null;
  adresse: string;
  langue: Langue;
  commercialId: string | null;
  niveau: NiveauRevendeur;
  statut: StatutRevendeur;
  plafondCredit: number;
  delaiPaiementJours: number;
  notes: string;
}

export interface Doublon {
  id: string;
  code: string;
  nom: string;
  commercial_nom: string | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function chargerCommerciauxChoix(): Promise<CommercialChoix[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nom_complet, code_agent, actif")
    .eq("role", "commercial")
    .is("deleted_at", null)
    .order("nom_complet");
  if (error) throw error;
  return data as CommercialChoix[];
}

/** Liste des revendeurs (corbeille comprise pour l'administrateur). */
export async function chargerPageRevendeurs() {
  const [revendeurs, zones, commerciaux] = await Promise.all([
    supabase.from("revendeurs_synthese").select("*").order("nom"),
    chargerZones(),
    chargerCommerciauxChoix(),
  ]);
  if (revendeurs.error) throw revendeurs.error;
  return { revendeurs: revendeurs.data as Revendeur[], zones, commerciaux };
}

/** Fiche d'un revendeur : `revendeur` est null s'il n'existe pas. */
export async function chargerFicheRevendeur(id: string) {
  // Adresse mal recopiée : la base refuserait cet identifiant.
  if (!UUID.test(id)) return null;

  const [revendeur, echeances, zones, commerciaux] = await Promise.all([
    supabase.from("revendeurs_synthese").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("echeancier")
      .select("echeance_id, commande_id, numero, date_echeance, montant, reste_du, jours_retard")
      .eq("revendeur_id", id)
      .gt("reste_du", 0)
      .order("date_echeance"),
    chargerZones(),
    chargerCommerciauxChoix(),
  ]);
  if (revendeur.error) throw revendeur.error;
  if (echeances.error) throw echeances.error;

  return {
    revendeur: revendeur.data as Revendeur | null,
    echeances: echeances.data as Echeance[],
    zones,
    commerciaux,
  };
}

/** Toutes les venues dans ce point de vente, des plus récentes aux plus anciennes. */
export async function chargerVisitesRevendeur(revendeurId: string): Promise<Visite[]> {
  const { data, error } = await supabase
    .from("visites_detail")
    .select("*")
    .eq("revendeur_id", revendeurId)
    .order("arrivee_le", { ascending: false })
    .limit(300);
  if (error) throw error;
  return data as Visite[];
}

/** Revendeurs qui ont déjà ce numéro (avertissement, pas un refus). */
export async function chercherDoublons(telephone: string, sauf?: string): Promise<Doublon[]> {
  const { data, error } = await supabase.rpc("revendeurs_meme_telephone", {
    p_telephone: telephone,
    p_sauf: sauf ?? null,
  });
  if (error) return [];
  return data as Doublon[];
}

// ---------------------------------------------------------------------------
// Modifications
// ---------------------------------------------------------------------------

/**
 * Refus de la base. Ses propres règles parlent déjà français (`message`) ;
 * les refus techniques reçoivent un texte à traduire (`cle`).
 */
export interface Echec {
  cle: "codeExiste" | "refuse" | "regle";
  message: string;
}

const echec = (error: PostgrestError): Echec => {
  if (error.code === "23505") return { cle: "codeExiste", message: error.message };
  // Une règle de Makisha (message en français) ou un refus d'accès brut.
  if (error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)) {
    return { cle: "refuse", message: error.message };
  }
  return { cle: "regle", message: error.message };
};

const versLigne = (values: RevendeurValues) => ({
  nom: values.nom,
  nom_gerant: values.nomGerant || null,
  telephone: values.telephone,
  telephone_2: values.telephone2 || null,
  type_pdv: values.typePdv,
  zone_id: values.zoneId,
  adresse: values.adresse || null,
  langue: values.langue,
  commercial_id: values.commercialId,
  niveau: values.niveau,
  statut: values.statut,
  plafond_credit: values.plafondCredit,
  delai_paiement_jours: values.delaiPaiementJours,
  notes: values.notes || null,
});

/** Crée (sans `id`) ou modifie un revendeur ; renvoie null si tout s'est bien passé. */
export async function enregistrerRevendeur(
  values: RevendeurValues,
  id?: string,
): Promise<Echec | null> {
  const { error } = id
    ? await supabase.from("revendeurs").update(versLigne(values)).eq("id", id)
    : await supabase.from("revendeurs").insert(versLigne(values));
  return error ? echec(error) : null;
}

export async function changerStatut(id: string, statut: StatutRevendeur) {
  const { error } = await supabase.from("revendeurs").update({ statut }).eq("id", id);
  return error ? echec(error) : null;
}

/** Position de référence, celle qui sert à prouver les visites. */
export async function corrigerPosition(id: string, latitude: number, longitude: number) {
  const { error } = await supabase
    .from("revendeurs")
    .update({ latitude, longitude, precision_gps_m: null })
    .eq("id", id);
  return error ? echec(error) : null;
}

export async function mettreALaCorbeille(id: string, corbeille: boolean) {
  const { error } = await supabase
    .from("revendeurs")
    .update({ deleted_at: corbeille ? new Date().toISOString() : null })
    .eq("id", id);
  return error ? echec(error) : null;
}

/** Import : les lignes déjà vérifiées, par paquets de 100. */
export async function importerRevendeurs(
  lignes: (RevendeurValues & { latitude: number | null; longitude: number | null })[],
): Promise<{ importes: number; echec: Echec | null }> {
  let importes = 0;
  for (let debut = 0; debut < lignes.length; debut += 100) {
    const paquet = lignes.slice(debut, debut + 100).map((ligne) => ({
      ...versLigne(ligne),
      latitude: ligne.latitude,
      longitude: ligne.longitude,
    }));
    const { error } = await supabase.from("revendeurs").insert(paquet);
    if (error) return { importes, echec: echec(error) };
    importes += paquet.length;
  }
  return { importes, echec: null };
}
