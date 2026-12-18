import { TableCommandes } from "@/components/shared/commandes/table-commandes";
import { LoadFailure } from "@/components/shared/load-failure";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerCommandesRevendeur } from "@/lib/commandes";

/** Onglet « Commandes » : tout ce que ce revendeur a acheté. */
export function FicheCommandes({ revendeurId }: { revendeurId: string }) {
  const t = useTranslations("revendeurs.fiche");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerCommandesRevendeur, revendeurId);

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
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucuneCommande")}</p>
      ) : (
        <TableCommandes commandes={data} colonne="commercial" />
      )}
    </Card>
  );
}
