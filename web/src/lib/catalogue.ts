import { chargerZones } from "@/lib/comptes";
import type { NiveauRevendeur } from "@/lib/revendeurs";
import { supabase } from "@/lib/supabase";
import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Catalogue, prix et promotions. Le prix appliqué à un revendeur est
 * calculé par la base (fonction tarif) : le commercial ne saisit jamais un
 * prix. Les droits (coûts réservés à l'administrateur, corbeille) sont
 * appliqués par la base.
 */

export const TYPES_PROMOTION = ["remise_pourcentage", "remise_montant", "prix_special", "gratuite"] as const;
export type TypePromotion = (typeof TYPES_PROMOTION)[number];

export type MomentPromotion = "en_cours" | "a_venir" | "terminee" | "arretee";

export interface Traductions {
  ha?: string;
  dje?: string;
}

export interface Produit {
  id: string;
  code: string;
  nom: string;
  traductions: Traductions;
  categorie_id: string | null;
  categorie_nom: string | null;
  unite: string;
  conditionnement: string | null;
  prix_base: number;
  seuil_stock_bas: number;
  suivi_par_lot: boolean;
  image_url: string | null;
  actif: boolean;
  created_at: string;
  deleted_at: string | null;
  /** Coût de revient et marge : vides pour qui ne lit pas les coûts. */
  cout_actuel: number | null;
  cout_depuis: string | null;
  marge: number | null;
  marge_pct: number | null;
  nb_paliers: number;
  promotions_en_cours: string | null;
}

export interface Categorie {
  id: string;
  nom: string;
}

export interface Palier {
  id: string;
  produit_id: string;
  niveau: NiveauRevendeur | null;
  quantite_min: number;
  prix_unitaire: number;
  date_debut: string;
  date_fin: string | null;
}

export interface Cout {
  id: string;
  cout_unitaire: number;
  date_debut: string;
}

export interface Promotion {
  id: string;
  nom: string;
  description: string | null;
  type: TypePromotion;
  valeur: number;
  produit_id: string | null;
  produit_nom: string | null;
  produit_unite: string | null;
  categorie_id: string | null;
  categorie_nom: string | null;
  niveau: NiveauRevendeur | null;
  zone_id: string | null;
  zone_nom: string | null;
  quantite_min: number;
  quantite_offerte: number;
  date_debut: string;
  date_fin: string;
  actif: boolean;
  deleted_at: string | null;
  moment: MomentPromotion;
}

export interface Tarif {
  prix_base: number;
  prix_unitaire: number;
  palier_id: string | null;
  promotion_id: string | null;
  promotion_nom: string | null;
  promotion_type: TypePromotion | null;
  remise: number;
  quantite_gratuite: number;
  montant: number;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function chargerCategories(): Promise<Categorie[]> {
  const { data, error } = await supabase
    .from("categories_produit")
    .select("id, nom")
    .is("deleted_at", null)
    .order("nom");
  if (error) throw error;
  return data as Categorie[];
}

/** Produits du catalogue (corbeille comprise pour l'administrateur). */
export async function chargerPageCatalogue() {
  const [produits, categories] = await Promise.all([
    supabase.from("produits_catalogue").select("*").order("nom"),
    chargerCategories(),
  ]);
  if (produits.error) throw produits.error;
  return { produits: produits.data as Produit[], categories };
}

/** Fiche d'un produit : `produit` est null s'il n'existe pas. */
export async function chargerFicheProduit(id: string) {
  if (!UUID.test(id)) return null;

  const { data: produit, error } = await supabase
    .from("produits_catalogue")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!produit) return { produit: null, paliers: [], couts: [], promotions: [], categories: [], zones: [] };

  const p = produit as Produit;
  const [paliers, couts, promotions, categories, zones] = await Promise.all([
    supabase
      .from("prix_paliers")
      .select("id, produit_id, niveau, quantite_min, prix_unitaire, date_debut, date_fin")
      .eq("produit_id", id)
      .is("deleted_at", null)
      .order("quantite_min"),
    supabase
      .from("couts_produits")
      .select("id, cout_unitaire, date_debut")
      .eq("produit_id", id)
      .order("date_debut", { ascending: false }),
    supabase
      .from("promotions_liste")
      .select("*")
      .is("deleted_at", null)
      .or(p.categorie_id ? `produit_id.eq.${id},categorie_id.eq.${p.categorie_id}` : `produit_id.eq.${id}`)
      .order("date_debut", { ascending: false }),
    chargerCategories(),
    chargerZones(),
  ]);
  for (const result of [paliers, couts, promotions]) {
    if (result.error) throw result.error;
  }

  return {
    produit: p,
    paliers: paliers.data as Palier[],
    couts: couts.data as Cout[],
    promotions: promotions.data as Promotion[],
    categories,
    zones,
  };
}

export async function chargerPagePromotions() {
  const [promotions, produits, categories, zones] = await Promise.all([
    supabase.from("promotions_liste").select("*").order("date_debut", { ascending: false }),
    supabase.from("produits").select("id, nom, unite").is("deleted_at", null).order("nom"),
    chargerCategories(),
    chargerZones(),
  ]);
  if (promotions.error) throw promotions.error;
  if (produits.error) throw produits.error;
  return {
    promotions: promotions.data as Promotion[],
    produits: produits.data as { id: string; nom: string; unite: string }[],
    categories,
    zones,
  };
}

/** Le prix que l'application appliquera, pour un niveau, une zone et une quantité. */
export async function simulerTarif(
  produitId: string,
  niveau: NiveauRevendeur,
  zoneId: string | null,
  quantite: number,
): Promise<Tarif | null> {
  const { data, error } = await supabase.rpc("tarif_calcule", {
    p_produit: produitId,
    p_niveau: niveau,
    p_zone: zoneId,
    p_quantite: quantite,
  });
  if (error) throw error;
  return ((data as Tarif[])[0] ?? null);
}

// ---------------------------------------------------------------------------
// Modifications
// ---------------------------------------------------------------------------

/**
 * Refus de la base. Ses propres règles parlent déjà français (`message`) ;
 * les refus techniques reçoivent un texte à traduire (`cle`).
 */
export interface Echec {
  cle: "existe" | "refuse" | "regle";
  message: string;
}

const echec = (error: PostgrestError): Echec => {
  if (error.code === "23505") return { cle: "existe", message: error.message };
  if (error.code === "42501" && !/[àâéèêîôùç]/.test(error.message)) {
    return { cle: "refuse", message: error.message };
  }
  return { cle: "regle", message: error.message };
};

const resultat = ({ error }: { error: PostgrestError | null }) => (error ? echec(error) : null);

export interface ProduitValues {
  code: string;
  nom: string;
  traductions: Traductions;
  categorieId: string | null;
  unite: string;
  conditionnement: string;
  prixBase: number;
  seuilStockBas: number;
  suiviParLot: boolean;
  actif: boolean;
}

const versProduit = (values: ProduitValues) => ({
  code: values.code,
  nom: values.nom,
  traductions: values.traductions,
  categorie_id: values.categorieId,
  unite: values.unite,
  conditionnement: values.conditionnement || null,
  prix_base: values.prixBase,
  seuil_stock_bas: values.seuilStockBas,
  suivi_par_lot: values.suiviParLot,
  actif: values.actif,
});

export async function enregistrerProduit(values: ProduitValues, id?: string) {
  return resultat(
    id
      ? await supabase.from("produits").update(versProduit(values)).eq("id", id)
      : await supabase.from("produits").insert(versProduit(values)),
  );
}

export async function changerActifProduit(id: string, actif: boolean) {
  return resultat(await supabase.from("produits").update({ actif }).eq("id", id));
}

export async function corbeilleProduit(id: string, corbeille: boolean) {
  return resultat(
    await supabase
      .from("produits")
      .update({ deleted_at: corbeille ? new Date().toISOString() : null })
      .eq("id", id),
  );
}

export async function enregistrerCategorie(nom: string, id?: string) {
  return resultat(
    id
      ? await supabase.from("categories_produit").update({ nom }).eq("id", id)
      : await supabase.from("categories_produit").insert({ nom }),
  );
}

export interface PalierValues {
  niveau: NiveauRevendeur | null;
  quantiteMin: number;
  prixUnitaire: number;
  dateDebut: string;
  dateFin: string | null;
}

export async function enregistrerPalier(produitId: string, values: PalierValues, id?: string) {
  const ligne = {
    produit_id: produitId,
    niveau: values.niveau,
    quantite_min: values.quantiteMin,
    prix_unitaire: values.prixUnitaire,
    date_debut: values.dateDebut,
    date_fin: values.dateFin,
  };
  return resultat(
    id
      ? await supabase.from("prix_paliers").update(ligne).eq("id", id)
      : await supabase.from("prix_paliers").insert(ligne),
  );
}

export async function supprimerPalier(id: string) {
  return resultat(
    await supabase.from("prix_paliers").update({ deleted_at: new Date().toISOString() }).eq("id", id),
  );
}

/** Nouveau coût de revient (administrateur) : l'ancien reste pour les marges passées. */
export async function enregistrerCout(produitId: string, coutUnitaire: number, dateDebut: string) {
  return resultat(
    await supabase
      .from("couts_produits")
      .insert({ produit_id: produitId, cout_unitaire: coutUnitaire, date_debut: dateDebut }),
  );
}

export interface PromotionValues {
  nom: string;
  description: string;
  type: TypePromotion;
  valeur: number;
  produitId: string | null;
  categorieId: string | null;
  niveau: NiveauRevendeur | null;
  zoneId: string | null;
  quantiteMin: number;
  quantiteOfferte: number;
  dateDebut: string;
  dateFin: string;
}

export async function enregistrerPromotion(values: PromotionValues, id?: string) {
  const ligne = {
    nom: values.nom,
    description: values.description || null,
    type: values.type,
    valeur: values.valeur,
    produit_id: values.produitId,
    categorie_id: values.categorieId,
    niveau: values.niveau,
    zone_id: values.zoneId,
    quantite_min: values.quantiteMin,
    quantite_offerte: values.quantiteOfferte,
    date_debut: values.dateDebut,
    date_fin: values.dateFin,
  };
  return resultat(
    id
      ? await supabase.from("promotions").update(ligne).eq("id", id)
      : await supabase.from("promotions").insert(ligne),
  );
}

export async function changerActifPromotion(id: string, actif: boolean) {
  return resultat(await supabase.from("promotions").update({ actif }).eq("id", id));
}

export async function corbeillePromotion(id: string, corbeille: boolean) {
  return resultat(
    await supabase
      .from("promotions")
      .update({ deleted_at: corbeille ? new Date().toISOString() : null })
      .eq("id", id),
  );
}

/** Import : produits déjà vérifiés ; les catégories manquantes sont créées. */
export async function importerProduits(
  lignes: (Omit<ProduitValues, "categorieId"> & { categorie: string | null })[],
  categories: Categorie[],
): Promise<{ importes: number; echec: Echec | null }> {
  const parNom = new Map(categories.map((c) => [c.nom.toLowerCase(), c.id]));
  const manquantes = [
    ...new Set(
      lignes
        .map((l) => l.categorie)
        .filter((nom): nom is string => nom !== null && nom !== "" && !parNom.has(nom.toLowerCase())),
    ),
  ];
  if (manquantes.length > 0) {
    const { data, error } = await supabase
      .from("categories_produit")
      .insert(manquantes.map((nom) => ({ nom })))
      .select("id, nom");
    if (error) return { importes: 0, echec: echec(error) };
    for (const c of data as Categorie[]) parNom.set(c.nom.toLowerCase(), c.id);
  }

  let importes = 0;
  for (let debut = 0; debut < lignes.length; debut += 100) {
    const paquet = lignes.slice(debut, debut + 100).map(({ categorie, ...ligne }) =>
      versProduit({ ...ligne, categorieId: categorie ? (parNom.get(categorie.toLowerCase()) ?? null) : null }),
    );
    const { error } = await supabase.from("produits").insert(paquet);
    if (error) return { importes, echec: echec(error) };
    importes += paquet.length;
  }
  return { importes, echec: null };
}
