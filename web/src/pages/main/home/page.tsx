import { PageMeta } from "@/components/shared/page-meta";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { useCurrentUser } from "@/contexts";
import { useTranslations } from "@/i18n";
import { InfoCircleIcon } from "@/icons";

export default function HomePage() {
  const t = useTranslations("home");
  const tRoles = useTranslations("roles");
  const user = useCurrentUser();

  return (
    <>
      <PageMeta title={t("title")} />

      <Card>
        <div>
          <h2 className="mb-2 text-title-sm font-semibold text-gray-800 dark:text-white/90">
            {t("welcome", { name: user.nomComplet })}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("intro", { role: tRoles(user.role).toLowerCase() })}
          </p>
        </div>

        <Alert variant="info">
          <InfoCircleIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {t("soon", { module: 10 })}
          </AlertDescription>
        </Alert>
      </Card>
    </>
  );
}
