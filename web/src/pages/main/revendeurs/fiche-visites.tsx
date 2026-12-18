import { LoadFailure } from "@/components/shared/load-failure";
import { TableVisites } from "@/components/shared/terrain/table-visites";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerVisitesRevendeur } from "@/lib/revendeurs";

/** Onglet « Visites » : toutes les venues dans ce point de vente. */
export function FicheVisites({ revendeurId }: { revendeurId: string }) {
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerVisitesRevendeur, revendeurId);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  return <TableVisites visites={data} colonne="commercial" />;
}
