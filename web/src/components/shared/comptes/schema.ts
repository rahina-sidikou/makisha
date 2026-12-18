import { PASSWORD_MIN_LENGTH } from "@/config/app";
import type { Translator } from "@/i18n";
import { z } from "zod";

/** Valeur des listes pour « aucun » : une liste ne peut pas porter de valeur vide. */
export const AUCUN = "aucun";

export const PASSWORD_MAX_LENGTH = 72;

// 8 chiffres, avec ou sans l'indicatif du Niger.
const TELEPHONE = /^(?:\+227|00227|227)?\d{8}$/;
const CODE_AGENT = /^[A-Z0-9]{2,8}$/;

export const sansEspaces = (telephone: string) =>
  telephone.replace(/[\s.-]/g, "");

export const motDePasseError = (motDePasse: string, t: Translator) => {
  if (motDePasse.length < PASSWORD_MIN_LENGTH) {
    return t("passwordTooShort", { min: PASSWORD_MIN_LENGTH });
  }
  if (motDePasse.length > PASSWORD_MAX_LENGTH) {
    return t("passwordTooLong", { max: PASSWORD_MAX_LENGTH });
  }
  return null;
};

/**
 * Formulaire d'un compte. Un commercial se connecte avec son téléphone,
 * le siège avec son e-mail : le champ obligatoire dépend du rôle.
 */
export const createCompteSchema = (t: Translator, creation: boolean) =>
  z
    .object({
      role: z.enum(["administrateur", "superviseur", "commercial"]),
      nomComplet: z.string().trim(),
      email: z.string().trim(),
      telephone: z.string().trim(),
      langue: z.enum(["fr", "ha", "dje"]),
      codeAgent: z.string().trim().toUpperCase(),
      regionId: z.string(),
      zoneId: z.string(),
      superviseurId: z.string(),
      motDePasse: z.string(),
    })
    .superRefine((values, ctx) => {
      const issue = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });

      const commercial = values.role === "commercial";
      const telephone = sansEspaces(values.telephone);

      if (values.nomComplet.length === 0) {
        issue("nomComplet", t("nameRequired"));
      } else if (values.nomComplet.length < 2) {
        issue("nomComplet", t("nameTooShort"));
      }

      if (commercial && telephone.length === 0) {
        issue("telephone", t("phoneRequired"));
      } else if (telephone.length > 0 && !TELEPHONE.test(telephone)) {
        issue("telephone", t("phoneInvalid"));
      }

      if (commercial) {
        if (values.codeAgent.length > 0 && !CODE_AGENT.test(values.codeAgent)) {
          issue("codeAgent", t("codeInvalid"));
        }
      } else if (values.email.length === 0) {
        issue("email", t("emailRequired"));
      } else if (!z.string().email().safeParse(values.email).success) {
        issue("email", t("emailInvalid"));
      }

      if (creation) {
        const error = motDePasseError(values.motDePasse, t);
        if (error) issue("motDePasse", error);
      }
    });

export type CompteFormValues = z.infer<ReturnType<typeof createCompteSchema>>;
