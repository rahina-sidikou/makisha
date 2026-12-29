import { LoadFailure } from "@/components/shared/load-failure";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { CallIcon } from "@/icons";
import { chargerReleve, type Releve } from "@/lib/integrations";
import { cn } from "@/utils";
import { formatDate, formatDateHeure, formatMontant, formatTelephone } from "@/utils/format";
import type { ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { useParams } from "react-router";

const couleurs = { confirme: "success", en_attente: "warning", rejete: "error" } as const;

/**
 * Relevé d'un revendeur (module 14), ouvert sans compte avec le lien secret
 * envoyé par le siège : ce qu'il doit, commande par commande, et ses
 * derniers paiements. Lecture seule, pensé pour le téléphone.
 */
export default function RelevePage() {
  const t = useTranslations("releve");
  const tCommon = useTranslations("common");
  const { jeton = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerReleve, jeton);

  return (
    <div className="min-h-dvh bg-gray-50 px-4 py-6 dark:bg-gray-950">
      <PageMeta title={t("titre")} />
      <Helmet>
        {/* Le lien est secret : il ne part pas vers les sites ouverts depuis la page, ni dans les moteurs de recherche. */}
        <meta name="referrer" content="no-referrer" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <main className="mx-auto grid max-w-xl gap-4">
        {loading ? (
          <p className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">{tCommon("loading")}</p>
        ) : failed ? (
          <LoadFailure onRetry={reload} />
        ) : !data ? (
          <Bloc>
            <p className="text-base font-semibold text-gray-800 dark:text-white/90">{t("invalide.titre")}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400">{t("invalide.texte")}</p>
          </Bloc>
        ) : (
          <Contenu releve={data} />
        )}
      </main>
    </div>
  );
}

function Bloc({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3", className)}>
      {children}
    </section>
  );
}

function Contenu({ releve }: { releve: Releve }) {
  const t = useTranslations("releve");

  return (
    <>
      <header className="grid gap-1 px-1">
        <p className="text-sm font-medium text-brand-500">{releve.entreprise ?? t("entreprise")}</p>
        <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">{releve.revendeur}</h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("misAJour", { date: formatDateHeure(releve.genere_le) })}</p>
      </header>

      <Bloc>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("doit")}</p>
        <p className="text-3xl font-bold text-gray-800 tabular-nums dark:text-white/90">{formatMontant(releve.total_du)}</p>
        {releve.total_en_retard > 0 && (
          <p className="text-sm font-semibold text-red-600 dark:text-red-400">
            {t("enRetard", { montant: formatMontant(releve.total_en_retard) })}
          </p>
        )}
      </Bloc>

      <Bloc>
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{t("commandes.titre")}</h2>
        {releve.commandes.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">{t("commandes.aucune")}</p>
        ) : (
          <ul className="grid divide-y divide-gray-200 dark:divide-gray-800">
            {releve.commandes.map((c) => (
              <li key={c.numero} className="grid gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-gray-800 dark:text-white/90">{c.numero}</span>
                  <span className="text-base font-semibold whitespace-nowrap text-gray-800 tabular-nums dark:text-white/90">
                    {formatMontant(c.reste_du)}
                  </span>
                </div>
                <p className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
                  {t("commandes.detail", {
                    date: formatDate(c.date_commande),
                    total: formatMontant(c.montant_total),
                    paye: formatMontant(c.montant_paye),
                  })}
                </p>
                {c.jours_retard > 0 ? (
                  <p className="text-sm font-medium text-red-600 dark:text-red-400">
                    {t("commandes.retard", { count: c.jours_retard })}
                  </p>
                ) : (
                  c.date_echeance && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {t("commandes.echeance", { date: formatDate(c.date_echeance) })}
                    </p>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Bloc>

      <Bloc>
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{t("paiements.titre")}</h2>
        {releve.paiements.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">{t("paiements.aucun")}</p>
        ) : (
          <ul className="grid divide-y divide-gray-200 dark:divide-gray-800">
            {releve.paiements.map((p, index) => (
              <li key={p.numero ?? index} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="grid gap-0.5">
                  <span className="font-medium text-gray-800 tabular-nums dark:text-white/90">{formatMontant(p.montant)}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {[formatDate(p.encaisse_le), p.mode, p.reference_transaction].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <Badge size="sm" color={couleurs[p.statut]}>
                  {t(`paiements.statuts.${p.statut}`)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Bloc>

      <footer className="grid gap-2 px-1 pb-4 text-sm text-gray-600 dark:text-gray-400">
        {releve.entreprise_telephone && (
          <a
            href={`tel:${releve.entreprise_telephone.replace(/[^\d+]/g, "")}`}
            className="inline-flex items-center gap-2 font-medium text-brand-500 hover:text-brand-600"
          >
            <CallIcon className="size-4" />
            {t("appeler", { telephone: formatTelephone(releve.entreprise_telephone) })}
          </a>
        )}
        <p className="text-xs">{t("valable", { date: formatDate(releve.valable_jusqu_au) })}</p>
      </footer>
    </>
  );
}
