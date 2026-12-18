import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerLots, sortirLot, type EtatLot, type LotStock } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDate, formatNombre, formatQuantite } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";

const VUES = ["enStock", "proche", "perime", "epuise"] as const;
type Vue = (typeof VUES)[number];

const estDansLaVue = (lot: LotStock, vue: Vue) => (vue === "enStock" ? lot.etat !== "epuise" : lot.etat === vue);

const couleurs: Record<EtatLot, "success" | "warning" | "error" | "light"> = {
  bon: "success",
  proche: "warning",
  perime: "error",
  epuise: "light",
};

export default function LotsPage() {
  const t = useTranslations("stock.lots");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerLots, null);

  const [vue, setVue] = useState<Vue>("enStock");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [aSortir, setASortir] = useState<LotStock | null>(null);

  const trouves = (data ?? []).filter((l) => matchesSearch(search, [l.numero_lot, l.produit_nom, l.produit_code, l.fournisseur]));
  const liste = trouves.filter((l) => estDansLaVue(l, vue));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const delai = (lot: LotStock) => {
    if (lot.jours_restants === null) return t("sansDate");
    if (lot.jours_restants < 0) return t("perimeDepuis", { jours: -lot.jours_restants });
    return t("dans", { jours: lot.jours_restants });
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("stockLots")} />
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label={t("vues.label")}>
            {VUES.map((cle) => {
              const nombre = trouves.filter((l) => estDansLaVue(l, cle)).length;
              return (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={vue === cle}
                  onClick={() => {
                    setVue(cle);
                    setPage(1);
                  }}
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
                      cle === "perime" && nombre > 0
                        ? "text-red-600 dark:text-red-400"
                        : cle === "proche" && nombre > 0
                          ? "text-amber-600 dark:text-amber-400"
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
            <div className="border-b border-gray-200 p-5 dark:border-gray-800">
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder={t("recherche")}
                className="sm:w-72"
              />
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucun")}</p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table>
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        {(["lot", "produit", "peremption"] as const).map((cle) => (
                          <TableCell key={cle} isHeader className={tableClasses.headCell}>
                            {t(`colonnes.${cle}`)}
                          </TableCell>
                        ))}
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.reste")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.ou")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          <span className="sr-only">{t("colonnes.action")}</span>
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {visibles.map((lot) => (
                        <TableRow key={lot.id}>
                          <TableCell className={tableClasses.cell}>
                            <p className="font-medium whitespace-nowrap text-gray-800 dark:text-white/90">{lot.numero_lot}</p>
                            <p className={cn("text-xs", tableClasses.muted)}>{lot.fournisseur ?? "—"}</p>
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            <p>{lot.produit_nom}</p>
                            <p className={cn("text-xs", tableClasses.muted)}>{lot.produit_code}</p>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                            <p>{lot.date_peremption ? formatDate(lot.date_peremption) : "—"}</p>
                            <Badge size="sm" color={couleurs[lot.etat]}>
                              {lot.etat === "epuise" ? t("etats.epuise") : delai(lot)}
                            </Badge>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end font-medium whitespace-nowrap tabular-nums")}>
                            {formatQuantite(lot.quantite, lot.unite)}
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            {lot.emplacements.length === 0 ? (
                              <span className={tableClasses.muted}>—</span>
                            ) : (
                              <ul className="grid gap-0.5">
                                {lot.emplacements.map((e) => (
                                  <li key={e.id} className="whitespace-nowrap">
                                    {e.nom} <span className={tableClasses.muted}>· {formatQuantite(e.quantite, lot.unite)}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end")}>
                            {lot.etat === "perime" && (
                              <Button type="button" size="sm" variant="destructive" onClick={() => setASortir(lot)}>
                                {t("sortir")}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
            <p className="border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
              {t("legende")}
            </p>
          </Card>

          <ConfirmDialog
            open={aSortir !== null}
            onOpenChange={(open) => !open && setASortir(null)}
            title={t("confirmer.title", { numero: aSortir?.numero_lot ?? "" })}
            description={t("confirmer.description", {
              quantite: aSortir ? formatQuantite(aSortir.quantite, aSortir.unite) : "",
              produit: aSortir?.produit_nom ?? "",
            })}
            confirmLabel={t("confirmer.bouton")}
            destructive
            onConfirm={async () => {
              if (!aSortir) return null;
              const echec = await sortirLot(aSortir.id);
              if (echec) return echec.message;
              reload();
              return null;
            }}
          />
        </div>
      )}
    </>
  );
}
