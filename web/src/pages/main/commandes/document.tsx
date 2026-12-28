import { LoadFailure } from "@/components/shared/load-failure";
import { LogoEntreprise } from "@/components/shared/logo";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerDocumentCommande } from "@/lib/commandes";
import { formatDate, formatDateHeure, formatMontant, formatNombre, formatTelephone, uniteAccordee } from "@/utils/format";
import { useParams } from "react-router";

type TypeDocument = "devis" | "bon-de-livraison" | "facture";
const TYPES: readonly TypeDocument[] = ["devis", "bon-de-livraison", "facture"];

/**
 * Devis, bon de livraison ou facture, au format A4. Le bouton « Imprimer »
 * du navigateur permet aussi de l'enregistrer en PDF. Le document reste en
 * clair même en thème sombre : c'est une feuille de papier.
 */
export default function DocumentCommandePage() {
  const t = useTranslations("commandes.document");
  const tRoot = useTranslations("commandes");
  const tCommon = useTranslations("common");
  const { id = "", type = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerDocumentCommande, id);
  const document = TYPES.find((d) => d === type) ?? "facture";
  const avecPrix = document !== "bon-de-livraison";

  if (loading) return <p className="p-8 text-sm text-gray-500">{tCommon("loading")}</p>;
  if (failed) return <div className="p-8"><LoadFailure onRetry={reload} /></div>;
  if (!data?.commande) return <p className="p-8 text-sm text-gray-700">{t("introuvable")}</p>;

  const { commande, lignes, entreprise } = data;
  const titre = t(`titres.${document}`);

  return (
    <div className="min-h-screen bg-gray-100 py-8 print:bg-white print:py-0">
      <PageMeta title={`${titre} ${commande.numero}`} />
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap justify-end gap-3 px-4 print:hidden">
        <p className="me-auto self-center text-sm text-gray-600">{t("aide")}</p>
        <Button type="button" variant="outline" onClick={() => window.close()}>
          {tCommon("close")}
        </Button>
        <Button type="button" onClick={() => window.print()}>
          {t("imprimer")}
        </Button>
      </div>

      <article className="mx-auto grid max-w-[210mm] gap-8 bg-white p-[15mm] text-[13px] text-gray-900 shadow-theme-md print:max-w-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-start gap-3">
            <LogoEntreprise logo={entreprise.logo} nom={entreprise.nom} className="size-12 shrink-0" />
            <div>
              <p className="text-lg font-semibold">{entreprise.nom}</p>
              {entreprise.adresse && <p>{entreprise.adresse}</p>}
              {entreprise.telephone && <p>{t("tel", { telephone: entreprise.telephone })}</p>}
              {entreprise.identifiant && <p>{entreprise.identifiant}</p>}
            </div>
          </div>
          <div className="text-end">
            <p className="text-2xl font-bold tracking-wide uppercase">{titre}</p>
            <p className="mt-1">{t("numero", { numero: commande.numero })}</p>
            <p>{t("date", { date: formatDate(commande.date_commande) })}</p>
            {document === "facture" && commande.date_echeance && (
              <p className="font-medium">{t("echeance", { date: formatDate(commande.date_echeance) })}</p>
            )}
          </div>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-lg border border-gray-300 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">{t("client")}</p>
            <p className="mt-1 text-base font-semibold">{commande.revendeur_nom}</p>
            {commande.revendeur_code && <p>{t("code", { code: commande.revendeur_code })}</p>}
            {commande.revendeur_adresse && <p>{commande.revendeur_adresse}</p>}
            {commande.zone_nom && <p>{commande.zone_nom}</p>}
            <p>{formatTelephone(commande.revendeur_telephone)}</p>
          </div>
          <div className="rounded-lg border border-gray-300 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">{t("suivi")}</p>
            <p className="mt-1">{t("commercial", { nom: commande.agent_nom ?? tRoot("bureau") })}</p>
            <p>{t("mode", { mode: tRoot(`types.${commande.type}`) })}</p>
            {commande.date_livraison_souhaitee && (
              <p>{t("livraison", { date: formatDate(commande.date_livraison_souhaitee) })}</p>
            )}
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-gray-400 text-start text-xs text-gray-600 uppercase">
              <th className="py-2 text-start font-semibold">{t("colonnes.produit")}</th>
              <th className="py-2 text-end font-semibold">{t("colonnes.quantite")}</th>
              <th className="py-2 text-end font-semibold">{t("colonnes.offerts")}</th>
              {avecPrix ? (
                <>
                  <th className="py-2 text-end font-semibold">{t("colonnes.prix")}</th>
                  <th className="py-2 text-end font-semibold">{t("colonnes.remise")}</th>
                  <th className="py-2 text-end font-semibold">{t("colonnes.montant")}</th>
                </>
              ) : (
                <th className="py-2 text-end font-semibold">{t("colonnes.recu")}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {lignes.map((ligne) => (
              <tr key={ligne.id} className="border-b border-gray-200">
                <td className="py-2">
                  <p className="font-medium">{ligne.produit_nom}</p>
                  <p className="text-xs text-gray-500">{ligne.produit_code}</p>
                </td>
                <td className="py-2 text-end tabular-nums">
                  {formatNombre(ligne.quantite)} {uniteAccordee(ligne.unite, ligne.quantite)}
                </td>
                <td className="py-2 text-end tabular-nums">
                  {ligne.quantite_gratuite > 0 ? formatNombre(ligne.quantite_gratuite) : "—"}
                </td>
                {avecPrix ? (
                  <>
                    <td className="py-2 text-end tabular-nums">{formatMontant(ligne.prix_unitaire)}</td>
                    <td className="py-2 text-end tabular-nums">{ligne.remise > 0 ? formatMontant(ligne.remise) : "—"}</td>
                    <td className="py-2 text-end font-medium tabular-nums">{formatMontant(ligne.montant_ligne)}</td>
                  </>
                ) : (
                  <td className="py-2 text-end text-gray-400">……</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        {avecPrix && (
          <dl className="ms-auto grid w-full max-w-72 gap-1.5">
            <div className="flex justify-between gap-4">
              <dt>{t("totaux.brut")}</dt>
              <dd className="tabular-nums">{formatMontant(commande.montant_brut)}</dd>
            </div>
            {commande.montant_remise > 0 && (
              <div className="flex justify-between gap-4">
                <dt>{t("totaux.remises")}</dt>
                <dd className="tabular-nums">−{formatMontant(commande.montant_remise)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4 border-t border-gray-400 pt-1.5 text-base font-bold">
              <dt>{t("totaux.total")}</dt>
              <dd className="tabular-nums">{formatMontant(commande.montant_total)}</dd>
            </div>
            {document === "facture" && (
              <>
                <div className="flex justify-between gap-4">
                  <dt>{t("totaux.paye")}</dt>
                  <dd className="tabular-nums">{formatMontant(commande.montant_paye)}</dd>
                </div>
                <div className="flex justify-between gap-4 font-semibold">
                  <dt>{t("totaux.reste")}</dt>
                  <dd className="tabular-nums">{formatMontant(commande.reste_du)}</dd>
                </div>
              </>
            )}
          </dl>
        )}

        {document === "devis" && <p className="text-sm text-gray-600">{t("validite")}</p>}

        {document === "bon-de-livraison" && (
          <section className="grid gap-6 sm:grid-cols-2">
            {[t("signatures.livreur"), t("signatures.client")].map((libelle) => (
              <div key={libelle} className="h-32 rounded-lg border border-gray-300 p-3">
                <p className="text-xs font-semibold text-gray-500 uppercase">{libelle}</p>
              </div>
            ))}
          </section>
        )}

        <footer className="border-t border-gray-200 pt-3 text-xs text-gray-500">
          {t("pied", { date: formatDateHeure(data.genereLe), nom: entreprise.nom })}
        </footer>
      </article>
    </div>
  );
}
