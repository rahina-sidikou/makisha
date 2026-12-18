import { coucheTrajet, etapesDesVisites } from "@/components/shared/carte/couches";
import { LoadFailure } from "@/components/shared/load-failure";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerJournee, type BilanJournee, type MotifSansResultat } from "@/lib/terrain";
import {
  formatDuree,
  formatHeure,
  formatKm,
  formatMontant,
  formatNombre,
} from "@/utils/format";
import { useEffect } from "react";
import { FilActivite } from "@/components/shared/terrain/fil-activite";

// Aucune journée choisie : rien à lire.
const chargerJourneeChoisie = (journeeId: string) =>
  journeeId ? chargerJournee(journeeId) : Promise.resolve(null);

/** Une journée : bilan, trajet sur la carte et fil d'activité. */
export function JourneeDetail({ journeeId }: { journeeId: string }) {
  const t = useTranslations("commerciaux.fiche.journees");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerJourneeChoisie, journeeId);
  const { ref, map } = useLeafletMap();

  useEffect(() => {
    if (!map || !data) return;
    const couche = coucheTrajet(data.positions, etapesDesVisites(data.visites), {
      depart: t("depart"),
      arrivee: data.bilan.fin_le ? t("fin") : t("dernierePosition"),
    }).addTo(map);
    if (couche.getLayers().length > 0) {
      map.fitBounds(couche.getBounds(), { padding: [40, 40], maxZoom: 15 });
    }
    return () => {
      couche.remove();
    };
  }, [map, data, t]);

  if (loading) {
    return (
      <div className="grid gap-6" aria-busy="true">
        <Skeleton className="h-48 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed) return <LoadFailure onRetry={reload} />;
  if (!data) return null;

  return (
    <div className="grid grid-cols-1 gap-6">
      <Bilan bilan={data.bilan} />

      <Card className="gap-0 overflow-hidden p-0 sm:p-0">
        <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <CardTitle className="mb-0">{t("trajet")}</CardTitle>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {data.positions.length === 0
              ? t("aucunePosition")
              : t("trajetDetail", {
                  positions: data.positions.length,
                  km: formatKm(data.bilan.km_parcourus),
                })}
          </p>
        </div>
        <div
          ref={ref}
          role="region"
          aria-label={t("trajet")}
          className="isolate z-0 h-[360px] w-full bg-gray-100 dark:bg-gray-900"
        />
      </Card>

      <Card>
        <CardTitle className="mb-0">{t("fil")}</CardTitle>
        <FilActivite activites={data.activites} />
      </Card>
    </div>
  );
}

function Bilan({ bilan }: { bilan: BilanJournee }) {
  const t = useTranslations("commerciaux.fiche.journees.bilan");
  const tMotifs = useTranslations("terrain.motifs");

  const motifs = Object.entries(bilan.motifs_sans_resultat)
    .map(([motif, nombre]) => `${tMotifs(motif as MotifSansResultat)} (${nombre})`)
    .join(", ");
  const modes = Object.entries(bilan.encaissements_par_mode)
    .map(([mode, montant]) => `${mode} : ${formatMontant(montant)}`)
    .join(" · ");

  const cases = [
    {
      label: t("heures"),
      value: bilan.duree_minutes === null
        ? t("enCours", { heure: formatHeure(bilan.debut_le) })
        : formatDuree(bilan.duree_minutes),
      detail: bilan.fin_le
        ? t("horaires", { debut: formatHeure(bilan.debut_le), fin: formatHeure(bilan.fin_le) })
        : null,
    },
    {
      label: t("visites"),
      value: formatNombre(bilan.nb_visites),
      detail: t("confirmees", {
        confirmees: bilan.visites_confirmees,
        nonConfirmees: bilan.visites_non_confirmees,
      }),
      alerte: bilan.visites_non_confirmees > 0,
    },
    {
      label: t("sansResultat"),
      value: formatNombre(bilan.visites_sans_resultat),
      detail: motifs || null,
    },
    {
      label: t("commandes"),
      value: formatMontant(bilan.montant_commandes),
      detail: t("nbCommandes", { count: bilan.nb_commandes }),
    },
    {
      label: t("encaissements"),
      value: formatMontant(bilan.montant_encaisse),
      detail: modes || null,
    },
    { label: t("livraisons"), value: formatNombre(bilan.nb_livraisons), detail: null },
    { label: t("nouveauxRevendeurs"), value: formatNombre(bilan.nouveaux_revendeurs), detail: null },
    {
      label: t("arrets"),
      value: t("arretsValeur", { faits: bilan.arrets_faits, sautes: bilan.arrets_sautes }),
      detail: null,
      alerte: bilan.arrets_sautes > 0,
    },
    {
      label: t("distance"),
      value: formatKm(bilan.km_parcourus),
      detail: t("volOiseau"),
    },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle className="mb-0">{t("title")}</CardTitle>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("pdfSoon")}</p>
      </div>
      <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
        {cases.map(({ label, value, detail, alerte }) => (
          <div key={label}>
            <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="mt-1 text-base font-semibold text-gray-800 tabular-nums dark:text-white/90">
              {value}
            </dd>
            {detail && (
              <dd
                className={
                  alerte
                    ? "mt-0.5 text-xs text-amber-600 dark:text-orange-400"
                    : "mt-0.5 text-xs text-gray-500 dark:text-gray-400"
                }
              >
                {detail}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </Card>
  );
}
