import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon } from "@/icons";
import { Link } from "react-router";
import AuthShell from "../auth-shell";
import ResetPasswordForm from "./form";

export default function ResetPassword() {
  const t = useTranslations("auth.resetPassword");

  return (
    <AuthShell title={t("title")} description={t("description")}>
      <ResetPasswordForm />
      <Link
        to={paths.connexion}
        className="mt-5 inline-flex items-center gap-1 self-start text-sm text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
      >
        <ChevronLeftIcon className="rtl:rotate-180" />
        {t("backToSignIn")}
      </Link>
    </AuthShell>
  );
}
