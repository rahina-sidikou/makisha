import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, OctagonAlertIcon } from "@/icons";
import { supabase } from "@/lib/supabase";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  createResetPasswordSchema,
  type ResetPasswordFormData,
} from "../schemas";

type RequestError = "tooManyAttempts" | "unavailable";

export default function ResetPasswordForm() {
  const t = useTranslations("auth.resetPassword");
  const tSignIn = useTranslations("auth.signIn");
  const tValidation = useTranslations("auth.validation");
  const tErrors = useTranslations("auth.errors");
  const [sent, setSent] = useState(false);
  const [requestError, setRequestError] = useState<RequestError | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(createResetPasswordSchema(tValidation)),
    defaultValues: { email: "" },
    mode: "onTouched",
  });

  const handleFormSubmit = async ({ email }: ResetPasswordFormData) => {
    setRequestError(null);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${paths.nouveauMotDePasse}`,
    });

    if (error?.status === 429) return setRequestError("tooManyAttempts");
    if (error && (!error.status || error.status >= 500)) {
      return setRequestError("unavailable");
    }

    // Même message que le compte existe ou non : on ne révèle pas qui a un compte.
    setSent(true);
  };

  if (sent) {
    return (
      <Alert variant="success">
        <CheckCircleIcon />
        <AlertDescription className="text-gray-700 dark:text-gray-300">
          {t("sent")}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      className="space-y-5"
      noValidate
    >
      {requestError && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {tErrors(requestError)}
          </AlertDescription>
        </Alert>
      )}

      <Field data-invalid={Boolean(errors.email)}>
        <FieldLabel className="mb-1.5 block">{tSignIn("email")}</FieldLabel>
        <Input
          {...register("email")}
          type="email"
          autoComplete="username"
          placeholder={tSignIn("emailPlaceholder")}
          aria-invalid={errors.email ? "true" : undefined}
        />
        <FieldError errors={[errors.email]} />
      </Field>

      <Button className="w-full" size="lg" type="submit" disabled={isSubmitting}>
        {isSubmitting ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
