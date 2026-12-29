import { relevePath } from "@/config/paths";
import { supabase } from "@/lib/supabase";
import { createClient, type PostgrestError, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Branchements externes (module 14) : interrupteurs des branchements,
 * lien de consultation d'un revendeur et son relevé public, notifications
 * Mobile Money que la base n'a pas pu rapprocher. Les envois et les
 * vérifications automatiques se font côté serveur (fonctions Edge) ;
 * aucune clé de fournisseur n'est jamais dans le tableau de bord.
 */

export interface Echec {
  cle: "refuse" | "regle";
  message: string;
}

// Les règles de la base parlent français ; un refus des règles d'accès, non.
const echec = (error: PostgrestError): Echec =>
  error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)
    ? { cle: "refuse", message: error.message }
    : { cle: "regle", message: error.message };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Interrupteurs (Administration › Réglages)
// ---------------------------------------------------------------------------

export const BRANCHEMENTS = ["integration_whatsapp", "integration_sms", "integration_mobile_money", "integration_consultation"] as const;
export type Branchement = (typeof BRANCHEMENTS)[number];

export interface ReglagesBranchements {
  actifs: Record<Branchement, boolean>;
  joursConsultation: number;
}

export async function chargerBranchements(): Promise<ReglagesBranchements> {
  const { data, error } = await supabase
    .from("parametres")
    .select("cle, valeur")
    .in("cle", [...BRANCHEMENTS, "integration_consultation_jours"]);
  if (error) throw error;
  const valeur = (cle: string) => (data as { cle: string; valeur: unknown }[]).find((p) => p.cle === cle)?.valeur;
  return {
    actifs: Object.fromEntries(BRANCHEMENTS.map((cle) => [cle, valeur(cle) === true])) as Record<Branchement, boolean>,
    joursConsultation: Number(valeur("integration_consultation_jours") ?? 90),
  };
}

/** Allume ou éteint un branchement (administrateur). */
export async function changerBranchement(cle: Branchement, actif: boolean) {
  const { data, error } = await supabase.from("parametres").update({ valeur: actif }).eq("cle", cle).select("cle");
  if (error) return echec(error);
  return data.length === 0 ? ({ cle: "refuse", message: "" } satisfies Echec) : null;
}

// ---------------------------------------------------------------------------
// Lien de consultation d'un revendeur (siège)
// ---------------------------------------------------------------------------

export interface LienConsultation {
  id: string;
  expire_le: string;
  derniere_consultation_le: string | null;
  nb_consultations: number;
  cree_par_nom: string | null;
  created_at: string;
}

/** Le lien actif d'un revendeur, si les liens de consultation sont allumés. */
export async function chargerLienConsultation(revendeurId: string) {
  if (!UUID.test(revendeurId)) return { active: false, entreprise: "", lien: null };
  const [lien, reglages] = await Promise.all([
    supabase
      .from("liens_consultation_liste")
      .select("id, expire_le, derniere_consultation_le, nb_consultations, cree_par_nom, created_at")
      .eq("revendeur_id", revendeurId)
      .eq("actif", true)
      .maybeSingle(),
    supabase.from("parametres").select("cle, valeur").in("cle", ["integration_consultation", "entreprise_nom"]),
  ]);
  if (lien.error) throw lien.error;
  if (reglages.error) throw reglages.error;
  const valeur = (cle: string) => (reglages.data as { cle: string; valeur: unknown }[]).find((p) => p.cle === cle)?.valeur;
  const entreprise = valeur("entreprise_nom");
  return {
    active: valeur("integration_consultation") === true,
    entreprise: typeof entreprise === "string" && entreprise ? entreprise : "Makisha",
    lien: lien.data as LienConsultation | null,
  };
}

/** Nouveau lien (remplace l'ancien). Le jeton n'est rendu qu'ici, une seule fois. */
export async function creerLienConsultation(revendeurId: string) {
  const { data, error } = await supabase.rpc("creer_lien_consultation", { p_revendeur: revendeurId });
  return error
    ? { nouveau: null, echec: echec(error) }
    : { nouveau: data as { jeton: string; expire_le: string }, echec: null };
}

export async function revoquerLienConsultation(revendeurId: string) {
  const { error } = await supabase.rpc("revoquer_lien_consultation", { p_revendeur: revendeurId });
  return error ? echec(error) : null;
}

/** L'adresse complète de la page publique, à envoyer au revendeur. */
export const adresseReleve = (jeton: string) => `${window.location.origin}${relevePath(jeton)}`;

// ---------------------------------------------------------------------------
// Relevé public (/releve/:jeton), lu sans connexion
// ---------------------------------------------------------------------------

export interface Releve {
  revendeur: string;
  entreprise: string | null;
  entreprise_telephone: string | null;
  genere_le: string;
  valable_jusqu_au: string;
  total_du: number;
  total_en_retard: number;
  commandes: {
    numero: string;
    date_commande: string;
    montant_total: number;
    montant_paye: number;
    reste_du: number;
    date_echeance: string | null;
    jours_retard: number;
  }[];
  paiements: {
    numero: string | null;
    encaisse_le: string;
    montant: number;
    mode: string;
    reference_transaction: string | null;
    statut: "en_attente" | "confirme" | "rejete";
  }[];
}

// Un client à part, sans session : la page montre exactement ce que voit
// le revendeur, même ouverte dans un navigateur où le siège est connecté.
let clientPublic: SupabaseClient | null = null;
const client = () =>
  (clientPublic ??= createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "makisha-releve" },
  }));

/** Le relevé, ou null si le lien n'est pas (ou plus) valable. */
export async function chargerReleve(jeton: string): Promise<Releve | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(jeton)) return null;
  const { data, error } = await client().rpc("releve_revendeur", { p_jeton: jeton });
  if (error) throw error;
  return (data as Releve | null) ?? null;
}

// ---------------------------------------------------------------------------
// Notifications Mobile Money non rapprochées (page Paiements, siège)
// ---------------------------------------------------------------------------

export interface NotificationMobileMoney {
  id: string;
  mode_libelle: string;
  reference_transaction: string;
  montant: number;
  telephone: string | null;
  recue_le: string;
  motif: string | null;
  paiement_id: string | null;
  paiement_numero: string | null;
  revendeur_nom: string | null;
}

export async function chargerNotificationsNonRapprochees(): Promise<NotificationMobileMoney[]> {
  const { data, error } = await supabase
    .from("notifications_mobile_money_liste")
    .select("id, mode_libelle, reference_transaction, montant, telephone, recue_le, motif, paiement_id, paiement_numero, revendeur_nom")
    .eq("statut", "non_rapprochee")
    .order("recue_le", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as NotificationMobileMoney[];
}

/** Le siège a traité la notification : elle quitte la liste. */
export async function classerNotification(id: string) {
  const { error } = await supabase.rpc("classer_notification_mobile_money", { p_notification: id });
  return error ? echec(error) : null;
}
