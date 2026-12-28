import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { VueEnsemble } from "@/lib/vue-ensemble";
import { cn } from "@/utils";
import { formatMontant, formatNombre } from "@/utils/format";
import { Link } from "react-router";

interface Carte {
  cle: string;
  libelle: string;
  valeur: string;
  detail?: string;
  /** Rouge quand le détail signale un problème. */
  detailAlerte?: boolean;
  evolution?: { actuel: number; precedent: number };
  lien: string;
}

/** Les huit chiffres clés, chacun comparé à la période précédente quand cela a un sens. */
export function ChiffresCles({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home.chiffres");
  const { actuel: a, precedent: p } = vue;
  const panier = a.commandes > 0 ? a.ca / a.commandes : 0;
  const tauxMarge = a.ca > 0 ? Math.round((a.marge / a.ca) * 100) : 0;
  const tauxVisites = a.visites > 0 ? Math.round((a.visites_commande / a.visites) * 100) : 0;

  const cartes: Carte[] = [
    { cle: "ca", libelle: t("ca"), valeur: formatMontant(a.ca), evolution: { actuel: a.ca, precedent: p.ca }, lien: paths.commandes },
    {
      cle: "commandes",
      libelle: t("commandes"),
      valeur: formatNombre(a.commandes),
      detail: t("panier", { montant: formatMontant(panier) }),
      evolution: { actuel: a.commandes, precedent: p.commandes },
      lien: paths.commandes,
    },
    {
      cle: "encaissements",
      libelle: t("encaissements"),
      valeur: formatMontant(a.encaissements),
      detail: t("mobileMoney", { montant: formatMontant(a.mobile_money) }),
      evolution: { actuel: a.encaissements, precedent: p.encaissements },
      lien: paths.paiements,
    },
    {
      cle: "marge",
      libelle: t("marge"),
      valeur: formatMontant(a.marge),
      detail: t("tauxMarge", { taux: tauxMarge }),
      evolution: { actuel: a.marge, precedent: p.marge },
      lien: paths.rapports,
    },
    {
      cle: "creances",
      libelle: t("creances"),
      valeur: formatMontant(vue.creances.total),
      detail: t("enRetard", { montant: formatMontant(vue.creances.retard) }),
      detailAlerte: vue.creances.retard > 0,
      lien: paths.creances,
    },
    {
      cle: "commerciaux",
      libelle: t("commerciaux"),
      valeur: t("surTotal", { n: a.commerciaux_actifs, total: vue.commerciaux_total }),
      evolution: { actuel: a.commerciaux_actifs, precedent: p.commerciaux_actifs },
      lien: paths.carte,
    },
    {
      cle: "visites",
      libelle: t("visites"),
      valeur: formatNombre(a.visites),
      detail: t("avecCommande", { taux: tauxVisites }),
      evolution: { actuel: a.visites, precedent: p.visites },
      lien: paths.carte,
    },
    {
      cle: "alertes",
      libelle: t("alertes"),
      valeur: formatNombre(vue.alertes.ouvertes),
      detail: t("critiques", { nombre: vue.alertes.critiques }),
      detailAlerte: vue.alertes.critiques > 0,
      lien: paths.alertes,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {cartes.map((c) => (
        <Link
          key={c.cle}
          to={c.lien}
          className="rounded-2xl border border-gray-200 bg-white px-4 py-4 transition-colors hover:border-gray-300 sm:px-5 dark:border-gray-800 dark:bg-white/[0.03] dark:hover:border-gray-700"
        >
          <span className="block text-sm text-gray-500 dark:text-gray-400">{c.libelle}</span>
          <span className="mt-1 block text-lg font-semibold text-gray-800 tabular-nums sm:text-xl dark:text-white/90">{c.valeur}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            {c.evolution && <Evolution {...c.evolution} />}
            {c.detail && (
              <span className={cn("tabular-nums", c.detailAlerte ? "font-medium text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400")}>
                {c.detail}
              </span>
            )}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** ▲ 12 % ou ▼ 8 % par rapport à la période précédente. */
function Evolution({ actuel, precedent }: { actuel: number; precedent: number }) {
  const t = useTranslations("home.chiffres");
  if (precedent === 0) {
    return actuel > 0 ? <span className="font-medium text-green-600 dark:text-green-400">{t("nouveau")}</span> : null;
  }
  const ecart = Math.round(((actuel - precedent) / precedent) * 100);
  if (ecart === 0) return <span className="text-gray-500 dark:text-gray-400">{t("stable")}</span>;
  return (
    <span className={cn("font-medium tabular-nums", ecart > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
      {ecart > 0 ? "▲" : "▼"} {Math.abs(ecart)} %
    </span>
  );
}
