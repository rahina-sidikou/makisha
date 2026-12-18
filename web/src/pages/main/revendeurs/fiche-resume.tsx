import { COULEURS, iconeRevendeur } from "@/components/shared/carte/couches";
import { tableClasses } from "@/components/shared/table-classes";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress-bar";
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { useTranslations } from "@/i18n";
import { MapIcon } from "@/icons";
import type { Echeance, Revendeur } from "@/lib/revendeurs";
import { cn } from "@/utils";
import { formatDate, formatDepuis, formatMontant, formatNombre } from "@/utils/format";
import L from "leaflet";
import { useEffect } from "react";

interface FicheResumeProps {
  revendeur: Revendeur;
  echeances: Echeance[];
  /** Absent pour un revendeur à la corbeille. */
  onPosition?: () => void;
}

function Ligne({ label, value, alerte = false }: { label: string; value: string; alerte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-sm text-gray-500 dark:text-gray-400">{label}</dt>
      <dd
        className={cn(
          "text-end text-sm tabular-nums",
          alerte ? "font-semibold text-red-600 dark:text-red-400" : "font-medium text-gray-800 dark:text-white/90",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Onglet « Résumé » : son crédit, son activité, sa place sur la carte. */
export function FicheResume({ revendeur, echeances, onPosition }: FicheResumeProps) {
  const t = useTranslations("revendeurs.fiche");
  const place = revendeur.latitude !== null && revendeur.longitude !== null;
  const utilise =
    revendeur.plafond_credit > 0 ? Math.min(100, Math.round((revendeur.encours / revendeur.plafond_credit) * 100)) : 0;

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle className="mb-0">{t("credit.title")}</CardTitle>
          {revendeur.plafond_credit > 0 && (
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">{t("credit.utilise")}</span>
                <span className="font-semibold text-gray-800 tabular-nums dark:text-white/90">
                  {utilise}&nbsp;%
                </span>
              </div>
              <Progress value={utilise} aria-label={t("credit.utilise")} />
            </div>
          )}
          <dl className="divide-y divide-gray-200 dark:divide-gray-800">
            <Ligne
              label={t("credit.plafond")}
              value={revendeur.plafond_credit > 0 ? formatMontant(revendeur.plafond_credit) : t("credit.aucun")}
            />
            <Ligne label={t("credit.encours")} value={formatMontant(revendeur.encours)} />
            <Ligne label={t("credit.disponible")} value={formatMontant(revendeur.credit_disponible)} />
            <Ligne
              label={t("credit.retard")}
              value={
                revendeur.en_retard > 0
                  ? t("credit.retardValeur", {
                      montant: formatMontant(revendeur.en_retard),
                      jours: revendeur.jours_retard,
                    })
                  : formatMontant(0)
              }
              alerte={revendeur.en_retard > 0}
            />
            <Ligne label={t("credit.delai")} value={t("credit.jours", { count: revendeur.delai_paiement_jours })} />
          </dl>

          {echeances.length > 0 && (
            <div className="grid gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
              <p className="text-sm font-medium text-gray-800 dark:text-white/90">{t("credit.echeances")}</p>
              <ul className="grid gap-2">
                {echeances.map((echeance) => (
                  <li
                    key={echeance.echeance_id ?? echeance.commande_id}
                    className="flex items-baseline justify-between gap-3 text-sm"
                  >
                    <span className="text-gray-700 dark:text-gray-300">
                      {t("credit.echeance", {
                        numero: echeance.numero,
                        date: formatDate(echeance.date_echeance),
                      })}
                    </span>
                    <span
                      className={cn(
                        "tabular-nums whitespace-nowrap",
                        echeance.jours_retard > 0
                          ? "font-semibold text-red-600 dark:text-red-400"
                          : "text-gray-800 dark:text-white/90",
                      )}
                    >
                      {formatMontant(echeance.reste_du)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card>
          <CardTitle className="mb-0">{t("activite.title")}</CardTitle>
          <dl className="divide-y divide-gray-200 dark:divide-gray-800">
            <Ligne
              label={t("activite.derniereCommande")}
              value={
                revendeur.derniere_commande_le ? formatDate(revendeur.derniere_commande_le) : t("activite.jamais")
              }
            />
            <Ligne
              label={t("activite.sansCommande")}
              value={t("credit.jours", { count: revendeur.jours_sans_commande })}
              alerte={revendeur.etat === "inactif"}
            />
            <Ligne label={t("activite.commandes30")} value={formatNombre(revendeur.nb_commandes_30j)} />
            <Ligne label={t("activite.ca30")} value={formatMontant(revendeur.ca_30j)} />
            <Ligne
              label={t("activite.derniereVisite")}
              value={revendeur.derniere_visite_le ? formatDepuis(revendeur.derniere_visite_le) : t("activite.jamais")}
            />
          </dl>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("aVenir")}</p>
        </Card>
      </div>

      <Card className="gap-0 overflow-hidden p-0 sm:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <CardTitle className="mb-0">{t("position.title")}</CardTitle>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {place ? t("position.aide") : t("position.aucune")}
            </p>
          </div>
          {onPosition && (
            <Button type="button" variant="outline" size="sm" onClick={onPosition}>
              <MapIcon />
              {place ? t("position.corriger") : t("position.placer")}
            </Button>
          )}
        </div>
        {place && (
          <CartePosition latitude={revendeur.latitude!} longitude={revendeur.longitude!} etat={revendeur.etat} />
        )}
      </Card>
    </div>
  );
}

function CartePosition({
  latitude,
  longitude,
  etat,
}: {
  latitude: number;
  longitude: number;
  etat: Revendeur["etat"];
}) {
  const t = useTranslations("revendeurs.fiche.position");
  const { ref, map } = useLeafletMap();

  useEffect(() => {
    if (!map) return;
    map.setView([latitude, longitude], 16);
    const couleur = { normal: COULEURS.normal, retard: COULEURS.retard, inactif: COULEURS.inactif, suspendu: COULEURS.suspendu }[etat];
    const repere = L.marker([latitude, longitude], { icon: iconeRevendeur(couleur, null, true) }).addTo(map);
    return () => {
      repere.remove();
    };
  }, [map, latitude, longitude, etat]);

  return (
    <div
      ref={ref}
      role="region"
      aria-label={t("title")}
      className={cn("isolate z-0 h-72 w-full", tableClasses.muted)}
    />
  );
}
