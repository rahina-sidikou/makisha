import { GraviteBadge } from "@/components/shared/alertes/badges";
import { StatutCommandeBadge } from "@/components/shared/commandes/badges";
import { FilActivite } from "@/components/shared/terrain/fil-activite";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress-bar";
import { commandePath, commercialPath, paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { lienAlerte } from "@/lib/alertes";
import type { VueEnsemble } from "@/lib/vue-ensemble";
import { formatDepuis, formatMontant } from "@/utils/format";
import type { ReactNode } from "react";
import { Link } from "react-router";

/** Une carte de liste : titre, lien « Tout voir », lignes ou message vide. */
function Bloc({ titre, lien, vide, children }: { titre: string; lien: string; vide: string | null; children: ReactNode }) {
  const t = useTranslations("home.listes");
  return (
    <Card className="gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle className="mb-0">{titre}</CardTitle>
        <Link to={lien} className="text-sm whitespace-nowrap text-brand-500 hover:text-brand-600 dark:text-brand-400">
          {t("toutVoir")}
        </Link>
      </div>
      {vide ? <p className="py-4 text-sm text-gray-500 dark:text-gray-400">{vide}</p> : children}
    </Card>
  );
}

const ligne = "flex items-center justify-between gap-3 py-2.5";
const sousTexte = "block truncate text-xs text-gray-500 dark:text-gray-400";

export function AValider({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.listes");
  const { nombre, montant, liste } = vue.a_valider;
  return (
    <Bloc titre={t("aValider", { nombre, montant: formatMontant(montant) })} lien={paths.paiements} vide={nombre === 0 ? t("rienAValider") : null}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {liste.map((p) => (
          <li key={p.id} className={ligne}>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">{p.revendeur_nom}</span>
              <span className={sousTexte}>
                {p.mode_libelle} · {p.encaisse_par_nom ?? t("bureau")} · {formatDepuis(p.encaisse_le)}
              </span>
            </span>
            <span className="text-sm font-medium whitespace-nowrap tabular-nums">{formatMontant(p.montant)}</span>
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

export function AlertesCritiques({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.listes");
  const tTypes = useTranslations("alertes.types");
  return (
    <Bloc titre={t("alertesCritiques")} lien={paths.alertes} vide={vue.alertes_critiques.length === 0 ? t("aucuneCritique") : null}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {vue.alertes_critiques.map((a) => (
          <li key={a.id} className={ligne}>
            <span className="min-w-0">
              <Link to={lienAlerte(a) ?? paths.alertes} className="block text-sm font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                {a.titre}
              </Link>
              <span className={sousTexte}>
                {tTypes(a.type)} · {formatDepuis(a.created_at)}
              </span>
            </span>
            <GraviteBadge gravite={a.gravite} />
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

export function Classement({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.listes");
  const premiers = vue.classement.slice(0, 5);
  return (
    <Bloc titre={t("classement")} lien={paths.commerciaux} vide={premiers.length === 0 ? t("aucunCommercial") : null}>
      <ol className="divide-y divide-gray-100 dark:divide-gray-800">
        {premiers.map((c, index) => {
          const avancement = c.objectif_mois ? Math.min(100, Math.round((c.ca_mois / c.objectif_mois) * 100)) : null;
          return (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600 dark:bg-white/5 dark:text-gray-300">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <Link to={commercialPath(c.id)} className="block truncate text-sm font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                  {c.nom}
                </Link>
                <span className={sousTexte}>{t("commandesVisites", { commandes: c.commandes, visites: c.visites })}</span>
                {avancement !== null && (
                  <span className="mt-1 flex items-center gap-2">
                    <Progress value={avancement} className="flex-1" aria-label={t("objectif")} />
                    <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">{t("objectifMois", { taux: avancement })}</span>
                  </span>
                )}
              </span>
              <span className="text-sm font-medium whitespace-nowrap tabular-nums">{formatMontant(c.ca)}</span>
            </li>
          );
        })}
      </ol>
    </Bloc>
  );
}

export function DernieresCommandes({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.listes");
  return (
    <Bloc titre={t("dernieresCommandes")} lien={paths.commandes} vide={vue.dernieres_commandes.length === 0 ? t("aucuneCommande") : null}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {vue.dernieres_commandes.map((c) => (
          <li key={c.id} className={ligne}>
            <span className="min-w-0">
              <Link to={commandePath(c.id)} className="block text-sm font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                {c.numero}
              </Link>
              <span className={sousTexte}>
                {c.revendeur_nom} · {c.agent_nom ?? t("bureau")}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="text-sm font-medium whitespace-nowrap tabular-nums">{formatMontant(c.montant_total)}</span>
              <StatutCommandeBadge statut={c.statut} />
            </span>
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

export function Terrain({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.listes");
  return (
    <Bloc titre={t("terrain")} lien={paths.carte} vide={vue.fil.length === 0 ? t("rienSurLeTerrain") : null}>
      <FilActivite activites={vue.fil} />
    </Bloc>
  );
}
