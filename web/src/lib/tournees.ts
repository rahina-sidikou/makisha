import { supabase } from "@/lib/supabase";
import type { MotifSansResultat } from "@/lib/terrain";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Tournées et livraisons (cahier des charges, 3.7 et 4.11). Le siège
 * planifie la tournée d'un commercial et charge son véhicule ; le commercial
 * exécute. Une livraison validée exige une preuve, et c'est elle qui fait
 * sortir la marchandise du stock du livreur (la base s'en charge).
 */

export type StatutTournee = "planifiee" | "en_cours" | "terminee" | "annulee";
export type StatutArret = "prevu" | "fait" | "saute";
export const OBJETS_ARRET = ["livraison", "commande", "recouvrement", "suivi", "prospection"] as const;
export type ObjetArret = (typeof OBJETS_ARRET)[number];
export type StatutLivraison = "planifiee" | "en_cours" | "livree" | "partielle" | "echouee" | "annulee";

export interface Tournee {
  id: string;
  nom: string | null;
  jour: string;
  agent_id: string;
  agent_nom: string;
  code_agent: string | null;
  entrepot_id: string | null;
  entrepot_nom: string | null;
  vehicule: string | null;
  statut: StatutTournee;
  debut_le: string | null;
  fin_le: string | null;
  nb_arrets: number;
  faits: number;
  sautes: number;
  nb_livraisons: number;
  livrees: number;
  echouees: number;
  a_charger: number;
}

export interface Arret {
  id: string;
  tournee_id: string;
  ordre: number;
  objet: ObjetArret;
  statut: StatutArret;
  motif_saut: MotifSansResultat | null;
  note: string | null;
  fait_le: string | null;
  visite_id: string | null;
  visite_arrivee_le: string | null;
  passage_confirme: boolean | null;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  revendeur_adresse: string | null;
  latitude: number | null;
  longitude: number | null;
  zone_nom: string | null;
  commande_id: string | null;
  commande_numero: string | null;
  commande_montant: number | null;
  livraison_id: string | null;
  livraison_statut: StatutLivraison | null;
}

export interface Livraison {
  id: string;
  commande_id: string;
  commande_numero: string;
  commande_montant: number;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  zone_nom: string | null;
  livreur_id: string | null;
  livreur_nom: string | null;
  tournee_id: string | null;
  tournee_jour: string | null;
  tournee_nom: string | null;
  statut: StatutLivraison;
  date_prevue: string | null;
  livree_le: string | null;
  latitude: number | null;
  longitude: number | null;
  nom_receptionnaire: string | null;
  signature_url: string | null;
  photo_url: string | null;
  motif_echec: string | null;
  notes: string | null;
  chargee_le: string | null;
  remplace_id: string | null;
  created_at: string;
}

/** Une ligne de commande : commandé, déjà remis, reste à livrer. */
export interface LigneALivrer {
  id: string;
  produit_nom: string;
  produit_code: string;
  unite: string;
  quantite_commandee: number;
  quantite_livree: number;
  reste_a_livrer: number;
}

export interface LigneLivree {
  id: string;
  commande_ligne_id: string | null;
  produit_nom: string;
  unite: string;
  numero_lot: string | null;
  quantite: number;
}

export interface CommandeALivrer {
  id: string;
  numero: string;
  date_commande: string;
  date_livraison_souhaitee: string | null;
  montant_total: number;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  latitude: number | null;
  longitude: number | null;
  zone_nom: string | null;
  agent_id: string | null;
  agent_nom: string | null;
  derniere_livraison: StatutLivraison | null;
  a_reprendre_id: string | null;
}

export interface Personne {
  id: string;
  nom_complet: string;
  actif: boolean;
}

export interface RevendeurArret {
  id: string;
  nom: string;
  code: string | null;
  zone_nom: string | null;
  latitude: number | null;
  longitude: number | null;
  commercial_id: string | null;
}

export interface EntrepotDepart {
  id: string;
  nom: string;
  actif: boolean;
  latitude: number | null;
  longitude: number | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function chargerCommerciaux(): Promise<Personne[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nom_complet, actif")
    .eq("role", "commercial")
    .is("deleted_at", null)
    .order("nom_complet");
  if (error) throw error;
  return data as Personne[];
}

/** Page « Tournées et livraisons » : calendrier et livraisons. */
export async function chargerPageTournees() {
  const [tournees, livraisons, aLivrer, commerciaux] = await Promise.all([
    supabase.from("tournees_liste").select("*").order("jour"),
    supabase.from("livraisons_liste").select("*").order("date_prevue", { ascending: false, nullsFirst: true }),
    supabase.from("commandes_a_livrer").select("*").order("date_commande"),
    chargerCommerciaux(),
  ]);
  for (const result of [tournees, livraisons, aLivrer]) {
    if (result.error) throw result.error;
  }
  return {
    tournees: tournees.data as Tournee[],
    livraisons: livraisons.data as Livraison[],
    aLivrer: aLivrer.data as CommandeALivrer[],
    commerciaux,
  };
}

/** Fiche d'une tournée : null si elle n'existe pas. */
export async function chargerTournee(id: string) {
  if (!UUID.test(id)) return null;
  const [tournee, arrets, livraisons] = await Promise.all([
    supabase.from("tournees_liste").select("*").eq("id", id).maybeSingle(),
    supabase.from("tournee_arrets_detail").select("*").eq("tournee_id", id).order("ordre"),
    supabase.from("livraisons_liste").select("*").eq("tournee_id", id),
  ]);
  for (const result of [tournee, arrets, livraisons]) {
    if (result.error) throw result.error;
  }
  if (!tournee.data) return null;
  const t = tournee.data as Tournee;
  const entrepot = t.entrepot_id
    ? await supabase.from("entrepots").select("id, nom, actif, latitude, longitude").eq("id", t.entrepot_id).maybeSingle()
    : null;
  if (entrepot?.error) throw entrepot.error;
  return {
    tournee: t,
    arrets: arrets.data as Arret[],
    livraisons: livraisons.data as Livraison[],
    entrepot: (entrepot?.data as EntrepotDepart | null) ?? null,
  };
}

/** Formulaire de tournée : tout ce qu'il faut pour la composer. */
export async function chargerFormulaireTournee(id: string) {
  const [commerciaux, entrepots, revendeurs, aLivrer, fiche] = await Promise.all([
    chargerCommerciaux(),
    supabase.from("entrepots").select("id, nom, actif, latitude, longitude").is("deleted_at", null).order("created_at"),
    supabase
      .from("revendeurs_synthese")
      .select("id, nom, code, zone_nom, latitude, longitude, commercial_id")
      .is("deleted_at", null)
      .neq("statut", "inactif")
      .order("nom"),
    supabase.from("commandes_a_livrer").select("*").order("date_commande"),
    id ? chargerTournee(id) : Promise.resolve(null),
  ]);
  for (const result of [entrepots, revendeurs, aLivrer]) {
    if (result.error) throw result.error;
  }
  return {
    commerciaux,
    entrepots: entrepots.data as EntrepotDepart[],
    revendeurs: revendeurs.data as RevendeurArret[],
    aLivrer: aLivrer.data as CommandeALivrer[],
    fiche,
  };
}

/** Une livraison, ses lignes, son historique et sa preuve. */
export async function chargerLivraison(id: string) {
  if (!UUID.test(id)) return null;
  const { data, error } = await supabase.from("livraisons_liste").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const livraison = data as Livraison;
  const [lignes, livrees, historique, preuve] = await Promise.all([
    supabase.from("commande_lignes_livraison").select("*").eq("commande_id", livraison.commande_id),
    supabase.from("livraison_lignes_detail").select("*").eq("livraison_id", id),
    supabase.from("livraisons_liste").select("*").eq("commande_id", livraison.commande_id).order("created_at"),
    urlPreuve(livraison.photo_url ?? livraison.signature_url),
  ]);
  for (const result of [lignes, livrees, historique]) {
    if (result.error) throw result.error;
  }
  return {
    livraison,
    lignes: lignes.data as LigneALivrer[],
    livrees: livrees.data as LigneLivree[],
    historique: historique.data as Livraison[],
    preuve,
  };
}

/** Pour planifier : livreurs possibles et tournées encore ouvertes. */
export async function chargerPlanification() {
  const [commerciaux, tournees] = await Promise.all([
    chargerCommerciaux(),
    supabase.from("tournees_liste").select("*").in("statut", ["planifiee", "en_cours"]).order("jour"),
  ]);
  if (tournees.error) throw tournees.error;
  return { commerciaux, tournees: tournees.data as Tournee[] };
}

/** Onglet « Tournées » de la fiche d'un commercial. */
export async function chargerTourneesCommercial(agentId: string) {
  const { data, error } = await supabase
    .from("tournees_liste")
    .select("*")
    .eq("agent_id", agentId)
    .order("jour", { ascending: false });
  if (error) throw error;
  return data as Tournee[];
}

// ---------------------------------------------------------------------------
// Preuves (photos, signatures)
// ---------------------------------------------------------------------------

const BUCKET = "preuves";

/** Adresse affichable d'une preuve : image de démonstration, ou lien signé d'une heure. */
export async function urlPreuve(chemin: string | null): Promise<string | null> {
  if (!chemin) return null;
  if (chemin.startsWith("/") || chemin.startsWith("http")) return chemin;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(chemin, 3600);
  return error ? null : data.signedUrl;
}

/** Envoie la photo de la preuve ; renvoie son chemin dans le stockage. */
export async function envoyerPreuve(livraisonId: string, fichier: File): Promise<string | null> {
  const extension = fichier.type === "image/png" ? "png" : fichier.type === "image/webp" ? "webp" : "jpg";
  const chemin = `livraisons/${livraisonId}/${Date.now()}.${extension}`;
  const { error } = await supabase.storage.from(BUCKET).upload(chemin, fichier, { contentType: fichier.type });
  return error ? null : chemin;
}

// ---------------------------------------------------------------------------
// Saisies
// ---------------------------------------------------------------------------

export interface Echec {
  cle: "refuse" | "regle";
  message: string;
}

// Les règles de la base parlent français ; un refus des règles d'accès, non.
const echec = (error: PostgrestError): Echec =>
  error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)
    ? { cle: "refuse", message: error.message }
    : { cle: "regle", message: error.message };

export interface TourneeValues {
  jour: string;
  agentId: string;
  entrepotId: string | null;
  vehicule: string;
  nom: string;
}

export interface ArretValues {
  revendeurId: string;
  objet: ObjetArret;
  commandeId: string | null;
}

export async function enregistrerTournee(id: string | null, values: TourneeValues, arrets: ArretValues[]) {
  const { data, error } = await supabase.rpc("enregistrer_tournee", {
    p_id: id,
    p_tournee: {
      jour: values.jour,
      agent_id: values.agentId,
      entrepot_id: values.entrepotId ?? "",
      vehicule: values.vehicule,
      nom: values.nom,
    },
    p_arrets: arrets.map((a) => ({ revendeur_id: a.revendeurId, objet: a.objet, commande_id: a.commandeId ?? "" })),
  });
  return error ? { id: null, echec: echec(error) } : { id: data as string, echec: null };
}

/** Charger le véhicule : renvoie le nombre de produits chargés. */
export async function chargerVehicule(tourneeId: string) {
  const { data, error } = await supabase.rpc("charger_tournee", { p_tournee: tourneeId });
  return error ? { nombre: 0, echec: echec(error) } : { nombre: data as number, echec: null };
}

export async function annulerTournee(id: string) {
  const { error } = await supabase.from("tournees").update({ statut: "annulee" }).eq("id", id);
  return error ? echec(error) : null;
}

export async function planifierLivraison(
  commandeId: string,
  date: string,
  livreurId: string,
  tourneeId: string | null,
  remplaceId: string | null,
) {
  const { error } = await supabase.rpc("planifier_livraison", {
    p_commande: commandeId,
    p_date: date,
    p_livreur: livreurId,
    p_tournee: tourneeId,
    p_remplace: remplaceId,
  });
  return error ? echec(error) : null;
}

export async function validerLivraison(
  id: string,
  statut: "livree" | "partielle" | "echouee",
  options: { lignes?: { commandeLigneId: string; quantite: number }[]; receptionnaire?: string; photo?: string; motif?: string },
) {
  const { error } = await supabase.rpc("valider_livraison", {
    p_id: id,
    p_statut: statut,
    p_lignes: options.lignes?.map((l) => ({ commande_ligne_id: l.commandeLigneId, quantite: l.quantite })) ?? null,
    p_receptionnaire: options.receptionnaire ?? null,
    p_photo: options.photo ?? null,
    p_motif: options.motif ?? null,
  });
  return error ? echec(error) : null;
}

export async function annulerLivraison(id: string) {
  const { error } = await supabase.from("livraisons").update({ statut: "annulee" }).eq("id", id);
  return error ? echec(error) : null;
}
