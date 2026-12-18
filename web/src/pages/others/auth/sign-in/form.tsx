import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { paths } from "@/config/paths";
import { useAuth, type SignInError } from "@/contexts";
import { useTranslations } from "@/i18n";
import { InfoCircleIcon, OctagonAlertIcon } from "@/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import PasswordInput from "../password-input";
import { createSignInSchema, type SignInFormData } from "../schemas";

export default function SignInForm() {
  const t = useTranslations("auth.signIn");
  const tValidation = useTranslations("auth.validation");
  const tErrors = useTranslations("auth.errors");
  const { status, refusal, signIn } = useAuth();
  const [signInError, setSignInError] = useState<SignInError | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<SignInFormData>({
    resolver: zodResolver(createSignInSchema(tValidation)),
    defaultValues: { email: "", password: "" },
    mode: "onTouched",
  });

  const handleFormSubmit = async ({ email, password }: SignInFormData) => {
    setSignInError(null);
    setSignInError(await signIn(email, password));
  };

  // Après un mot de passe accepté, le compte est encore vérifié (rôle, actif).
  const checking = status === "loading";
  const pending = isSubmitting || (checking && isSubmitSuccessful);
  const message = pending ? null : (signInError ?? refusal);

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      className="space-y-5"
      noValidate
    >
      {message && (
        <Alert variant={message === "idle" ? "info" : "destructive"}>
          {message === "idle" ? <InfoCircleIcon /> : <OctagonAlertIcon />}
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {tErrors(message)}
          </AlertDescription>
        </Alert>
      )}

      <Field data-invalid={Boolean(errors.email)}>
        <FieldLabel className="mb-1.5 block">{t("email")}</FieldLabel>
        <Input
          {...register("email")}
          type="email"
          autoComplete="username"
          placeholder={t("emailPlaceholder")}
          aria-invalid={errors.email ? "true" : undefined}
        />
        <FieldError errors={[errors.email]} />
      </Field>

      <Field data-invalid={Boolean(errors.password)}>
        <FieldLabel className="mb-1.5 block">{t("password")}</FieldLabel>
        <PasswordInput
          {...register("password")}
          autoComplete="current-password"
          placeholder={t("passwordPlaceholder")}
          aria-invalid={errors.password ? "true" : undefined}
        />
        <FieldError errors={[errors.password]} />
      </Field>

      <div className="flex justify-end">
        <Link
          to={paths.motDePasseOublie}
          className="text-sm text-brand-500 hover:text-brand-600 dark:text-brand-400"
        >
          {t("forgotPassword")}
        </Link>
      </div>

      <Button
        className="w-full"
        size="lg"
        type="submit"
        disabled={isSubmitting || checking}
      >
        {pending ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
