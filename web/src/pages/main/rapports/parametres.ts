import { AXES, RAPPORTS, type Axe, type CleRapport, type ParametresRapport } from "@/lib/rapports";

/** Périodes toutes prêtes ; « choix » ouvre deux dates. */
export const PERIODES = ["12mois", "annee", "mois", "moisDernier", "7jours", "choix"] as const;
export type Periode = (typeof PERIODES)[number];

const decaler = (jour: string, jours: number) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
};

function bornes(periode: Periode, aujourdhui: string, du: string | null, au: string | null) {
  const debutMois = `${aujourdhui.slice(0, 8)}01`;
  switch (periode) {
    case "7jours":
      return { debut: decaler(aujourdhui, -6), fin: aujourdhui };
    case "mois":
      return { debut: debutMois, fin: aujourdhui };
    case "moisDernier": {
      const fin = decaler(debutMois, -1);
      return { debut: `${fin.slice(0, 8)}01`, fin };
    }
    case "annee":
      return { debut: `${aujourdhui.slice(0, 4)}-01-01`, fin: aujourdhui };
    case "choix":
      return { debut: du ?? decaler(aujourdhui, -29), fin: au ?? aujourdhui };
    default: {
      // Le mois en cours et les onze mois d'avant.
      const annee = Number(aujourdhui.slice(0, 4));
      const mois = Number(aujourdhui.slice(5, 7)) - 11;
      const debut = mois > 0 ? `${annee}-${String(mois).padStart(2, "0")}-01` : `${annee - 1}-${String(mois + 12).padStart(2, "0")}-01`;
      return { debut, fin: aujourdhui };
    }
  }
}

/** Les paramètres du rapport, lus dans l'adresse (?r=ventes&periode=annee…). */
export function lireParametres(params: URLSearchParams, aujourdhui: string): ParametresRapport & { periode: Periode } {
  const rapport = (RAPPORTS as readonly string[]).includes(params.get("r") ?? "") ? (params.get("r") as CleRapport) : "ventes";
  const periode = (PERIODES as readonly string[]).includes(params.get("periode") ?? "") ? (params.get("periode") as Periode) : "12mois";
  const axe = (AXES as readonly string[]).includes(params.get("axe") ?? "") ? (params.get("axe") as Axe) : "mois";
  const annee = Number(params.get("annee")) || Number(aujourdhui.slice(0, 4));
  return {
    rapport,
    periode,
    ...bornes(periode, aujourdhui, params.get("du"), params.get("au")),
    axe,
    niveau: params.get("niveau") === "departement" ? "departement" : "region",
    annee,
    region: params.get("region") ?? "",
    commercial: params.get("commercial") ?? "",
    produit: params.get("produit") ?? "",
  };
}

/** La clé qui identifie le rapport demandé (une chaîne, pour useRemoteData). */
export const cleRapport = (p: ParametresRapport) =>
  JSON.stringify({
    rapport: p.rapport,
    debut: p.debut,
    fin: p.fin,
    axe: p.axe,
    niveau: p.niveau,
    annee: p.annee,
    region: p.region,
    commercial: p.commercial,
    produit: p.produit,
  });
