import type { Visite } from "@/lib/terrain";
import L from "leaflet";

/**
 * Marqueurs et couches Leaflet communs à la carte du terrain et à la fiche
 * d'un commercial. Les textes venant de la base (noms) ne sont jamais
 * insérés comme du HTML.
 */

export const COULEURS = {
  // Fraîcheur de la dernière position d'un commercial.
  recente: "#12b76a",
  heures: "#f79009",
  ancienne: "#f04438",
  horsJournee: "#98a2b3",
  // État d'un revendeur.
  normal: "#465fff",
  retard: "#f04438",
  inactif: "#f79009",
  suspendu: "#344054",
  // Le reste.
  entrepot: "#1d2939",
  trajet: "#465fff",
} as const;

/** Bulle d'aide en texte brut. */
export function texte(contenu: string) {
  const element = document.createElement("span");
  element.textContent = contenu;
  return element;
}

const initiales = (nom: string) =>
  nom
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0])
    .join("")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

const anneau = "box-shadow:0 0 0 4px rgba(70,95,255,.35),0 1px 3px rgba(16,24,40,.3)";
const ombre = "box-shadow:0 1px 3px rgba(16,24,40,.3)";

export function iconeCommercial(nom: string, couleur: string, selectionne: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<span class="flex size-[34px] items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white" style="background:${couleur};${selectionne ? anneau : ombre}">${initiales(nom)}</span>`,
  });
}

/** Point de vente ; un point de vente visité aujourd'hui porte une pastille. */
export function iconeRevendeur(
  couleur: string,
  visite: "confirmee" | "non_confirmee" | null,
  selectionne: boolean,
) {
  const pastille = visite
    ? `<span class="absolute -end-1 -top-1 size-2.5 rounded-full border border-white" style="background:${visite === "confirmee" ? COULEURS.recente : COULEURS.ancienne}"></span>`
    : "";
  return L.divIcon({
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<span class="relative block size-[18px] rounded-full border-2 border-white" style="background:${couleur};${selectionne ? anneau : ombre}">${pastille}</span>`,
  });
}

export function iconeGroupe(nombre: number) {
  const taille = nombre < 10 ? 30 : nombre < 100 ? 36 : 42;
  return L.divIcon({
    className: "",
    iconSize: [taille, taille],
    iconAnchor: [taille / 2, taille / 2],
    html: `<span class="flex items-center justify-center rounded-full border-4 text-xs font-semibold text-white" style="width:${taille}px;height:${taille}px;background:${COULEURS.normal};border-color:rgba(70,95,255,.3);background-clip:padding-box">${nombre}</span>`,
  });
}

export function iconeEntrepot(selectionne: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<span class="flex size-[22px] items-center justify-center rounded-md border-2 border-white" style="background:${COULEURS.entrepot};${selectionne ? anneau : ombre}"><span class="size-2 rounded-xs bg-white"></span></span>`,
  });
}

/** Visite numérotée sur un trajet (vert : confirmée, rouge : non confirmée). */
export function iconeEtape(numero: number, confirmee: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<span class="flex size-6 items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white" style="background:${confirmee ? COULEURS.recente : COULEURS.ancienne};${ombre}">${numero}</span>`,
  });
}

function iconeBorne(couleur: string) {
  return L.divIcon({
    className: "",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<span class="block size-3.5 rounded-full border-[3px] border-white" style="background:${couleur};${ombre}"></span>`,
  });
}

export interface Groupe<T> {
  centre: L.LatLng;
  elements: T[];
}

/**
 * Regroupe les points proches à l'écran (carte dézoomée). Au-delà du
 * zoom 13, chaque point reste seul.
 */
export function regrouper<T extends { latitude: number; longitude: number }>(
  map: L.Map,
  elements: T[],
  taille = 44,
): Groupe<T>[] {
  const zoom = map.getZoom();
  if (zoom >= 13) {
    return elements.map((element) => ({
      centre: L.latLng(element.latitude, element.longitude),
      elements: [element],
    }));
  }

  const cellules = new Map<string, T[]>();
  for (const element of elements) {
    const point = map.project([element.latitude, element.longitude], zoom);
    const cle = `${Math.floor(point.x / taille)}:${Math.floor(point.y / taille)}`;
    cellules.set(cle, [...(cellules.get(cle) ?? []), element]);
  }

  return [...cellules.values()].map((groupe) => ({
    centre: L.latLng(
      groupe.reduce((somme, element) => somme + element.latitude, 0) / groupe.length,
      groupe.reduce((somme, element) => somme + element.longitude, 0) / groupe.length,
    ),
    elements: groupe,
  }));
}

export interface PointTrajet {
  latitude: number;
  longitude: number;
}

export interface EtapeTrajet extends PointTrajet {
  confirmee: boolean;
  titre: string;
}

/**
 * Trajet d'une journée : les positions reliées dans l'ordre, le départ, la
 * dernière position et les visites numérotées.
 */
export function coucheTrajet(
  positions: PointTrajet[],
  etapes: EtapeTrajet[],
  libelles: { depart: string; arrivee: string },
) {
  const couche = L.featureGroup();
  const points = positions.map((p) => L.latLng(p.latitude, p.longitude));

  if (points.length > 1) {
    L.polyline(points, {
      color: COULEURS.trajet,
      weight: 4,
      opacity: 0.75,
      dashArray: "8 6",
    }).addTo(couche);
  }
  if (points.length > 0) {
    L.marker(points[0], { icon: iconeBorne(COULEURS.recente) })
      .bindTooltip(texte(libelles.depart))
      .addTo(couche);
  }
  if (points.length > 1) {
    L.marker(points[points.length - 1], { icon: iconeBorne(COULEURS.entrepot) })
      .bindTooltip(texte(libelles.arrivee))
      .addTo(couche);
  }

  etapes.forEach((etape, index) => {
    L.marker([etape.latitude, etape.longitude], {
      icon: iconeEtape(index + 1, etape.confirmee),
      zIndexOffset: 500,
    })
      .bindTooltip(texte(etape.titre))
      .addTo(couche);
  });

  return couche;
}

/** Les visites placées sur un trajet : position du pointage, sinon celle du point de vente. */
export const etapesDesVisites = (
  visites: Pick<
    Visite,
    "latitude" | "longitude" | "revendeur_latitude" | "revendeur_longitude" | "passage_confirme" | "revendeur_nom"
  >[],
): EtapeTrajet[] =>
  visites.flatMap((visite) => {
    const latitude = visite.latitude ?? visite.revendeur_latitude;
    const longitude = visite.longitude ?? visite.revendeur_longitude;
    return latitude !== null && longitude !== null
      ? [{ latitude, longitude, confirmee: visite.passage_confirme, titre: visite.revendeur_nom }]
      : [];
  });

/** Arrêt de tournée numéroté : bleu prévu, vert fait, orange sauté. */
export function iconeArret(numero: number, statut: "prevu" | "fait" | "saute") {
  const couleur = statut === "fait" ? COULEURS.recente : statut === "saute" ? COULEURS.heures : COULEURS.normal;
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<span class="flex size-[26px] items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white" style="background:${couleur};${ombre}">${numero}</span>`,
  });
}

export interface ArretCarte extends PointTrajet {
  numero: number;
  statut: "prevu" | "fait" | "saute";
  titre: string;
}

/**
 * Une tournée : l'entrepôt de départ, puis les arrêts numérotés, reliés dans
 * l'ordre de passage.
 */
export function coucheTournee(arrets: ArretCarte[], depart: (PointTrajet & { titre: string }) | null) {
  const couche = L.featureGroup();
  const points = [
    ...(depart ? [L.latLng(depart.latitude, depart.longitude)] : []),
    ...arrets.map((a) => L.latLng(a.latitude, a.longitude)),
  ];
  if (points.length > 1) {
    L.polyline(points, { color: COULEURS.trajet, weight: 3, opacity: 0.6, dashArray: "6 6" }).addTo(couche);
  }
  if (depart) {
    L.marker([depart.latitude, depart.longitude], { icon: iconeEntrepot(false) })
      .bindTooltip(texte(depart.titre))
      .addTo(couche);
  }
  for (const arret of arrets) {
    L.marker([arret.latitude, arret.longitude], { icon: iconeArret(arret.numero, arret.statut), zIndexOffset: 500 })
      .bindTooltip(texte(arret.titre))
      .addTo(couche);
  }
  return couche;
}
