/** Mise en forme : montants en francs CFA sans décimales, dates et heures en français. */
const entier = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export const formatMontant = (v: number) => `${entier.format(Math.round(v))} FCFA`;
export const formatDate = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));
export const formatHeure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const formatDistance = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
export const formatTelephone = (t: string) => {
  const d = t.replace(/\D/g, "").slice(-8);
  return d.length === 8 ? d.replace(/(\d{2})(?=\d)/g, "$1 ") : t;
};
