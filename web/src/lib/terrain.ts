import { chargerZones } from "@/lib/comptes";
import { supabase } from "@/lib/supabase";

/**
 * Suivi du terrain : journées, positions GPS, visites et carte. Tout est
 * calculé par la base (distance au point de vente, passage confirmé,
 * bilan de journée) ; ici on ne fait que lire.
 */

export type RaisonNonConfirme =
  | "trop_loin"
  | "sans_gps"
  | "fausse_position"
  | "pdv_sans_position";

export type MotifSansResultat =
  | "boutique_fermee"
  | "gerant_absent"
  | "stock_suffisant"
  | "pas_argent"
  | "refus"
  | "autre";

export type ObjetVisite =
  | "prospection"
  | "commande"
  | "livraison"
  | "recouvrement"
  | "suivi";

export type EvenementGps =
  | "debut_journee"
  | "arrivee_pdv"
  | "vente"
  | "livraison"
  | "paiement"
  | "intervalle"
  | "fin_journee";

export type TypeActivite =
  | "debut_journee"
  | "fin_journee"
  | "arrivee"
  | "depart"
  | "commande"
  | "encaissement"
  | "livraison"
  | "releve_stock"
  | "nouveau_revendeur"
  | "arret_saute";

/** Couleur d'un revendeur sur la carte. */
export type EtatRevendeur = "normal" | "retard" | "inactif" | "suspendu";

export interface Visite {
  id: string;
  revendeur_id: string;
  agent_id: string;
  journee_id: string | null;
  objet: ObjetVisite;
  jour: string;
  arrivee_le: string;
  depart_le: string | null;
  duree_minutes: number | null;
  latitude: number | null;
  longitude: number | null;
  precision_gps_m: number | null;
  distance_pdv_m: number | null;
  position_fictive: boolean;
  passage_confirme: boolean;
  raison_non_confirme: RaisonNonConfirme | null;
  justification: string | null;
  photo_url: string | null;
  motif_sans_resultat: MotifSansResultat | null;
  notes: string | null;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_latitude: number | null;
  revendeur_longitude: number | null;
  zone_nom: string | null;
  agent_nom: string | null;
  code_agent: string | null;
  nb_commandes: number;
  montant_commandes: number;
  montant_encaisse: number;
  modes_encaissement: string | null;
  nb_livraisons: number;
  releve_stock: boolean;
  nouveau_revendeur: boolean;
}

export interface Position {
  id: string;
  evenement: EvenementGps;
  latitude: number;
  longitude: number;
  precision_gps_m: number | null;
  batterie_pct: number | null;
  capture_le: string;
}

export interface BilanJournee {
  id: string;
  agent_id: string;
  jour: string;
  debut_le: string;
  fin_le: string | null;
  duree_minutes: number | null;
  nb_visites: number;
  visites_confirmees: number;
  visites_non_confirmees: number;
  visites_sans_resultat: number;
  motifs_sans_resultat: Partial<Record<MotifSansResultat, number>>;
  nb_commandes: number;
  montant_commandes: number;
  montant_encaisse: number;
  /** Libellé du mode de paiement → montant. */
  encaissements_par_mode: Record<string, number>;
  nb_livraisons: number;
  nouveaux_revendeurs: number;
  arrets_faits: number;
  arrets_sautes: number;
  nb_positions: number;
  km_parcourus: number;
}

export interface Activite {
  moment: string;
  type: TypeActivite;
  revendeur_id: string | null;
  revendeur_nom: string | null;
  visite_id: string | null;
  montant: number | null;
  /** Numéro de commande, mode de paiement ou état de la livraison. */
  libelle: string | null;
  confirme: boolean | null;
  distance_m: number | null;
  duree_minutes: number | null;
  /** Raison du passage non confirmé (arrivée) ou motif sans résultat (départ). */
  motif: string | null;
}

export interface RevendeurCarte {
  id: string;
  code: string | null;
  nom: string;
  nom_gerant: string | null;
  telephone: string;
  latitude: number | null;
  longitude: number | null;
  zone_id: string | null;
  zone_nom: string | null;
  region_id: string | null;
  departement_id: string | null;
  commercial_id: string | null;
  commercial_nom: string | null;
  niveau: "nouveau" | "actif" | "premium";
  statut: "actif" | "inactif" | "suspendu";
  total_du: number;
  total_en_retard: number;
  jours_retard_max: number;
  derniere_commande_le: string | null;
  derniere_visite_le: string | null;
  jours_sans_commande: number;
  etat: EtatRevendeur;
}

export interface CommercialCarte {
  id: string;
  nom_complet: string;
  code_agent: string | null;
  region_id: string | null;
  zone_nom: string | null;
  journee_en_cours: boolean;
  journee_debut_le: string | null;
  /** Dernière position connue (absente si le commercial n'a jamais pointé). */
  position: Omit<Position, "id" | "precision_gps_m"> | null;
}

export interface Entrepot {
  id: string;
  nom: string;
  latitude: number | null;
  longitude: number | null;
}

/** Date du jour au Niger (AAAA-MM-JJ), comme la base. */
export const aujourdhuiNiamey = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Niamey" }).format(
    new Date(),
  );

const COLONNES_POSITION =
  "id, evenement, latitude, longitude, precision_gps_m, batterie_pct, capture_le";

/** Tout ce que montre la carte : commerciaux, revendeurs, entrepôts, visites du jour. */
export async function chargerCarte() {
  const jour = aujourdhuiNiamey();
  const [positions, commerciaux, revendeurs, entrepots, visites, zones] =
    await Promise.all([
      supabase
        .from("dernieres_positions")
        .select("agent_id, evenement, latitude, longitude, batterie_pct, capture_le"),
      supabase
        .from("commerciaux_synthese")
        .select("id, nom_complet, code_agent, region_id, zone_nom, journee_en_cours, journee_debut_le")
        .eq("actif", true)
        .is("deleted_at", null)
        .order("nom_complet"),
      supabase.from("carte_revendeurs").select("*").order("nom"),
      supabase
        .from("entrepots")
        .select("id, nom, latitude, longitude")
        .eq("actif", true)
        .is("deleted_at", null)
        .order("nom"),
      supabase
        .from("visites_detail")
        .select("*")
        .eq("jour", jour)
        .order("arrivee_le"),
      chargerZones(),
    ]);

  for (const result of [positions, commerciaux, revendeurs, entrepots, visites]) {
    if (result.error) throw result.error;
  }

  const positionDe = new Map(
    (positions.data as (NonNullable<CommercialCarte["position"]> & { agent_id: string })[]).map(
      ({ agent_id, ...position }) => [agent_id, position],
    ),
  );

  return {
    commerciaux: (commerciaux.data as Omit<CommercialCarte, "position">[]).map(
      (commercial) => ({
        ...commercial,
        position: positionDe.get(commercial.id) ?? null,
      }),
    ),
    revendeurs: revendeurs.data as RevendeurCarte[],
    entrepots: entrepots.data as Entrepot[],
    visites: visites.data as Visite[],
    zones,
    jour,
    /** Heure de lecture : sert à mesurer la fraîcheur des positions. */
    chargeLe: Date.now(),
  };
}

async function chargerPositions(agentId: string, debut: string, fin: string | null) {
  // Même marge de 5 minutes que la base, pour les horloges des téléphones.
  const marge = 5 * 60 * 1000;
  let query = supabase
    .from("positions_gps")
    .select(COLONNES_POSITION)
    .eq("agent_id", agentId)
    .gte("capture_le", new Date(Date.parse(debut) - marge).toISOString())
    .order("capture_le");
  if (fin) {
    query = query.lte("capture_le", new Date(Date.parse(fin) + marge).toISOString());
  }

  const { data, error } = await query;
  if (error) throw error;
  return data as Position[];
}

/** Les journées d'un commercial, de la plus récente à la plus ancienne. */
export async function chargerJournees(agentId: string): Promise<BilanJournee[]> {
  const { data, error } = await supabase
    .from("bilans_journees")
    .select("*")
    .eq("agent_id", agentId)
    .order("jour", { ascending: false })
    .limit(90);
  if (error) throw error;
  return data as BilanJournee[];
}

/** Une journée en détail : trajet, visites et fil d'activité. */
export async function chargerJournee(journeeId: string) {
  const { data: bilan, error } = await supabase
    .from("bilans_journees")
    .select("*")
    .eq("id", journeeId)
    .maybeSingle();
  if (error) throw error;
  if (!bilan) return null;

  const journee = bilan as BilanJournee;
  const [positions, visites, activites] = await Promise.all([
    chargerPositions(journee.agent_id, journee.debut_le, journee.fin_le),
    supabase
      .from("visites_detail")
      .select("*")
      .eq("journee_id", journee.id)
      .order("arrivee_le"),
    supabase
      .from("fil_activite")
      .select("moment, type, revendeur_id, revendeur_nom, visite_id, montant, libelle, confirme, distance_m, duree_minutes, motif")
      .eq("agent_id", journee.agent_id)
      .eq("jour", journee.jour)
      .order("moment"),
  ]);
  if (visites.error) throw visites.error;
  if (activites.error) throw activites.error;

  return {
    bilan: journee,
    positions,
    visites: visites.data as Visite[],
    activites: activites.data as Activite[],
  };
}

/** La journée d'aujourd'hui d'un commercial, en détail ; null s'il ne l'a pas démarrée. */
export async function chargerJourneeDuJour(agentId: string) {
  const { data, error } = await supabase
    .from("journees_agent")
    .select("id")
    .eq("agent_id", agentId)
    .eq("jour", aujourdhuiNiamey())
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? chargerJournee(data.id) : null;
}

export type JourneeDetaillee = NonNullable<Awaited<ReturnType<typeof chargerJournee>>>;

/** Les visites d'un commercial, des plus récentes aux plus anciennes. */
export async function chargerVisites(agentId: string): Promise<Visite[]> {
  const { data, error } = await supabase
    .from("visites_detail")
    .select("*")
    .eq("agent_id", agentId)
    .order("arrivee_le", { ascending: false })
    .limit(300);
  if (error) throw error;
  return data as Visite[];
}

/**
 * Adresse d'une photo de visite. Les photos de démonstration sont dans le
 * site ; celles des téléphones arriveront avec le stockage de fichiers.
 */
export const adressePhoto = (photo: string | null) =>
  photo && (photo.startsWith("/") || photo.startsWith("https://")) ? photo : null;
