import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useTranslations } from "@/i18n";
import { Link } from "react-router";

export default function ProfilePage() {
  const t = useTranslations("profile");
  const tRoles = useTranslations("roles");
  const user = useCurrentUser();

  const details = [
    { label: t("name"), value: user.nomComplet },
    { label: t("role"), value: tRoles(user.role) },
    { label: t("email"), value: user.email },
    { label: t("phone"), value: user.telephone },
  ];

  return (
    <>
      <PageMeta title={t("title")} />
      <PageBreadcrumb pageTitle={t("title")} />

      <div className="flex flex-col gap-6">
        <Card>
          <CardTitle>{t("information")}</CardTitle>
          <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {details.map((detail) => (
              <div key={detail.label}>
                <dt className="mb-1 text-xs text-gray-500 dark:text-gray-400">
                  {detail.label}
                </dt>
                <dd className="text-sm font-medium text-gray-800 dark:text-white/90">
                  {detail.value || t("notProvided")}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <div>
            <CardTitle>{t("security")}</CardTitle>
            <CardDescription>{t("securityHint")}</CardDescription>
          </div>
          <div>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link to={paths.nouveauMotDePasse} />}
            >
              {t("changePassword")}
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
