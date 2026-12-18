import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress-bar";
import { useTranslations } from "@/i18n";
import {
  BanknoteUndoIcon,
  CartIcon,
  DollarIcon,
  MapIcon,
  PieChartIcon,
  TargetIcon,
  UserDollarIcon,
} from "@/icons";
import type { Commercial } from "@/lib/comptes";
import { formatMois, formatMontant, formatNombre } from "@/utils/format";
import { avancement, formatPourcentage } from "./data";

interface FicheResumeProps {
  commercial: Commercial;
  /** Absent pour un compte à la corbeille : on ne fixe plus ses objectifs. */
  onObjectifs?: () => void;
}

/** Onglet « Résumé » : les chiffres du mois, les objectifs et ce qu'il faut surveiller. */
export function FicheResume({ commercial, onObjectifs }: FicheResumeProps) {
  const t = useTranslations("commerciaux.fiche");

  const objectifs = [
    {
      key: "ca",
      label: t("objectives.ca"),
      fait: commercial.ca_mois,
      objectif: commercial.objectif_ca,
      format: formatMontant,
    },
    {
      key: "visites",
      label: t("objectives.visits"),
      fait: commercial.visites_mois,
      objectif: commercial.objectif_visites,
      format: formatNombre,
    },
    {
      key: "revendeurs",
      label: t("objectives.newResellers"),
      fait: commercial.nouveaux_revendeurs_mois,
      objectif: commercial.objectif_nouveaux_revendeurs,
      format: formatNombre,
    },
  ];
  const aucunObjectif = objectifs.every(({ objectif }) => objectif === null);

  const aSurveiller = [
    {
      key: "stock",
      label: t("watch.stock"),
      value: t("watch.stockValue", { quantite: commercial.stock_embarque }),
      attention: false,
    },
    {
      key: "especes",
      label: t("watch.cash"),
      value: formatMontant(commercial.especes_a_reverser),
      attention: commercial.especes_a_reverser > 0,
    },
    {
      key: "creances",
      label: t("watch.debts"),
      value: formatMontant(commercial.creances_portefeuille),
      attention: commercial.creances_portefeuille > 0,
    },
    {
      key: "revendeurs",
      label: t("watch.resellers"),
      value: formatNombre(commercial.nb_revendeurs),
      attention: false,
    },
  ];

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={DollarIcon}
          label={t("stats.caDay")}
          value={formatMontant(commercial.ca_jour)}
        />
        <StatCard
          icon={PieChartIcon}
          label={t("stats.caMonth")}
          value={formatMontant(commercial.ca_mois)}
        />
        <StatCard
          icon={CartIcon}
          label={t("stats.orders")}
          value={formatNombre(commercial.commandes_mois)}
        />
        <StatCard
          icon={MapIcon}
          label={t("stats.visits")}
          value={formatNombre(commercial.visites_mois)}
          hint={t("stats.visitsWithOrder", {
            count: formatNombre(commercial.visites_avec_commande_mois),
          })}
        />
        <StatCard
          icon={UserDollarIcon}
          label={t("stats.newResellers")}
          value={formatNombre(commercial.nouveaux_revendeurs_mois)}
        />
        <StatCard
          icon={BanknoteUndoIcon}
          label={t("stats.collected")}
          value={formatMontant(commercial.encaissements_mois)}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="mb-0">
              {t("objectives.title", { month: formatMois(commercial.mois) })}
            </CardTitle>
            {onObjectifs && !aucunObjectif && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onObjectifs}
              >
                {t("objectives.edit")}
              </Button>
            )}
          </div>

          {aucunObjectif ? (
            <div className="flex flex-col items-start gap-4">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t("objectives.none")}
              </p>
              {onObjectifs && (
                <Button type="button" size="sm" onClick={onObjectifs}>
                  <TargetIcon />
                  {t("objectives.set")}
                </Button>
              )}
            </div>
          ) : (
            <ul className="grid gap-5">
              {objectifs.map(({ key, label, fait, objectif, format }) => {
                const progression = avancement(fait, objectif);

                return (
                  <li key={key} className="grid gap-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                        {label}
                      </span>
                      {progression !== null && (
                        <span className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">
                          {formatPourcentage(progression)}
                        </span>
                      )}
                    </div>
                    {progression !== null && (
                      <Progress
                        value={Math.min(progression, 100)}
                        aria-label={label}
                      />
                    )}
                    <p className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
                      {objectif === null || progression === null
                        ? t("objectives.noTarget", { done: format(fait) })
                        : t("objectives.of", {
                            done: format(fait),
                            target: format(objectif),
                          })}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardTitle className="mb-0">{t("watch.title")}</CardTitle>
          <dl className="divide-y divide-gray-200 dark:divide-gray-800">
            {aSurveiller.map(({ key, label, value, attention }) => (
              <div
                key={key}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <dt className="text-sm text-gray-500 dark:text-gray-400">
                  {label}
                </dt>
                <dd
                  className={
                    attention
                      ? "text-sm font-semibold text-amber-600 tabular-nums dark:text-orange-400"
                      : "text-sm font-medium text-gray-800 tabular-nums dark:text-white/90"
                  }
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
