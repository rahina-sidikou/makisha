import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { ListeRelances } from "@/components/shared/paiements/liste-relances";
import { SearchInput } from "@/components/shared/search-input";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { MailIcon } from "@/icons";
import { CANAUX, chargerPageRelances, type Relance } from "@/lib/paiements";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatNombre } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { ModelesDialog } from "./modeles-dialog";

const TOUS = "tous";

type Vue = "aEnvoyer" | "programmees" | "envoyees" | "echouees" | "toutes";
const VUES: readonly Vue[] = ["aEnvoyer", "programmees", "envoyees", "echouees", "toutes"];

const estDansLaVue = (r: Relance, vue: Vue, aujourdhui: string) =>
  vue === "toutes" ||
  (vue === "aEnvoyer" && r.statut === "planifiee" && r.planifiee_le.slice(0, 10) <= aujourdhui) ||
  (vue === "programmees" && r.statut === "planifiee" && r.planifiee_le.slice(0, 10) > aujourdhui) ||
  (vue === "envoyees" && r.statut === "envoyee") ||
  (vue === "echouees" && r.statut === "echouee");

export default function RelancesPage() {
  const t = useTranslations("relances");
  const tCanaux = useTranslations("relances.canaux");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const { data, failed, loading, reload } = useRemoteData(chargerPageRelances, null);
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [vue, setVue] = useState<Vue>("aEnvoyer");
  const [search, setSearch] = useState("");
  const [canal, setCanal] = useState(TOUS);
  const [page, setPage] = useState(1);
  const [modeles, setModeles] = useState(false);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const retenues = (data?.relances ?? []).filter(
    (r) =>
      matchesSearch(search, [r.revendeur_nom, r.revendeur_code, r.commande_numero], r.destinataire) &&
      (canal === TOUS || r.canal === canal),
  );
  const liste = retenues.filter((r) => estDansLaVue(r, vue, aujourdhui));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <>
      <PageMeta title={t("title")} description={tPages("relances")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label={t("vues.label")}>
            {VUES.map((cle) => {
              const nombre = retenues.filter((r) => estDansLaVue(r, cle, aujourdhui)).length;
              return (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={vue === cle}
                  onClick={() => changer(setVue)(cle)}
                  className={cn(
                    "rounded-2xl border bg-white px-5 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                    vue === cle
                      ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                      : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
                  )}
                >
                  <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`vues.${cle}`)}</span>
                  <span
                    className={cn(
                      "mt-1 block text-xl font-semibold tabular-nums",
                      (cle === "aEnvoyer" || cle === "echouees") && nombre > 0
                        ? cle === "aEnvoyer"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-600 dark:text-red-400"
                        : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {formatNombre(nombre)}
                  </span>
                </button>
              );
            })}
          </div>

          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                <OptionSelect
                  value={canal}
                  onChange={changer(setCanal)}
                  aria-label={t("canal")}
                  className="w-full sm:w-44"
                  options={[{ value: TOUS, label: t("tousCanaux") }, ...CANAUX.map((c) => ({ value: c, label: tCanaux(c) }))]}
                />
              </div>
              <Button type="button" variant="outline" onClick={() => setModeles(true)}>
                <MailIcon />
                {t("modelesBouton")}
              </Button>
            </div>
            <p className="border-b border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
              {t("aide", { avant: data.reglages.joursAvant, intervalle: data.reglages.intervalle })}
            </p>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {data.relances.length === 0 ? t("aucune") : t(vue === "aEnvoyer" ? "rienAEnvoyer" : "aucuneFiltre")}
              </p>
            ) : (
              <>
                <ListeRelances relances={visibles} onChanged={reload} />
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      )}

      {data && (
        <ModelesDialog
          open={modeles}
          onOpenChange={setModeles}
          reglages={data.reglages}
          modifiable={user.role === "administrateur"}
          onDone={reload}
        />
      )}
    </>
  );
}
