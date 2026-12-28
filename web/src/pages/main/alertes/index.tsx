import { GraviteBadge, StatutAlerteBadge } from "@/components/shared/alertes/badges";
import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Alert as Bandeau, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, OctagonAlertIcon } from "@/icons";
import { chargerAlertes, lienAlerte, marquerAlertes, sujetAlerte, trierAlertes, TYPES_ALERTE, type Alerte } from "@/lib/alertes";
import { cn } from "@/utils";
import { formatDateHeure, formatDepuis, formatNombre } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useEffect, useState } from "react";
import { Link } from "react-router";

const TOUS = "tous";
const RAFRAICHISSEMENT_MS = 60_000;

/** Les chiffres du haut servent aussi de filtres rapides. */
type Vue = "aTraiter" | "critiques" | "nouvelles" | "resolues";
const VUES: readonly Vue[] = ["aTraiter", "critiques", "nouvelles", "resolues"];

const estDansLaVue = (a: Alerte, vue: Vue) =>
  (vue === "aTraiter" && a.statut !== "resolue") ||
  (vue === "critiques" && a.statut !== "resolue" && a.gravite === "critique") ||
  (vue === "nouvelles" && a.statut === "ouverte") ||
  (vue === "resolues" && a.statut === "resolue");

export default function AlertesPage() {
  const t = useTranslations("alertes");
  const tTypes = useTranslations("alertes.types");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerAlertes, null);
  const [vue, setVue] = useState<Vue>("aTraiter");
  const [search, setSearch] = useState("");
  const [type, setType] = useState(TOUS);
  const [page, setPage] = useState(1);
  const [erreur, setErreur] = useState<string | null>(null);

  // La page se relit toute seule, comme la cloche.
  useEffect(() => {
    const minuterie = window.setInterval(reload, RAFRAICHISSEMENT_MS);
    return () => window.clearInterval(minuterie);
  }, [reload]);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const lot = (numero: string) => t("lot", { numero });

  const retenues = (data ?? []).filter(
    (a) => (type === TOUS || a.type === type) && matchesSearch(search, [a.titre, a.message, sujetAlerte(a, lot)]),
  );
  const liste = retenues.filter((a) => estDansLaVue(a, vue));
  if (vue !== "resolues") liste.sort(trierAlertes);
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const nouvellesVisibles = visibles.filter((a) => a.statut === "ouverte").map((a) => a.id);

  const marquer = async (ids: string[], statut: "vue" | "resolue") => {
    setErreur(null);
    const echec = await marquerAlertes(ids, statut);
    if (echec) setErreur(t("echec"));
    reload();
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("alertes")} />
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
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" role="group" aria-label={t("vues.label")}>
            {VUES.map((cle) => {
              const nombre = retenues.filter((a) => estDansLaVue(a, cle)).length;
              return (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={vue === cle}
                  onClick={() => changer(setVue)(cle)}
                  className={cn(
                    "rounded-2xl border bg-white px-4 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                    vue === cle
                      ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                      : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
                  )}
                >
                  <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`vues.${cle}`)}</span>
                  <span
                    className={cn(
                      "mt-1 block text-xl font-semibold tabular-nums",
                      cle === "critiques" && nombre > 0 ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-white/90",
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
                  value={type}
                  onChange={changer(setType)}
                  aria-label={t("type")}
                  className="w-full sm:w-60"
                  options={[{ value: TOUS, label: t("tousTypes") }, ...TYPES_ALERTE.map((x) => ({ value: x, label: tTypes(x) }))]}
                />
              </div>
              {nouvellesVisibles.length > 0 && (
                <Button type="button" variant="outline" onClick={() => void marquer(nouvellesVisibles, "vue")}>
                  <CheckCircleIcon />
                  {t("toutVu")}
                </Button>
              )}
            </div>
            <p className="border-b border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">{t("aide")}</p>

            {erreur && (
              <Bandeau variant="destructive" className="m-5 w-auto">
                <OctagonAlertIcon />
                <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
              </Bandeau>
            )}

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {vue === "resolues" ? t("aucuneResolue") : t("aucune")}
              </p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table>
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.gravite")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.alerte")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.depuis")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.statut")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          <span className="sr-only">{t("colonnes.actions")}</span>
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {visibles.map((a) => {
                        const lien = lienAlerte(a);
                        const sujet = sujetAlerte(a, lot);
                        return (
                          <TableRow key={a.id} className={a.statut === "ouverte" ? "bg-brand-50/40 dark:bg-brand-500/[0.04]" : undefined}>
                            <TableCell className={tableClasses.cell}>
                              <GraviteBadge gravite={a.gravite} />
                            </TableCell>
                            <TableCell className={cn(tableClasses.cell, "min-w-64")}>
                              <p className="text-xs text-gray-500 dark:text-gray-400">{tTypes(a.type)}</p>
                              {lien ? (
                                <Link
                                  to={lien}
                                  onClick={() => a.statut === "ouverte" && void marquerAlertes([a.id], "vue")}
                                  className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                                >
                                  {a.titre}
                                </Link>
                              ) : (
                                <p className="font-medium text-gray-800 dark:text-white/90">{a.titre}</p>
                              )}
                              {a.message && <p className="text-sm text-gray-600 dark:text-gray-400">{a.message}</p>}
                              {sujet && <p className={cn("text-xs", tableClasses.muted)}>{sujet}</p>}
                            </TableCell>
                            <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                              <p>{formatDepuis(a.created_at)}</p>
                              <p className={cn("text-xs", tableClasses.muted)}>{formatDateHeure(a.created_at)}</p>
                            </TableCell>
                            <TableCell className={tableClasses.cell}>
                              <StatutAlerteBadge statut={a.statut} />
                              {a.statut === "resolue" && a.resolue_le && (
                                <p className={cn("mt-1 text-xs whitespace-nowrap", tableClasses.muted)}>
                                  {a.resolue_par_nom
                                    ? t("resoluePar", { nom: a.resolue_par_nom, date: formatDateHeure(a.resolue_le) })
                                    : t("resolueAuto", { date: formatDateHeure(a.resolue_le) })}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap")}>
                              {a.statut !== "resolue" && (
                                <div className="inline-flex gap-2">
                                  {a.statut === "ouverte" && (
                                    <Button type="button" size="sm" variant="ghost" onClick={() => void marquer([a.id], "vue")}>
                                      {t("actions.vue")}
                                    </Button>
                                  )}
                                  <Button type="button" size="sm" variant="outline" onClick={() => void marquer([a.id], "resolue")}>
                                    {t("actions.resolue")}
                                  </Button>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
