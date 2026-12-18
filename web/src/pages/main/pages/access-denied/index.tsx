import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { LockIcon } from "@/icons";
import { Link } from "react-router";

export default function AccessDenied() {
  const t = useTranslations("accessDenied");
  const tNotFound = useTranslations("notFound");

  return (
    <>
      <PageMeta title={t("title")} />
      <Card className="items-center py-12 text-center sm:py-16">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400">
          <LockIcon className="size-8" />
        </span>
        <h2 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">
          {t("title")}
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("message")}
        </p>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={paths.vueEnsemble} />}
        >
          {tNotFound("backHome")}
        </Button>
      </Card>
    </>
  );
}
