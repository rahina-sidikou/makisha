import { LoadFailure } from "@/components/shared/load-failure";
import { LogoEntreprise } from "@/components/shared/logo";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerRecu } from "@/lib/paiements";
import { formatDate, formatDateHeure, formatMontant, formatTelephone } from "@/utils/format";
import { useParams } from "react-router";

/**
 * Reçu de paiement, au format A5 : à imprimer ou enregistrer en PDF et à
 * remettre au revendeur. Il reste en clair même en thème sombre.
 */
export default function RecuPaiementPage() {
  const t = useTranslations("paiements.recu");
  const tStatuts = useTranslations("paiements.statuts");
  const tDocument = useTranslations("commandes.document");
  const tCommon = useTranslations("common");
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerRecu, id);

  if (loading) return <p className="p-8 text-sm text-gray-500">{tCommon("loading")}</p>;
  if (failed) return <div className="p-8"><LoadFailure onRetry={reload} /></div>;
  if (!data) return <p className="p-8 text-sm text-gray-700">{t("introuvable")}</p>;

  const { paiement: p, repartition, entreprise } = data;

  return (
    <div className="min-h-screen bg-gray-100 py-8 print:bg-white print:py-0">
      <PageMeta title={t("titre", { numero: p.numero ?? "" })} />
      <div className="mx-auto mb-4 flex max-w-[148mm] flex-wrap justify-end gap-3 px-4 print:hidden">
        <Button type="button" variant="outline" onClick={() => window.close()}>
          {tCommon("close")}
        </Button>
        <Button type="button" onClick={() => window.print()}>
          {tDocument("imprimer")}
        </Button>
      </div>

      <article className="mx-auto grid max-w-[148mm] gap-6 bg-white p-[12mm] text-[13px] text-gray-900 shadow-theme-md print:max-w-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <LogoEntreprise logo={entreprise.logo} nom={entreprise.nom} className="size-10 shrink-0" />
            <div>
              <p className="text-base font-semibold">{entreprise.nom}</p>
              {entreprise.adresse && <p>{entreprise.adresse}</p>}
              {entreprise.telephone && <p>{tDocument("tel", { telephone: entreprise.telephone })}</p>}
            </div>
          </div>
          <div className="text-end">
            <p className="text-xl font-bold tracking-wide uppercase">{t("entete")}</p>
            <p className="mt-1">{tDocument("numero", { numero: p.numero ?? "—" })}</p>
            <p>{tDocument("date", { date: formatDate(p.encaisse_le) })}</p>
          </div>
        </header>

        {p.statut !== "confirme" && (
          <p className="rounded-lg border border-gray-400 px-3 py-2 text-center font-semibold uppercase">{tStatuts(p.statut)}</p>
        )}

        <section className="grid gap-1">
          <p>{t("recuDe")}</p>
          <p className="text-base font-semibold">{p.revendeur_nom}</p>
          <p>{[p.revendeur_code, p.zone_nom, formatTelephone(p.revendeur_telephone)].filter(Boolean).join(" · ")}</p>
        </section>

        <section className="rounded-lg border border-gray-300 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase">{t("somme")}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatMontant(p.montant)}</p>
          <p className="mt-2">
            {t("mode", { mode: p.mode_libelle })}
            {p.reference_transaction && ` · ${t("reference", { reference: p.reference_transaction })}`}
          </p>
          <p>{p.par_commercial ? t("encaissePar", { nom: p.encaisse_par_nom ?? "—" }) : t("auBureau")}</p>
        </section>

        {repartition.length > 0 && (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-y border-gray-400 text-xs text-gray-600 uppercase">
                <th className="py-2 text-start font-semibold">{t("colonnes.commande")}</th>
                <th className="py-2 text-end font-semibold">{t("colonnes.montant")}</th>
                <th className="py-2 text-end font-semibold">{t("colonnes.reste")}</th>
              </tr>
            </thead>
            <tbody>
              {repartition.map((r) => (
                <tr key={r.id} className="border-b border-gray-200">
                  <td className="py-2">
                    {r.commande_numero}
                    <span className="text-xs text-gray-500"> · {formatDate(r.date_commande)}</span>
                  </td>
                  <td className="py-2 text-end tabular-nums">{formatMontant(r.montant)}</td>
                  <td className="py-2 text-end tabular-nums">{formatMontant(r.reste_du)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {p.non_reparti > 0 && p.statut !== "rejete" && <p>{t("avance", { montant: formatMontant(p.non_reparti) })}</p>}

        <section className="grid grid-cols-2 gap-4">
          {[t("signatures.caisse"), t("signatures.client")].map((libelle) => (
            <div key={libelle} className="h-24 rounded-lg border border-gray-300 p-3">
              <p className="text-xs font-semibold text-gray-500 uppercase">{libelle}</p>
            </div>
          ))}
        </section>

        <footer className="border-t border-gray-200 pt-3 text-xs text-gray-500">
          {tDocument("pied", { date: formatDateHeure(data.genereLe), nom: entreprise.nom })}
        </footer>
      </article>
    </div>
  );
}
