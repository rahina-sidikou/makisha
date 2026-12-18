import { chargerResponsables, chargerZones } from "@/lib/comptes";
import { supabase } from "@/lib/supabase";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Stock. Il ne se saisit jamais : il résulte des mouvements, que la base
 * contrôle (sens, motif, lot, quantité disponible) avant de les accepter.
 */

export const TYPES_MOUVEMENT = [
  "reception",
  "transfert",
  "chargement",
  "dechargement",
  "livraison",
  "retour",
  "perte",
  "peremption",
  "ajustement",
] as const;
export type TypeMouvement = (typeof TYPES_MOUVEMENT)[number];

/** Les mouvements que le siège saisit depuis le tableau de bord (cahier, 4.12). */
export const MOUVEMENTS_SAISIS = ["reception", "transfert", "chargement", "dechargement", "perte", "peremption"] as const;
export type MouvementSaisi = (typeof MOUVEMENTS_SAISIS)[number];

export type TypeEmplacement = "entrepot" | "agent" | "revendeur";

/** Ce qu'il y a à un endroit (entrepôt ou commercial), par produit et par lot. */
export interface LigneStock {
  emplacement_id: string;
  type_emplacement: "entrepot" | "agent";
  emplacement_nom: string;
  code_agent: string | null;
  produit_id: string;
  produit_code: string;
  produit_nom: string;
  unite: string;
  seuil_stock_bas: number;
  lot_id: string | null;
  numero_lot: string | null;
  date_peremption: string | null;
  quantite: number;
  cout_unitaire: number | null;
  valeur: number | null;
}

/** Stock estimé chez un revendeur : dernier relevé + livraisons − retours. */
export interface StockRevendeur {
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_code: string | null;
  zone_nom: string | null;
  commercial_id: string | null;
  produit_id: string;
  produit_code: string;
  produit_nom: string;
  unite: string;
  quantite_estimee: number;
  dernier_releve_le: string | null;
}

export interface Mouvement {
  id: string;
  type: TypeMouvement;
  produit_id: string;
  produit_code: string;
  produit_nom: string;
  unite: string;
  lot_id: string | null;
  numero_lot: string | null;
  quantite: number;
  source_id: string | null;
  source_type: TypeEmplacement | null;
  source_nom: string | null;
  destination_id: string | null;
  destination_type: TypeEmplacement | null;
  destination_nom: string | null;
  commande_id: string | null;
  commande_numero: string | null;
  motif: string | null;
  effectue_par_nom: string | null;
  effectue_le: string;
}

export type EtatLot = "bon" | "proche" | "perime" | "epuise";

export interface LotStock {
  id: string;
  produit_id: string;
  produit_code: string;
  produit_nom: string;
  unite: string;
  numero_lot: string;
  date_fabrication: string | null;
  date_peremption: string | null;
  fournisseur: string | null;
  quantite: number;
  emplacements: { id: string; type: "entrepot" | "agent"; nom: string; quantite: number }[];
  jours_restants: number | null;
  etat: EtatLot;
}

export interface Entrepot {
  id: string;
  nom: string;
  zone_id: string | null;
  zone_nom: string | null;
  adresse: string | null;
  latitude: number | null;
  longitude: number | null;
  responsable_id: string | null;
  responsable_nom: string | null;
  actif: boolean;
  nb_produits: number;
  quantite: number;
  valeur: number;
}

export interface ProduitStock {
  id: string;
  code: string;
  nom: string;
  unite: string;
  seuil_stock_bas: number;
  suivi_par_lot: boolean;
  actif: boolean;
}

/** Un endroit où l'on garde du stock : entrepôt ou commercial (stock embarqué). */
export interface Emplacement {
  id: string;
  type: "entrepot" | "agent";
  nom: string;
  actif: boolean;
}

/** Alerte « stock bas » ou « rupture » encore ouverte, par entrepôt. */
export interface AlerteStock {
  type: "stock_bas" | "rupture";
  produit_id: string;
  emplacement_id: string;
}

async function chargerProduits(): Promise<ProduitStock[]> {
  const { data, error } = await supabase
    .from("produits")
    .select("id, code, nom, unite, seuil_stock_bas, suivi_par_lot, actif")
    .is("deleted_at", null)
    .order("nom");
  if (error) throw error;
  return data as ProduitStock[];
}

/** Entrepôts et commerciaux : les endroits où l'on garde du stock. */
export async function chargerEmplacements(): Promise<Emplacement[]> {
  const [entrepots, commerciaux] = await Promise.all([
    supabase.from("entrepots").select("id, nom, actif").is("deleted_at", null).order("nom"),
    supabase
      .from("profiles")
      .select("id, nom_complet, actif")
      .eq("role", "commercial")
      .is("deleted_at", null)
      .order("nom_complet"),
  ]);
  if (entrepots.error) throw entrepots.error;
  if (commerciaux.error) throw commerciaux.error;
  return [
    ...(entrepots.data as { id: string; nom: string; actif: boolean }[]).map((e) => ({
      id: e.id,
      type: "entrepot" as const,
      nom: e.nom,
      actif: e.actif,
    })),
    ...(commerciaux.data as { id: string; nom_complet: string; actif: boolean }[]).map((c) => ({
      id: c.id,
      type: "agent" as const,
      nom: c.nom_complet,
      actif: c.actif,
    })),
  ];
}

async function chargerLignes(emplacementId?: string): Promise<LigneStock[]> {
  let requete = supabase.from("stock_emplacements").select("*").order("produit_nom").order("date_peremption");
  if (emplacementId) requete = requete.eq("emplacement_id", emplacementId);
  const { data, error } = await requete;
  if (error) throw error;
  return data as LigneStock[];
}

export async function chargerEtatStocks() {
  const [lignes, revendeurs, produits, emplacements, alertes] = await Promise.all([
    chargerLignes(),
    supabase.from("stock_revendeurs_detail").select("*").order("revendeur_nom"),
    chargerProduits(),
    chargerEmplacements(),
    supabase
      .from("alertes")
      .select("type, produit_id, emplacement_id")
      .in("type", ["stock_bas", "rupture"])
      .neq("statut", "resolue"),
  ]);
  if (revendeurs.error) throw revendeurs.error;
  if (alertes.error) throw alertes.error;
  return {
    lignes,
    revendeurs: (revendeurs.data as StockRevendeur[]).filter((r) => r.quantite_estimee !== 0),
    produits,
    emplacements,
    alertes: alertes.data as AlerteStock[],
  };
}

/** Pour le formulaire de mouvement : produits, endroits et ce qu'ils contiennent. */
export async function chargerSaisieStock() {
  const [lignes, produits, emplacements] = await Promise.all([chargerLignes(), chargerProduits(), chargerEmplacements()]);
  return { lignes, produits, emplacements };
}

/** Les 2 000 derniers mouvements (les plus anciens restent dans la base). */
export async function chargerMouvements() {
  const [mouvements, produits, emplacements] = await Promise.all([
    supabase.from("mouvements_liste").select("*").order("effectue_le", { ascending: false }).limit(2000),
    chargerProduits(),
    chargerEmplacements(),
  ]);
  if (mouvements.error) throw mouvements.error;
  return { mouvements: mouvements.data as Mouvement[], produits, emplacements };
}

export async function chargerLots(): Promise<LotStock[]> {
  const { data, error } = await supabase.from("lots_stock").select("*").order("date_peremption", { nullsFirst: false });
  if (error) throw error;
  return data as LotStock[];
}

export async function chargerEntrepots() {
  const [entrepots, zones, responsables] = await Promise.all([
    supabase.from("entrepots_liste").select("*").order("nom"),
    chargerZones(),
    chargerResponsables(),
  ]);
  if (entrepots.error) throw entrepots.error;
  return { entrepots: entrepots.data as Entrepot[], zones, responsables };
}

/** Inventaire : ce que l'application croit qu'il y a à cet endroit. */
export async function chargerInventaire(emplacementId: string) {
  const [lignes, produits, lots] = await Promise.all([
    chargerLignes(emplacementId),
    chargerProduits(),
    supabase.from("lots").select("id, produit_id, numero_lot, date_peremption").is("deleted_at", null).order("numero_lot"),
  ]);
  if (lots.error) throw lots.error;
  return {
    lignes,
    produits,
    lots: lots.data as { id: string; produit_id: string; numero_lot: string; date_peremption: string | null }[],
  };
}

/** Onglet « Stock » de la fiche d'un commercial. */
export async function chargerStockCommercial(id: string) {
  const [lignes, mouvements] = await Promise.all([
    chargerLignes(id),
    supabase
      .from("mouvements_liste")
      .select("*")
      .or(`source_id.eq.${id},destination_id.eq.${id}`)
      .order("effectue_le", { ascending: false })
      .limit(20),
  ]);
  if (mouvements.error) throw mouvements.error;
  return { lignes, mouvements: mouvements.data as Mouvement[] };
}

/** Onglet « Stock » de la fiche d'un revendeur. */
export async function chargerStockRevendeur(id: string) {
  const [stock, mouvements] = await Promise.all([
    supabase.from("stock_revendeurs_detail").select("*").eq("revendeur_id", id).order("produit_nom"),
    supabase
      .from("mouvements_liste")
      .select("*")
      .or(`source_id.eq.${id},destination_id.eq.${id}`)
      .order("effectue_le", { ascending: false })
      .limit(20),
  ]);
  if (stock.error) throw stock.error;
  if (mouvements.error) throw mouvements.error;
  return { stock: stock.data as StockRevendeur[], mouvements: mouvements.data as Mouvement[] };
}

// ---------------------------------------------------------------------------
// Saisies
// ---------------------------------------------------------------------------

export interface Echec {
  /** refuse : règles d'accès ; regle : règle métier (message de la base) ; doublon : nom déjà pris. */
  cle: "refuse" | "regle" | "doublon";
  message: string;
}

// Les règles de la base parlent français ; un refus des règles d'accès, non.
const echec = (error: PostgrestError): Echec =>
  error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)
    ? { cle: "refuse", message: error.message }
    : { cle: "regle", message: error.message };

export interface NouveauLot {
  numero_lot: string;
  date_fabrication: string;
  date_peremption: string;
  fournisseur: string;
}

export interface MouvementValues {
  type: MouvementSaisi;
  produitId: string;
  quantite: number;
  sourceId: string | null;
  destinationId: string | null;
  /** Lot existant choisi ; vide = la base prend celui qui périme le premier. */
  lotId: string | null;
  /** Lot reçu (réception d'un produit suivi par lot). */
  nouveauLot: NouveauLot | null;
  motif: string;
}

export async function enregistrerMouvement(values: MouvementValues) {
  const { error } = await supabase.rpc("enregistrer_mouvement", {
    p_type: values.type,
    p_produit: values.produitId,
    p_quantite: values.quantite,
    p_source: values.sourceId,
    p_destination: values.destinationId,
    p_lot: values.lotId,
    p_nouveau_lot: values.nouveauLot,
    p_motif: values.motif,
  });
  return error ? echec(error) : null;
}

export interface LigneInventaire {
  produitId: string;
  lotId: string | null;
  quantite: number;
}

/** Enregistre les écarts d'un inventaire ; renvoie le nombre d'ajustements créés. */
export async function enregistrerInventaire(emplacementId: string, lignes: LigneInventaire[], motif: string) {
  const { data, error } = await supabase.rpc("enregistrer_inventaire", {
    p_emplacement: emplacementId,
    p_lignes: lignes.map((l) => ({ produit_id: l.produitId, lot_id: l.lotId ?? "", quantite: l.quantite })),
    p_motif: motif,
  });
  return error ? { nombre: 0, echec: echec(error) } : { nombre: data as number, echec: null };
}

export async function sortirLot(id: string) {
  const { error } = await supabase.rpc("sortir_lot", { p_lot: id });
  return error ? echec(error) : null;
}

export interface EntrepotValues {
  nom: string;
  zoneId: string | null;
  adresse: string;
  responsableId: string | null;
  latitude: number | null;
  longitude: number | null;
}

export async function enregistrerEntrepot(id: string | null, values: EntrepotValues) {
  const ligne = {
    nom: values.nom.trim(),
    zone_id: values.zoneId,
    adresse: values.adresse.trim() || null,
    responsable_id: values.responsableId,
    latitude: values.latitude,
    longitude: values.longitude,
  };
  const { error } = id
    ? await supabase.from("entrepots").update(ligne).eq("id", id)
    : await supabase.from("entrepots").insert(ligne);
  if (!error) return null;
  return error.code === "23505" ? { cle: "doublon" as const, message: error.message } : echec(error);
}

export async function activerEntrepot(id: string, actif: boolean) {
  const { error } = await supabase.from("entrepots").update({ actif }).eq("id", id);
  return error ? echec(error) : null;
}
