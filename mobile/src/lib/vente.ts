import { ajouterEnvoi, ecrireCache, envoisNonArrives, lireCache, nouvelId } from "@/lib/base-locale";
import { supabase } from "@/lib/supabase";
import {
  aujourdhui,
  CLES,
  jourNiamey,
  lireHistorique,
  lireJournee,
  lirePortefeuille,
  lireZones,
  noterPosition,
  positionActuelle,
  type CommandeHistorique,
  type Position,
  type Revendeur,
  type Zone,
} from "@/lib/terrain";

/**
 * Vendre, livrer, encaisser sur le téléphone (cahier, 3.4 à 3.9 et 5.2).
 * Le catalogue, les prix, le stock embarqué et les impayés sont gardés dans
 * le téléphone : une vente se fait réseau ou pas. Le téléphone affiche le
 * prix calculé comme au siège ; à l'arrivée, la base recalcule tout (prix,
 * totaux, stock, échéances) et c'est elle qui fait foi.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Niveau = Revendeur["niveau"];
export type TypeVente = "prevente" | "vente_directe";

export interface Produit {
  id: string;
  code: string;
  nom: string;
  traductions: Record<string, string>;
  categorie_id: string | null;
  unite: string;
  conditionnement: string | null;
  prix_base: number;
  image_url: string | null;
}
export interface Categorie {
  id: string;
  nom: string;
}
interface Palier {
  produit_id: string;
  niveau: Niveau | null;
  quantite_min: number;
  prix_unitaire: number;
  date_debut: string;
  date_fin: string | null;
}
interface Promotion {
  id: string;
  nom: string;
  type: "remise_pourcentage" | "remise_montant" | "prix_special" | "gratuite";
  valeur: number;
  produit_id: string | null;
  categorie_id: string | null;
  niveau: Niveau | null;
  zone_id: string | null;
  quantite_min: number;
  quantite_offerte: number;
  date_debut: string;
  date_fin: string;
}
export interface Catalogue {
  produits: Produit[];
  categories: Categorie[];
  paliers: Palier[];
  promotions: Promotion[];
}
export interface ModePaiement {
  code: string;
  libelle: string;
  type: "especes" | "mobile_money" | "transfert" | "autre";
  reference_obligatoire: boolean;
}
export interface LigneStock {
  produit_id: string;
  produit_nom: string;
  unite: string;
  lot_id: string | null;
  numero_lot: string | null;
  date_peremption: string | null;
  quantite: number;
}
export interface Mouvement {
  id: string;
  type: string;
  produit_nom: string;
  unite: string;
  /** + entrée dans son stock, − sortie. */
  quantite: number;
  autre: string | null;
  motif: string | null;
  commande_numero: string | null;
  effectue_le: string;
  local?: boolean;
}
export interface APayer {
  id: string;
  numero: string;
  revendeur_id: string;
  date_commande: string;
  date_echeance: string | null;
  montant_total: number;
  reste_du: number;
  jours_retard: number;
}
export interface LigneALivrer {
  id: string;
  produit_id: string;
  produit_nom: string;
  unite: string;
  quantite_commandee: number;
  reste_a_livrer: number;
}
export interface LivraisonAFaire {
  id: string;
  commande_id: string;
  commande_numero: string;
  commande_montant: number;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_telephone: string | null;
  zone_nom: string | null;
  statut: "planifiee" | "en_cours";
  date_prevue: string | null;
  lignes: LigneALivrer[];
}
export interface LigneDocument {
  produit_nom: string;
  unite: string;
  quantite: number;
  quantite_gratuite: number;
  prix_unitaire: number;
  remise: number;
  montant: number;
  promotion_nom: string | null;
}
export interface CommandeDetail {
  id: string;
  numero: string;
  type: TypeVente;
  statut: string;
  revendeur_id: string;
  revendeur_nom: string;
  date_commande: string;
  date_echeance: string | null;
  montant_brut: number;
  montant_remise: number;
  montant_total: number;
  montant_paye: number;
  lignes: LigneDocument[];
  agent_id?: string | null;
  /** Remise sur place (vente directe) : qui a reçu. */
  receptionnaire?: string | null;
  local?: boolean;
}
export interface Encaissement {
  id: string;
  numero: string;
  revendeur_id: string;
  revendeur_nom: string;
  montant: number;
  mode_code: string;
  mode_libelle: string;
  reference: string | null;
  statut: "en_attente" | "confirme" | "rejete";
  motif_rejet: string | null;
  encaisse_le: string;
  /** Commandes réglées par cet encaissement (numéro et part), pour le reçu. */
  repartition: { numero: string; montant: number }[];
  local?: boolean;
  /** Payé comptant avec une vente : il part avec elle (identifiant de la vente). */
  vente?: string;
}
export interface Alerte {
  id: string;
  type: string;
  gravite: "information" | "attention" | "critique";
  titre: string;
  message: string | null;
  revendeur_id: string | null;
  created_at: string;
}
export interface Entreprise {
  nom: string;
  adresse: string;
  telephone: string;
  identifiant: string;
  logo: string;
}

const C = {
  catalogue: "vente.catalogue",
  modes: "vente.modes",
  stock: "vente.stock",
  mouvements: "vente.mouvements",
  aPayer: "vente.a_payer",
  livraisons: "vente.livraisons",
  commandes: "vente.commandes",
  encaissements: "vente.encaissements",
  alertes: "vente.alertes",
  tourneesAVenir: "vente.tournees_a_venir",
  objectif: "vente.objectif",
  entreprise: "vente.entreprise",
  compteurs: "vente.compteurs",
  majLourde: "vente.maj_lourde",
  // Ce qui a été fait sur le téléphone et n'est pas encore arrivé au siège.
  locaux: "vente.locaux",
  resultats: "vente.resultats_visites",
  vues: "vente.alertes_vues",
} as const;

interface Locaux {
  commandes: CommandeDetail[];
  encaissements: Encaissement[];
  /** Livraisons validées sur le téléphone. */
  livraisons: string[];
  /** Sorties (−) et entrées (+) de son stock, par opération. */
  mouvements: (Mouvement & { operation: string; produit_id: string })[];
}
const LOCAUX_VIDES: Locaux = { commandes: [], encaissements: [], livraisons: [], mouvements: [] };

const n = (v: unknown) => Number(v ?? 0);
const arrondi = (v: number) => Math.round(v * 100) / 100;

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

export const lireCatalogue = async () => (await lireCache<Catalogue>(C.catalogue)) ?? { produits: [], categories: [], paliers: [], promotions: [] };
export const lireModes = async () => (await lireCache<ModePaiement[]>(C.modes)) ?? [];
export const lireAlertes = async () => (await lireCache<Alerte[]>(C.alertes)) ?? [];
export const lireTourneesAVenir = async () => (await lireCache<{ id: string; nom: string | null; jour: string }[]>(C.tourneesAVenir)) ?? [];
export const lireObjectif = async () => lireCache<{ mois: string; chiffre_affaires: number; realise: number }>(C.objectif);
export const lireEntreprise = async () =>
  (await lireCache<Entreprise>(C.entreprise)) ?? { nom: "Makisha", adresse: "", telephone: "", identifiant: "", logo: "" };
const lireLocaux = async () => (await lireCache<Locaux>(C.locaux)) ?? LOCAUX_VIDES;

/** Stock embarqué : celui du siège, moins/plus ce qui a été fait depuis sur le téléphone. */
export async function lireStock() {
  const stock = (await lireCache<LigneStock[]>(C.stock)) ?? [];
  const locaux = await lireLocaux();
  const parProduit = new Map<string, LigneStock[]>();
  for (const l of stock) parProduit.set(l.produit_id, [...(parProduit.get(l.produit_id) ?? []), { ...l }]);
  for (const m of locaux.mouvements) {
    const lignes = parProduit.get(m.produit_id) ?? [];
    // Une sortie part du lot qui périme le plus tôt, comme au siège.
    if (m.quantite < 0) {
      let reste = -m.quantite;
      for (const l of [...lignes].sort((a, b) => (a.date_peremption ?? "9").localeCompare(b.date_peremption ?? "9"))) {
        if (reste <= 0) break;
        const part = Math.min(Math.max(l.quantite, 0), reste);
        l.quantite -= part;
        reste -= part;
      }
      if (reste > 0) {
        if (lignes[0]) lignes[0].quantite -= reste;
        else lignes.push({ produit_id: m.produit_id, produit_nom: m.produit_nom, unite: m.unite, lot_id: null, numero_lot: null, date_peremption: null, quantite: -reste });
      }
    } else if (lignes[0]) {
      lignes[0].quantite += m.quantite;
    } else {
      lignes.push({ produit_id: m.produit_id, produit_nom: m.produit_nom, unite: m.unite, lot_id: null, numero_lot: null, date_peremption: null, quantite: m.quantite });
    }
    parProduit.set(m.produit_id, lignes);
  }
  return [...parProduit.values()].flat().filter((l) => l.quantite !== 0).sort((a, b) => a.produit_nom.localeCompare(b.produit_nom, "fr"));
}

export async function lireMouvements() {
  const locaux = await lireLocaux();
  const recus = (await lireCache<Mouvement[]>(C.mouvements)) ?? [];
  return [...locaux.mouvements.map((m) => ({ ...m, local: true })), ...recus];
}

export async function lireCommandes() {
  const locaux = await lireLocaux();
  const recues = (await lireCache<CommandeDetail[]>(C.commandes)) ?? [];
  const ids = new Set(recues.map((c) => c.id));
  return [...locaux.commandes.filter((c) => !ids.has(c.id)), ...recues];
}

export async function lireEncaissements() {
  const locaux = await lireLocaux();
  const recus = (await lireCache<Encaissement[]>(C.encaissements)) ?? [];
  const ids = new Set(recus.map((e) => e.id));
  return [...locaux.encaissements.filter((e) => !ids.has(e.id)), ...recus];
}

/** Impayés de ses revendeurs : ceux du siège, moins ce qui vient d'être encaissé, plus les ventes à crédit du téléphone. */
export async function lireAPayer() {
  const recus = (await lireCache<APayer[]>(C.aPayer)) ?? [];
  const locaux = await lireLocaux();
  const ids = new Set(recus.map((c) => c.id));
  const aCredit: APayer[] = locaux.commandes
    .filter((c) => !ids.has(c.id) && c.statut !== "devis" && c.montant_paye < c.montant_total)
    .map((c) => ({
      id: c.id,
      numero: c.numero,
      revendeur_id: c.revendeur_id,
      date_commande: c.date_commande,
      date_echeance: c.date_echeance,
      montant_total: c.montant_total,
      reste_du: arrondi(c.montant_total - c.montant_paye),
      jours_retard: 0,
    }));
  const liste = [...recus, ...aCredit].map((c) => ({ ...c }));
  // Encaissements du téléphone pas encore arrivés : déjà répartis sur ces commandes
  // (un paiement comptant est déjà compté dans « payé » de sa vente).
  for (const e of locaux.encaissements.filter((x) => !x.vente)) {
    for (const part of e.repartition) {
      const c = liste.find((x) => x.numero === part.numero);
      if (c) c.reste_du = arrondi(c.reste_du - part.montant);
    }
  }
  return liste.filter((c) => c.reste_du > 0).sort(parEcheance);
}

const parEcheance = (a: APayer, b: APayer) =>
  (a.date_echeance ?? "9").localeCompare(b.date_echeance ?? "9") || a.date_commande.localeCompare(b.date_commande) || a.numero.localeCompare(b.numero);

export async function lireLivraisonsAFaire() {
  const locaux = await lireLocaux();
  const faites = new Set(locaux.livraisons);
  return ((await lireCache<LivraisonAFaire[]>(C.livraisons)) ?? []).filter((l) => !faites.has(l.id));
}

/** Alertes déjà ouvertes sur ce téléphone (le siège, lui, les traite). */
export const lireAlertesVues = async () => (await lireCache<string[]>(C.vues)) ?? [];
export const marquerAlertesVues = async (ids: string[]) => ecrireCache(C.vues, [...new Set([...(await lireAlertesVues()), ...ids])].slice(-300));

/** Ce qui a été fait pendant chaque visite (commande, encaissement…), pour son résultat. */
export const lireResultatsVisites = async () => (await lireCache<Record<string, string[]>>(C.resultats)) ?? {};

async function noterResultat(visiteId: string | null, texte: string) {
  if (!visiteId) return;
  const r = await lireResultatsVisites();
  await ecrireCache(C.resultats, { ...r, [visiteId]: [...(r[visiteId] ?? []), texte] });
}

// ---------------------------------------------------------------------------
// Prix : le même calcul que la base (cahier, 3.4)
// ---------------------------------------------------------------------------

function ancetres(zones: Zone[], zoneId: string | null) {
  const ids = new Set<string>();
  let z = zones.find((x) => x.id === zoneId);
  while (z && !ids.has(z.id)) {
    ids.add(z.id);
    z = zones.find((x) => x.id === z?.parent_id);
  }
  return ids;
}

export interface Tarif {
  prix_unitaire: number;
  remise: number;
  quantite_gratuite: number;
  montant: number;
  promotion_nom: string | null;
}

/** Prix d'une ligne pour ce revendeur : palier le moins cher, puis la promotion la plus avantageuse. */
export function tarifer(catalogue: Catalogue, zones: Zone[], produitId: string, r: Pick<Revendeur, "niveau" | "zone_id">, quantite: number, jour = aujourdhui()): Tarif {
  const produit = catalogue.produits.find((p) => p.id === produitId);
  if (!produit || quantite <= 0) return { prix_unitaire: produit?.prix_base ?? 0, remise: 0, quantite_gratuite: 0, montant: 0, promotion_nom: null };
  const palier = catalogue.paliers
    .filter((p) => p.produit_id === produitId && p.quantite_min <= quantite && (!p.niveau || p.niveau === r.niveau) && jour >= p.date_debut && (!p.date_fin || jour <= p.date_fin))
    .sort((a, b) => a.prix_unitaire - b.prix_unitaire || b.quantite_min - a.quantite_min)[0];
  const prix = palier?.prix_unitaire ?? produit.prix_base;
  const zonesDuRevendeur = ancetres(zones, r.zone_id);

  let meilleur = 0;
  let remise = 0;
  let gratuite = 0;
  let promotion: string | null = null;
  for (const p of catalogue.promotions) {
    if (jour < p.date_debut || jour > p.date_fin) continue;
    if (!(p.produit_id === produitId || (!p.produit_id && p.categorie_id === produit.categorie_id))) continue;
    if (p.niveau && p.niveau !== r.niveau) continue;
    if (p.quantite_min > quantite) continue;
    if (p.zone_id && !zonesDuRevendeur.has(p.zone_id)) continue;
    const avantage =
      p.type === "remise_pourcentage"
        ? Math.round((quantite * prix * p.valeur) / 100)
        : p.type === "remise_montant"
          ? Math.min(p.valeur, prix) * quantite
          : p.type === "prix_special"
            ? Math.max(prix - p.valeur, 0) * quantite
            : Math.floor(quantite / p.quantite_min) * p.quantite_offerte * prix;
    if (avantage > meilleur) {
      meilleur = avantage;
      promotion = p.nom;
      if (p.type === "gratuite") {
        remise = 0;
        gratuite = Math.floor(quantite / p.quantite_min) * p.quantite_offerte;
      } else {
        remise = avantage;
        gratuite = 0;
      }
    }
  }
  return { prix_unitaire: prix, remise, quantite_gratuite: gratuite, montant: arrondi(quantite * prix - remise), promotion_nom: promotion };
}

// ---------------------------------------------------------------------------
// Crédit (cahier, 3.6)
// ---------------------------------------------------------------------------

/**
 * Vente à crédit possible ? Non si le revendeur n'a pas de plafond, s'il a
 * un impayé en retard, ou si cette vente ferait dépasser son plafond. Le
 * contrôle se fait avec les derniers chiffres reçus par le téléphone.
 */
export function creditPossible(r: Revendeur, total: number): { possible: boolean; raison: "sans_plafond" | "retard" | "plafond" | null } {
  if (r.plafond_credit <= 0) return { possible: false, raison: "sans_plafond" };
  if (r.en_retard > 0) return { possible: false, raison: "retard" };
  if (r.encours + total > r.plafond_credit) return { possible: false, raison: "plafond" };
  return { possible: true, raison: null };
}

// ---------------------------------------------------------------------------
// Numéros donnés par le téléphone : C07-2026-00123, R-C07-2026-00012
// ---------------------------------------------------------------------------

interface Compteurs {
  annee: string;
  commande: number;
  recu: number;
}

async function prochainNumero(code: string, quoi: "commande" | "recu") {
  const annee = aujourdhui().slice(0, 4);
  const lus = await lireCache<Compteurs>(C.compteurs);
  const c = lus && lus.annee === annee ? lus : { annee, commande: 0, recu: 0 };
  c[quoi] += 1;
  await ecrireCache(C.compteurs, c);
  const numero = String(c[quoi]).padStart(5, "0");
  return quoi === "commande" ? `${code}-${annee}-${numero}` : `R-${code}-${annee}-${numero}`;
}

const codeAgent = (agent: { id: string; code_agent: string | null }) => agent.code_agent ?? `C${agent.id.slice(0, 4).toUpperCase()}`;

// ---------------------------------------------------------------------------
// Opérations
// ---------------------------------------------------------------------------

export interface Agent {
  id: string;
  code_agent: string | null;
}

/** Position aux moments clés, seulement pendant la journée de travail (cahier, 3.11). */
async function positionDuMoment(): Promise<Position | null> {
  const j = await lireJournee();
  return j && !j.fin_le ? positionActuelle() : null;
}

async function modifierLocaux(f: (l: Locaux) => Locaux) {
  await ecrireCache(C.locaux, f(await lireLocaux()));
}

/** Ce que doit le revendeur, sur le téléphone, en attendant les chiffres du siège. */
async function ajusterEncours(revendeurId: string, delta: number) {
  if (delta === 0) return;
  const portefeuille = await lirePortefeuille();
  await ecrireCache(
    CLES.portefeuille,
    portefeuille.map((r) =>
      r.id === revendeurId
        ? { ...r, encours: arrondi(r.encours + delta), credit_disponible: Math.max(arrondi(r.plafond_credit - r.encours - delta), 0) }
        : r,
    ),
  );
}

async function ajouterAHistorique(c: CommandeDetail) {
  const h = await lireHistorique();
  const ligne: CommandeHistorique = {
    id: c.id,
    numero: c.numero,
    revendeur_id: c.revendeur_id,
    date_commande: c.date_commande,
    statut: c.statut,
    montant_total: c.montant_total,
    reste_du: arrondi(c.montant_total - c.montant_paye),
    en_retard: false,
  };
  await ecrireCache(CLES.historique, { ...h, commandes: [ligne, ...h.commandes.filter((x) => x.id !== c.id)] });
}

export interface Remise {
  nom_receptionnaire: string;
  /** Signature dessinée sur l'écran (PNG en base64). */
  signaturePng: string | null;
  photoBase64: string | null;
}

export interface PaiementSaisi {
  mode: ModePaiement;
  reference: string;
  telephone_payeur: string;
  recuBase64: string | null;
}

export interface NouvelleVente {
  revendeur: Revendeur;
  visiteId: string | null;
  type: TypeVente;
  devis: boolean;
  lignes: { produit_id: string; quantite: number }[];
  notes: string;
  /** Vente payée comptant (obligatoire quand le crédit n'est pas possible). */
  paiement: PaiementSaisi | null;
  /** Vente directe : remise sur place. */
  remise: Remise | null;
}

/** Enregistre une vente sur le téléphone ; elle part au siège à la synchronisation. */
export async function enregistrerVente(agent: Agent, v: NouvelleVente) {
  const [catalogue, zones, position] = await Promise.all([lireCatalogue(), lireZones(), positionDuMoment()]);
  const maintenant = new Date().toISOString();
  const jour = aujourdhui();
  const id = nouvelId();
  const numero = await prochainNumero(codeAgent(agent), "commande");
  const statut = v.devis ? "devis" : "confirmee";

  const lignes: LigneDocument[] = v.lignes.map((l) => {
    const produit = catalogue.produits.find((p) => p.id === l.produit_id);
    const t = tarifer(catalogue, zones, l.produit_id, v.revendeur, l.quantite, jour);
    return {
      produit_nom: produit?.nom ?? "",
      unite: produit?.unite ?? "",
      quantite: l.quantite,
      quantite_gratuite: t.quantite_gratuite,
      prix_unitaire: t.prix_unitaire,
      remise: t.remise,
      montant: t.montant,
      promotion_nom: t.promotion_nom,
    };
  });
  const brut = arrondi(lignes.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0));
  const remiseTotale = arrondi(lignes.reduce((s, l) => s + l.remise, 0));
  const total = arrondi(brut - remiseTotale);
  const directe = v.type === "vente_directe" && !v.devis;

  const livraisonId = directe ? nouvelId() : null;
  const signature = directe && v.remise?.signaturePng ? `livraisons/${livraisonId}/signature.png` : null;
  const photo = directe && v.remise?.photoBase64 ? `livraisons/${livraisonId}/photo.jpg` : null;
  const paiementId = v.paiement && !v.devis ? nouvelId() : null;
  const recuNumero = paiementId ? await prochainNumero(codeAgent(agent), "recu") : null;
  const recu = paiementId && v.paiement?.recuBase64 ? `paiements/${paiementId}/recu.jpg` : null;

  await ajouterEnvoi("vente", {
    id,
    numero,
    type: v.type,
    statut,
    revendeur_id: v.revendeur.id,
    visite_id: v.visiteId,
    notes: v.notes.trim() || null,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    saisie_le: maintenant,
    lignes: v.lignes,
    livraison: directe
      ? {
          id: livraisonId,
          nom_receptionnaire: v.remise?.nom_receptionnaire.trim() || null,
          signature_url: signature,
          photo_url: photo,
          latitude: position?.latitude ?? null,
          longitude: position?.longitude ?? null,
          precision_gps_m: position?.precision ?? null,
          livree_le: maintenant,
        }
      : null,
    paiement: paiementId
      ? {
          id: paiementId,
          numero: recuNumero,
          montant: total,
          mode_code: v.paiement?.mode.code,
          reference_transaction: v.paiement?.reference.trim() || null,
          telephone_payeur: v.paiement?.telephone_payeur.trim() || null,
          recu_url: recu,
          encaisse_le: maintenant,
          latitude: position?.latitude ?? null,
          longitude: position?.longitude ?? null,
        }
      : null,
  });
  // Les fichiers partent après la vente : le siège ne les accepte que pour une livraison ou un encaissement existant.
  if (signature && v.remise?.signaturePng) await ajouterEnvoi("photo", { chemin: signature, base64: v.remise.signaturePng, type: "image/png" });
  if (photo && v.remise?.photoBase64) await ajouterEnvoi("photo", { chemin: photo, base64: v.remise.photoBase64, type: "image/jpeg" });
  if (recu && v.paiement?.recuBase64) await ajouterEnvoi("photo", { chemin: recu, base64: v.paiement.recuBase64, type: "image/jpeg" });
  if (!v.devis) await noterPosition(agent.id, "vente", position, v.visiteId);

  const commande: CommandeDetail = {
    id,
    numero,
    type: v.type,
    statut: v.devis ? "devis" : directe ? "livree" : "confirmee",
    revendeur_id: v.revendeur.id,
    revendeur_nom: v.revendeur.nom,
    date_commande: jour,
    date_echeance: null,
    montant_brut: brut,
    montant_remise: remiseTotale,
    montant_total: total,
    montant_paye: paiementId ? total : 0,
    lignes,
    receptionnaire: directe ? v.remise?.nom_receptionnaire.trim() || null : null,
    agent_id: agent.id,
    local: true,
  };
  const encaissement: Encaissement | null =
    paiementId && recuNumero && v.paiement
      ? {
          id: paiementId,
          numero: recuNumero,
          revendeur_id: v.revendeur.id,
          revendeur_nom: v.revendeur.nom,
          montant: total,
          mode_code: v.paiement.mode.code,
          mode_libelle: v.paiement.mode.libelle,
          reference: v.paiement.reference.trim() || null,
          statut: "en_attente",
          motif_rejet: null,
          encaisse_le: maintenant,
          repartition: [{ numero, montant: total }],
          local: true,
          vente: id,
        }
      : null;

  await modifierLocaux((l) => ({
    ...l,
    commandes: [commande, ...l.commandes],
    encaissements: encaissement ? [encaissement, ...l.encaissements] : l.encaissements,
    mouvements: directe
      ? [
          ...v.lignes.map((x, i) => ({
            id: nouvelId(),
            operation: id,
            type: "livraison",
            produit_id: x.produit_id,
            produit_nom: lignes[i].produit_nom,
            unite: lignes[i].unite,
            quantite: -(x.quantite + lignes[i].quantite_gratuite),
            autre: v.revendeur.nom,
            motif: null,
            commande_numero: numero,
            effectue_le: maintenant,
          })),
          ...l.mouvements,
        ]
      : l.mouvements,
  }));
  if (!v.devis) {
    await ajouterAHistorique(commande);
    await ajusterEncours(v.revendeur.id, arrondi(total - commande.montant_paye));
    await noterResultat(v.visiteId, `commande:${numero}`);
  }
  return { commande, encaissement };
}

export interface NouvelEncaissement {
  revendeur: Pick<Revendeur, "id" | "nom">;
  visiteId: string | null;
  montant: number;
  paiement: PaiementSaisi;
  notes: string;
}

/** Répartition proposée : sur les commandes impayées les plus anciennes (cahier, 3.9). */
export async function repartitionProposee(revendeurId: string, montant: number) {
  let reste = montant;
  const parts: { commande_id: string; numero: string; montant: number }[] = [];
  for (const c of (await lireAPayer()).filter((x) => x.revendeur_id === revendeurId)) {
    if (reste <= 0) break;
    const part = Math.min(reste, c.reste_du);
    parts.push({ commande_id: c.id, numero: c.numero, montant: part });
    reste = arrondi(reste - part);
  }
  return parts;
}

export async function encaisser(agent: Agent, e: NouvelEncaissement) {
  const position = await positionDuMoment();
  const maintenant = new Date().toISOString();
  const id = nouvelId();
  const numero = await prochainNumero(codeAgent(agent), "recu");
  const recu = e.paiement.recuBase64 ? `paiements/${id}/recu.jpg` : null;
  const repartition = await repartitionProposee(e.revendeur.id, e.montant);

  await ajouterEnvoi("encaissement", {
    id,
    numero,
    revendeur_id: e.revendeur.id,
    montant: e.montant,
    mode_code: e.paiement.mode.code,
    reference_transaction: e.paiement.reference.trim() || null,
    telephone_payeur: e.paiement.telephone_payeur.trim() || null,
    recu_url: recu,
    encaisse_le: maintenant,
    visite_id: e.visiteId,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    notes: e.notes.trim() || null,
    repartition: repartition.map(({ commande_id, montant }) => ({ commande_id, montant })),
  });
  if (recu && e.paiement.recuBase64) await ajouterEnvoi("photo", { chemin: recu, base64: e.paiement.recuBase64, type: "image/jpeg" });
  await noterPosition(agent.id, "paiement", position, e.visiteId);

  const encaissement: Encaissement = {
    id,
    numero,
    revendeur_id: e.revendeur.id,
    revendeur_nom: e.revendeur.nom,
    montant: e.montant,
    mode_code: e.paiement.mode.code,
    mode_libelle: e.paiement.mode.libelle,
    reference: e.paiement.reference.trim() || null,
    statut: "en_attente",
    motif_rejet: null,
    encaisse_le: maintenant,
    repartition: repartition.map(({ numero: num, montant }) => ({ numero: num, montant })),
    local: true,
  };
  await modifierLocaux((l) => ({ ...l, encaissements: [encaissement, ...l.encaissements] }));
  await ajusterEncours(e.revendeur.id, -e.montant);
  await noterResultat(e.visiteId, `encaissement:${numero}`);
  return encaissement;
}

export interface ValidationLivraison {
  livraison: LivraisonAFaire;
  visiteId: string | null;
  echec: boolean;
  motif: string;
  /** Quantité remise par ligne de commande. */
  quantites: Record<string, number>;
  remise: Remise | null;
}

export async function validerLivraison(agent: Agent, v: ValidationLivraison) {
  const position = await positionDuMoment();
  const maintenant = new Date().toISOString();
  const l = v.livraison;
  const complete = l.lignes.every((x) => (v.quantites[x.id] ?? x.reste_a_livrer) >= x.reste_a_livrer);
  const statut = v.echec ? "echouee" : complete ? "livree" : "partielle";
  const signature = !v.echec && v.remise?.signaturePng ? `livraisons/${l.id}/signature.png` : null;
  const photo = !v.echec && v.remise?.photoBase64 ? `livraisons/${l.id}/photo.jpg` : null;

  await ajouterEnvoi("livraison", {
    id: l.id,
    statut,
    lignes: statut === "partielle" ? l.lignes.map((x) => ({ commande_ligne_id: x.id, quantite: v.quantites[x.id] ?? x.reste_a_livrer })) : null,
    nom_receptionnaire: v.remise?.nom_receptionnaire.trim() || null,
    signature_url: signature,
    photo_url: photo,
    motif_echec: v.echec ? v.motif.trim() : null,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    precision_gps_m: position?.precision ?? null,
    livree_le: maintenant,
    visite_id: v.visiteId,
  });
  if (signature && v.remise?.signaturePng) await ajouterEnvoi("photo", { chemin: signature, base64: v.remise.signaturePng, type: "image/png" });
  if (photo && v.remise?.photoBase64) await ajouterEnvoi("photo", { chemin: photo, base64: v.remise.photoBase64, type: "image/jpeg" });
  if (!v.echec) await noterPosition(agent.id, "livraison", position, v.visiteId);

  await modifierLocaux((x) => ({
    ...x,
    livraisons: [...x.livraisons, l.id],
    mouvements: v.echec
      ? x.mouvements
      : [
          ...l.lignes
            .filter((ligne) => (v.quantites[ligne.id] ?? ligne.reste_a_livrer) > 0)
            .map((ligne) => ({
              id: nouvelId(),
              operation: l.id,
              type: "livraison",
              produit_id: ligne.produit_id,
              produit_nom: ligne.produit_nom,
              unite: ligne.unite,
              quantite: -(v.quantites[ligne.id] ?? ligne.reste_a_livrer),
              autre: l.revendeur_nom,
              motif: null,
              commande_numero: l.commande_numero,
              effectue_le: maintenant,
            })),
          ...x.mouvements,
        ],
  }));
  await noterResultat(v.visiteId, `livraison:${l.commande_numero}`);
  return statut;
}

export async function enregistrerReleve(r: { revendeurId: string; visiteId: string | null; quantites: Record<string, number>; notes: string }) {
  const id = nouvelId();
  await ajouterEnvoi("releve", {
    id,
    revendeur_id: r.revendeurId,
    visite_id: r.visiteId,
    releve_le: new Date().toISOString(),
    notes: r.notes.trim() || null,
    lignes: Object.entries(r.quantites).map(([produit_id, quantite]) => ({ produit_id, quantite })),
  });
  await noterResultat(r.visiteId, "releve");
  return id;
}

/** Retour d'un revendeur vers son stock, ou perte sur son stock (cahier, 3.8). */
export async function declarerMouvement(
  agent: Agent,
  m: { type: "retour" | "perte"; produit: Produit; quantite: number; revendeur: Pick<Revendeur, "id" | "nom"> | null; motif: string; photoBase64: string | null },
) {
  const id = nouvelId();
  const maintenant = new Date().toISOString();
  const photo = m.photoBase64 ? `mouvements/${id}/photo.jpg` : null;
  await ajouterEnvoi("mouvement", {
    id,
    type: m.type,
    produit_id: m.produit.id,
    quantite: m.quantite,
    source_id: m.type === "retour" ? m.revendeur?.id : agent.id,
    destination_id: m.type === "retour" ? agent.id : null,
    motif: m.motif.trim() || null,
    photo_url: photo,
    effectue_par: agent.id,
    effectue_le: maintenant,
  });
  if (photo && m.photoBase64) await ajouterEnvoi("photo", { chemin: photo, base64: m.photoBase64, type: "image/jpeg" });
  await modifierLocaux((l) => ({
    ...l,
    mouvements: [
      {
        id,
        operation: id,
        type: m.type,
        produit_id: m.produit.id,
        produit_nom: m.produit.nom,
        unite: m.produit.unite,
        quantite: m.type === "retour" ? m.quantite : -m.quantite,
        autre: m.revendeur?.nom ?? null,
        motif: m.motif.trim() || null,
        commande_numero: null,
        effectue_le: maintenant,
      },
      ...l.mouvements,
    ],
  }));
}

// ---------------------------------------------------------------------------
// Téléchargement depuis le siège (après la tournée et le portefeuille)
// ---------------------------------------------------------------------------

type Ligne = Record<string, unknown>;

/** Une requête qui ne passe pas ne bloque pas les autres : on garde l'ancienne copie. */
async function lire<T>(requete: PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const { data, error } = await requete;
  return error ? null : (data as T);
}

export async function telechargerVente(agent: Agent) {
  const jour = aujourdhui();
  const mois = `${jour.slice(0, 7)}-01`;
  const depuis = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const code = codeAgent(agent);
  const annee = jour.slice(0, 4);

  // Catalogue, commandes détaillées et coordonnées de l'entreprise : au plus toutes les 30 minutes.
  const derniere = (await lireCache<number>(C.majLourde)) ?? 0;
  if (Date.now() - derniere > 30 * 60_000) {
    const [produits, categories, paliers, promotions, commandes, lignes, parametres] = await Promise.all([
      lire<Ligne[]>(
        supabase.from("produits").select("id, code, nom, traductions, categorie_id, unite, conditionnement, prix_base, image_url").eq("actif", true).is("deleted_at", null).order("nom"),
      ),
      lire<Categorie[]>(supabase.from("categories_produit").select("id, nom").order("nom")),
      lire<Ligne[]>(
        supabase.from("prix_paliers").select("produit_id, niveau, quantite_min, prix_unitaire, date_debut, date_fin").is("deleted_at", null).or(`date_fin.is.null,date_fin.gte.${jour}`),
      ),
      lire<Ligne[]>(
        supabase
          .from("promotions")
          .select("id, nom, type, valeur, produit_id, categorie_id, niveau, zone_id, quantite_min, quantite_offerte, date_debut, date_fin")
          .eq("actif", true)
          .is("deleted_at", null)
          .gte("date_fin", jour),
      ),
      lire<Ligne[]>(
        supabase
          .from("commandes_liste")
          .select("id, numero, type, statut, revendeur_id, revendeur_nom, agent_id, date_commande, date_echeance, montant_brut, montant_remise, montant_total, montant_paye")
          .gte("date_commande", depuis)
          .order("date_commande", { ascending: false })
          .limit(300),
      ),
      lire<Ligne[]>(
        supabase
          .from("commande_lignes_detail")
          .select("commande_id, produit_nom, unite, quantite, quantite_gratuite, prix_unitaire, remise, montant_ligne, promotion_nom")
          .gte("created_at", `${depuis}T00:00:00+01:00`)
          .limit(3000),
      ),
      lire<{ cle: string; valeur: unknown }[]>(
        supabase.from("parametres").select("cle, valeur").in("cle", ["entreprise_nom", "entreprise_adresse", "entreprise_telephone", "entreprise_identifiant", "entreprise_logo"]),
      ),
    ]);
    if (produits && categories && paliers && promotions) {
      await ecrireCache(C.catalogue, {
        produits: produits.map((p) => ({ ...(p as unknown as Produit), prix_base: n(p.prix_base), traductions: (p.traductions as Record<string, string>) ?? {} })),
        categories,
        paliers: paliers.map((p) => ({ ...(p as unknown as Palier), quantite_min: n(p.quantite_min), prix_unitaire: n(p.prix_unitaire) })),
        promotions: promotions.map((p) => ({ ...(p as unknown as Promotion), valeur: n(p.valeur), quantite_min: n(p.quantite_min), quantite_offerte: n(p.quantite_offerte) })),
      } satisfies Catalogue);
    }
    if (commandes && lignes) {
      const parCommande = new Map<string, LigneDocument[]>();
      for (const l of lignes) {
        const c = String(l.commande_id);
        parCommande.set(c, [
          ...(parCommande.get(c) ?? []),
          {
            produit_nom: String(l.produit_nom),
            unite: String(l.unite),
            quantite: n(l.quantite),
            quantite_gratuite: n(l.quantite_gratuite),
            prix_unitaire: n(l.prix_unitaire),
            remise: n(l.remise),
            montant: n(l.montant_ligne),
            promotion_nom: (l.promotion_nom as string | null) ?? null,
          },
        ]);
      }
      await ecrireCache(
        C.commandes,
        commandes.map((c) => ({
          ...(c as unknown as CommandeDetail),
          montant_brut: n(c.montant_brut),
          montant_remise: n(c.montant_remise),
          montant_total: n(c.montant_total),
          montant_paye: n(c.montant_paye),
          lignes: parCommande.get(String(c.id)) ?? [],
        })),
      );
    }
    if (parametres) {
      const v = (cle: string) => {
        const x = parametres.find((p) => p.cle === cle)?.valeur;
        return typeof x === "string" ? x : "";
      };
      await ecrireCache(C.entreprise, {
        nom: v("entreprise_nom") || "Makisha",
        adresse: v("entreprise_adresse"),
        telephone: v("entreprise_telephone"),
        identifiant: v("entreprise_identifiant"),
        logo: v("entreprise_logo"),
      } satisfies Entreprise);
    }
    if (produits && commandes) await ecrireCache(C.majLourde, Date.now());
  }

  const [modes, stock, mouvements, aPayer, livraisons, encaissements, objectif, realise, alertes, aVenir, dernierNumero, dernierRecu] = await Promise.all([
    lire<ModePaiement[]>(supabase.from("modes_paiement").select("code, libelle, type, reference_obligatoire").eq("actif", true).order("ordre")),
    lire<Ligne[]>(supabase.from("stock_emplacements").select("produit_id, produit_nom, unite, lot_id, numero_lot, date_peremption, quantite").eq("emplacement_id", agent.id)),
    lire<Ligne[]>(
      supabase
        .from("mouvements_liste")
        .select("id, type, produit_nom, unite, quantite, source_id, source_nom, destination_nom, motif, commande_numero, effectue_le")
        .or(`source_id.eq.${agent.id},destination_id.eq.${agent.id}`)
        .order("effectue_le", { ascending: false })
        .limit(100),
    ),
    lire<Ligne[]>(supabase.from("commandes_a_payer").select("id, numero, revendeur_id, date_commande, date_echeance, montant_total, reste_du, jours_retard")),
    lire<Ligne[]>(
      supabase
        .from("livraisons_liste")
        .select("id, commande_id, commande_numero, commande_montant, revendeur_id, revendeur_nom, revendeur_telephone, zone_nom, statut, date_prevue")
        .eq("livreur_id", agent.id)
        .in("statut", ["planifiee", "en_cours"])
        .order("date_prevue"),
    ),
    lire<Ligne[]>(
      supabase
        .from("paiements_liste")
        .select("id, numero, revendeur_id, revendeur_nom, montant, mode_code, mode_libelle, reference_transaction, statut, motif_rejet, encaisse_le")
        .eq("encaisse_par", agent.id)
        .gte("encaisse_le", `${depuis}T00:00:00+01:00`)
        .order("encaisse_le", { ascending: false })
        .limit(200),
    ),
    lire<Ligne[]>(supabase.from("objectifs_commerciaux").select("mois, chiffre_affaires").eq("commercial_id", agent.id).eq("mois", mois).limit(1)),
    lire<Ligne[]>(supabase.from("commandes").select("montant_total").eq("agent_id", agent.id).gte("date_commande", mois).not("statut", "in", "(devis,annulee)").is("deleted_at", null)),
    lire<Alerte[]>(
      supabase.from("alertes").select("id, type, gravite, titre, message, revendeur_id, created_at").neq("statut", "resolue").order("created_at", { ascending: false }).limit(50),
    ),
    lire<{ id: string; nom: string | null; jour: string }[]>(
      supabase.from("tournees").select("id, nom, jour").eq("agent_id", agent.id).gt("jour", jour).eq("statut", "planifiee").is("deleted_at", null).order("jour").limit(5),
    ),
    lire<{ numero: string }[]>(supabase.from("commandes").select("numero").eq("agent_id", agent.id).like("numero", `${code}-${annee}-%`).order("numero", { ascending: false }).limit(1)),
    lire<{ numero: string }[]>(supabase.from("paiements").select("numero").eq("encaisse_par", agent.id).like("numero", `R-${code}-${annee}-%`).order("numero", { ascending: false }).limit(1)),
  ]);

  if (modes) await ecrireCache(C.modes, modes);
  if (stock) await ecrireCache(C.stock, stock.map((l) => ({ ...l, quantite: n(l.quantite) })));
  if (mouvements) {
    await ecrireCache(
      C.mouvements,
      mouvements.map((m) => {
        const sortie = m.source_id === agent.id;
        return {
          id: String(m.id),
          type: String(m.type),
          produit_nom: String(m.produit_nom),
          unite: String(m.unite),
          quantite: sortie ? -n(m.quantite) : n(m.quantite),
          autre: ((sortie ? m.destination_nom : m.source_nom) as string | null) ?? null,
          motif: (m.motif as string | null) ?? null,
          commande_numero: (m.commande_numero as string | null) ?? null,
          effectue_le: String(m.effectue_le),
        } satisfies Mouvement;
      }),
    );
  }
  if (aPayer) {
    await ecrireCache(
      C.aPayer,
      aPayer.map((c) => ({ ...(c as unknown as APayer), montant_total: n(c.montant_total), reste_du: n(c.reste_du), jours_retard: n(c.jours_retard) })),
    );
  }
  if (livraisons) {
    const ids = livraisons.map((l) => String(l.commande_id));
    const lignes = ids.length
      ? await lire<Ligne[]>(supabase.from("commande_lignes_livraison").select("id, commande_id, produit_id, produit_nom, unite, quantite_commandee, reste_a_livrer").in("commande_id", ids))
      : [];
    if (lignes) {
      await ecrireCache(
        C.livraisons,
        livraisons.map((l) => ({
          ...(l as unknown as LivraisonAFaire),
          commande_montant: n(l.commande_montant),
          lignes: lignes
            .filter((x) => x.commande_id === l.commande_id && n(x.reste_a_livrer) > 0)
            .map((x) => ({
              id: String(x.id),
              produit_id: String(x.produit_id),
              produit_nom: String(x.produit_nom),
              unite: String(x.unite),
              quantite_commandee: n(x.quantite_commandee),
              reste_a_livrer: n(x.reste_a_livrer),
            })),
        })),
      );
    }
  }
  if (encaissements) {
    await ecrireCache(
      C.encaissements,
      encaissements.map((e) => ({
        id: String(e.id),
        numero: String(e.numero ?? ""),
        revendeur_id: String(e.revendeur_id),
        revendeur_nom: String(e.revendeur_nom),
        montant: n(e.montant),
        mode_code: String(e.mode_code),
        mode_libelle: String(e.mode_libelle),
        reference: (e.reference_transaction as string | null) ?? null,
        statut: e.statut as Encaissement["statut"],
        motif_rejet: (e.motif_rejet as string | null) ?? null,
        encaisse_le: String(e.encaisse_le),
        repartition: [],
      })),
    );
  }
  if (objectif && realise) {
    await ecrireCache(C.objectif, {
      mois,
      chiffre_affaires: n(objectif[0]?.chiffre_affaires),
      realise: realise.reduce((s, c) => s + n(c.montant_total), 0),
    });
  }
  if (alertes) await ecrireCache(C.alertes, alertes);
  if (aVenir) await ecrireCache(C.tourneesAVenir, aVenir);

  // Après une réinstallation, le téléphone reprend la numérotation là où le siège en est.
  const compteur = (x: { numero: string }[] | null) => Number(x?.[0]?.numero.match(/(\d+)$/)?.[1] ?? 0);
  const lus = await lireCache<Compteurs>(C.compteurs);
  const c = lus && lus.annee === annee ? lus : { annee, commande: 0, recu: 0 };
  await ecrireCache(C.compteurs, { annee, commande: Math.max(c.commande, compteur(dernierNumero)), recu: Math.max(c.recu, compteur(dernierRecu)) });

  await reappliquerLocaux();
}

/**
 * Après le téléchargement : on oublie ce qui est arrivé au siège, et ce qui
 * attend encore (pas de réseau, ou erreur) reste compté dans les chiffres
 * du téléphone (encours, historique).
 */
async function reappliquerLocaux() {
  const enAttente = new Set(
    (await envoisNonArrives())
      .filter((e) => ["vente", "encaissement", "livraison", "mouvement"].includes(e.type))
      .map((e) => String((e.donnees as { id?: string }).id)),
  );
  const l = await lireLocaux();
  // Une vente arrivée au siège reste affichée (documents, ventes du jour) jusqu'à ce que
  // sa copie du siège soit téléchargée ; elle ne compte plus dans les chiffres du téléphone.
  const telechargees = new Set(((await lireCache<CommandeDetail[]>(C.commandes)) ?? []).map((c) => c.id));
  const restants: Locaux = {
    commandes: l.commandes
      .filter((c) => enAttente.has(c.id) || !telechargees.has(c.id))
      .map((c) => (enAttente.has(c.id) ? c : { ...c, local: false })),
    // Un encaissement comptant part avec sa vente.
    encaissements: l.encaissements.filter((e) => enAttente.has(e.vente ?? e.id)),
    livraisons: l.livraisons.filter((id) => enAttente.has(id)),
    mouvements: l.mouvements.filter((m) => enAttente.has(m.operation)),
  };
  await ecrireCache(C.locaux, restants);
  for (const c of restants.commandes) {
    if (c.statut === "devis" || !enAttente.has(c.id)) continue;
    await ajouterAHistorique(c);
    await ajusterEncours(c.revendeur_id, arrondi(c.montant_total - c.montant_paye));
  }
  for (const e of restants.encaissements) if (!e.vente) await ajusterEncours(e.revendeur_id, -e.montant);

  // Résultats de visite : ceux d'aujourd'hui seulement.
  const r = await lireResultatsVisites();
  const visites = (await lireCache<{ id: string; arrivee_le: string }[]>(CLES.visites)) ?? [];
  const duJour = new Set(visites.filter((v) => jourNiamey(v.arrivee_le) === aujourdhui()).map((v) => v.id));
  await ecrireCache(C.resultats, Object.fromEntries(Object.entries(r).filter(([id]) => duJour.has(id))));
}
