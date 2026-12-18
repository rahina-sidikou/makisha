import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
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
import { DownloadIcon } from "@/icons";
import { chargerEtatStocks } from "@/lib/stock";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatMontant, formatNombre, formatQuantite } from "@/utils/format";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { construireLignes, estDansLaVue, TOUS, VUES, type EtatProduit, type Vue } from "./data";
import { ProduitPanneau } from "./produit-panneau";

const couleursEtat = { rupture: "error", bas: "warning", ok: "success" } as const;

export default function EtatStocksPage() {
  const t = useTranslations("stock.etat");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const [params] = useSearchParams();
  const { data, failed, loading, reload } = useRemoteData(chargerEtatStocks, null);

  const [ou, setOu] = useState(params.get("ou") ?? TOUS);
  const [vue, setVue] = useState<Vue>("tous");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [choisi, setChoisi] = useState<string | null>(null);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const entrepots = data?.emplacements.filter((e) => e.type === "entrepot") ?? [];
  // Un seul entrepôt (le cas de l'entreprise aujourd'hui) : pas de choix à faire.
  const plusieurs = entrepots.filter((e) => e.actif).length > 1;
  // Les commerciaux ne portent pas de stock : la colonne n'apparaît que s'il en reste un.
  const avecCommerciaux = data?.lignes.some((l) => l.type_emplacement === "agent") ?? false;
  const entrepot = entrepots.find((e) => e.id === ou) ?? null;
  const portee = entrepot ? entrepot.id : TOUS;
  const recherche = search.trim().toLowerCase();
  const toutes = data ? construireLignes(data, portee) : [];
  const trouvees = toutes.filter(
    (l) => !recherche || l.produit.nom.toLowerCase().includes(recherche) || l.produit.code.toLowerCase().includes(recherche),
  );
  const liste = trouvees.filter((l) => estDansLaVue(l, vue));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const valeurs = toutes.map((l) => l.valeur).filter((v): v is number => v !== null);
  const produitChoisi = data?.produits.find((p) => p.id === choisi) ?? null;

  const texteEtat = (etat: EtatProduit) => t(`etats.${etat}`);

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [t("csv.code"), t("csv.produit"), t("csv.unite"), entrepot ? entrepot.nom : plusieurs ? t("colonnes.entrepots") : t("colonnes.entrepot"),
        t("colonnes.commerciaux"), t("colonnes.revendeurs"), t("csv.seuil"), t("colonnes.etat"), t("csv.valeur")],
      liste.map((l) => [
        l.produit.code,
        l.produit.nom,
        l.produit.unite,
        l.entrepots,
        l.commerciaux,
        l.revendeurs,
        l.produit.seuil_stock_bas,
        texteEtat(l.etat),
        l.valeur,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("stockEtat")} />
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {VUES.map((cle) => {
              const nombre = trouvees.filter((l) => estDansLaVue(l, cle)).length;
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
                      cle === "rupture" && nombre > 0
                        ? "text-red-600 dark:text-red-400"
                        : cle === "bas" && nombre > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {formatNombre(nombre)}
                  </span>
                </button>
              );
            })}
            <div className="rounded-2xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-white/[0.03]">
              <span className="block text-sm text-gray-500 dark:text-gray-400">
                {entrepot ? t("valeurEntrepot") : t("valeur")}
              </span>
              <span className="mt-1 block text-xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
                {valeurs.length > 0 ? formatMontant(valeurs.reduce((a, b) => a + b, 0)) : "—"}
              </span>
            </div>
          </div>

          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                {plusieurs && (
                  <OptionSelect
                    value={portee}
                    onChange={changer(setOu)}
                    aria-label={t("ou")}
                    className="w-full sm:w-64"
                    options={[
                      { value: TOUS, label: t("tousEntrepots") },
                      ...entrepots.map((e) => ({ value: e.id, label: e.nom })),
                    ]}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={exporter} disabled={liste.length === 0}>
                  <DownloadIcon />
                  {t("exporter")}
                </Button>
              </div>
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucun")}</p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table>
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.produit")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>
                          {entrepot ? entrepot.nom : plusieurs ? t("colonnes.entrepots") : t("colonnes.entrepot")}
                        </TableCell>
                        {avecCommerciaux && (
                          <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.commerciaux")}</TableCell>
                        )}
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.revendeurs")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.etat")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.valeur")}</TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {visibles.map((l) => (
                        <TableRow key={l.produit.id}>
                          <TableCell className={tableClasses.cell}>
                            <button
                              type="button"
                              onClick={() => setChoisi(l.produit.id)}
                              className="text-start font-medium text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                            >
                              {l.produit.nom}
                            </button>
                            <p className={cn("text-xs", tableClasses.muted)}>
                              {l.produit.code}
                              {l.produit.seuil_stock_bas > 0 &&
                                ` · ${t("seuil", { quantite: formatQuantite(l.produit.seuil_stock_bas, l.produit.unite) })}`}
                            </p>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end font-medium whitespace-nowrap tabular-nums")}>
                            {formatQuantite(l.entrepots, l.produit.unite)}
                          </TableCell>
                          {avecCommerciaux && (
                            <TableCell
                              className={cn(
                                tableClasses.cell,
                                "text-end whitespace-nowrap tabular-nums",
                                l.commerciaux < 0 && "font-semibold text-red-600 dark:text-red-400",
                              )}
                            >
                              {l.commerciaux === 0 ? "—" : formatQuantite(l.commerciaux, l.produit.unite)}
                            </TableCell>
                          )}
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            {l.revendeurs === 0 ? "—" : formatQuantite(l.revendeurs, l.produit.unite)}
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            <Badge size="sm" color={couleursEtat[l.etat]}>
                              {texteEtat(l.etat)}
                            </Badge>
                            {plusieurs && !entrepot && l.ouAlerte.length > 0 && (
                              <p className={cn("mt-1 text-xs", tableClasses.muted)}>{l.ouAlerte.join(", ")}</p>
                            )}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            {l.valeur !== null ? formatMontant(l.valeur) : "—"}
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

          <ProduitPanneau
            produit={produitChoisi}
            onClose={() => setChoisi(null)}
            lignes={data.lignes}
            revendeurs={data.revendeurs}
          />
        </div>
      )}
    </>
  );
}
