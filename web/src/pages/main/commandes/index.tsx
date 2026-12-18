import { PaiementBadge, StatutCommandeBadge } from "@/components/shared/commandes/badges";
import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { commandeNouvellePath, commandePath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon, FilterIcon, PlusIcon } from "@/icons";
import { chargerPageCommandes, STATUTS_COMMANDE, STATUTS_PAIEMENT } from "@/lib/commandes";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatDate, formatMontant, formatNombre } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import {
  debutPeriode,
  estDansLaVue,
  FILTRES_VIDES,
  garder,
  PERIODES,
  TOUS,
  VUES,
  type Filtres,
  type Periode,
  type Vue,
} from "./data";

export default function CommandesPage() {
  const t = useTranslations("commandes");
  const tStatuts = useTranslations("commandes.statuts");
  const tPaiements = useTranslations("commandes.paiements");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerPageCommandes, null);

  const [search, setSearch] = useState("");
  const [periode, setPeriode] = useState<Periode>("tout");
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES);
  const [vue, setVue] = useState<Vue>("toutes");
  const [page, setPage] = useState(1);
  const [aujourdhui] = useState(aujourdhuiNiamey);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const filtrer = (cle: keyof Filtres) => (valeur: string) => changer(setFiltres)({ ...filtres, [cle]: valeur });

  const depuis = debutPeriode(periode, aujourdhui);
  const filtrees = (data?.commandes ?? []).filter((c) => garder(c, filtres, search, depuis));
  const liste = filtrees.filter((c) => estDansLaVue(c, vue));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const actifs = Object.values(filtres).filter((v) => v !== TOUS).length;

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [t("csv.numero"), t("csv.date"), t("csv.revendeur"), t("csv.commercial"), t("csv.mode"), t("csv.statut"),
        t("csv.total"), t("csv.paye"), t("csv.reste"), t("csv.echeance")],
      liste.map((c) => [
        c.numero,
        formatDate(c.date_commande),
        c.revendeur_nom,
        c.agent_nom,
        t(`types.${c.type}`),
        tStatuts(c.statut),
        c.montant_total,
        c.montant_paye,
        c.reste_du,
        c.date_echeance ? formatDate(c.date_echeance) : null,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("commandes")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label={t("vues.label")}>
            {VUES.map((cle) => {
              const nombre = filtrees.filter((c) => estDansLaVue(c, cle)).length;
              return (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={vue === cle}
                  onClick={() => changer(setVue)(cle)}
                  className={cn(
                    "rounded-2xl border bg-white px-5 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                    vue === cle
                      ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                      : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
                  )}
                >
                  <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`vues.${cle}`)}</span>
                  <span
                    className={cn(
                      "mt-1 block text-xl font-semibold tabular-nums",
                      cle === "retard" && nombre > 0 ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {formatNombre(nombre)}
                  </span>
                </button>
              );
            })}
          </div>

          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                <OptionSelect
                  value={periode}
                  onChange={(value) => changer(setPeriode)(value as Periode)}
                  aria-label={t("periodes.label")}
                  className="w-full sm:w-48"
                  options={PERIODES.map((value) => ({ value, label: t(`periodes.${value}`) }))}
                />
                <Popover>
                  <PopoverTrigger render={<Button type="button" variant="outline" />}>
                    <FilterIcon />
                    {t("filtres.plus")}
                    {actifs > 0 && (
                      <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">
                        {actifs}
                      </span>
                    )}
                  </PopoverTrigger>
                  <PopoverContent align="start" className="grid w-80 gap-4 p-4">
                    <OptionSelect
                      value={filtres.statut}
                      onChange={filtrer("statut")}
                      aria-label={t("filtres.statut")}
                      options={[{ value: TOUS, label: t("filtres.tousStatuts") }, ...STATUTS_COMMANDE.map((s) => ({ value: s, label: tStatuts(s) }))]}
                    />
                    <OptionSelect
                      value={filtres.paiement}
                      onChange={filtrer("paiement")}
                      aria-label={t("filtres.paiement")}
                      options={[
                        { value: TOUS, label: t("filtres.tousPaiements") },
                        ...STATUTS_PAIEMENT.map((s) => ({ value: s, label: tPaiements(s) })),
                        { value: "retard", label: tPaiements("retard") },
                      ]}
                    />
                    <OptionSelect
                      value={filtres.commercial}
                      onChange={filtrer("commercial")}
                      aria-label={t("filtres.commercial")}
                      options={[{ value: TOUS, label: t("filtres.tousCommerciaux") }, ...data.commerciaux.map((c) => ({ value: c.id, label: c.nom_complet }))]}
                    />
                    <OptionSelect
                      value={filtres.region}
                      onChange={filtrer("region")}
                      aria-label={t("filtres.region")}
                      options={[
                        { value: TOUS, label: t("filtres.toutesRegions") },
                        ...data.zones.filter((z) => z.niveau === "region").map((z) => ({ value: z.id, label: z.nom })),
                      ]}
                    />
                    {actifs > 0 && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => changer(setFiltres)(FILTRES_VIDES)}>
                        {t("filtres.effacer")}
                      </Button>
                    )}
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={exporter} disabled={liste.length === 0}>
                  <DownloadIcon />
                  {t("exporter")}
                </Button>
                <Button nativeButton={false} render={<Link to={commandeNouvellePath} />}>
                  <PlusIcon />
                  {t("ajouter")}
                </Button>
              </div>
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {data.commandes.length === 0 ? t("aucune") : t("aucuneFiltre")}
              </p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table className="">
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        {(["numero", "revendeur", "commercial", "statut"] as const).map((cle) => (
                          <TableCell key={cle} isHeader className={tableClasses.headCell}>
                            {t(`colonnes.${cle}`)}
                          </TableCell>
                        ))}
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.total")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.reste")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.echeance")}</TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {visibles.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className={tableClasses.cell}>
                            <Link
                              to={commandePath(c.id)}
                              className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                            >
                              {c.numero}
                            </Link>
                            <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>
                              {formatDate(c.date_commande)} · {t(`types.${c.type}`)}
                            </p>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                            <p>{c.revendeur_nom}</p>
                            <p className={cn("text-xs", tableClasses.muted)}>{c.zone_nom ?? "—"}</p>
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                            {c.agent_nom ?? <span className={tableClasses.muted}>{t("bureau")}</span>}
                          </TableCell>
                          <TableCell className={tableClasses.cell}>
                            <StatutCommandeBadge statut={c.statut} />
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            {formatMontant(c.montant_total)}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                            {c.statut === "devis" || c.statut === "annulee" ? (
                              <span className={tableClasses.muted}>—</span>
                            ) : (
                              <>
                                <p className={c.en_retard ? "font-semibold text-red-600 dark:text-red-400" : undefined}>
                                  {formatMontant(c.reste_du)}
                                </p>
                                <PaiementBadge statut={c.statut_paiement} enRetard={c.en_retard} />
                              </>
                            )}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                            {c.date_echeance && c.statut !== "devis" && c.statut !== "annulee" ? formatDate(c.date_echeance) : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
