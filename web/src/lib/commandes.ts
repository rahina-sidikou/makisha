import { chargerZones } from "@/lib/comptes";
import type { CommercialChoix, NiveauRevendeur, StatutRevendeur } from "@/lib/revendeurs";
import { supabase } from "@/lib/supabase";
import type { StatutLivraison } from "@/lib/tournees";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Commandes. Les prix, remises, produits offerts et totaux sont calculés
 * par la base à partir du tarif : ici on n'envoie que les produits et les
 * quantités.
 */

export const STATUTS_COMMANDE = [
  "devis",
  "confirmee",
  "en_preparation",
  "en_livraison",
  "livree",
  "annulee",
] as const;
export type StatutCommande = (typeof STATUTS_COMMANDE)[number];

export const STATUTS_PAIEMENT = ["impaye", "partiel", "paye"] as const;
export type StatutPaiement = (typeof STATUTS_PAIEMENT)[number];

export type TypeCommande = "prevente" | "vente_directe";

export interface Commande {
  id: string;
  numero: string;
  type: TypeCommande;
  statut: StatutCommande;
  date_commande: string;
  date_livraison_souhaitee: string | null;
  date_echeance: string | null;
  montant_brut: number;
  montant_remise: number;
  montant_total: number;
  montant_paye: number;
  statut_paiement: StatutPaiement;
  reste_du: number;
  en_retard: boolean;
  motif_annulation: string | null;
  annulee_le: string | null;
  annulee_par_nom: string | null;
  notes: string | null;
  saisie_le: string;
  created_at: string;
  visite_id: string | null;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  revendeur_adresse: string | null;
  zone_id: string | null;
  zone_nom: string | null;
  region_id: string | null;
  agent_id: string | null;
  agent_nom: string | null;
  code_agent: string | null;
  cree_par: string | null;
  cree_par_nom: string | null;
  nb_lignes: number;
}

export interface LigneCommande {
  id: string;
  produit_id: string;
  produit_code: string;
  produit_nom: string;
  unite: string;
  quantite: number;
  quantite_gratuite: number;
  prix_unitaire: number;
  remise: number;
  montant_ligne: number;
  promotion_nom: string | null;
}

export interface PaiementCommande {
  id: string;
  paiement_id: string;
  montant: number;
  numero: string | null;
  encaisse_le: string;
  statut: "en_attente" | "confirme" | "rejete";
  mode: string;
  encaisse_par_nom: string | null;
}

export interface LivraisonCommande {
  id: string;
  statut: StatutLivraison;
  date_prevue: string | null;
  livree_le: string | null;
  livreur_nom: string | null;
}

/** Revendeur proposé dans le formulaire, avec ce qu'il faut savoir de son crédit. */
export interface RevendeurChoix {
  id: string;
  code: string;
  nom: string;
  telephone: string;
  zone_nom: string | null;
  niveau: NiveauRevendeur;
  statut: StatutRevendeur;
  commercial_id: string | null;
  plafond_credit: number;
  encours: number;
  en_retard: number;
  credit_disponible: number;
}

export interface ProduitChoix {
  id: string;
  code: string;
  nom: string;
  unite: string;
  prix_base: number;
}

export interface Estimation {
  prix_unitaire: number;
  remise: number;
  quantite_gratuite: number;
  montant: number;
  promotion_nom: string | null;
}

export interface Entreprise {
  nom: string;
  adresse: string;
  telephone: string;
  identifiant: string;
  /** Image intégrée (data:image/…) ou vide : le petit éléphant de Makisha. */
  logo: string;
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

export async function chargerPageCommandes() {
  const [commandes, zones, commerciaux] = await Promise.all([
    supabase.from("commandes_liste").select("*").order("date_commande", { ascending: false }).order("numero", { ascending: false }),
    chargerZones(),
    chargerCommerciauxChoix(),
  ]);
  if (commandes.error) throw commandes.error;
  return { commandes: commandes.data as Commande[], zones, commerciaux };
}

async function chargerCommandesOu(colonne: "agent_id" | "revendeur_id", id: string) {
  const { data, error } = await supabase
    .from("commandes_liste")
    .select("*")
    .eq(colonne, id)
    .order("date_commande", { ascending: false })
    .order("numero", { ascending: false });
  if (error) throw error;
  return data as Commande[];
}

/** Onglet « Commandes » de la fiche d'un commercial. */
export const chargerCommandesCommercial = (id: string) => chargerCommandesOu("agent_id", id);

/** Onglet « Commandes » de la fiche d'un revendeur. */
export const chargerCommandesRevendeur = (id: string) => chargerCommandesOu("revendeur_id", id);

/** Fiche d'une commande : `commande` est null si elle n'existe pas. */
export async function chargerFicheCommande(id: string) {
  if (!UUID.test(id)) return null;
  const [commande, lignes, paiements, livraisons] = await Promise.all([
    supabase.from("commandes_liste").select("*").eq("id", id).maybeSingle(),
    supabase.from("commande_lignes_detail").select("*").eq("commande_id", id).order("created_at"),
    supabase.from("commande_paiements").select("*").eq("commande_id", id).order("encaisse_le"),
    supabase
      .from("livraisons_liste")
      .select("id, statut, date_prevue, livree_le, livreur_nom")
      .eq("commande_id", id)
      .order("created_at"),
  ]);
  for (const result of [commande, lignes, paiements, livraisons]) {
    if (result.error) throw result.error;
  }
  return {
    commande: commande.data as Commande | null,
    lignes: lignes.data as LigneCommande[],
    paiements: paiements.data as PaiementCommande[],
    livraisons: livraisons.data as LivraisonCommande[],
  };
}

/** Ce qu'il faut pour saisir une commande (et la commande elle-même pour la modifier). */
export async function chargerFormulaireCommande(id: string) {
  const [revendeurs, produits, commerciaux, fiche] = await Promise.all([
    supabase
      .from("revendeurs_synthese")
      .select("id, code, nom, telephone, zone_nom, niveau, statut, commercial_id, plafond_credit, encours, en_retard, credit_disponible")
      .is("deleted_at", null)
      .order("nom"),
    supabase.from("produits").select("id, code, nom, unite, prix_base").eq("actif", true).is("deleted_at", null).order("nom"),
    chargerCommerciauxChoix(),
    id ? chargerFicheCommande(id) : Promise.resolve(null),
  ]);
  if (revendeurs.error) throw revendeurs.error;
  if (produits.error) throw produits.error;
  return {
    revendeurs: revendeurs.data as RevendeurChoix[],
    produits: produits.data as ProduitChoix[],
    commerciaux,
    fiche,
  };
}

/** Prix que la base appliquera à une ligne (aperçu pendant la saisie). */
export async function estimerLigne(produitId: string, revendeurId: string, quantite: number): Promise<Estimation | null> {
  const { data, error } = await supabase.rpc("tarif", {
    p_produit: produitId,
    p_revendeur: revendeurId,
    p_quantite: quantite,
  });
  if (error) return null;
  return ((data as Estimation[])[0] ?? null);
}

/** Coordonnées de l'entreprise pour les documents imprimés. */
export async function chargerEntreprise(): Promise<Entreprise> {
  const { data, error } = await supabase
    .from("parametres")
    .select("cle, valeur")
    .in("cle", ["entreprise_nom", "entreprise_adresse", "entreprise_telephone", "entreprise_identifiant", "entreprise_logo"]);
  if (error) throw error;
  const valeur = (cle: string) => {
    const v = (data as { cle: string; valeur: unknown }[]).find((p) => p.cle === cle)?.valeur;
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  };
  return {
    nom: valeur("entreprise_nom") || "Makisha",
    adresse: valeur("entreprise_adresse"),
    telephone: valeur("entreprise_telephone"),
    identifiant: valeur("entreprise_identifiant"),
    logo: valeur("entreprise_logo"),
  };
}

export async function chargerDocumentCommande(id: string) {
  const [fiche, entreprise] = await Promise.all([chargerFicheCommande(id), chargerEntreprise()]);
  return fiche ? { ...fiche, entreprise, genereLe: new Date().toISOString() } : null;
}

// ---------------------------------------------------------------------------
// Modifications
// ---------------------------------------------------------------------------

export interface Echec {
  cle: "refuse" | "regle";
  message: string;
}

const echec = (error: PostgrestError): Echec =>
  error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)
    ? { cle: "refuse", message: error.message }
    : { cle: "regle", message: error.message };

export interface CommandeValues {
  revendeurId: string;
  agentId: string | null;
  type: TypeCommande;
  devis: boolean;
  dateLivraisonSouhaitee: string | null;
  notes: string;
}

/** Crée (id null) ou modifie une commande ; renvoie son id, ou l'échec. */
export async function enregistrerCommande(
  id: string | null,
  values: CommandeValues,
  lignes: { produitId: string; quantite: number }[],
): Promise<{ id: string | null; echec: Echec | null }> {
  const { data, error } = await supabase.rpc("enregistrer_commande", {
    p_id: id,
    p_commande: {
      revendeur_id: values.revendeurId,
      agent_id: values.agentId ?? "",
      type: values.type,
      statut: values.devis ? "devis" : "confirmee",
      date_livraison_souhaitee: values.dateLivraisonSouhaitee ?? "",
      notes: values.notes,
    },
    p_lignes: lignes.map((ligne) => ({ produit_id: ligne.produitId, quantite: ligne.quantite })),
  });
  return error ? { id: null, echec: echec(error) } : { id: data as string, echec: null };
}

export async function confirmerDevis(id: string) {
  const { error } = await supabase.rpc("confirmer_devis", { p_id: id });
  return error ? echec(error) : null;
}

export async function passerEnPreparation(id: string) {
  const { error } = await supabase.from("commandes").update({ statut: "en_preparation" }).eq("id", id);
  return error ? echec(error) : null;
}

export async function annulerCommande(id: string, motif: string) {
  const { error } = await supabase
    .from("commandes")
    .update({ statut: "annulee", motif_annulation: motif })
    .eq("id", id);
  return error ? echec(error) : null;
}
