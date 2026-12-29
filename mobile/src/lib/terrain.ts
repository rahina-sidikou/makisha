import { ajouterEnvoi, ecrireCache, lireCache, nouvelId } from "@/lib/base-locale";
import { supabase } from "@/lib/supabase";
import * as Battery from "expo-battery";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";

/**
 * Le terrain sur le téléphone (cahier, 3.11 et 5.2) : journée, positions
 * aux moments clés, visites avec preuve de passage, arrêts de tournée.
 * Tout est d'abord écrit dans le téléphone, puis envoyé ; la base du siège
 * recalcule la distance et décide si le passage est confirmé.
 */

export type MotifSansResultat = "boutique_fermee" | "gerant_absent" | "stock_suffisant" | "pas_argent" | "refus" | "autre";
export const MOTIFS: readonly MotifSansResultat[] = ["boutique_fermee", "gerant_absent", "stock_suffisant", "pas_argent", "refus", "autre"];
export type Objet = "prospection" | "commande" | "livraison" | "recouvrement" | "suivi";
export type Evenement = "debut_journee" | "arrivee_pdv" | "vente" | "livraison" | "paiement" | "intervalle" | "fin_journee";

export const TYPES_PDV = ["boutique", "kiosque", "etal_marche", "demi_grossiste", "grossiste", "cooperative", "autre"] as const;
export type TypePdv = (typeof TYPES_PDV)[number];

export interface Revendeur {
  id: string;
  code: string | null;
  nom: string;
  nom_gerant: string | null;
  telephone: string;
  adresse: string | null;
  latitude: number | null;
  longitude: number | null;
  zone_id: string | null;
  zone_nom: string | null;
  type_pdv: TypePdv;
  niveau: "nouveau" | "actif" | "premium";
  statut: "actif" | "inactif" | "suspendu";
  plafond_credit: number;
  encours: number;
  en_retard: number;
  jours_retard: number;
  credit_disponible: number;
  derniere_commande_le: string | null;
  derniere_visite_le: string | null;
  cree_par: string | null;
  created_at: string;
  /** Créé sur le téléphone, pas encore arrivé au siège. */
  local?: boolean;
}

export interface CommandeHistorique {
  id: string;
  numero: string;
  revendeur_id: string;
  date_commande: string;
  statut: string;
  montant_total: number;
  reste_du: number;
  en_retard: boolean;
}

export interface VisiteHistorique {
  id: string;
  revendeur_id: string;
  arrivee_le: string;
  depart_le: string | null;
  passage_confirme: boolean;
  motif_sans_resultat: MotifSansResultat | null;
}

export interface Zone {
  id: string;
  nom: string;
  niveau: "region" | "departement" | "commune" | "quartier";
  parent_id: string | null;
}

export interface Arret {
  id: string;
  ordre: number;
  objet: Objet;
  statut: "prevu" | "fait" | "saute";
  motif_saut: MotifSansResultat | null;
  note: string | null;
  visite_id: string | null;
  revendeur_id: string;
  revendeur_nom: string;
  revendeur_adresse: string | null;
  latitude: number | null;
  longitude: number | null;
  zone_nom: string | null;
  commande_numero: string | null;
}

export interface Tournee {
  id: string;
  nom: string | null;
  jour: string;
  arrets: Arret[];
}

export interface Journee {
  id: string;
  jour: string;
  debut_le: string;
  fin_le: string | null;
}

export interface Visite {
  id: string;
  revendeur_id: string;
  revendeur_nom: string;
  arret_id: string | null;
  objet: Objet;
  arrivee_le: string;
  depart_le: string | null;
  /** Distance estimée par le téléphone (le siège la recalcule). */
  distance_m: number | null;
  confirme: boolean;
  raison: "trop_loin" | "sans_gps" | "fausse_position" | "pdv_sans_position" | null;
  motif_sans_resultat: MotifSansResultat | null;
  photo: boolean;
}

export interface Position {
  latitude: number;
  longitude: number;
  precision: number | null;
  fictive: boolean;
}

export const CLES = {
  journee: "terrain.journee",
  tournee: "terrain.tournee",
  portefeuille: "terrain.portefeuille",
  visites: "terrain.visites",
  enCours: "terrain.visite_en_cours",
  reglages: "terrain.reglages",
  arretsLocaux: "terrain.arrets_locaux",
  revendeursLocaux: "terrain.revendeurs_locaux",
  historique: "terrain.historique",
  zones: "terrain.zones",
} as const;

/** Le jour à Niamey (UTC+1) d'un instant, au format AAAA-MM-JJ. */
export const jourNiamey = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);
export const aujourdhui = () => jourNiamey(new Date().toISOString());

// ---------------------------------------------------------------------------
// Lecture des données gardées dans le téléphone
// ---------------------------------------------------------------------------

export const lireJournee = async () => {
  const j = await lireCache<Journee>(CLES.journee);
  return j && j.jour === aujourdhui() ? j : null;
};
export const lireTournee = async () => {
  const t = await lireCache<Tournee>(CLES.tournee);
  return t && t.jour === aujourdhui() ? t : null;
};
export const lirePortefeuille = async () => (await lireCache<Revendeur[]>(CLES.portefeuille)) ?? [];
export const lireHistorique = async () =>
  (await lireCache<{ commandes: CommandeHistorique[]; visites: VisiteHistorique[] }>(CLES.historique)) ?? { commandes: [], visites: [] };
export const lireZones = async () => (await lireCache<Zone[]>(CLES.zones)) ?? [];

/** Nouveau revendeur de ce commercial, enregistré aujourd'hui : la visite a déjà un résultat. */
export const estNouveauDuJour = (r: Pick<Revendeur, "cree_par" | "created_at">, agentId: string) =>
  r.cree_par === agentId && jourNiamey(r.created_at) === aujourdhui();
export const lireVisitesDuJour = async () =>
  ((await lireCache<Visite[]>(CLES.visites)) ?? []).filter((v) => jourNiamey(v.arrivee_le) === aujourdhui());
export const lireVisiteEnCours = () => lireCache<Visite>(CLES.enCours);
export const lireReglages = async () => (await lireCache<{ intervalleMinutes: number; distanceMax: number }>(CLES.reglages)) ?? { intervalleMinutes: 15, distanceMax: 200 };

// ---------------------------------------------------------------------------
// Téléchargement depuis le siège (après l'envoi de tout ce qui attendait)
// ---------------------------------------------------------------------------

/** Portefeuille, tournée du jour, journée et visites du jour, réglages. */
export async function telechargerTerrain(agentId: string) {
  const jour = aujourdhui();
  // L'historique des trois derniers mois reste dans le téléphone (cahier, 3.12).
  const depuis = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const [revendeurs, tournees, journees, visites, parametres, commandes, passages, zones] = await Promise.all([
    supabase
      .from("revendeurs_synthese")
      .select(
        "id, code, nom, nom_gerant, telephone, adresse, latitude, longitude, zone_id, zone_nom, type_pdv, niveau, statut, plafond_credit, encours, en_retard, jours_retard, credit_disponible, derniere_commande_le, derniere_visite_le, cree_par, created_at",
      )
      .eq("commercial_id", agentId)
      .is("deleted_at", null)
      .order("nom"),
    supabase.from("tournees").select("id, nom, jour").eq("agent_id", agentId).eq("jour", jour).in("statut", ["planifiee", "en_cours"]).is("deleted_at", null).limit(1),
    supabase.from("journees_agent").select("id, jour, debut_le, fin_le").eq("agent_id", agentId).eq("jour", jour).is("deleted_at", null).order("debut_le", { ascending: false }).limit(1),
    supabase
      .from("visites")
      .select("id, revendeur_id, objet, arrivee_le, depart_le, distance_pdv_m, passage_confirme, raison_non_confirme, motif_sans_resultat, photo_url, revendeurs(nom)")
      .eq("agent_id", agentId)
      .gte("arrivee_le", `${jour}T00:00:00+01:00`)
      .is("deleted_at", null),
    supabase.from("parametres").select("cle, valeur").in("cle", ["gps_intervalle_minutes", "visite_distance_max_m"]),
    supabase
      .from("commandes_liste")
      .select("id, numero, revendeur_id, date_commande, statut, montant_total, reste_du, en_retard")
      .gte("date_commande", depuis)
      .order("date_commande", { ascending: false })
      .limit(500),
    supabase
      .from("visites")
      .select("id, revendeur_id, arrivee_le, depart_le, passage_confirme, motif_sans_resultat")
      .gte("arrivee_le", `${depuis}T00:00:00+01:00`)
      .is("deleted_at", null)
      .order("arrivee_le", { ascending: false })
      .limit(500),
    supabase.from("zones").select("id, nom, niveau, parent_id").is("deleted_at", null).order("nom"),
  ]);
  for (const r of [revendeurs, tournees, journees, visites, parametres, commandes, passages, zones]) if (r.error) throw r.error;

  // Les revendeurs créés sur le téléphone restent visibles jusqu'à leur arrivée au siège.
  const recus = (revendeurs.data as Revendeur[]).map((r) => ({ ...r, plafond_credit: Number(r.plafond_credit), encours: Number(r.encours), en_retard: Number(r.en_retard), credit_disponible: Number(r.credit_disponible) }));
  const arrives = new Set(recus.map((r) => r.id));
  const locaux = ((await lireCache<Revendeur[]>(CLES.revendeursLocaux)) ?? []).filter((r) => !arrives.has(r.id));
  await ecrireCache(CLES.revendeursLocaux, locaux);
  await ecrireCache(CLES.portefeuille, [...recus, ...locaux].sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
  await ecrireCache(CLES.historique, {
    commandes: (commandes.data as CommandeHistorique[]).map((c) => ({ ...c, montant_total: Number(c.montant_total), reste_du: Number(c.reste_du) })),
    visites: passages.data as VisiteHistorique[],
  });
  await ecrireCache(CLES.zones, zones.data as Zone[]);

  // Les arrêts marqués sur le téléphone et pas encore envoyés gardent leur état.
  const arretsLocaux = (await lireCache<Record<string, Partial<Arret>>>(CLES.arretsLocaux)) ?? {};
  const t = (tournees.data as { id: string; nom: string | null; jour: string }[])[0];
  if (t) {
    const { data, error } = await supabase
      .from("tournee_arrets_detail")
      .select("id, ordre, objet, statut, motif_saut, note, visite_id, revendeur_id, revendeur_nom, revendeur_adresse, latitude, longitude, zone_nom, commande_numero")
      .eq("tournee_id", t.id)
      .order("ordre");
    if (error) throw error;
    await ecrireCache(CLES.tournee, { ...t, arrets: (data as Arret[]).map((a) => ({ ...a, ...arretsLocaux[a.id] })) });
  } else {
    await ecrireCache(CLES.tournee, null);
  }

  // La journée commencée sur le téléphone fait foi ; sinon celle du siège.
  const locale = await lireJournee();
  const distante = (journees.data as Journee[])[0];
  if (!locale && distante) await ecrireCache(CLES.journee, distante);
  // Une seule journée par jour au siège : s'il en a une autre, c'est elle qui compte.
  if (locale && distante && (distante.id !== locale.id || (distante.fin_le && !locale.fin_le))) {
    await ecrireCache(CLES.journee, { ...distante, fin_le: distante.fin_le ?? locale.fin_le });
  }

  // Visites : celles du siège, plus celles du téléphone pas encore arrivées.
  type LigneVisite = {
    id: string; revendeur_id: string; objet: Objet; arrivee_le: string; depart_le: string | null; distance_pdv_m: number | null;
    passage_confirme: boolean; raison_non_confirme: Visite["raison"]; motif_sans_resultat: MotifSansResultat | null; photo_url: string | null;
    revendeurs: { nom: string } | null;
  };
  const anciennes = (await lireCache<Visite[]>(CLES.visites)) ?? [];
  const recues: Visite[] = (visites.data as unknown as LigneVisite[]).map((v) => ({
    id: v.id,
    revendeur_id: v.revendeur_id,
    revendeur_nom: v.revendeurs?.nom ?? "",
    arret_id: anciennes.find((a) => a.id === v.id)?.arret_id ?? null,
    objet: v.objet,
    arrivee_le: v.arrivee_le,
    depart_le: v.depart_le ?? anciennes.find((a) => a.id === v.id)?.depart_le ?? null,
    distance_m: v.distance_pdv_m,
    confirme: v.passage_confirme,
    raison: v.raison_non_confirme,
    motif_sans_resultat: v.motif_sans_resultat,
    photo: v.photo_url !== null,
  }));
  const ids = new Set(recues.map((v) => v.id));
  await ecrireCache(CLES.visites, [...recues, ...anciennes.filter((v) => !ids.has(v.id) && jourNiamey(v.arrivee_le) === jour)]);

  const valeur = (cle: string, defaut: number) => Number((parametres.data as { cle: string; valeur: unknown }[]).find((p) => p.cle === cle)?.valeur ?? defaut);
  await ecrireCache(CLES.reglages, { intervalleMinutes: valeur("gps_intervalle_minutes", 15), distanceMax: valeur("visite_distance_max_m", 200) });
}

// ---------------------------------------------------------------------------
// Position et batterie
// ---------------------------------------------------------------------------

/** La position du moment ; null si le GPS est refusé ou indisponible (le pointage se fait quand même). */
export async function positionActuelle(): Promise<Position | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return null;
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { latitude: p.coords.latitude, longitude: p.coords.longitude, precision: p.coords.accuracy ?? null, fictive: Boolean(p.mocked) };
  } catch {
    return null;
  }
}

async function batterie(): Promise<number | null> {
  try {
    const niveau = await Battery.getBatteryLevelAsync();
    return niveau >= 0 ? Math.round(niveau * 100) : null;
  } catch {
    return null;
  }
}

/** Distance à vol d'oiseau, en mètres. */
export function distanceM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const r = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.sqrt(h)));
}

/** Une position aux moments clés (début, arrivée, vente…, fin), envoyée au siège. */
export async function noterPosition(agentId: string, evenement: Evenement, position: Position | null, visiteId: string | null = null) {
  if (!position) return;
  await ajouterEnvoi("position", {
    id: nouvelId(),
    agent_id: agentId,
    evenement,
    latitude: position.latitude,
    longitude: position.longitude,
    precision_gps_m: position.precision,
    batterie_pct: await batterie(),
    visite_id: visiteId,
    capture_le: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Journée
// ---------------------------------------------------------------------------

export async function demarrerJournee(agentId: string) {
  const position = await positionActuelle();
  const journee: Journee = { id: nouvelId(), jour: aujourdhui(), debut_le: new Date().toISOString(), fin_le: null };
  await ecrireCache(CLES.journee, journee);
  await ajouterEnvoi("journee.debut", {
    id: journee.id,
    agent_id: agentId,
    jour: journee.jour,
    debut_le: journee.debut_le,
    debut_latitude: position?.latitude ?? null,
    debut_longitude: position?.longitude ?? null,
  });
  // La position suit l'enregistrement de la journée : le siège refuse toute position hors journée.
  await noterPosition(agentId, "debut_journee", position);
  return { journee, avecPosition: position !== null };
}

export async function terminerJournee(agentId: string, journee: Journee) {
  const position = await positionActuelle();
  const fin = new Date().toISOString();
  await noterPosition(agentId, "fin_journee", position);
  // Une seule journée par commercial et par jour : la fin vise celle-là, quel que
  // soit l'appareil qui l'a commencée.
  await ajouterEnvoi("journee.fin", {
    agent_id: agentId,
    jour: journee.jour,
    fin_le: fin,
    fin_latitude: position?.latitude ?? null,
    fin_longitude: position?.longitude ?? null,
  });
  const terminee = { ...journee, fin_le: fin };
  await ecrireCache(CLES.journee, terminee);
  return terminee;
}

// ---------------------------------------------------------------------------
// Visites
// ---------------------------------------------------------------------------

/** « Je suis arrivé » : position prise, comparée au point de vente, visite pointée. */
export async function arriver(agentId: string, revendeur: Pick<Revendeur, "id" | "nom" | "latitude" | "longitude">, objet: Objet, arretId: string | null) {
  const position = await positionActuelle();
  const reglages = await lireReglages();
  const distance =
    position && revendeur.latitude !== null && revendeur.longitude !== null
      ? distanceM(position, { latitude: revendeur.latitude, longitude: revendeur.longitude })
      : null;
  const raison: Visite["raison"] = position?.fictive
    ? "fausse_position"
    : !position
      ? "sans_gps"
      : distance === null
        ? "pdv_sans_position"
        : distance > reglages.distanceMax
          ? "trop_loin"
          : null;
  const visite: Visite = {
    id: nouvelId(),
    revendeur_id: revendeur.id,
    revendeur_nom: revendeur.nom,
    arret_id: arretId,
    objet,
    arrivee_le: new Date().toISOString(),
    depart_le: null,
    distance_m: distance,
    confirme: raison === null,
    raison,
    motif_sans_resultat: null,
    photo: false,
  };
  await ajouterEnvoi("visite.arrivee", {
    id: visite.id,
    revendeur_id: revendeur.id,
    agent_id: agentId,
    objet,
    arrivee_le: visite.arrivee_le,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    precision_gps_m: position?.precision ?? null,
    position_fictive: position?.fictive ?? false,
  });
  await noterPosition(agentId, "arrivee_pdv", position, visite.id);
  await ecrireCache(CLES.enCours, visite);
  await ecrireCache(CLES.visites, [...((await lireCache<Visite[]>(CLES.visites)) ?? []), visite]);
  return visite;
}

/** Photo de la boutique : prise à l'appareil, réduite, gardée dans le téléphone jusqu'à l'envoi. */
export async function prendrePhoto(): Promise<string | null> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== "granted") return null;
  const resultat = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
  if (resultat.canceled || !resultat.assets[0]) return null;
  const contexte = ImageManipulator.manipulate(resultat.assets[0].uri);
  contexte.resize({ width: 1280 });
  const image = await (await contexte.renderAsync()).saveAsync({ compress: 0.6, format: SaveFormat.JPEG, base64: true });
  return image.base64 ?? null;
}

export async function terminerVisite(
  visite: Visite,
  fin: { motif: MotifSansResultat | null; note: string; justification: string; photoBase64: string | null },
) {
  const chemin = fin.photoBase64 ? `visites/${visite.id}/boutique.jpg` : null;
  if (chemin && fin.photoBase64) await ajouterEnvoi("photo", { chemin, base64: fin.photoBase64, type: "image/jpeg" });
  const depart = new Date().toISOString();
  await ajouterEnvoi("visite.fin", {
    id: visite.id,
    depart_le: depart,
    motif_sans_resultat: fin.motif,
    justification: fin.justification.trim() || null,
    photo_url: chemin,
    notes: fin.note.trim() || null,
  });
  const terminee: Visite = { ...visite, depart_le: depart, motif_sans_resultat: fin.motif, photo: chemin !== null };
  if (visite.arret_id) await marquerArret(visite.arret_id, { statut: "fait", visite_id: visite.id });
  const toutes = (await lireCache<Visite[]>(CLES.visites)) ?? [];
  await ecrireCache(CLES.visites, toutes.map((v) => (v.id === visite.id ? terminee : v)));
  await ecrireCache(CLES.enCours, null);
  return terminee;
}

// ---------------------------------------------------------------------------
// Arrêts de tournée
// ---------------------------------------------------------------------------

async function marquerArret(id: string, changement: Partial<Arret>) {
  const fait_le = new Date().toISOString();
  await ajouterEnvoi(changement.statut === "saute" ? "arret.saute" : "arret.fait", { id, ...changement, fait_le });
  const locaux = (await lireCache<Record<string, Partial<Arret>>>(CLES.arretsLocaux)) ?? {};
  await ecrireCache(CLES.arretsLocaux, { ...locaux, [id]: changement });
  const tournee = await lireCache<Tournee>(CLES.tournee);
  if (tournee) await ecrireCache(CLES.tournee, { ...tournee, arrets: tournee.arrets.map((a) => (a.id === id ? { ...a, ...changement } : a)) });
}

export const sauterArret = (id: string, motif: MotifSansResultat, note: string) =>
  marquerArret(id, { statut: "saute", motif_saut: motif, note: note.trim() || null });

/** Un arrêt arrivé au siège : son état ne vient plus du téléphone. */
export async function oublierArretLocal(id: string) {
  const locaux = (await lireCache<Record<string, Partial<Arret>>>(CLES.arretsLocaux)) ?? {};
  if (!(id in locaux)) return;
  delete locaux[id];
  await ecrireCache(CLES.arretsLocaux, locaux);
}

// ---------------------------------------------------------------------------
// Nouveau revendeur (cahier, 3.2) : créé sur place, avec sa position
// ---------------------------------------------------------------------------

export interface NouveauRevendeur {
  nom: string;
  nom_gerant: string;
  telephone: string;
  type_pdv: TypePdv;
  zone_id: string | null;
  zone_nom: string | null;
  adresse: string;
  position: Position | null;
  photoBase64: string | null;
}

/** Un autre revendeur du portefeuille avec le même numéro (8 derniers chiffres). */
export function memeTelephone(portefeuille: Revendeur[], telephone: string) {
  const fin = telephone.replace(/\D/g, "").slice(-8);
  return fin.length === 8 ? portefeuille.filter((r) => r.telephone.replace(/\D/g, "").slice(-8) === fin) : [];
}

export async function creerRevendeur(agentId: string, v: NouveauRevendeur) {
  const id = nouvelId();
  const photo = v.photoBase64 ? `revendeurs/${id}/boutique.jpg` : null;
  await ajouterEnvoi("revendeur.creation", {
    id,
    nom: v.nom.trim(),
    nom_gerant: v.nom_gerant.trim() || null,
    telephone: v.telephone.trim(),
    type_pdv: v.type_pdv,
    zone_id: v.zone_id,
    adresse: v.adresse.trim() || null,
    latitude: v.position?.latitude ?? null,
    longitude: v.position?.longitude ?? null,
    precision_gps_m: v.position?.precision ?? null,
    commercial_id: agentId,
    photo_url: photo,
  });
  // La photo part après la fiche : le siège ne l'accepte que pour un revendeur du commercial.
  if (photo && v.photoBase64) await ajouterEnvoi("photo", { chemin: photo, base64: v.photoBase64, type: "image/jpeg" });

  const revendeur: Revendeur = {
    id,
    code: null,
    nom: v.nom.trim(),
    nom_gerant: v.nom_gerant.trim() || null,
    telephone: v.telephone.trim(),
    adresse: v.adresse.trim() || null,
    latitude: v.position?.latitude ?? null,
    longitude: v.position?.longitude ?? null,
    zone_id: v.zone_id,
    zone_nom: v.zone_nom,
    type_pdv: v.type_pdv,
    niveau: "nouveau",
    statut: "actif",
    plafond_credit: 0,
    encours: 0,
    en_retard: 0,
    jours_retard: 0,
    credit_disponible: 0,
    derniere_commande_le: null,
    derniere_visite_le: null,
    cree_par: agentId,
    created_at: new Date().toISOString(),
    local: true,
  };
  await ecrireCache(CLES.revendeursLocaux, [...((await lireCache<Revendeur[]>(CLES.revendeursLocaux)) ?? []), revendeur]);
  await ecrireCache(CLES.portefeuille, [...(await lirePortefeuille()), revendeur].sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
  return revendeur;
}
