import { LoadFailure } from "@/components/shared/load-failure";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerJournees } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatHeure, formatJour, formatKm } from "@/utils/format";
import { useState } from "react";
import { JourneeDetail } from "./journee-detail";

/** Onglet « Journées » : la liste des journées, puis celle qu'on choisit en détail. */
export function FicheJournees({ agentId }: { agentId: string }) {
  const t = useTranslations("commerciaux.fiche.journees");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerJournees, agentId);
  const [choisie, setChoisie] = useState<string | null>(null);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  if (data.length === 0) {
    return (
      <Card className="items-center py-12 text-center">
        <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">{t("empty")}</p>
      </Card>
    );
  }

  // Par défaut, la journée la plus récente.
  const journeeId =
    choisie && data.some((journee) => journee.id === choisie) ? choisie : data[0].id;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="gap-0 self-start p-0 sm:p-0">
        <p className="border-b border-gray-200 px-5 py-4 text-base font-medium text-gray-800 dark:border-gray-800 dark:text-white/90">
          {t("count", { count: data.length })}
        </p>
        <ul className="custom-scrollbar max-h-[640px] divide-y divide-gray-200 overflow-y-auto dark:divide-gray-800">
          {data.map((journee) => {
            const active = journee.id === journeeId;
            return (
              <li key={journee.id}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => setChoisie(journee.id)}
                  className={cn(
                    "grid w-full gap-1 px-5 py-3 text-start transition-colors focus-visible:outline-none",
                    active
                      ? "bg-brand-50 dark:bg-brand-500/15"
                      : "hover:bg-gray-50 focus-visible:bg-gray-50 dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03]",
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-medium first-letter:uppercase",
                      active ? "text-brand-600 dark:text-brand-400" : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {formatJour(journee.jour)}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {journee.fin_le
                      ? t("horaires", {
                          debut: formatHeure(journee.debut_le),
                          fin: formatHeure(journee.fin_le),
                        })
                      : t("enCoursDepuis", { heure: formatHeure(journee.debut_le) })}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t("resume", {
                      visites: journee.nb_visites,
                      km: formatKm(journee.km_parcourus),
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <JourneeDetail key={journeeId} journeeId={journeeId} />
    </div>
  );
}
