import { LoadFailure } from "@/components/shared/load-failure";
import { tableClasses } from "@/components/shared/table-classes";
import { StatutTourneeBadge } from "@/components/shared/tournees/badges";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { tourneePath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerTourneesCommercial } from "@/lib/tournees";
import { cn } from "@/utils";
import { formatJour } from "@/utils/format";
import { Link } from "react-router";

/** Onglet « Tournées » : passées et à venir. */
export function FicheTournees({ agentId }: { agentId: string }) {
  const t = useTranslations("commerciaux.fiche.tournees");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerTourneesCommercial, agentId);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  return (
    <Card className="gap-0 p-0 sm:p-0">
      {data.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucune")}</p>
      ) : (
        <div className="relative max-w-full overflow-x-auto">
          <Table>
            <TableHeader className={tableClasses.head}>
              <TableRow>
                {(["jour", "tournee", "statut", "arrets", "livraisons"] as const).map((cle) => (
                  <TableCell key={cle} isHeader className={tableClasses.headCell}>
                    {t(`colonnes.${cle}`)}
                  </TableCell>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody className={tableClasses.body}>
              {data.map((x) => (
                <TableRow key={x.id}>
                  <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                    <Link to={tourneePath(x.id)} className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                      {formatJour(x.jour)}
                    </Link>
                  </TableCell>
                  <TableCell className={tableClasses.cell}>
                    <p>{x.nom ?? "—"}</p>
                    <p className={cn("text-xs", tableClasses.muted)}>{x.vehicule ?? x.entrepot_nom ?? "—"}</p>
                  </TableCell>
                  <TableCell className={tableClasses.cell}>
                    <StatutTourneeBadge statut={x.statut} />
                  </TableCell>
                  <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                    {t("arretsValeur", { faits: x.faits, total: x.nb_arrets, sautes: x.sautes })}
                  </TableCell>
                  <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                    {t("livraisonsValeur", { livrees: x.livrees, total: x.nb_livraisons })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
