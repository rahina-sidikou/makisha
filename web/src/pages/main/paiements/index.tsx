import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { PaiementPanneau } from "@/components/shared/paiements/paiement-panneau";
import { SaisiePaiementDialog } from "@/components/shared/paiements/saisie-paiement-dialog";
import { TablePaiements } from "@/components/shared/paiements/table-paiements";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { commercialPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon, FilterIcon, PlusIcon } from "@/icons";
import { chargerPagePaiements } from "@/lib/paiements";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatDate, formatDateHeure, formatMontant, formatNombre } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import {
  BUREAU,
  debutPeriode,
  estDansLaVue,
  FILTRES_VIDES,
  garder,
  PERIODES,
  TOUS,
  VUES_PAIEMENTS,
  type Filtres,
  type Periode,
  type Vue,
} from "./data";
import { NotificationsMobileMoney } from "./notifications-mobile-money";

export default function PaiementsPage() {
  const t = useTranslations("paiements");
  const tStatuts = useTranslations("paiements.statuts");
  const tPeriodes = useTranslations("commandes.periodes");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerPagePaiements, null);

  const [search, setSearch] = useState("");
  const [periode, setPeriode] = useState<Periode>("tout");
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES);
  const [vue, setVue] = useState<Vue>("tous");
  const [page, setPage] = useState(1);
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [saisie, setSaisie] = useState(false);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const filtrer = (cle: keyof Filtres) => (valeur: string) => changer(setFiltres)({ ...filtres, [cle]: valeur });

  const depuis = debutPeriode(periode, aujourdhui);
  const retenus = (data?.paiements ?? []).filter((p) => garder(p, filtres, search, depuis));
  const liste = vue === "especes" ? [] : retenus.filter((p) => estDansLaVue(p, vue));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const actifs = Object.values(filtres).filter((v) => v !== TOUS).length;
  const especes = data?.especes ?? [];
  const totalEspeces = especes.reduce((somme, e) => somme + e.montant, 0);

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [t("csv.numero"), t("csv.date"), t("csv.revendeur"), t("csv.montant"), t("csv.mode"), t("csv.reference"),
        t("csv.par"), t("csv.statut"), t("csv.reparti"), t("csv.motif")],
      liste.map((p) => [
        p.numero,
        formatDateHeure(p.encaisse_le),
        p.revendeur_nom,
        p.montant,
        p.mode_libelle,
        p.reference_transaction,
        p.par_commercial ? p.encaisse_par_nom : t("colonnes.bureau"),
        tStatuts(p.statut),
        p.reparti,
        p.motif_rejet,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("paiements")} />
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
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label={t("vues.label")}>
            {VUES_PAIEMENTS.map((cle) => {
              const dans = retenus.filter((p) => estDansLaVue(p, cle));
              return (
                <CarteVue
                  key={cle}
                  actif={vue === cle}
                  onClick={() => changer(setVue)(cle)}
                  titre={t(`vues.${cle}`)}
                  valeur={formatNombre(dans.length)}
                  detail={formatMontant(dans.reduce((somme, p) => somme + p.montant, 0))}
                  alerte={cle === "aValider" && dans.length > 0}
                />
              );
            })}
            <CarteVue
              actif={vue === "especes"}
              onClick={() => changer(setVue)("especes")}
              titre={t("vues.especes")}
              valeur={formatMontant(totalEspeces)}
              detail={t("especes.commerciaux", { nombre: especes.length })}
              alerte={totalEspeces > 0}
            />
          </div>

          <NotificationsMobileMoney onOuvrir={setOuvert} />

          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              {vue === "especes" ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">{t("especes.aide")}</p>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                  <OptionSelect
                    value={periode}
                    onChange={(value) => changer(setPeriode)(value as Periode)}
                    aria-label={tPeriodes("label")}
                    className="w-full sm:w-48"
                    options={PERIODES.map((value) => ({ value, label: tPeriodes(value) }))}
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
                        value={filtres.mode}
                        onChange={filtrer("mode")}
                        aria-label={t("filtres.mode")}
                        options={[{ value: TOUS, label: t("filtres.tousModes") }, ...data.modes.map((m) => ({ value: m.code, label: m.libelle }))]}
                      />
                      <OptionSelect
                        value={filtres.par}
                        onChange={filtrer("par")}
                        aria-label={t("filtres.par")}
                        options={[
                          { value: TOUS, label: t("filtres.tousPar") },
                          { value: BUREAU, label: t("colonnes.bureau") },
                          ...data.commerciaux.map((c) => ({ value: c.id, label: c.nom_complet })),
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
              )}
              <div className="flex flex-wrap items-center gap-3">
                {vue !== "especes" && (
                  <Button type="button" variant="outline" onClick={exporter} disabled={liste.length === 0}>
                    <DownloadIcon />
                    {t("exporter")}
                  </Button>
                )}
                <Button type="button" onClick={() => setSaisie(true)}>
                  <PlusIcon />
                  {t("ajouter")}
                </Button>
              </div>
            </div>

            {vue === "especes" ? (
              especes.length === 0 ? (
                <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("especes.aucune")}</p>
              ) : (
                <div className="relative max-w-full overflow-x-auto">
                  <Table>
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        <TableCell isHeader className={tableClasses.headCell}>{t("especes.commercial")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("especes.montant")}</TableCell>
                        <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("especes.nombre")}</TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>{t("especes.depuis")}</TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={tableClasses.body}>
                      {especes.map((e) => (
                        <TableRow key={e.agent_id}>
                          <TableCell className={tableClasses.cell}>
                            <Link to={commercialPath(e.agent_id)} className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                              {e.agent_nom}
                            </Link>
                            {e.code_agent && <p className={cn("text-xs", tableClasses.muted)}>{e.code_agent}</p>}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end font-semibold whitespace-nowrap tabular-nums")}>
                            {formatMontant(e.montant)}
                          </TableCell>
                          <TableCell className={cn(tableClasses.cell, "text-end tabular-nums")}>{formatNombre(e.nb)}</TableCell>
                          <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{formatDate(e.depuis)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )
            ) : liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {data.paiements.length === 0 ? t("aucun") : t("aucunFiltre")}
              </p>
            ) : (
              <>
                <TablePaiements paiements={visibles} onOuvrir={setOuvert} />
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      )}

      <PaiementPanneau paiementId={ouvert} onClose={() => setOuvert(null)} onChanged={reload} />
      <SaisiePaiementDialog
        open={saisie}
        onOpenChange={setSaisie}
        onDone={(id) => {
          reload();
          setOuvert(id);
        }}
      />
    </>
  );
}

function CarteVue({
  actif,
  onClick,
  titre,
  valeur,
  detail,
  alerte,
}: {
  actif: boolean;
  onClick: () => void;
  titre: string;
  valeur: string;
  detail: string;
  alerte: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      className={cn(
        "rounded-2xl border bg-white px-4 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
        actif
          ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
          : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
      )}
    >
      <span className="block text-sm text-gray-500 dark:text-gray-400">{titre}</span>
      <span
        className={cn(
          "mt-1 block text-xl font-semibold tabular-nums",
          alerte ? "text-amber-600 dark:text-amber-400" : "text-gray-800 dark:text-white/90",
        )}
      >
        {valeur}
      </span>
      <span className="block text-xs text-gray-500 tabular-nums dark:text-gray-400">{detail}</span>
    </button>
  );
}
