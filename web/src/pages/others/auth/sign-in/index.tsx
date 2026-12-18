import { useTranslations } from "@/i18n";
import AuthShell from "../auth-shell";
import SignInForm from "./form";

export default function SignIn() {
  const t = useTranslations("auth.signIn");

  return (
    <AuthShell title={t("title")} description={t("description")}>
      <SignInForm />
      <p className="mt-5 text-center text-sm text-gray-500 sm:text-start dark:text-gray-400">
        {t("notice")}
      </p>
    </AuthShell>
  );
}
