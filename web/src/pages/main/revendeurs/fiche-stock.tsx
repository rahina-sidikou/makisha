import { LoadFailure } from "@/components/shared/load-failure";
import { TableMouvements } from "@/components/shared/stock/table-mouvements";
import { tableClasses } from "@/components/shared/table-classes";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerStockRevendeur } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDateHeure, formatQuantite } from "@/utils/format";

/** Onglet « Stock estimé » : dernier relevé, plus les livraisons, moins les retours. */
export function FicheStock({ revendeurId }: { revendeurId: string }) {
  const t = useTranslations("revendeurs.fiche.stock");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerStockRevendeur, revendeurId);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const stock = data.stock.filter((s) => s.quantite_estimee !== 0 || s.dernier_releve_le);

  return (
    <div className="grid gap-6">
      <Card className="gap-0 p-0 sm:p-0">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <CardTitle className="mb-0">{t("title")}</CardTitle>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("aide")}</p>
        </div>
        {stock.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("vide")}</p>
        ) : (
          <div className="relative max-w-full overflow-x-auto">
            <Table>
              <TableHeader className={tableClasses.head}>
                <TableRow>
                  <TableCell isHeader className={tableClasses.headCell}>{t("produit")}</TableCell>
                  <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("quantite")}</TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>{t("releve")}</TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {stock.map((s) => (
                  <TableRow key={s.produit_id}>
                    <TableCell className={tableClasses.cell}>
                      <p className="text-gray-800 dark:text-white/90">{s.produit_nom}</p>
                      <p className={cn("text-xs", tableClasses.muted)}>{s.produit_code}</p>
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end font-medium whitespace-nowrap tabular-nums")}>
                      {formatQuantite(s.quantite_estimee, s.unite)}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {s.dernier_releve_le ? formatDateHeure(s.dernier_releve_le) : <span className={tableClasses.muted}>{t("jamais")}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="gap-0 p-0 sm:p-0">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <CardTitle className="mb-0">{t("mouvements")}</CardTitle>
        </div>
        {data.mouvements.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucunMouvement")}</p>
        ) : (
          <TableMouvements mouvements={data.mouvements} point={revendeurId} />
        )}
      </Card>
    </div>
  );
}
