import { LoadFailure } from "@/components/shared/load-failure";
import { LogoEntreprise } from "@/components/shared/logo";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { chargerEntreprise } from "@/lib/commandes";
import { chargerListesRapports, chargerRapport, FILTRES_RAPPORT } from "@/lib/rapports";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { formatDate, formatDateHeure } from "@/utils/format";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { cleRapport, lireParametres } from "./parametres";
import { TableRapport } from "./table-rapport";

// Le rapport, l'entreprise et les noms des filtres, en une fois.
const charger = async (cle: string) => {
  const [tableau, entreprise, listes] = await Promise.all([chargerRapport(cle), chargerEntreprise(), chargerListesRapports()]);
  return { tableau, entreprise, listes, genereLe: new Date().toISOString() };
};

/**
 * Un rapport au format A4 paysage : « Imprimer » du navigateur permet de
 * l'enregistrer en PDF. Il reste en clair même en thème sombre.
 */
export default function ImprimerRapportPage() {
  const t = useTranslations("rapports");
  const tDocument = useTranslations("commandes.document");
  const tCommon = useTranslations("common");
  const [params] = useSearchParams();
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const p = lireParametres(params, aujourdhui);
  const filtres = FILTRES_RAPPORT[p.rapport];
  const { data, failed, loading, reload } = useRemoteData(charger, cleRapport(p));

  if (loading) return <p className="p-8 text-sm text-gray-500">{tCommon("loading")}</p>;
  if (failed || !data) return <div className="p-8"><LoadFailure onRetry={reload} /></div>;

  const { tableau, entreprise, listes } = data;
  const nom = t(`noms.${p.rapport}`);
  const precisions = [
    filtres.periode ? t("periodeDu", { debut: formatDate(p.debut), fin: formatDate(p.fin) }) : null,
    filtres.annee ? t("anneeComparee", { annee: p.annee, precedente: p.annee - 1 }) : null,
    filtres.axe ? t("parAxe", { axe: t(`colonnes.axe.${p.axe}`).toLowerCase() }) : null,
    filtres.niveau ? t(p.niveau === "region" ? "parRegion" : "parDepartement") : null,
    filtres.region && p.region ? listes.regions.find((r) => r.id === p.region)?.nom : null,
    filtres.commercial && p.commercial ? listes.commerciaux.find((c) => c.id === p.commercial)?.nom_complet : null,
    filtres.produit && p.produit ? listes.produits.find((x) => x.id === p.produit)?.nom : null,
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-gray-100 py-8 print:bg-white print:py-0">
      <PageMeta title={nom} />
      <style>{"@page { size: A4 landscape; margin: 12mm; }"}</style>
      <div className="mx-auto mb-4 flex max-w-[297mm] flex-wrap justify-end gap-3 px-4 print:hidden">
        <p className="me-auto self-center text-sm text-gray-600">{tDocument("aide")}</p>
        <Button type="button" variant="outline" onClick={() => window.close()}>
          {tCommon("close")}
        </Button>
        <Button type="button" onClick={() => window.print()}>
          {tDocument("imprimer")}
        </Button>
      </div>

      <article className="mx-auto grid max-w-[297mm] gap-5 bg-white p-[10mm] text-gray-900 shadow-theme-md print:max-w-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <LogoEntreprise logo={entreprise.logo} nom={entreprise.nom} className="size-10 shrink-0" />
            <div>
              <p className="text-base font-semibold">{entreprise.nom}</p>
              {entreprise.adresse && <p className="text-xs">{entreprise.adresse}</p>}
            </div>
          </div>
          <div className="text-end">
            <p className="text-xl font-bold tracking-wide uppercase">{nom}</p>
            {precisions.map((x) => (
              <p key={x} className="text-xs">
                {x}
              </p>
            ))}
          </div>
        </header>

        {tableau.lignes.length === 0 ? <p className="text-sm">{t("vide")}</p> : <TableRapport tableau={tableau} imprimable />}
        {tableau.note && <p className="text-xs text-gray-600">{t(`notes.${tableau.note}`)}</p>}
        {p.rapport === "prevision" && <p className="text-xs text-gray-600">{t("notes.prevision")}</p>}

        <footer className="border-t border-gray-200 pt-2 text-[10px] text-gray-500">
          {tDocument("pied", { date: formatDateHeure(data.genereLe), nom: entreprise.nom })}
        </footer>
      </article>
    </div>
  );
}
