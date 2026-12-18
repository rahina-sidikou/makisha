import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { PASSWORD_MIN_LENGTH } from "@/config/app";
import { paths } from "@/config/paths";
import { useAuth } from "@/contexts";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, OctagonAlertIcon } from "@/icons";
import { supabase } from "@/lib/supabase";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import PasswordInput from "../password-input";
import {
  createUpdatePasswordSchema,
  type UpdatePasswordFormData,
} from "../schemas";

interface UpdatePasswordFormProps {
  /** Mot de passe remis par le siège : le changement est obligatoire. */
  provisional: boolean;
}

export default function UpdatePasswordForm({
  provisional,
}: UpdatePasswordFormProps) {
  const t = useTranslations("auth.updatePassword");
  const tValidation = useTranslations("auth.validation");
  const tUser = useTranslations("userDropdown");
  const { signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UpdatePasswordFormData>({
    resolver: zodResolver(createUpdatePasswordSchema(tValidation)),
    defaultValues: { password: "", confirm: "" },
    mode: "onTouched",
  });

  const handleFormSubmit = async ({ password }: UpdatePasswordFormData) => {
    setSaveError(null);

    const { error } = await supabase.auth.updateUser({ password });

    if (!error) {
      // La fiche n'est plus « provisoire » : le tableau de bord s'ouvre.
      await refreshProfile();
      return setSaved(true);
    }
    if (error.code === "same_password") return setSaveError(t("samePassword"));
    if (error.code === "weak_password") {
      return setSaveError(
        tValidation("passwordTooShort", { min: PASSWORD_MIN_LENGTH }),
      );
    }
    setSaveError(t("failed"));
  };

  const handleSignOut = async () => {
    await signOut();
    void navigate(paths.connexion, { replace: true });
  };

  if (saved) {
    return (
      <div className="space-y-5">
        <Alert variant="success">
          <CheckCircleIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {t("success")}
          </AlertDescription>
        </Alert>
        <Button
          className="w-full"
          size="lg"
          nativeButton={false}
          render={<Link to={paths.vueEnsemble} />}
        >
          {t("continue")}
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      className="space-y-5"
      noValidate
    >
      {saveError && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {saveError}
          </AlertDescription>
        </Alert>
      )}

      <Field data-invalid={Boolean(errors.password)}>
        <FieldLabel className="mb-1.5 block">{t("password")}</FieldLabel>
        <PasswordInput
          {...register("password")}
          autoComplete="new-password"
          aria-invalid={errors.password ? "true" : undefined}
        />
        <FieldError errors={[errors.password]} />
      </Field>

      <Field data-invalid={Boolean(errors.confirm)}>
        <FieldLabel className="mb-1.5 block">{t("confirm")}</FieldLabel>
        <PasswordInput
          {...register("confirm")}
          autoComplete="new-password"
          aria-invalid={errors.confirm ? "true" : undefined}
        />
        <FieldError errors={[errors.confirm]} />
      </Field>

      <Button className="w-full" size="lg" type="submit" disabled={isSubmitting}>
        {isSubmitting ? t("submitting") : t("submit")}
      </Button>

      {provisional ? (
        <Button
          className="w-full"
          variant="ghost"
          type="button"
          onClick={() => void handleSignOut()}
        >
          {tUser("signOut")}
        </Button>
      ) : (
        <Button
          className="w-full"
          variant="ghost"
          nativeButton={false}
          render={<Link to={paths.vueEnsemble} />}
        >
          {t("backToDashboard")}
        </Button>
      )}
    </form>
  );
}
