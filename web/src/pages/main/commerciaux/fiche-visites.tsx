import { LoadFailure } from "@/components/shared/load-failure";
import { TableVisites } from "@/components/shared/terrain/table-visites";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerVisites } from "@/lib/terrain";

/** Onglet « Visites » : chaque passage chez un revendeur et sa preuve. */
export function FicheVisites({ agentId }: { agentId: string }) {
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerVisites, agentId);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  return <TableVisites visites={data} colonne="revendeur" />;
}
