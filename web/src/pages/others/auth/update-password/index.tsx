import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { PASSWORD_MIN_LENGTH } from "@/config/app";
import { paths } from "@/config/paths";
import { useAuth } from "@/contexts";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { Link } from "react-router";
import AuthShell from "../auth-shell";
import UpdatePasswordForm from "./form";

/**
 * On arrive ici connecté : soit depuis « Mon profil », soit par le lien reçu
 * par e-mail (qui ouvre une session). Sans session, le lien n'est plus valable.
 */
export default function UpdatePassword() {
  const t = useTranslations("auth.updatePassword");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("auth.errors");
  const { status, user, refusal } = useAuth();
  const provisional = Boolean(user?.motDePasseProvisoire);

  return (
    <AuthShell
      title={t("title")}
      description={
        status === "signedOut"
          ? undefined
          : t(provisional ? "provisionalDescription" : "description", {
              min: PASSWORD_MIN_LENGTH,
            })
      }
    >
      {status === "loading" && (
        <Spinner
          aria-label={tCommon("loading")}
          className="size-8 text-brand-500"
        />
      )}

      {status === "signedIn" && <UpdatePasswordForm provisional={provisional} />}

      {status === "signedOut" && (
        <div className="space-y-5">
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">
              {refusal ? tErrors(refusal) : t("invalidLink")}
            </AlertDescription>
          </Alert>
          <Button
            className="w-full"
            size="lg"
            nativeButton={false}
            render={<Link to={paths.motDePasseOublie} />}
          >
            {t("requestNew")}
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
