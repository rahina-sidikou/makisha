import type { Translator } from "@/i18n";
import { LANGUES, type Langue, type Zone } from "@/lib/comptes";
import {
  NIVEAUX,
  STATUTS,
  TYPES_PDV,
  type CommercialChoix,
  type NiveauRevendeur,
  type RevendeurValues,
  type StatutRevendeur,
  type TypePdv,
} from "@/lib/revendeurs";

/**
 * Import d'une liste de revendeurs depuis un fichier CSV (Excel :
 * « Enregistrer sous… », format CSV). Chaque ligne est vérifiée avant
 * l'envoi : on montre les erreurs au lieu de refuser tout le fichier.
 */

/** Colonnes du modèle, dans l'ordre. */
export const COLONNES = [
  "nom",
  "gerant",
  "telephone",
  "telephone_2",
  "type",
  "region",
  "zone",
  "adresse",
  "latitude",
  "longitude",
  "commercial",
  "niveau",
  "statut",
  "plafond_credit",
  "delai_paiement_jours",
  "langue",
  "notes",
] as const;

export const EXEMPLE = [
  "Boutique Exemple",
  "Moussa Ali",
  "96 12 34 56",
  "",
  "boutique",
  "Niamey",
  "Niamey I",
  "Quartier Plateau, près de la mosquée",
  "13.5120",
  "2.1125",
  "C01",
  "nouveau",
  "actif",
  "0",
  "0",
  "fr",
  "",
];

export type LigneValide = RevendeurValues & { latitude: number | null; longitude: number | null };

export interface LigneImport {
  /** Numéro de la ligne dans le fichier (l'en-tête est la ligne 1). */
  numero: number;
  nom: string;
  valeurs: LigneValide | null;
  erreurs: string[];
  /** Nom du revendeur (ou ligne) qui a déjà ce numéro. */
  doublon: string | null;
}

// « Étal de marché » → « etal_de_marche » : on compare sans accents ni majuscules.
const cle = (texte: string) =>
  texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s'’-]+/g, "_");

/** Lit un CSV (séparateur « ; » ou « , », guillemets, retour à la ligne dans une cellule). */
export function lireCsv(texte: string): string[][] {
  const contenu = texte.replace(/^﻿/, "");
  const premiereLigne = contenu.split(/\r?\n/, 1)[0] ?? "";
  const separateur =
    (premiereLigne.match(/;/g)?.length ?? 0) >= (premiereLigne.match(/,/g)?.length ?? 0) ? ";" : ",";

  const lignes: string[][] = [];
  let ligne: string[] = [];
  let cellule = "";
  let entreGuillemets = false;

  for (let i = 0; i < contenu.length; i += 1) {
    const c = contenu[i];
    if (entreGuillemets) {
      if (c === '"' && contenu[i + 1] === '"') {
        cellule += '"';
        i += 1;
      } else if (c === '"') {
        entreGuillemets = false;
      } else {
        cellule += c;
      }
    } else if (c === '"') {
      entreGuillemets = true;
    } else if (c === separateur) {
      ligne.push(cellule);
      cellule = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && contenu[i + 1] === "\n") i += 1;
      ligne.push(cellule);
      lignes.push(ligne);
      ligne = [];
      cellule = "";
    } else {
      cellule += c;
    }
  }
  if (cellule !== "" || ligne.length > 0) {
    ligne.push(cellule);
    lignes.push(ligne);
  }
  // Lignes entièrement vides (fin de fichier Excel) : ignorées.
  return lignes.filter((cells) => cells.some((cellValue) => cellValue.trim() !== ""));
}

/** 96 12 34 56 → +22796123456 ; null si le numéro n'est pas valable. */
export function normaliserTelephone(texte: string): string | null {
  let v = texte.replace(/[\s.()-]/g, "");
  if (v === "") return null;
  if (v.startsWith("00")) v = `+${v.slice(2)}`;
  if (/^\d{8}$/.test(v)) v = `+227${v}`;
  else if (/^227\d{8}$/.test(v)) v = `+${v}`;
  return /^\+\d{8,15}$/.test(v) ? v : null;
}

const nombre = (texte: string) => {
  const v = texte.replace(/[\s ]/g, "").replace(",", ".");
  return v === "" ? null : Number(v);
};

interface Contexte {
  zones: Zone[];
  commerciaux: CommercialChoix[];
  /** Numéro (+227…) → nom du revendeur déjà enregistré. */
  telephonesConnus: Map<string, string>;
  /** Textes d'erreur (revendeurs.import.erreurs). */
  t: Translator;
  /** Libellés des types de point de vente (revendeurs.form.types). */
  tTypes: Translator;
  tLangues: Translator;
}

export function analyserImport(lignes: string[][], contexte: Contexte): LigneImport[] {
  const { zones, commerciaux, telephonesConnus, t, tTypes, tLangues } = contexte;
  if (lignes.length === 0) return [];

  // Les colonnes sont reconnues par leur titre ; à défaut, l'ordre du modèle.
  const entete = lignes[0].map(cle);
  const avecEntete = entete.includes("nom") && entete.includes("telephone");
  const position = (colonne: (typeof COLONNES)[number]) =>
    avecEntete ? entete.indexOf(colonne) : COLONNES.indexOf(colonne);
  const donnees = avecEntete ? lignes.slice(1) : lignes;
  const premierNumero = avecEntete ? 2 : 1;

  const types = new Map<string, TypePdv>();
  for (const type of TYPES_PDV) {
    types.set(cle(type), type);
    types.set(cle(tTypes(type)), type);
  }
  const langues = new Map<string, Langue>();
  for (const langue of LANGUES) {
    langues.set(cle(langue), langue);
    langues.set(cle(tLangues(langue)), langue);
  }
  const vusDansLeFichier = new Map<string, number>();

  return donnees.map((cellules, index) => {
    const numero = premierNumero + index;
    const lire = (colonne: (typeof COLONNES)[number]) => {
      const i = position(colonne);
      return i >= 0 ? (cellules[i] ?? "").trim() : "";
    };
    const erreurs: string[] = [];

    const nom = lire("nom");
    if (nom.length < 2) erreurs.push(t("nom"));

    const telephone = normaliserTelephone(lire("telephone"));
    if (!telephone) erreurs.push(t("telephone", { valeur: lire("telephone") || "—" }));
    const telephone2Brut = lire("telephone_2");
    const telephone2 = telephone2Brut ? normaliserTelephone(telephone2Brut) : null;
    if (telephone2Brut && !telephone2) erreurs.push(t("telephone", { valeur: telephone2Brut }));

    const typeBrut = lire("type");
    const typePdv = typeBrut ? types.get(cle(typeBrut)) : "boutique";
    if (!typePdv) erreurs.push(t("type", { valeur: typeBrut }));

    // Zone : la plus précise trouvée dans la région indiquée.
    const regionBrute = lire("region");
    const zoneBrute = lire("zone");
    const region = regionBrute
      ? zones.find((z) => z.niveau === "region" && cle(z.nom) === cle(regionBrute))
      : undefined;
    if (regionBrute && !region) erreurs.push(t("region", { valeur: regionBrute }));
    let zoneId: string | null = region?.id ?? null;
    if (zoneBrute) {
      const candidates = zones.filter(
        (z) => cle(z.nom) === cle(zoneBrute) && (!region || z.regionId === region.id),
      );
      const zone = candidates.find((z) => z.niveau !== "region") ?? candidates[0];
      if (zone) zoneId = zone.id;
      else erreurs.push(t("zone", { valeur: zoneBrute }));
    }

    const commercialBrut = lire("commercial");
    const commercial = commercialBrut
      ? commerciaux.find(
          (c) =>
            (c.code_agent && cle(c.code_agent) === cle(commercialBrut)) ||
            cle(c.nom_complet) === cle(commercialBrut),
        )
      : undefined;
    if (commercialBrut && !commercial) erreurs.push(t("commercial", { valeur: commercialBrut }));

    const niveauBrut = cle(lire("niveau"));
    const niveau = (niveauBrut || "nouveau") as NiveauRevendeur;
    if (!NIVEAUX.includes(niveau)) erreurs.push(t("niveau", { valeur: lire("niveau") }));

    const statutBrut = cle(lire("statut"));
    const statut = (statutBrut || "actif") as StatutRevendeur;
    if (!STATUTS.includes(statut)) erreurs.push(t("statut", { valeur: lire("statut") }));

    const plafond = nombre(lire("plafond_credit")) ?? 0;
    if (!Number.isFinite(plafond) || plafond < 0) erreurs.push(t("plafond", { valeur: lire("plafond_credit") }));
    const delai = nombre(lire("delai_paiement_jours")) ?? 0;
    if (!Number.isInteger(delai) || delai < 0 || delai > 365) {
      erreurs.push(t("delai", { valeur: lire("delai_paiement_jours") }));
    }

    const langueBrute = lire("langue");
    const langue = langueBrute ? langues.get(cle(langueBrute)) : "fr";
    if (!langue) erreurs.push(t("langue", { valeur: langueBrute }));

    const latitude = nombre(lire("latitude"));
    const longitude = nombre(lire("longitude"));
    const gpsValide =
      (latitude === null && longitude === null) ||
      (latitude !== null &&
        longitude !== null &&
        Math.abs(latitude) <= 90 &&
        Math.abs(longitude) <= 180);
    if (!gpsValide) erreurs.push(t("gps"));

    // Doublon : numéro déjà enregistré, ou déjà vu plus haut dans le fichier.
    let doublon: string | null = null;
    if (telephone) {
      const ligneVue = vusDansLeFichier.get(telephone);
      doublon =
        telephonesConnus.get(telephone) ??
        (ligneVue !== undefined ? t("ligne", { numero: ligneVue }) : null);
      if (ligneVue === undefined) vusDansLeFichier.set(telephone, numero);
    }

    return {
      numero,
      nom: nom || "—",
      erreurs,
      doublon,
      valeurs:
        erreurs.length > 0 || !telephone || !typePdv || !langue
          ? null
          : {
              nom,
              nomGerant: lire("gerant"),
              telephone,
              telephone2: telephone2 ?? "",
              typePdv,
              zoneId,
              adresse: lire("adresse"),
              langue,
              commercialId: commercial?.id ?? null,
              niveau,
              statut,
              plafondCredit: plafond,
              delaiPaiementJours: delai,
              notes: lire("notes"),
              latitude: gpsValide ? latitude : null,
              longitude: gpsValide ? longitude : null,
            },
    };
  });
}
