import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, RegenerateIcon, TrashBinIcon } from "@/icons";
import { chargerCorbeille, restaurer, supprimerDefinitivement, TYPES_CORBEILLE, type ElementCorbeille } from "@/lib/administration";
import { cn } from "@/utils";
import { formatDateHeure } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";

const TOUS = "";

/** Corbeille (cahier, 3.14 et 4.14) : ce qui a été retiré des écrans ; restaurer ou effacer pour de bon. */
export default function CorbeillePage() {
  const t = useTranslations("administration.corbeille");
  const tTypes = useTranslations("administration.corbeille.types");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerCorbeille, null);
  const [recherche, setRecherche] = useState("");
  const [type, setType] = useState(TOUS);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<{ type: "restaurer" | "supprimer"; element: ElementCorbeille } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const liste = (data ?? []).filter((e) => (type === TOUS || e.type === type) && matchesSearch(recherche, [e.libelle, e.detail]));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const detail = (e: ElementCorbeille) =>
    e.type === "compte" && e.detail ? t(`roles.${e.detail}`) : e.type === "zone" && e.detail ? t(`niveaux.${e.detail}`) : e.detail;

  return (
    <>
      <PageMeta title={t("title")} description={tPages("corbeille")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <Card className="gap-0 p-0 sm:p-0">
          <div className="flex flex-col gap-3 border-b border-gray-200 p-5 sm:flex-row sm:flex-wrap sm:items-center dark:border-gray-800">
            <SearchInput
              value={recherche}
              onChange={(v) => {
                setRecherche(v);
                setPage(1);
              }}
              placeholder={t("recherche")}
              className="sm:w-64"
            />
            <OptionSelect
              value={type}
              onChange={(v) => {
                setType(v);
                setPage(1);
              }}
              aria-label={t("type")}
              className="w-full sm:w-52"
              options={[
                { value: TOUS, label: t("tousTypes") },
                ...TYPES_CORBEILLE.map((x) => ({ value: x, label: `${tTypes(x)} (${data.filter((e) => e.type === x).length})` })),
              ]}
            />
          </div>
          <p className="border-b border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">{t("aide")}</p>
          {message && (
            <Alert variant="success" className="m-5 w-auto">
              <CheckCircleIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">{message}</AlertDescription>
            </Alert>
          )}

          {liste.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{data.length === 0 ? t("vide") : t("aucun")}</p>
          ) : (
            <>
              <div className="relative max-w-full overflow-x-auto">
                <Table>
                  <TableHeader className={tableClasses.head}>
                    <TableRow>
                      {(["element", "type", "supprime"] as const).map((c) => (
                        <TableCell key={c} isHeader className={tableClasses.headCell}>
                          {t(`colonnes.${c}`)}
                        </TableCell>
                      ))}
                      <TableCell isHeader className={tableClasses.headCell}>
                        <span className="sr-only">{t("colonnes.actions")}</span>
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className={tableClasses.body}>
                    {visibles.map((e) => (
                      <TableRow key={`${e.type}-${e.id}`}>
                        <TableCell className={tableClasses.cell}>
                          <p className="font-medium text-gray-800 dark:text-white/90">{e.libelle}</p>
                          {detail(e) && <p className={cn("text-xs", tableClasses.muted)}>{detail(e)}</p>}
                        </TableCell>
                        <TableCell className={tableClasses.cell}>
                          <Badge size="sm" color="light">
                            {tTypes(e.type)}
                          </Badge>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                          <p>{formatDateHeure(e.deleted_at)}</p>
                          {e.supprime_par && <p className={cn("text-xs", tableClasses.muted)}>{t("par", { nom: e.supprime_par })}</p>}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap")}>
                          <div className="inline-flex gap-2">
                            <Button type="button" size="sm" variant="outline" onClick={() => setAction({ type: "restaurer", element: e })}>
                              <RegenerateIcon />
                              {t("restaurer")}
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setAction({ type: "supprimer", element: e })}>
                              <TrashBinIcon />
                              {t("supprimer")}
                            </Button>
                          </div>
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
      )}

      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => !open && setAction(null)}
        title={action ? t(action.type === "restaurer" ? "restaurerTitre" : "supprimerTitre", { nom: action.element.libelle }) : ""}
        description={action ? t(action.type === "restaurer" ? "restaurerDescription" : "supprimerDescription") : ""}
        confirmLabel={action?.type === "restaurer" ? t("restaurer") : t("supprimer")}
        destructive={action?.type === "supprimer"}
        onConfirm={async () => {
          if (!action) return null;
          const { type: quoi, element } = action;
          const echec = quoi === "restaurer" ? await restaurer(element.type, element.id) : await supprimerDefinitivement(element.type, element.id);
          if (echec) return echec.cle === "regle" ? echec.message : t("refuse");
          setMessage(t(quoi === "restaurer" ? "restaure" : "supprime", { nom: element.libelle }));
          reload();
          return null;
        }}
      />
    </>
  );
}
