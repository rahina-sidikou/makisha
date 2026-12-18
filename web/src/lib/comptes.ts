import type { Role } from "@/contexts";
import { supabase } from "@/lib/supabase";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Comptes des personnes (commerciaux, superviseurs, administrateurs) :
 * lecture et gestion depuis le tableau de bord. Les règles (qui peut créer
 * ou modifier quoi) sont appliquées par la base ; ici on ne fait qu'appeler.
 */

export type Langue = "fr" | "ha" | "dje";
export const LANGUES: readonly Langue[] = ["fr", "ha", "dje"];

/** Rôles que l'on peut attribuer pour l'instant (pas encore de compte revendeur). */
export type RoleCompte = Exclude<Role, "revendeur">;
export const ROLES_COMPTE: readonly RoleCompte[] = [
  "administrateur",
  "superviseur",
  "commercial",
];

export interface Zone {
  id: string;
  nom: string;
  niveau: "region" | "departement" | "commune" | "quartier";
  /** Région à laquelle la zone appartient (elle-même pour une région). */
  regionId: string;
}

/** Personne du siège à qui l'on peut rattacher un commercial. */
export interface Responsable {
  id: string;
  nom_complet: string;
  actif: boolean;
}

export interface Compte {
  id: string;
  nom_complet: string;
  telephone: string | null;
  email: string | null;
  role: RoleCompte;
  langue: Langue;
  code_agent: string | null;
  superviseur_id: string | null;
  zone_id: string | null;
  photo_url: string | null;
  actif: boolean;
  mot_de_passe_provisoire: boolean;
  created_at: string;
  deleted_at: string | null;
}

/** Compte visé par une action : modifier, désactiver, réinitialiser… */
export interface CompteCible {
  id: string;
  role: RoleCompte;
  nom_complet: string;
  email: string | null;
  telephone: string | null;
  langue: Langue;
  code_agent: string | null;
  zone_id: string | null;
  superviseur_id: string | null;
  actif: boolean;
  deleted_at: string | null;
}

/** Ligne de la vue `commerciaux_synthese` : la fiche et les chiffres du mois. */
export interface Commercial {
  id: string;
  nom_complet: string;
  telephone: string | null;
  code_agent: string | null;
  langue: Langue;
  photo_url: string | null;
  actif: boolean;
  mot_de_passe_provisoire: boolean;
  created_at: string;
  deleted_at: string | null;
  zone_id: string | null;
  zone_nom: string | null;
  region_id: string | null;
  region_nom: string | null;
  superviseur_id: string | null;
  superviseur_nom: string | null;
  journee_en_cours: boolean;
  journee_debut_le: string | null;
  derniere_activite: string | null;
  mois: string;
  ca_jour: number;
  ca_mois: number;
  commandes_mois: number;
  visites_mois: number;
  visites_avec_commande_mois: number;
  nouveaux_revendeurs_mois: number;
  encaissements_mois: number;
  objectif_ca: number | null;
  objectif_visites: number | null;
  objectif_nouveaux_revendeurs: number | null;
  nb_revendeurs: number;
  creances_portefeuille: number;
  stock_embarque: number;
  stock_produits: number;
  especes_a_reverser: number;
}

/** Un commercial n'a pas d'e-mail : il se connecte avec son téléphone. */
export const versCompteCible = (commercial: Commercial): CompteCible => ({
  id: commercial.id,
  role: "commercial",
  nom_complet: commercial.nom_complet,
  email: null,
  telephone: commercial.telephone,
  langue: commercial.langue,
  code_agent: commercial.code_agent,
  zone_id: commercial.zone_id,
  superviseur_id: commercial.superviseur_id,
  actif: commercial.actif,
  deleted_at: commercial.deleted_at,
});

export interface RevendeurPortefeuille {
  id: string;
  code: string | null;
  nom: string;
  nom_gerant: string | null;
  telephone: string | null;
  statut: "actif" | "inactif" | "suspendu";
  zone_nom: string | null;
  total_du: number;
  total_en_retard: number;
}

export interface Objectif {
  chiffre_affaires: number;
  visites: number;
  nouveaux_revendeurs: number;
}

/** Champs d'un compte, tels que saisis dans le formulaire. */
export interface CompteValues {
  role: RoleCompte;
  nomComplet: string;
  email: string;
  telephone: string;
  langue: Langue;
  codeAgent: string;
  zoneId: string | null;
  superviseurId: string | null;
}

/** Échec d'une action. `message` vient de la base quand elle explique son refus. */
export interface ActionFailure {
  message: string | null;
}

// Les fonctions de gestion des comptes refusent avec un message en français.
const rpcFailure = (error: PostgrestError): ActionFailure => ({
  message:
    error.code === "P0001" || error.code === "42501" ? error.message : null,
});

const COMPTE_COLUMNS =
  "id, nom_complet, telephone, email, role, langue, code_agent, superviseur_id, zone_id, photo_url, actif, mot_de_passe_provisoire, created_at, deleted_at";

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

export async function chargerZones(): Promise<Zone[]> {
  const [zones, regions] = await Promise.all([
    supabase
      .from("zones")
      .select("id, nom, niveau")
      .is("deleted_at", null)
      .order("nom"),
    supabase.from("zones_regions").select("zone_id, region_id"),
  ]);

  if (zones.error) throw zones.error;
  if (regions.error) throw regions.error;

  const regionOf = new Map(
    (regions.data as { zone_id: string; region_id: string }[]).map((row) => [
      row.zone_id,
      row.region_id,
    ]),
  );

  return (zones.data as Omit<Zone, "regionId">[]).map((zone) => ({
    ...zone,
    regionId: regionOf.get(zone.id) ?? zone.id,
  }));
}

export async function chargerResponsables(): Promise<Responsable[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nom_complet, actif")
    .in("role", ["administrateur", "superviseur"])
    .is("deleted_at", null)
    .order("nom_complet");

  if (error) throw error;
  return data as Responsable[];
}

export async function chargerCommerciaux(): Promise<Commercial[]> {
  const { data, error } = await supabase
    .from("commerciaux_synthese")
    .select("*")
    .order("nom_complet");

  if (error) throw error;
  return data as Commercial[];
}

export async function chargerCommercial(id: string): Promise<Commercial | null> {
  const { data, error } = await supabase
    .from("commerciaux_synthese")
    .select("*")
    .eq("id", id)
    .maybeSingle<Commercial>();

  if (error) throw error;
  return data;
}

export async function chargerComptes(): Promise<Compte[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select(COMPTE_COLUMNS)
    .in("role", [...ROLES_COMPTE])
    .order("nom_complet");

  if (error) throw error;
  return data as Compte[];
}

/** Tout ce que la page « Commerciaux » affiche, lu en une fois. */
export async function chargerPageCommerciaux() {
  const [commerciaux, zones, responsables] = await Promise.all([
    chargerCommerciaux(),
    chargerZones(),
    chargerResponsables(),
  ]);

  return { commerciaux, zones, responsables };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Fiche d'un commercial : `commercial` est null s'il n'existe pas. */
export async function chargerFicheCommercial(id: string) {
  // Adresse mal recopiée : la base refuserait cet identifiant.
  if (!UUID.test(id)) return null;

  const [commercial, commerciaux, zones, responsables, portefeuille] =
    await Promise.all([
      chargerCommercial(id),
      chargerCommerciaux(),
      chargerZones(),
      chargerResponsables(),
      chargerPortefeuille(id),
    ]);

  return { commercial, commerciaux, zones, responsables, portefeuille };
}

/** Tout ce que la page « Utilisateurs » affiche, lu en une fois. */
export async function chargerPageUtilisateurs() {
  const [comptes, commerciaux, zones, responsables] = await Promise.all([
    chargerComptes(),
    chargerCommerciaux(),
    chargerZones(),
    chargerResponsables(),
  ]);

  return { comptes, commerciaux, zones, responsables };
}

export async function chargerPortefeuille(
  commercialId: string,
): Promise<RevendeurPortefeuille[]> {
  const { data, error } = await supabase
    .from("revendeurs")
    .select("id, code, nom, nom_gerant, telephone, statut, zone:zones(nom)")
    .eq("commercial_id", commercialId)
    .is("deleted_at", null)
    .order("nom");

  if (error) throw error;

  const revendeurs = data as unknown as (Omit<
    RevendeurPortefeuille,
    "zone_nom" | "total_du" | "total_en_retard"
  > & { zone: { nom: string } | null })[];

  if (revendeurs.length === 0) return [];

  const creances = await supabase
    .from("creances_revendeurs")
    .select("revendeur_id, total_du, total_en_retard")
    .in(
      "revendeur_id",
      revendeurs.map((revendeur) => revendeur.id),
    );

  if (creances.error) throw creances.error;

  const dues = new Map(
    (
      creances.data as {
        revendeur_id: string;
        total_du: number;
        total_en_retard: number;
      }[]
    ).map((row) => [row.revendeur_id, row]),
  );

  return revendeurs.map(({ zone, ...revendeur }) => ({
    ...revendeur,
    zone_nom: zone?.nom ?? null,
    total_du: dues.get(revendeur.id)?.total_du ?? 0,
    total_en_retard: dues.get(revendeur.id)?.total_en_retard ?? 0,
  }));
}

/** Objectif d'un mois (`mois` = premier jour, AAAA-MM-01) ; null s'il n'est pas fixé. */
export async function chargerObjectif(
  commercialId: string,
  mois: string,
): Promise<Objectif | null> {
  const { data, error } = await supabase
    .from("objectifs_commerciaux")
    .select("chiffre_affaires, visites, nouveaux_revendeurs")
    .eq("commercial_id", commercialId)
    .eq("mois", mois)
    .maybeSingle<Objectif>();

  if (error) throw error;
  return data;
}

export async function prochainCodeAgent(): Promise<string | null> {
  const { data, error } = await supabase.rpc("prochain_code_agent");
  return error ? null : (data as string);
}

// ---------------------------------------------------------------------------
// Gestion des comptes
// ---------------------------------------------------------------------------

// Un commercial se connecte avec son téléphone, le siège avec son e-mail.
const compteParams = (values: CompteValues) => {
  const commercial = values.role === "commercial";

  return {
    p_nom_complet: values.nomComplet,
    p_email: commercial ? null : values.email || null,
    p_telephone: values.telephone || null,
    p_langue: values.langue,
    p_code_agent: commercial ? values.codeAgent || null : null,
    p_zone_id: values.zoneId,
    p_superviseur_id: commercial ? values.superviseurId : null,
  };
};

export async function creerCompte(
  values: CompteValues,
  motDePasse: string,
): Promise<ActionFailure | null> {
  const { error } = await supabase.rpc("creer_compte", {
    ...compteParams(values),
    p_role: values.role,
    p_mot_de_passe: motDePasse,
  });

  return error ? rpcFailure(error) : null;
}

/** `changerRole` : à n'envoyer que si le rôle a vraiment changé (administrateur). */
export async function modifierCompte(
  id: string,
  values: CompteValues,
  changerRole: boolean,
): Promise<ActionFailure | null> {
  const { error } = await supabase.rpc("modifier_compte", {
    ...compteParams(values),
    p_id: id,
    p_role: changerRole ? values.role : null,
  });

  return error ? rpcFailure(error) : null;
}

export async function activerCompte(
  id: string,
  actif: boolean,
): Promise<ActionFailure | null> {
  const { error } = await supabase.rpc("activer_compte", {
    p_id: id,
    p_actif: actif,
  });

  return error ? rpcFailure(error) : null;
}

export async function reinitialiserMotDePasse(
  id: string,
  motDePasse: string,
): Promise<ActionFailure | null> {
  const { error } = await supabase.rpc("reinitialiser_mot_de_passe", {
    p_id: id,
    p_mot_de_passe: motDePasse,
  });

  return error ? rpcFailure(error) : null;
}

export async function archiverCompte(
  id: string,
  archiver: boolean,
): Promise<ActionFailure | null> {
  const { error } = await supabase.rpc("archiver_compte", {
    p_id: id,
    p_archiver: archiver,
  });

  return error ? rpcFailure(error) : null;
}

// ---------------------------------------------------------------------------
// Objectifs et portefeuille
// ---------------------------------------------------------------------------

export async function enregistrerObjectif(
  commercialId: string,
  mois: string,
  objectif: Objectif,
  fixePar: string,
): Promise<ActionFailure | null> {
  const { error } = await supabase.from("objectifs_commerciaux").upsert(
    {
      commercial_id: commercialId,
      mois,
      ...objectif,
      fixe_par: fixePar,
    },
    { onConflict: "commercial_id,mois" },
  );

  return error ? { message: null } : null;
}

/** Confie des revendeurs à un autre commercial. */
export async function reattribuerRevendeurs(
  revendeurIds: string[],
  commercialId: string,
): Promise<ActionFailure | null> {
  const { data, error } = await supabase
    .from("revendeurs")
    .update({ commercial_id: commercialId })
    .in("id", revendeurIds)
    .select("id");

  if (error || data.length !== revendeurIds.length) return { message: null };
  return null;
}

// ---------------------------------------------------------------------------
// Mot de passe provisoire
// ---------------------------------------------------------------------------

// Sans les caractères qui se confondent à la lecture (0/O, 1/l/I).
const PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

export function genererMotDePasse(longueur = 10): string {
  const values = crypto.getRandomValues(new Uint32Array(longueur));

  return Array.from(
    values,
    (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length],
  ).join("");
}
