import type { Translator } from "@/i18n";
import type { ProduitValues } from "@/lib/catalogue";
import { cle } from "@/utils/import-csv";
import { CODE_PRODUIT } from "./schema";

/** Colonnes du modèle d'import des produits, dans l'ordre. */
export const COLONNES = [
  "code",
  "nom",
  "nom_haoussa",
  "nom_zarma",
  "categorie",
  "unite",
  "conditionnement",
  "prix_base",
  "seuil_stock_bas",
  "suivi_par_lot",
  "actif",
] as const;

export const EXEMPLE = ["NPK-25", "NPK 15-15-15 sac 25 kg", "", "", "Engrais", "sac", "25 kg", "9500", "20", "non", "oui"];

export type LigneValide = Omit<ProduitValues, "categorieId"> & { categorie: string | null };

export interface LigneImport {
  numero: number;
  nom: string;
  valeurs: LigneValide | null;
  erreurs: string[];
}

const nombre = (texte: string) => {
  const v = texte.replace(/[\s ]/g, "").replace(",", ".");
  return v === "" ? null : Number(v);
};

const OUI = new Set(["oui", "o", "yes", "1", "vrai", "x"]);
const NON = new Set(["non", "n", "no", "0", "faux"]);

/** Vérifie chaque ligne ; les codes déjà utilisés (base ou fichier) sont refusés. */
export function analyserImport(lignes: string[][], codesConnus: Set<string>, t: Translator): LigneImport[] {
  if (lignes.length === 0) return [];
  const entete = lignes[0].map(cle);
  const avecEntete = entete.includes("code") && entete.includes("nom");
  const position = (colonne: (typeof COLONNES)[number]) =>
    avecEntete ? entete.indexOf(colonne) : COLONNES.indexOf(colonne);
  const donnees = avecEntete ? lignes.slice(1) : lignes;
  const premierNumero = avecEntete ? 2 : 1;
  const vus = new Map<string, number>();

  return donnees.map((cellules, index) => {
    const numero = premierNumero + index;
    const lire = (colonne: (typeof COLONNES)[number]) => {
      const i = position(colonne);
      return i >= 0 ? (cellules[i] ?? "").trim() : "";
    };
    const erreurs: string[] = [];

    const code = lire("code").toUpperCase();
    if (!CODE_PRODUIT.test(code)) erreurs.push(t("code", { valeur: code || "—" }));
    else if (codesConnus.has(code)) erreurs.push(t("codeConnu", { code }));
    else if (vus.has(code)) erreurs.push(t("codeDouble", { code, ligne: vus.get(code) ?? 0 }));
    if (!vus.has(code)) vus.set(code, numero);

    const nom = lire("nom");
    if (nom.length < 2) erreurs.push(t("nom"));

    const prix = nombre(lire("prix_base"));
    if (prix === null || !Number.isInteger(prix) || prix < 0) erreurs.push(t("prix", { valeur: lire("prix_base") || "—" }));
    const seuil = nombre(lire("seuil_stock_bas")) ?? 0;
    if (!Number.isFinite(seuil) || seuil < 0) erreurs.push(t("seuil", { valeur: lire("seuil_stock_bas") }));

    const booleen = (colonne: "suivi_par_lot" | "actif", defaut: boolean) => {
      const valeur = cle(lire(colonne));
      if (valeur === "") return defaut;
      if (OUI.has(valeur)) return true;
      if (NON.has(valeur)) return false;
      erreurs.push(t("ouiNon", { colonne, valeur: lire(colonne) }));
      return defaut;
    };
    const suiviParLot = booleen("suivi_par_lot", true);
    const actif = booleen("actif", true);

    const traductions = {
      ...(lire("nom_haoussa") ? { ha: lire("nom_haoussa") } : {}),
      ...(lire("nom_zarma") ? { dje: lire("nom_zarma") } : {}),
    };

    return {
      numero,
      nom: nom || code || "—",
      erreurs,
      valeurs:
        erreurs.length > 0 || prix === null
          ? null
          : {
              code,
              nom,
              traductions,
              categorie: lire("categorie") || null,
              unite: lire("unite") || "unité",
              conditionnement: lire("conditionnement"),
              prixBase: prix,
              seuilStockBas: seuil,
              suiviParLot,
              actif,
            },
    };
  });
}
