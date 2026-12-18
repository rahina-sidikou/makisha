import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { tourneeNouvellePath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { PlusIcon } from "@/icons";
import { chargerPageTournees } from "@/lib/tournees";
import { Link, useSearchParams } from "react-router";
import { Calendrier } from "./calendrier";
import { Livraisons } from "./livraisons";

export default function TourneesPage() {
  const t = useTranslations("tournees");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const [params, setParams] = useSearchParams();
  const vue = params.get("vue") === "livraisons" ? "livraisons" : "calendrier";
  const { data, failed, loading, reload } = useRemoteData(chargerPageTournees, null);

  return (
    <>
      <PageMeta title={t("title")} description={tPages("tournees")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <Tabs
          value={vue}
          onValueChange={(valeur) => setParams(valeur === "livraisons" ? { vue: "livraisons" } : {}, { replace: true })}
          className="gap-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <TabsList variant="line">
              <TabsTrigger value="calendrier">{t("onglets.calendrier")}</TabsTrigger>
              <TabsTrigger value="livraisons">
                {t("onglets.livraisons")}
                {data.aLivrer.length > 0 && (
                  <span className="ms-1.5 rounded-full bg-amber-50 px-1.5 text-xs font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                    {data.aLivrer.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
            <Button nativeButton={false} render={<Link to={tourneeNouvellePath} />}>
              <PlusIcon />
              {t("ajouter")}
            </Button>
          </div>
          <TabsContent value="calendrier" className="min-w-0">
            <Calendrier tournees={data.tournees} commerciaux={data.commerciaux} />
          </TabsContent>
          <TabsContent value="livraisons" className="min-w-0">
            <Livraisons livraisons={data.livraisons} aLivrer={data.aLivrer} onChanged={reload} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
