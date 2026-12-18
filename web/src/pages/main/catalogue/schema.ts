import type { Translator } from "@/i18n";
import { z } from "zod";

/** Valeur des listes pour « aucun » : une liste ne peut pas porter de valeur vide. */
export const AUCUN = "aucun";
export const TOUS = "tous";

export const sansEspaces = (texte: string) => texte.replace(/[\s ]/g, "");
export const CODE_PRODUIT = /^[A-Z0-9][A-Z0-9._-]{1,19}$/;
const MONTANT = /^\d{1,12}$/;
const QUANTITE = /^\d{1,9}([.,]\d{1,3})?$/;

/** « 12,5 » ou « 12.5 » → 12.5 */
export const lireNombre = (texte: string) => Number(sansEspaces(texte).replace(",", "."));

/** Unités proposées ; on peut en écrire une autre. */
export const UNITES = ["sac", "carton", "bidon", "sachet", "kg", "litre", "unité"] as const;

export const createProduitSchema = (t: Translator) =>
  z
    .object({
      code: z.string().trim().toUpperCase(),
      nom: z.string().trim(),
      nomHa: z.string().trim(),
      nomDje: z.string().trim(),
      categorieId: z.string(),
      unite: z.string().trim(),
      conditionnement: z.string().trim(),
      prixBase: z.string(),
      seuilStockBas: z.string(),
      suiviParLot: z.boolean(),
      actif: z.boolean(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      if (!CODE_PRODUIT.test(v.code)) issue("code", t("code"));
      if (v.nom.length < 2) issue("nom", t("nom"));
      if (v.unite.length === 0) issue("unite", t("unite"));
      if (!MONTANT.test(sansEspaces(v.prixBase))) issue("prixBase", t("montant"));
      if (!QUANTITE.test(sansEspaces(v.seuilStockBas))) issue("seuilStockBas", t("quantite"));
    });
export type ProduitFormValues = z.infer<ReturnType<typeof createProduitSchema>>;

export const createPalierSchema = (t: Translator) =>
  z
    .object({
      niveau: z.string(),
      quantiteMin: z.string(),
      prixUnitaire: z.string(),
      dateDebut: z.string(),
      dateFin: z.string(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      if (!QUANTITE.test(sansEspaces(v.quantiteMin)) || lireNombre(v.quantiteMin) <= 0) {
        issue("quantiteMin", t("quantitePositive"));
      }
      if (!MONTANT.test(sansEspaces(v.prixUnitaire))) issue("prixUnitaire", t("montant"));
      if (!v.dateDebut) issue("dateDebut", t("date"));
      if (v.dateFin && v.dateFin < v.dateDebut) issue("dateFin", t("dateFin"));
    });
export type PalierFormValues = z.infer<ReturnType<typeof createPalierSchema>>;

export const createCoutSchema = (t: Translator) =>
  z
    .object({ cout: z.string(), dateDebut: z.string() })
    .superRefine((v, ctx) => {
      if (!MONTANT.test(sansEspaces(v.cout))) ctx.addIssue({ code: "custom", path: ["cout"], message: t("montant") });
      if (!v.dateDebut) ctx.addIssue({ code: "custom", path: ["dateDebut"], message: t("date") });
    });
export type CoutFormValues = z.infer<ReturnType<typeof createCoutSchema>>;
