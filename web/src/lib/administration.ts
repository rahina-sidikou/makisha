import { supabase } from "@/lib/supabase";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Administration (cahier, 4.14) : zones, modes de paiement, réglages,
 * journal d'activité et corbeille. Les règles sont tenues par la base.
 */

export interface Echec {
  cle: "refuse" | "regle";
  message: string;
}

// Les règles de la base parlent français ; un refus des règles d'accès, non.
const echec = (error: PostgrestError): Echec =>
  error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)
    ? { cle: "refuse", message: error.message }
    : { cle: "regle", message: error.code === "23505" ? "Ce nom ou ce code existe déjà." : error.message };

// ---------------------------------------------------------------------------
// Zones
// ---------------------------------------------------------------------------

export type NiveauZone = "region" | "departement" | "commune" | "quartier";

export interface Zone {
  id: string;
  parent_id: string | null;
  niveau: NiveauZone;
  nom: string;
  code: string | null;
  latitude: number | null;
  longitude: number | null;
  region_id: string | null;
  nb_sous_zones: number;
  nb_revendeurs: number;
  nb_comptes: number;
}

export async function chargerZones(): Promise<Zone[]> {
  const { data, error } = await supabase.from("zones_arbre").select("*").is("deleted_at", null).order("nom");
  if (error) throw error;
  return data as Zone[];
}

export async function ajouterZone(parentId: string, niveau: "commune" | "quartier", nom: string) {
  const { error } = await supabase.from("zones").insert({ parent_id: parentId, niveau, nom });
  return error ? echec(error) : null;
}

export async function modifierZone(id: string, valeurs: { nom: string; latitude: number | null; longitude: number | null }) {
  const { error } = await supabase.from("zones").update(valeurs).eq("id", id);
  return error ? echec(error) : null;
}

export async function zoneALaCorbeille(id: string) {
  const { error } = await supabase.from("zones").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  return error ? echec(error) : null;
}

// ---------------------------------------------------------------------------
// Modes de paiement
// ---------------------------------------------------------------------------

export const TYPES_MODE = ["especes", "mobile_money", "transfert", "autre"] as const;
export type TypeMode = (typeof TYPES_MODE)[number];

export interface ModePaiement {
  code: string;
  libelle: string;
  type: TypeMode;
  reference_obligatoire: boolean;
  actif: boolean;
  ordre: number;
}

export async function chargerModesPaiement(): Promise<ModePaiement[]> {
  const { data, error } = await supabase.from("modes_paiement").select("code, libelle, type, reference_obligatoire, actif, ordre").order("ordre").order("libelle");
  if (error) throw error;
  return data as ModePaiement[];
}

export async function ajouterModePaiement(mode: Omit<ModePaiement, "actif">) {
  const { error } = await supabase.from("modes_paiement").insert({ ...mode, actif: true });
  return error ? echec(error) : null;
}

export async function modifierModePaiement(code: string, valeurs: Partial<Omit<ModePaiement, "code">>) {
  const { error } = await supabase.from("modes_paiement").update(valeurs).eq("code", code);
  return error ? echec(error) : null;
}

/** Monte ou descend un mode dans la liste : on échange les deux places. */
export async function deplacerModePaiement(modes: ModePaiement[], index: number, sens: -1 | 1) {
  const autre = modes[index + sens];
  const mode = modes[index];
  if (!autre || !mode) return null;
  // Places distinctes, même si deux modes avaient le même numéro.
  const ordres = modes.map((_, i) => (i + 1) * 10);
  return (
    (await modifierModePaiement(mode.code, { ordre: ordres[index + sens] })) ??
    (await modifierModePaiement(autre.code, { ordre: ordres[index] }))
  );
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

export const REGLAGES_NOMBRES = [
  "revendeur_inactif_jours",
  "peremption_alerte_jours",
  "gps_intervalle_minutes",
  "visite_distance_max_m",
  "relance_jours_avant",
  "relance_intervalle_jours",
] as const;
export const REGLAGES_TEXTES = ["entreprise_nom", "entreprise_adresse", "entreprise_telephone", "entreprise_identifiant", "entreprise_logo"] as const;
export type CleNombre = (typeof REGLAGES_NOMBRES)[number];
export type CleTexte = (typeof REGLAGES_TEXTES)[number];
export type Reglages = Record<CleNombre, number> & Record<CleTexte, string>;

export async function chargerReglages(): Promise<Reglages> {
  const { data, error } = await supabase
    .from("parametres")
    .select("cle, valeur")
    .in("cle", [...REGLAGES_NOMBRES, ...REGLAGES_TEXTES]);
  if (error) throw error;
  const lignes = data as { cle: string; valeur: unknown }[];
  const valeur = (cle: string) => lignes.find((l) => l.cle === cle)?.valeur;
  return Object.fromEntries([
    ...REGLAGES_NOMBRES.map((c) => [c, Number(valeur(c) ?? 0)]),
    ...REGLAGES_TEXTES.map((c) => {
      const v = valeur(c);
      return [c, typeof v === "string" ? v : ""];
    }),
  ]) as Reglages;
}

/** Enregistre les réglages qui ont changé, un par un (chacun est contrôlé par la base). */
export async function enregistrerReglages(avant: Reglages, apres: Reglages) {
  for (const cle of [...REGLAGES_NOMBRES, ...REGLAGES_TEXTES]) {
    if (avant[cle] === apres[cle]) continue;
    const { error } = await supabase.from("parametres").upsert({ cle, valeur: apres[cle] });
    if (error) return { cle, echec: echec(error) };
  }
  return null;
}

/** Réduit une image (logo) à 320 px au plus et la rend en image intégrée PNG. */
export function lireLogo(fichier: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onerror = () => reject(new Error("lecture"));
    lecteur.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("image"));
      image.onload = () => {
        const echelle = Math.min(1, 320 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * echelle);
        canvas.height = Math.round(image.height * echelle);
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      // readAsDataURL donne toujours un texte.
      image.src = typeof lecteur.result === "string" ? lecteur.result : "";
    };
    lecteur.readAsDataURL(fichier);
  });
}

// ---------------------------------------------------------------------------
// Journal d'activité
// ---------------------------------------------------------------------------

export const LIMITE_JOURNAL = 500;

export interface EntreeJournal {
  id: number;
  created_at: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  table_nom: string;
  enregistrement_id: string | null;
  utilisateur_id: string | null;
  utilisateur_nom: string | null;
  libelle: string | null;
  avant: Record<string, unknown> | null;
  apres: Record<string, unknown> | null;
}

export interface FiltresJournal {
  utilisateur: string;
  table: string;
  action: string;
  du: string;
  au: string;
}

/** Les dernières entrées du journal (500 au plus), filtrées par la base. */
export async function chargerJournal(cle: string) {
  const f = JSON.parse(cle) as FiltresJournal;
  let requete = supabase.from("journal_liste").select("*").order("created_at", { ascending: false }).limit(LIMITE_JOURNAL);
  if (f.utilisateur === "systeme") requete = requete.is("utilisateur_id", null);
  else if (f.utilisateur) requete = requete.eq("utilisateur_id", f.utilisateur);
  if (f.table) requete = requete.eq("table_nom", f.table);
  if (f.action) requete = requete.eq("action", f.action);
  // Jours entiers, à l'heure de Niamey (UTC+1).
  if (f.du) requete = requete.gte("created_at", `${f.du}T00:00:00+01:00`);
  if (f.au) requete = requete.lte("created_at", `${f.au}T23:59:59+01:00`);
  const { data, error } = await requete;
  if (error) throw error;
  return data as EntreeJournal[];
}

export async function chargerUtilisateursJournal() {
  const { data, error } = await supabase.from("profiles").select("id, nom_complet").neq("role", "revendeur").order("nom_complet");
  if (error) throw error;
  return data as { id: string; nom_complet: string }[];
}

// ---------------------------------------------------------------------------
// Corbeille
// ---------------------------------------------------------------------------

export const TYPES_CORBEILLE = ["revendeur", "compte", "produit", "categorie", "promotion", "zone", "entrepot"] as const;
export type TypeCorbeille = (typeof TYPES_CORBEILLE)[number];

export interface ElementCorbeille {
  type: TypeCorbeille;
  id: string;
  libelle: string;
  detail: string | null;
  deleted_at: string;
  supprime_par: string | null;
}

export async function chargerCorbeille(): Promise<ElementCorbeille[]> {
  const { data, error } = await supabase.from("corbeille").select("*").order("deleted_at", { ascending: false });
  if (error) throw error;
  return data as ElementCorbeille[];
}

export async function restaurer(type: TypeCorbeille, id: string) {
  const { error } = await supabase.rpc("restaurer", { p_type: type, p_id: id });
  return error ? echec(error) : null;
}

export async function supprimerDefinitivement(type: TypeCorbeille, id: string) {
  const { error } = await supabase.rpc("supprimer_definitivement", { p_type: type, p_id: id });
  return error ? echec(error) : null;
}
