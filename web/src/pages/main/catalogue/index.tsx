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
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { PlusIcon, TagIcon, UploadIcon } from "@/icons";
import { chargerPageCatalogue } from "@/lib/catalogue";
import { cn } from "@/utils";
import { formatMontant, formatNombre } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import { garderProduit, type ProduitAction, type StatutFiltre } from "./data";
import { ProduitDialogs } from "./produit-dialogs";
import { ProduitMenu } from "./produit-menu";
import { TOUS } from "./schema";

export default function CataloguePage() {
  const t = useTranslations("catalogue");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";

  const { data, failed, loading, reload } = useRemoteData(chargerPageCatalogue, null);
  const [search, setSearch] = useState("");
  const [categorie, setCategorie] = useState(TOUS);
  const [statut, setStatut] = useState<StatutFiltre>("actifs");
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<ProduitAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const openDialog = (next: ProduitAction) => {
    setAction(next);
    setDialogOpen(true);
  };
  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const produits = data?.produits ?? [];
  const liste = produits.filter((p) => garderProduit(p, search, categorie, statut));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const statuts: StatutFiltre[] = isAdmin ? ["actifs", "desactives", "tous", "corbeille"] : ["actifs", "desactives", "tous"];

  return (
    <>
      <PageMeta title={t("title")} description={tPages("catalogue")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <>
          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                <OptionSelect
                  value={categorie}
                  onChange={changer(setCategorie)}
                  aria-label={t("filtres.categorie")}
                  className="w-full sm:w-52"
                  options={[
                    { value: TOUS, label: t("filtres.toutesCategories") },
                    ...data.categories.map((c) => ({ value: c.id, label: c.nom })),
                  ]}
                />
                <OptionSelect
                  value={statut}
                  onChange={(value) => changer(setStatut)(value as StatutFiltre)}
                  aria-label={t("filtres.statut")}
                  className="w-full sm:w-48"
                  options={statuts.map((value) => ({ value, label: t(`filtres.${value}`) }))}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={() => openDialog({ type: "categories" })}>
                  <TagIcon />
                  {t("categoriesBouton")}
                </Button>
                <Button type="button" variant="outline" onClick={() => openDialog({ type: "import" })}>
                  <UploadIcon />
                  {t("importer")}
                </Button>
                <Button type="button" onClick={() => openDialog({ type: "create" })}>
                  <PlusIcon />
                  {t("ajouter")}
                </Button>
              </div>
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {produits.length === 0 ? t("aucun") : t("aucunFiltre")}
              </p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table className="">
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.produit")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.unite")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.prix")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.marge")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.promotion")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.statut")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          <span className="sr-only">{tCommon("actions")}</span>
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {visibles.map((produit) => (
                        <TableRow key={produit.id}>
                          <TableCell className={tableClasses.cell}>
                            <div className="flex items-center gap-3">
                              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-xs font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
                                {produit.code.slice(0, 3)}
                              </span>
                              <div className="min-w-0">
                                <Link
                                  to={`${paths.catalogue}/${produit.id}`}
                                  className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                                >
                                  {produit.nom}
                                </Link>
                                <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>
                                  {[produit.code, produit.categorie_nom].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                            {[produit.unite, produit.conditionnement].filter(Boolean).join(" · ")}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            <p className="font-medium text-gray-800 dark:text-white/90">{formatMontant(produit.prix_base)}</p>
                            {produit.nb_paliers > 0 && (
                              <p className={cn("text-xs", tableClasses.muted)}>
                                {t("paliers", { count: produit.nb_paliers })}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            {produit.marge_pct === null ? (
                              <span className={tableClasses.muted}>{t("sansCout")}</span>
                            ) : (
                              <>
                                <p>{`${formatNombre(produit.marge_pct)} %`}</p>
                                <p className={cn("text-xs", tableClasses.muted)}>{formatMontant(produit.marge ?? 0)}</p>
                              </>
                            )}
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            {produit.promotions_en_cours ? (
                              <Badge size="sm" color="warning">{produit.promotions_en_cours}</Badge>
                            ) : (
                              <span className={tableClasses.muted}>—</span>
                            )}
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            <Badge size="sm" color={produit.deleted_at ? "light" : produit.actif ? "success" : "dark"}>
                              {produit.deleted_at ? t("statuts.corbeille") : produit.actif ? t("statuts.actif") : t("statuts.desactive")}
                            </Badge>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end")}>
                            <ProduitMenu
                              produit={produit}
                              isAdmin={isAdmin}
                              onAction={(type) => openDialog({ type, produit })}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>

          <ProduitDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            produits={produits}
            categories={data.categories}
            onChanged={reload}
          />
        </>
      )}
    </>
  );
}
