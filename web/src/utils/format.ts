import { format, formatDistanceToNow, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

const entier = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export const formatNombre = (value: number) => entier.format(value);

/** Montant en francs CFA, sans décimales : 1 500 000 FCFA. */
export const formatMontant = (value: number) => `${entier.format(value)} FCFA`;

/** +22790123456 → 90 12 34 56 ; un numéro étranger reste tel quel. */
export const formatTelephone = (telephone: string) => {
  const local = /^\+227(\d{8})$/.exec(telephone)?.[1];
  return local ? local.replace(/(\d{2})(?=\d)/g, "$1 ") : telephone;
};

export const formatDate = (iso: string) =>
  format(parseISO(iso), "d MMM yyyy", { locale: fr });

export const formatDateHeure = (iso: string) =>
  format(parseISO(iso), "d MMM yyyy 'à' HH:mm", { locale: fr });

export const formatHeure = (iso: string) => format(parseISO(iso), "HH:mm");

/** « il y a 2 heures » */
export const formatDepuis = (iso: string) =>
  formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: fr });

/** 2026-12-01 → « décembre 2026 » */
export const formatMois = (iso: string) =>
  format(parseISO(iso), "MMMM yyyy", { locale: fr });

const decimale = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** 35 → « 35 m » ; 1550 → « 1,6 km ». */
export const formatDistance = (metres: number) =>
  metres < 1000 ? `${entier.format(metres)} m` : `${decimale.format(metres / 1000)} km`;

/** 12,4 → « 12,4 km ». */
export const formatKm = (km: number) => `${decimale.format(km)} km`;

/** 25 → « 25 min » ; 125 → « 2 h 05 ». */
export const formatDuree = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const reste = minutes % 60;
  return `${Math.floor(minutes / 60)} h ${String(reste).padStart(2, "0")}`;
};

/** 2026-12-18 → « vendredi 18 décembre » */
export const formatJour = (iso: string) =>
  format(parseISO(iso), "EEEE d MMMM", { locale: fr });

/**
 * « sac » → « sacs » au-delà de 1. Les abréviations (kg, l…) et les mots
 * déjà terminés par s, x ou z ne changent pas.
 */
export const uniteAccordee = (unite: string, quantite: number) =>
  quantite <= 1 || /[sxz]$/i.test(unite) || /^(kg|g|l|t|ml|cl)$/i.test(unite) || unite.includes(" ")
    ? unite
    : `${unite}s`;

const quantite = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });

/** Quantité de stock avec son unité accordée : « 60 sacs », « 1 bidon », « −2 sacs ». */
export const formatQuantite = (value: number, unite: string) =>
  `${quantite.format(value)} ${uniteAccordee(unite, Math.abs(value))}`;
