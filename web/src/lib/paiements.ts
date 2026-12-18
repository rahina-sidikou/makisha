import { chargerEntreprise } from "@/lib/commandes";
import { supabase } from "@/lib/supabase";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Paiements, créances et relances (cahier, 3.9 et 3.10). Un encaissement
 * saisi sur le terrain est « en attente » jusqu'à ce que le siège le
 * confirme ou le rejette ; il compte comme payé dès sa saisie. Les
 * relances sont préparées chaque jour par la base.
 */

export type StatutPaiement = "en_attente" | "confirme" | "rejete";
export type StatutRelance = "planifiee" | "envoyee" | "echouee" | "annulee";
export const CANAUX = ["whatsapp", "sms", "appel"] as const;
export type Canal = (typeof CANAUX)[number];
export type Langue = "fr" | "ha" | "dje";

export interface Paiement {
  id: string;
  numero: string | null;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  zone_nom: string | null;
  montant: number;
  mode_code: string;
  mode_libelle: string;
  mode_type: "especes" | "mobile_money" | "transfert" | "autre";
  reference_transaction: string | null;
  telephone_payeur: string | null;
  statut: StatutPaiement;
  recu_url: string | null;
  encaisse_par: string | null;
  encaisse_par_nom: string | null;
  par_commercial: boolean | null;
  encaisse_le: string;
  valide_par_nom: string | null;
  valide_le: string | null;
  motif_rejet: string | null;
  notes: string | null;
  reparti: number;
  non_reparti: number;
  nb_commandes: number;
}

export interface Repartition {
  id: string;
  commande_id: string;
  commande_numero: string;
  date_commande: string;
  montant_total: number;
  reste_du: number;
  montant: number;
}

export interface EspecesAReverser {
  agent_id: string;
  agent_nom: string;
  code_agent: string | null;
  montant: number;
  nb: number;
  depuis: string;
}

export interface ModePaiement {
  code: string;
  libelle: string;
  type: string;
  reference_obligatoire: boolean;
  actif: boolean;
}

export interface CommandeAPayer {
  id: string;
  numero: string;
  date_commande: string;
  date_echeance: string | null;
  montant_total: number;
  reste_du: number;
  jours_retard: number;
}

export interface Creance {
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  langue: Langue;
  revendeur_statut: string;
  plafond_credit: number;
  zone_nom: string | null;
  region_id: string | null;
  commercial_id: string | null;
  commercial_nom: string | null;
  total_du: number;
  a_echoir: number;
  retard_30: number;
  retard_60: number;
  retard_90: number;
  retard_plus: number;
  total_en_retard: number;
  jours_retard_max: number;
  prochaine_echeance: string | null;
  derniere_relance_le: string | null;
}

export interface EcheanceDue {
  commande_id: string;
  numero: string;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_telephone: string;
  agent_nom: string | null;
  date_echeance: string;
  montant: number;
  reste_du: number;
  jours_retard: number;
}

export interface Relance {
  id: string;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  revendeur_telephone: string;
  langue: Langue;
  commande_id: string | null;
  commande_numero: string | null;
  reste_du: number | null;
  date_echeance: string | null;
  canal: Canal;
  destinataire: string;
  message: string;
  statut: StatutRelance;
  planifiee_le: string;
  envoyee_le: string | null;
  erreur: string | null;
  cree_par_nom: string | null;
}

export interface RevendeurPayeur {
  id: string;
  nom: string;
  code: string | null;
  telephone: string;
  zone_nom: string | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function chargerModes(): Promise<ModePaiement[]> {
  const { data, error } = await supabase.from("modes_paiement").select("code, libelle, type, reference_obligatoire, actif").order("ordre");
  if (error) throw error;
  return data as ModePaiement[];
}

async function chargerCommerciaux() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nom_complet, actif")
    .eq("role", "commercial")
    .is("deleted_at", null)
    .order("nom_complet");
  if (error) throw error;
  return data as { id: string; nom_complet: string; actif: boolean }[];
}

export async function chargerPagePaiements() {
  const [paiements, especes, modes, commerciaux] = await Promise.all([
    supabase.from("paiements_liste").select("*").order("encaisse_le", { ascending: false }).limit(2000),
    supabase.from("especes_a_reverser").select("*").order("montant", { ascending: false }),
    chargerModes(),
    chargerCommerciaux(),
  ]);
  if (paiements.error) throw paiements.error;
  if (especes.error) throw especes.error;
  return {
    paiements: paiements.data as Paiement[],
    especes: especes.data as EspecesAReverser[],
    modes,
    commerciaux,
  };
}

/** Un encaissement, sa répartition et la photo de son reçu. */
export async function chargerPaiement(id: string) {
  if (!UUID.test(id)) return null;
  const [paiement, repartition] = await Promise.all([
    supabase.from("paiements_liste").select("*").eq("id", id).maybeSingle(),
    supabase.from("paiement_repartition").select("*").eq("paiement_id", id).order("date_commande"),
  ]);
  if (paiement.error) throw paiement.error;
  if (repartition.error) throw repartition.error;
  if (!paiement.data) return null;
  const p = paiement.data as Paiement;
  return { paiement: p, repartition: repartition.data as Repartition[], photo: await urlPhoto(p.recu_url) };
}

/** Le reçu imprimable. */
export async function chargerRecu(id: string) {
  const [fiche, entreprise] = await Promise.all([chargerPaiement(id), chargerEntreprise()]);
  return fiche ? { ...fiche, entreprise, genereLe: new Date().toISOString() } : null;
}

/** Photo d'un reçu : image de démonstration, ou lien signé d'une heure. */
async function urlPhoto(chemin: string | null): Promise<string | null> {
  if (!chemin) return null;
  if (chemin.startsWith("/") || chemin.startsWith("http")) return chemin;
  const { data, error } = await supabase.storage.from("preuves").createSignedUrl(chemin, 3600);
  return error ? null : data.signedUrl;
}

/** Pour saisir un paiement : revendeurs et modes de paiement. */
export async function chargerSaisiePaiement() {
  const [revendeurs, modes] = await Promise.all([
    supabase.from("revendeurs").select("id, nom, code, telephone, zones(nom)").is("deleted_at", null).order("nom"),
    chargerModes(),
  ]);
  if (revendeurs.error) throw revendeurs.error;
  return {
    revendeurs: (revendeurs.data as unknown as { id: string; nom: string; code: string | null; telephone: string; zones: { nom: string } | null }[]).map(
      (r): RevendeurPayeur => ({ id: r.id, nom: r.nom, code: r.code, telephone: r.telephone, zone_nom: r.zones?.nom ?? null }),
    ),
    modes: modes.filter((m) => m.actif),
  };
}

/** Ce qu'un revendeur doit encore, de la plus ancienne échéance à la plus récente. */
export async function chargerCommandesAPayer(revendeurId: string): Promise<CommandeAPayer[]> {
  if (!UUID.test(revendeurId)) return [];
  const { data, error } = await supabase
    .from("commandes_a_payer")
    .select("id, numero, date_commande, date_echeance, montant_total, reste_du, jours_retard")
    .eq("revendeur_id", revendeurId)
    .order("date_echeance", { nullsFirst: false })
    .order("date_commande")
    .order("numero");
  if (error) throw error;
  return data as CommandeAPayer[];
}

export async function chargerCreances() {
  const [creances, echeancier] = await Promise.all([
    supabase.from("creances_liste").select("*").order("total_en_retard", { ascending: false }).order("total_du", { ascending: false }),
    supabase.from("echeancier_detail").select("*").order("date_echeance"),
  ]);
  if (creances.error) throw creances.error;
  if (echeancier.error) throw echeancier.error;
  return { creances: creances.data as Creance[], echeancier: echeancier.data as EcheanceDue[] };
}

/** Les modèles de message et le rythme des relances (réglages). */
export interface ReglagesRelances {
  joursAvant: number;
  intervalle: number;
  modeles: Record<`${"avant" | "apres"}_${Langue}`, string>;
}

const CLES_MODELES = ["avant_fr", "apres_fr", "avant_ha", "apres_ha", "avant_dje", "apres_dje"] as const;

export async function chargerReglagesRelances(): Promise<ReglagesRelances> {
  const { data, error } = await supabase.from("parametres").select("cle, valeur").like("cle", "relance_%");
  if (error) throw error;
  const valeur = (cle: string) => (data as { cle: string; valeur: unknown }[]).find((p) => p.cle === cle)?.valeur;
  const texte = (cle: string) => {
    const v = valeur(cle);
    return typeof v === "string" ? v : "";
  };
  return {
    joursAvant: Number(valeur("relance_jours_avant") ?? 3),
    intervalle: Number(valeur("relance_intervalle_jours") ?? 7),
    modeles: Object.fromEntries(CLES_MODELES.map((c) => [c, texte(`relance_modele_${c}`)])) as ReglagesRelances["modeles"],
  };
}

export async function chargerPageRelances() {
  const [relances, reglages] = await Promise.all([
    supabase.from("relances_liste").select("*").order("planifiee_le", { ascending: false }).limit(2000),
    chargerReglagesRelances(),
  ]);
  if (relances.error) throw relances.error;
  return { relances: relances.data as Relance[], reglages };
}

/** Onglet « Paiements » d'une fiche revendeur ou commercial. */
export async function chargerPaiementsRevendeur(revendeurId: string) {
  const { data, error } = await supabase
    .from("paiements_liste")
    .select("*")
    .eq("revendeur_id", revendeurId)
    .order("encaisse_le", { ascending: false });
  if (error) throw error;
  return data as Paiement[];
}

export async function chargerPaiementsCommercial(agentId: string) {
  const [paiements, especes] = await Promise.all([
    supabase.from("paiements_liste").select("*").eq("encaisse_par", agentId).order("encaisse_le", { ascending: false }),
    supabase.from("especes_a_reverser").select("*").eq("agent_id", agentId).maybeSingle(),
  ]);
  if (paiements.error) throw paiements.error;
  if (especes.error) throw especes.error;
  return { paiements: paiements.data as Paiement[], especes: especes.data as EspecesAReverser | null };
}

export async function chargerRelancesRevendeur(revendeurId: string) {
  const { data, error } = await supabase
    .from("relances_liste")
    .select("*")
    .eq("revendeur_id", revendeurId)
    .order("planifiee_le", { ascending: false });
  if (error) throw error;
  return data as Relance[];
}

// ---------------------------------------------------------------------------
// Liens WhatsApp, SMS, appel (sans fournisseur branché, cahier 3.10)
// ---------------------------------------------------------------------------

const chiffres = (telephone: string) => {
  const d = telephone.replace(/\D/g, "");
  return d.length === 8 ? `227${d}` : d;
};

export const lienRelance = (canal: Canal, telephone: string, message: string) =>
  canal === "whatsapp"
    ? `https://wa.me/${chiffres(telephone)}?text=${encodeURIComponent(message)}`
    : canal === "sms"
      ? `sms:+${chiffres(telephone)}?body=${encodeURIComponent(message)}`
      : `tel:+${chiffres(telephone)}`;

/** Ouvre WhatsApp, l'application SMS ou le téléphone, message déjà écrit. */
export function ouvrirRelance(canal: Canal, telephone: string, message: string) {
  const lien = lienRelance(canal, telephone, message);
  if (canal === "whatsapp") window.open(lien, "_blank", "noopener");
  else window.location.href = lien;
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
    : { cle: "regle", message: error.code === "23505" ? "Cette référence de transaction a déjà été enregistrée." : error.message };

export interface PaiementValues {
  revendeurId: string;
  montant: number;
  modeCode: string;
  reference: string;
  telephonePayeur: string;
  encaisseLe: string;
  notes: string;
}

/** Paiement reçu au bureau (confirmé d'office). Répartition vide = sur les plus anciennes. */
export async function enregistrerPaiement(values: PaiementValues, repartition: { commandeId: string; montant: number }[] | null) {
  const { data, error } = await supabase.rpc("enregistrer_paiement", {
    p_paiement: {
      revendeur_id: values.revendeurId,
      montant: values.montant,
      mode_code: values.modeCode,
      reference_transaction: values.reference,
      telephone_payeur: values.telephonePayeur,
      encaisse_le: values.encaisseLe,
      notes: values.notes,
    },
    p_repartition: repartition?.map((r) => ({ commande_id: r.commandeId, montant: r.montant })) ?? null,
  });
  return error ? { id: null, echec: echec(error) } : { id: data as string, echec: null };
}

export async function confirmerPaiement(id: string) {
  const { error } = await supabase.from("paiements").update({ statut: "confirme" }).eq("id", id);
  return error ? echec(error) : null;
}

export async function rejeterPaiement(id: string, motif: string) {
  const { error } = await supabase.from("paiements").update({ statut: "rejete", motif_rejet: motif }).eq("id", id);
  return error ? echec(error) : null;
}

/** Répartit le reste sur les plus anciennes commandes ; rend le montant réparti. */
export async function imputerPaiement(id: string) {
  const { data, error } = await supabase.rpc("imputer_paiement", { p_paiement: id });
  return error ? { reparti: 0, echec: echec(error) } : { reparti: Number(data), echec: null };
}

export async function messageRelance(commandeId: string, avant: boolean) {
  const { data, error } = await supabase.rpc("message_relance", { p_commande: commandeId, p_avant: avant });
  return error ? null : (data as string);
}

export interface RelanceValues {
  revendeurId: string;
  commandeId: string | null;
  canal: Canal;
  destinataire: string;
  message: string;
  planifieeLe: string | null;
  envoyee: boolean;
}

/** Programme une relance ; « envoyée » si elle part tout de suite (un clic). */
export async function programmerRelance(values: RelanceValues) {
  const { error } = await supabase.from("relances").insert({
    revendeur_id: values.revendeurId,
    commande_id: values.commandeId,
    canal: values.canal,
    destinataire: values.destinataire,
    message: values.message,
    planifiee_le: values.planifieeLe ?? new Date().toISOString(),
    statut: values.envoyee ? "envoyee" : "planifiee",
    envoyee_le: values.envoyee ? new Date().toISOString() : null,
  });
  return error ? echec(error) : null;
}

export async function marquerRelance(id: string, statut: "envoyee" | "echouee" | "annulee", erreur?: string) {
  const { error } = await supabase.from("relances").update({ statut, erreur: erreur ?? null }).eq("id", id);
  return error ? echec(error) : null;
}

/** Enregistre le rythme et les modèles des relances (administrateur). */
export async function enregistrerReglagesRelances(reglages: ReglagesRelances) {
  const lignes = [
    { cle: "relance_jours_avant", valeur: reglages.joursAvant },
    { cle: "relance_intervalle_jours", valeur: reglages.intervalle },
    ...CLES_MODELES.map((c) => ({ cle: `relance_modele_${c}`, valeur: reglages.modeles[c] })),
  ];
  for (const ligne of lignes) {
    const { error } = await supabase.from("parametres").update({ valeur: ligne.valeur }).eq("cle", ligne.cle);
    if (error) return echec(error);
  }
  return null;
}
