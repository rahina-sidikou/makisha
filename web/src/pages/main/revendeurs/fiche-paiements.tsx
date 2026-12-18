import { LoadFailure } from "@/components/shared/load-failure";
import { PaiementPanneau } from "@/components/shared/paiements/paiement-panneau";
import { RelanceDialog, type CibleRelance } from "@/components/shared/paiements/relance-dialog";
import { SaisiePaiementDialog } from "@/components/shared/paiements/saisie-paiement-dialog";
import { TablePaiements } from "@/components/shared/paiements/table-paiements";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { PlusIcon } from "@/icons";
import { chargerCommandesAPayer, chargerPaiementsRevendeur } from "@/lib/paiements";
import type { Revendeur } from "@/lib/revendeurs";
import { formatMontant } from "@/utils/format";
import { useState } from "react";

const chargerOnglet = async (revendeurId: string) => {
  const [paiements, du] = await Promise.all([chargerPaiementsRevendeur(revendeurId), chargerCommandesAPayer(revendeurId)]);
  return { paiements, du };
};

/** Onglet « Paiements » : ce qu'il a versé, ce qu'il doit, et le relancer. */
export function FichePaiements({ revendeur, onChanged }: { revendeur: Revendeur; onChanged: () => void }) {
  const t = useTranslations("revendeurs.fiche.paiements");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerOnglet, revendeur.id);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [saisie, setSaisie] = useState(false);
  const [cible, setCible] = useState<CibleRelance | null>(null);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const totalDu = data.du.reduce((somme, c) => somme + c.reste_du, 0);
  const enRetard = data.du.filter((c) => c.jours_retard > 0).reduce((somme, c) => somme + c.reste_du, 0);
  // La commande la plus en retard, sinon la prochaine échéance.
  const aRelancer = [...data.du].sort((a, b) => b.jours_retard - a.jours_retard)[0] ?? null;
  const apres = () => {
    reload();
    onChanged();
  };

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="flex flex-col gap-3 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {t("doit", { montant: formatMontant(totalDu) })}
          {enRetard > 0 && (
            <span className="font-semibold text-red-600 dark:text-red-400"> · {t("retard", { montant: formatMontant(enRetard) })}</span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {aRelancer && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setCible({
                  revendeurId: revendeur.id,
                  revendeurNom: revendeur.nom,
                  telephone: revendeur.telephone,
                  commandeId: aRelancer.id,
                  commandeNumero: aRelancer.numero,
                  avant: aRelancer.jours_retard === 0,
                })
              }
            >
              {t(aRelancer.jours_retard > 0 ? "relancer" : "rappeler")}
            </Button>
          )}
          <Button type="button" onClick={() => setSaisie(true)}>
            <PlusIcon />
            {t("ajouter")}
          </Button>
        </div>
      </div>
      {data.paiements.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucun")}</p>
      ) : (
        <TablePaiements paiements={data.paiements} onOuvrir={setOuvert} sansRevendeur />
      )}

      <PaiementPanneau paiementId={ouvert} onClose={() => setOuvert(null)} onChanged={apres} />
      <SaisiePaiementDialog
        open={saisie}
        onOpenChange={setSaisie}
        revendeurId={revendeur.id}
        onDone={(id) => {
          apres();
          setOuvert(id);
        }}
      />
      <RelanceDialog cible={cible} onClose={() => setCible(null)} onDone={reload} />
    </Card>
  );
}
