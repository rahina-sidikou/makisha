import { LoadFailure } from "@/components/shared/load-failure";
import { TableMouvements } from "@/components/shared/stock/table-mouvements";
import { tableClasses } from "@/components/shared/table-classes";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { mouvementsPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerStockCommercial } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDate, formatMontant, formatQuantite } from "@/utils/format";
import { Link } from "react-router";

/** Onglet « Stock » : ce que le commercial transporte, lot par lot, et ses derniers mouvements. */
export function FicheStock({ agentId }: { agentId: string }) {
  const t = useTranslations("commerciaux.fiche.stockEmbarque");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerStockCommercial, agentId);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const valeur = data.lignes.reduce((somme, l) => somme + (l.valeur ?? 0), 0);

  return (
    <div className="grid gap-6">
      <Card className="gap-0 p-0 sm:p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
          <CardTitle className="mb-0">{t("title")}</CardTitle>
          {data.lignes.length > 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("valeur", { montant: formatMontant(valeur) })}</p>
          )}
        </div>
        {data.lignes.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("vide")}</p>
        ) : (
          <div className="relative max-w-full overflow-x-auto">
            <Table>
              <TableHeader className={tableClasses.head}>
                <TableRow>
                  <TableCell isHeader className={tableClasses.headCell}>{t("produit")}</TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>{t("lot")}</TableCell>
                  <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("quantite")}</TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {data.lignes.map((l) => (
                  <TableRow key={`${l.produit_id}-${l.lot_id ?? ""}`}>
                    <TableCell className={tableClasses.cell}>
                      <p className="text-gray-800 dark:text-white/90">{l.produit_nom}</p>
                      <p className={cn("text-xs", tableClasses.muted)}>{l.produit_code}</p>
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {l.numero_lot ? (
                        <>
                          <p>{l.numero_lot}</p>
                          {l.date_peremption && (
                            <p className={cn("text-xs", tableClasses.muted)}>{t("peremption", { date: formatDate(l.date_peremption) })}</p>
                          )}
                        </>
                      ) : (
                        <span className={tableClasses.muted}>—</span>
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        tableClasses.cell,
                        "text-end font-medium whitespace-nowrap tabular-nums",
                        l.quantite < 0 && "text-red-600 dark:text-red-400",
                      )}
                    >
                      {formatQuantite(l.quantite, l.unite)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {data.lignes.some((l) => l.quantite < 0) && (
          <p className="border-t border-gray-200 px-5 py-3 text-xs text-red-600 dark:border-gray-800 dark:text-red-400">{t("negatif")}</p>
        )}
      </Card>

      <Card className="gap-0 p-0 sm:p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
          <CardTitle className="mb-0">{t("mouvements")}</CardTitle>
          <Link to={mouvementsPath(agentId)} className="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
            {t("tous")}
          </Link>
        </div>
        {data.mouvements.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucunMouvement")}</p>
        ) : (
          <TableMouvements mouvements={data.mouvements} point={agentId} />
        )}
      </Card>
    </div>
  );
}
