import { LoadFailure } from "@/components/shared/load-failure";
import { PaiementPanneau } from "@/components/shared/paiements/paiement-panneau";
import { TablePaiements } from "@/components/shared/paiements/table-paiements";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerPaiementsCommercial } from "@/lib/paiements";
import { formatDate, formatMontant } from "@/utils/format";
import { useState } from "react";

/** Onglet « Paiements » : ce que ce commercial a encaissé, et les espèces qu'il doit reverser. */
export function FichePaiements({ agentId }: { agentId: string }) {
  const t = useTranslations("commerciaux.fiche.paiements");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerPaiementsCommercial, agentId);
  const [ouvert, setOuvert] = useState<string | null>(null);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const aValider = data.paiements.filter((p) => p.statut === "en_attente").length;

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="grid gap-1 border-b border-gray-200 p-5 text-sm dark:border-gray-800">
        {data.especes ? (
          <p className="font-medium text-amber-700 dark:text-amber-400">
            {t("especes", { montant: formatMontant(data.especes.montant), nombre: data.especes.nb, date: formatDate(data.especes.depuis) })}
          </p>
        ) : (
          <p className="text-gray-700 dark:text-gray-300">{t("rienAReverser")}</p>
        )}
        {aValider > 0 && <p className="text-gray-600 dark:text-gray-400">{t("aValider", { nombre: aValider })}</p>}
      </div>
      {data.paiements.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucun")}</p>
      ) : (
        <TablePaiements paiements={data.paiements} onOuvrir={setOuvert} />
      )}
      <PaiementPanneau paiementId={ouvert} onClose={() => setOuvert(null)} onChanged={reload} />
    </Card>
  );
}
