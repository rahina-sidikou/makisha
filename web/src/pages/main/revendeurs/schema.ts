import type { Translator } from "@/i18n";
import { NIVEAUX, STATUTS, TYPES_PDV } from "@/lib/revendeurs";
import { z } from "zod";

/** Valeur des listes pour « aucun » : une liste ne peut pas porter de valeur vide. */
export const AUCUN = "aucun";

// 8 chiffres, avec ou sans l'indicatif du Niger.
export const TELEPHONE = /^(?:\+227|00227|227)?\d{8}$/;
export const sansEspaces = (texte: string) => texte.replace(/[\s.-]/g, "");

const MONTANT = /^\d{1,12}$/;

export const createRevendeurSchema = (t: Translator) =>
  z
    .object({
      nom: z.string().trim(),
      nomGerant: z.string().trim(),
      telephone: z.string().trim(),
      telephone2: z.string().trim(),
      typePdv: z.enum(TYPES_PDV),
      regionId: z.string(),
      zoneId: z.string(),
      adresse: z.string().trim(),
      langue: z.enum(["fr", "ha", "dje"]),
      commercialId: z.string(),
      niveau: z.enum(NIVEAUX),
      statut: z.enum(STATUTS),
      plafondCredit: z.string(),
      delaiPaiementJours: z.string(),
      notes: z.string().trim(),
    })
    .superRefine((values, ctx) => {
      const issue = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });

      if (values.nom.length < 2) issue("nom", t("nomRequis"));

      const telephone = sansEspaces(values.telephone);
      if (telephone.length === 0) issue("telephone", t("telephoneRequis"));
      else if (!TELEPHONE.test(telephone)) issue("telephone", t("telephoneInvalide"));

      const telephone2 = sansEspaces(values.telephone2);
      if (telephone2.length > 0 && !TELEPHONE.test(telephone2)) {
        issue("telephone2", t("telephoneInvalide"));
      }

      if (!MONTANT.test(sansEspaces(values.plafondCredit))) {
        issue("plafondCredit", t("montantInvalide"));
      }
      const delai = sansEspaces(values.delaiPaiementJours);
      if (!/^\d{1,3}$/.test(delai) || Number(delai) > 365) {
        issue("delaiPaiementJours", t("delaiInvalide"));
      }
    });

export type RevendeurFormValues = z.infer<ReturnType<typeof createRevendeurSchema>>;
