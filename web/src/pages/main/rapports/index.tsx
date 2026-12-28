import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon, FilterIcon, InfoCircleIcon, OctagonAlertIcon } from "@/icons";
import { AXES, chargerListesRapports, chargerRapport, FILTRES_RAPPORT, RAPPORTS, type Tableau } from "@/lib/rapports";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDate } from "@/utils/format";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { cleRapport, lireParametres, PERIODES } from "./parametres";
import { estNumerique, useMiseEnForme } from "./mise-en-forme";
import { TableRapport } from "./table-rapport";

const TOUS = "";
const PDF = `${paths.rapports}/imprimer`;

// Un rapport demandé incomplet (dates à l'envers) ne se charge pas.
const charger = (cle: string) => (cle ? chargerRapport(cle) : Promise.resolve(null));

/** Rapports (cahier, 6.1) : un rapport à la fois, ses filtres, export Excel et PDF. */
export default function RapportsPage() {
  const t = useTranslations("rapports");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const [params, setParams] = useSearchParams();
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const p = lireParametres(params, aujourdhui);
  const filtres = FILTRES_RAPPORT[p.rapport];
  const valide = p.debut <= p.fin;
  const listes = useRemoteData(chargerListesRapports, null);
  const { data, failed, loading, reload } = useRemoteData(charger, valide ? cleRapport(p) : "");
  const { titre, texte } = useMiseEnForme();
  const [exportEnCours, setExportEnCours] = useState(false);

  const changer = (cle: string, valeur: string) => {
    const suivant = new URLSearchParams(params);
    if (valeur) suivant.set(cle, valeur);
    else suivant.delete(cle);
    setParams(suivant, { replace: true });
  };
  const actifs = [filtres.region && p.region, filtres.commercial && p.commercial, filtres.produit && p.produit].filter(Boolean).length;
  const annees = Array.from({ length: 5 }, (_, i) => Number(aujourdhui.slice(0, 4)) - i);

  const exporter = async (tableau: Tableau) => {
    setExportEnCours(true);
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const entete = tableau.colonnes.map((c) => ({ value: titre(c), fontWeight: "bold" as const }));
    const ligne = (l: Record<string, unknown>) =>
      tableau.colonnes.map((c) => {
        const v = l[c.cle];
        if (estNumerique(c)) return v === null || v === undefined ? null : { value: Math.round(Number(v) * 10) / 10, type: Number };
        return { value: texte(c, v), type: String };
      });
    const total = tableau.total
      ? tableau.colonnes.map((c, i) => (i === 0 ? { value: t("total"), fontWeight: "bold" as const } : c.cle in tableau.total! ? { ...ligne(tableau.total!)[i], fontWeight: "bold" as const } : null))
      : null;
    await writeXlsxFile([entete, ...tableau.lignes.map(ligne), ...(total ? [total] : [])], {
      columns: tableau.colonnes.map((c) => ({ width: estNumerique(c) ? 16 : 28 })),
      stickyRowsCount: 1,
    }).toFile(`${t(`noms.${p.rapport}`)}-${p.debut}-${p.fin}.xlsx`);
    setExportEnCours(false);
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("rapports")} />
      <PageBreadcrumb pageTitle={t("title")} />

      <div className="grid grid-cols-1 gap-6">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("choisir")}>
          {RAPPORTS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={p.rapport === r}
              onClick={() => changer("r", r)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                p.rapport === r
                  ? "border-brand-500 bg-brand-500 text-white"
                  : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-300",
              )}
            >
              {t(`noms.${r}`)}
            </button>
          ))}
        </div>

        <Card className="gap-0 p-0 sm:p-0">
          <div className="grid gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
            <div>
              <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">{t(`noms.${p.rapport}`)}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t(`descriptions.${p.rapport}`)}</p>
            </div>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                {filtres.periode && (
                  <OptionSelect
                    value={p.periode}
                    onChange={(v) => changer("periode", v)}
                    aria-label={t("periode")}
                    className="w-full sm:w-48"
                    options={PERIODES.map((x) => ({ value: x, label: t(`periodes.${x}`) }))}
                  />
                )}
                {filtres.periode && p.periode === "choix" && (
                  <div className="flex items-center gap-2">
                    <Input type="date" aria-label={t("du")} value={p.debut} max={aujourdhui} onChange={(e) => changer("du", e.target.value)} />
                    <span className="text-sm text-gray-500">{t("au")}</span>
                    <Input type="date" aria-label={t("au")} value={p.fin} max={aujourdhui} onChange={(e) => changer("au", e.target.value)} />
                  </div>
                )}
                {filtres.axe && (
                  <OptionSelect
                    value={p.axe}
                    onChange={(v) => changer("axe", v)}
                    aria-label={t("regrouper")}
                    className="w-full sm:w-52"
                    options={AXES.map((x) => ({ value: x, label: t("parAxe", { axe: t(`colonnes.axe.${x}`).toLowerCase() }) }))}
                  />
                )}
                {filtres.niveau && (
                  <OptionSelect
                    value={p.niveau}
                    onChange={(v) => changer("niveau", v)}
                    aria-label={t("niveau")}
                    className="w-full sm:w-52"
                    options={[
                      { value: "region", label: t("parRegion") },
                      { value: "departement", label: t("parDepartement") },
                    ]}
                  />
                )}
                {filtres.annee && (
                  <OptionSelect
                    value={String(p.annee)}
                    onChange={(v) => changer("annee", v)}
                    aria-label={t("annee")}
                    className="w-full sm:w-36"
                    options={annees.map((a) => ({ value: String(a), label: String(a) }))}
                  />
                )}
                {(filtres.region || filtres.commercial || filtres.produit) && (
                  <Popover>
                    <PopoverTrigger render={<Button type="button" variant="outline" />}>
                      <FilterIcon />
                      {t("filtres")}
                      {actifs > 0 && (
                        <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">{actifs}</span>
                      )}
                    </PopoverTrigger>
                    <PopoverContent align="start" className="grid w-80 gap-4 p-4">
                      {filtres.region && (
                        <OptionSelect
                          value={p.region}
                          onChange={(v) => changer("region", v)}
                          aria-label={t("region")}
                          options={[{ value: TOUS, label: t("toutesRegions") }, ...(listes.data?.regions ?? []).map((r) => ({ value: r.id, label: r.nom }))]}
                        />
                      )}
                      {filtres.commercial && (
                        <OptionSelect
                          value={p.commercial}
                          onChange={(v) => changer("commercial", v)}
                          aria-label={t("commercial")}
                          options={[
                            { value: TOUS, label: t("tousCommerciaux") },
                            ...(listes.data?.commerciaux ?? []).map((c) => ({ value: c.id, label: c.nom_complet })),
                          ]}
                        />
                      )}
                      {filtres.produit && (
                        <OptionSelect
                          value={p.produit}
                          onChange={(v) => changer("produit", v)}
                          aria-label={t("produit")}
                          options={[{ value: TOUS, label: t("tousProduits") }, ...(listes.data?.produits ?? []).map((x) => ({ value: x.id, label: x.nom }))]}
                        />
                      )}
                    </PopoverContent>
                  </Popover>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="outline" disabled={!data || data.lignes.length === 0 || exportEnCours} onClick={() => data && void exporter(data)}>
                  <DownloadIcon />
                  {t("excel")}
                </Button>
                <Button
                  variant="outline"
                  nativeButton={false}
                  disabled={!data || data.lignes.length === 0}
                  render={<a href={`${PDF}?${params.toString()}`} target="_blank" rel="noreferrer" />}
                >
                  {t("pdf")}
                </Button>
              </div>
            </div>
            {filtres.periode && valide && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{t("periodeDu", { debut: formatDate(p.debut), fin: formatDate(p.fin) })}</p>
            )}
          </div>

          {!valide ? (
            <p className="px-5 py-12 text-center text-sm text-red-600 dark:text-red-400">{t("periodeInvalide")}</p>
          ) : loading ? (
            <div aria-busy="true" className="p-5">
              <Skeleton className="h-64 rounded-xl bg-gray-200 dark:bg-gray-800" />
              <span className="sr-only">{tCommon("loading")}</span>
            </div>
          ) : failed || !data ? (
            <div className="p-5">
              <LoadFailure onRetry={reload} />
            </div>
          ) : data.lignes.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("vide")}</p>
          ) : (
            <>
              <TableRapport tableau={data} />
              {data.note && (
                <Alert variant="warning" className="m-5 w-auto">
                  <OctagonAlertIcon />
                  <AlertDescription className="text-gray-700 dark:text-gray-300">{t(`notes.${data.note}`)}</AlertDescription>
                </Alert>
              )}
              {p.rapport === "prevision" && (
                <Alert variant="info" className="m-5 w-auto">
                  <InfoCircleIcon />
                  <AlertDescription className="text-gray-700 dark:text-gray-300">{t("notes.prevision")}</AlertDescription>
                </Alert>
              )}
            </>
          )}
        </Card>
      </div>
    </>
  );
}
