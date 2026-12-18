import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useTranslations } from "@/i18n";
import type { ComingSoonEntry } from "./data";

export default function ComingSoonPage({ page }: { page: ComingSoonEntry }) {
  const t = useTranslations("comingSoon");
  const tItems = useTranslations("sidebar.items");
  const tPages = useTranslations("pages");

  const title = tItems(page.key);
  const description = tPages(page.key);
  const Icon = page.icon;

  return (
    <>
      <PageMeta title={title} description={description} />
      <PageBreadcrumb pageTitle={title} />

      <Card className="items-center py-12 text-center sm:py-16">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
          <Icon className="size-8" />
        </span>
        <Badge variant="light" color="warning">
          {t("badge")}
        </Badge>
        <p className="max-w-xl text-base text-gray-700 dark:text-gray-300">
          {description}
        </p>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("message", { module: page.module })}
        </p>
      </Card>
    </>
  );
}
