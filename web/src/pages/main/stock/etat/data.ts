import type { AlerteStock, Emplacement, LigneStock, ProduitStock, StockRevendeur } from "@/lib/stock";

export const TOUS = "tous";

/** Les chiffres cliquables du haut de la page. */
export const VUES = ["tous", "rupture", "bas"] as const;
export type Vue = (typeof VUES)[number];

export type EtatProduit = "rupture" | "bas" | "ok";

/** Une ligne du tableau : un produit et où il se trouve. */
export interface LigneEtat {
  produit: ProduitStock;
  /** Dans l'entrepôt choisi, ou dans tous les entrepôts. */
  entrepots: number;
  commerciaux: number;
  /** Estimation chez les revendeurs (dernier relevé + livraisons − retours). */
  revendeurs: number;
  valeur: number | null;
  etat: EtatProduit;
  /** Entrepôts concernés par la rupture ou le stock bas. */
  ouAlerte: string[];
}

interface DonneesEtat {
  lignes: LigneStock[];
  revendeurs: StockRevendeur[];
  produits: ProduitStock[];
  emplacements: Emplacement[];
  alertes: AlerteStock[];
}

const somme = (valeurs: number[]) => valeurs.reduce((total, v) => total + v, 0);

/**
 * L'état de chaque produit vient des alertes tenues par la base (stock bas,
 * rupture, par entrepôt) : la page dit exactement la même chose que la cloche.
 */
export function construireLignes(data: DonneesEtat, ou: string): LigneEtat[] {
  const noms = new Map(data.emplacements.map((e) => [e.id, e.nom]));

  return data.produits.flatMap((produit) => {
    const lignes = data.lignes.filter((l) => l.produit_id === produit.id);
    const enEntrepot = lignes.filter(
      (l) => l.type_emplacement === "entrepot" && (ou === TOUS || l.emplacement_id === ou),
    );
    const chezCommerciaux = lignes.filter((l) => l.type_emplacement === "agent");
    const chezRevendeurs = data.revendeurs.filter((r) => r.produit_id === produit.id);
    const alertes = data.alertes.filter((a) => a.produit_id === produit.id && (ou === TOUS || a.emplacement_id === ou));

    const visible =
      ou === TOUS
        ? produit.actif || lignes.length > 0 || chezRevendeurs.length > 0
        : enEntrepot.length > 0 || alertes.length > 0;
    if (!visible) return [];

    const etat: EtatProduit = alertes.some((a) => a.type === "rupture")
      ? "rupture"
      : alertes.some((a) => a.type === "stock_bas")
        ? "bas"
        : "ok";
    // Un stock négatif (livré sans chargement connu) n'a pas de valeur.
    const comptees = (ou === TOUS ? [...enEntrepot, ...chezCommerciaux] : enEntrepot).filter((l) => l.quantite > 0);
    const valeurs = comptees.map((l) => l.valeur).filter((v): v is number => v !== null);

    return [
      {
        produit,
        entrepots: somme(enEntrepot.map((l) => l.quantite)),
        commerciaux: somme(chezCommerciaux.map((l) => l.quantite)),
        revendeurs: somme(chezRevendeurs.map((r) => r.quantite_estimee)),
        valeur: valeurs.length > 0 ? somme(valeurs) : null,
        etat,
        ouAlerte: alertes
          .filter((a) => (etat === "rupture" ? a.type === "rupture" : a.type === "stock_bas"))
          .map((a) => noms.get(a.emplacement_id) ?? ""),
      },
    ];
  });
}

export const estDansLaVue = (ligne: LigneEtat, vue: Vue) => vue === "tous" || ligne.etat === vue;
