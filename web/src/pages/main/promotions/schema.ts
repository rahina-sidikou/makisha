import type { Translator } from "@/i18n";
import { TYPES_PROMOTION } from "@/lib/catalogue";
import { z } from "zod";

export const AUCUN = "aucun";
export const TOUS = "tous";
export const sansEspaces = (texte: string) => texte.replace(/[\s ]/g, "");
const ENTIER = /^\d{1,12}$/;

export const createPromotionSchema = (t: Translator) =>
  z
    .object({
      nom: z.string().trim(),
      description: z.string().trim(),
      type: z.enum(TYPES_PROMOTION),
      valeur: z.string(),
      achetes: z.string(),
      offerts: z.string(),
      cible: z.enum(["produit", "categorie"]),
      produitId: z.string(),
      categorieId: z.string(),
      quantiteMin: z.string(),
      niveau: z.string(),
      regionId: z.string(),
      dateDebut: z.string(),
      dateFin: z.string(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      const entier = (texte: string) => (ENTIER.test(sansEspaces(texte)) ? Number(sansEspaces(texte)) : null);

      if (v.nom.length < 2) issue("nom", t("nom"));
      if (v.type === "gratuite") {
        if ((entier(v.achetes) ?? 0) < 1) issue("achetes", t("entierPositif"));
        if ((entier(v.offerts) ?? 0) < 1) issue("offerts", t("entierPositif"));
      } else {
        const valeur = entier(v.valeur);
        if (valeur === null || valeur <= 0) issue("valeur", t("entierPositif"));
        else if (v.type === "remise_pourcentage" && valeur > 100) issue("valeur", t("pourcentage"));
        if ((entier(v.quantiteMin) ?? 0) < 1) issue("quantiteMin", t("entierPositif"));
      }
      if (v.cible === "produit" && v.produitId === AUCUN) issue("produitId", t("cible"));
      if (v.cible === "categorie" && v.categorieId === AUCUN) issue("categorieId", t("cible"));
      if (!v.dateDebut) issue("dateDebut", t("date"));
      if (!v.dateFin) issue("dateFin", t("date"));
      else if (v.dateFin < v.dateDebut) issue("dateFin", t("dateFin"));
    });

export type PromotionFormValues = z.infer<ReturnType<typeof createPromotionSchema>>;
