import { LoadFailure } from "@/components/shared/load-failure";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { BRANCHEMENTS, changerBranchement, chargerBranchements, type Branchement } from "@/lib/integrations";
import { useState } from "react";

/**
 * Branchements externes (module 14) : un interrupteur par branchement,
 * enregistré dès qu'on le touche. Tous éteints au départ ; on n'allume
 * qu'une fois le contrat signé et le fournisseur branché.
 */
export function Branchements() {
  const t = useTranslations("administration.reglages.branchements");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerBranchements, null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<Branchement | null>(null);

  const changer = async (cle: Branchement, actif: boolean) => {
    setEnCours(cle);
    setErreur(null);
    const resultat = await changerBranchement(cle, actif);
    setEnCours(null);
    if (resultat) setErreur(resultat.cle === "regle" ? resultat.message : t("refuse"));
    reload();
  };

  return (
    <Card className="gap-5">
      <div>
        <CardTitle className="mb-0">{t("titre")}</CardTitle>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("aide")}</p>
      </div>
      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-40 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <ul className="grid divide-y divide-gray-200 dark:divide-gray-800">
          {BRANCHEMENTS.map((cle) => (
            <li key={cle} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="grid gap-0.5">
                <span id={`branchement-${cle}`} className="text-sm font-medium text-gray-800 dark:text-white/90">
                  {t(`${cle}.titre`)}
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t(`${cle}.aide`, { jours: data.joursConsultation })}
                </span>
              </div>
              <Switch
                aria-labelledby={`branchement-${cle}`}
                checked={data.actifs[cle]}
                disabled={enCours !== null}
                onCheckedChange={(actif) => void changer(cle, actif)}
              />
            </li>
          ))}
        </ul>
      )}
      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
    </Card>
  );
}
