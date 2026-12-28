import { useTranslations } from "@/i18n";
import type { Colonne } from "@/lib/rapports";
import type { MotifSansResultat } from "@/lib/terrain";
import { formatDate, formatMois, formatMontant, formatNombre } from "@/utils/format";

const pourcent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const NUMERIQUES = new Set(["montant", "nombre", "pourcentage", "evolution"]);

// Une valeur venue de la base, en texte (les objets n'arrivent que pour les motifs).
const chaine = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v));

export const estNumerique = (c: Colonne) => NUMERIQUES.has(c.format);

/** Titres et valeurs mis en forme, partagés par l'écran, l'impression et l'export Excel. */
export function useMiseEnForme() {
  const t = useTranslations("rapports");
  const tMotifs = useTranslations("terrain.motifs");

  const titre = (c: Colonne) => {
    const params = Object.fromEntries(
      Object.entries(c.titreParams ?? {}).map(([cle, v]) => [cle, cle === "mois" ? formatMois(chaine(v)) : v]),
    );
    return t(`colonnes.${c.titre ?? c.cle}` as never, params as never) as string;
  };

  const texte = (c: Colonne, valeur: unknown): string => {
    if (valeur === null || valeur === undefined || valeur === "") {
      return c.vide ? (t(`valeursVides.${c.vide}`) as string) : "—";
    }
    switch (c.format) {
      case "montant":
        return formatMontant(Math.round(Number(valeur)));
      case "nombre":
        return formatNombre(Number(valeur));
      case "pourcentage":
        return `${pourcent.format(Number(valeur))} %`;
      case "evolution": {
        const v = Number(valeur);
        return `${v > 0 ? "+" : ""}${pourcent.format(v)} %`;
      }
      case "jour":
        return formatDate(chaine(valeur));
      case "semaine":
        return t("semaineDu", { date: formatDate(chaine(valeur)) }) as string;
      case "mois":
        return formatMois(`${chaine(valeur)}-01`);
      case "moisNumero":
        return formatMois(`2000-${chaine(valeur).padStart(2, "0")}-01`).replace(/\s*2000$/, "");
      case "motifs":
        return Object.entries(valeur as Record<string, number>)
          .sort((a, b) => b[1] - a[1])
          .map(([motif, nombre]) => `${tMotifs(motif as MotifSansResultat)} ×${nombre}`)
          .join(", ");
      default:
        return chaine(valeur);
    }
  };

  return { titre, texte };
}
