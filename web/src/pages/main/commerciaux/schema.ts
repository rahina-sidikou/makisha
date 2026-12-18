import type { Translator } from "@/i18n";
import { z } from "zod";

// Au-delà, la base refuserait l'enregistrement.
const MAX_MONTANT = 999_999_999_999;
const MAX_NOMBRE = 100_000;

const sansEspaces = (value: string) => value.replace(/\s/g, "");

/** « 1 500 000 » → 1500000 ; un champ laissé vide vaut 0. */
export const versNombre = (value: string) => Number(sansEspaces(value));

const entier = (t: Translator, max: number) =>
  z.string().superRefine((value, context) => {
    const digits = sansEspaces(value);

    if (!/^\d*$/.test(digits)) {
      context.addIssue({ code: "custom", message: t("invalid") });
    } else if (Number(digits) > max) {
      context.addIssue({ code: "custom", message: t("tooLarge") });
    }
  });

export const createObjectifsSchema = (t: Translator) =>
  z.object({
    chiffreAffaires: entier(t, MAX_MONTANT),
    visites: entier(t, MAX_NOMBRE),
    nouveauxRevendeurs: entier(t, MAX_NOMBRE),
  });

export type ObjectifsFormValues = z.infer<
  ReturnType<typeof createObjectifsSchema>
>;
