import { PASSWORD_MIN_LENGTH } from "@/config/app";
import type { Translator } from "@/i18n";
import { z } from "zod";

// `t` : traducteur de l'espace "auth.validation".

const emailField = (t: Translator) =>
  z.string().trim().min(1, t("emailRequired")).email(t("emailInvalid"));

export const createSignInSchema = (t: Translator) =>
  z.object({
    email: emailField(t),
    password: z.string().min(1, t("passwordRequired")),
  });

export const createResetPasswordSchema = (t: Translator) =>
  z.object({
    email: emailField(t),
  });

export const createUpdatePasswordSchema = (t: Translator) =>
  z
    .object({
      password: z
        .string()
        .min(1, t("passwordRequired"))
        .min(
          PASSWORD_MIN_LENGTH,
          t("passwordTooShort", { min: PASSWORD_MIN_LENGTH }),
        ),
      confirm: z.string().min(1, t("passwordRequired")),
    })
    .refine((data) => data.password === data.confirm, {
      path: ["confirm"],
      message: t("passwordMismatch"),
    });

export type SignInFormData = z.infer<ReturnType<typeof createSignInSchema>>;
export type ResetPasswordFormData = z.infer<
  ReturnType<typeof createResetPasswordSchema>
>;
export type UpdatePasswordFormData = z.infer<
  ReturnType<typeof createUpdatePasswordSchema>
>;
