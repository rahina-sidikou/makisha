import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { MouvementDialog } from "@/components/shared/stock/mouvement-dialog";
import { TableMouvements } from "@/components/shared/stock/table-mouvements";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon, FilterIcon, PlusIcon, TaskIcon } from "@/icons";
import { chargerMouvements, TYPES_MOUVEMENT } from "@/lib/stock";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatDateHeure, formatNombre } from "@/utils/format";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  debutPeriode,
  estDansLeGroupe,
  FILTRES_VIDES,
  garder,
  GROUPES,
  PERIODES,
  TOUS,
  type Filtres,
  type Groupe,
  type Periode,
} from "./data";

export default function MouvementsPage() {
  const t = useTranslations("stock.mouvements");
  const tTypes = useTranslations("stock.types");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const [params] = useSearchParams();
  const { data, failed, loading, reload } = useRemoteData(chargerMouvements, null);

  const [search, setSearch] = useState("");
  const [periode, setPeriode] = useState<Periode>("tout");
  const [filtres, setFiltres] = useState<Filtres>(() => ({
    ...FILTRES_VIDES,
    endroit: params.get("ou") ?? TOUS,
    produit: params.get("produit") ?? TOUS,
  }));
  const [groupe, setGroupe] = useState<Groupe>("tous");
  const [page, setPage] = useState(1);
  const [saisie, setSaisie] = useState(false);
  const [aujourdhui] = useState(aujourdhuiNiamey);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const filtrer = (cle: keyof Filtres) => (valeur: string) => changer(setFiltres)({ ...filtres, [cle]: valeur });

  const depuis = debutPeriode(periode, aujourdhui);
  const trouves = (data?.mouvements ?? []).filter((m) => garder(m, filtres, search, depuis));
  const liste = trouves.filter((m) => estDansLeGroupe(m, groupe));
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const actifs = Object.values(filtres).filter((v) => v !== TOUS).length;

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [t("colonnes.date"), t("colonnes.type"), t("csv.code"), t("colonnes.produit"), t("csv.lot"), t("colonnes.quantite"),
        t("csv.unite"), t("csv.de"), t("csv.vers"), t("csv.motif"), t("colonnes.par")],
      liste.map((m) => [
        formatDateHeure(m.effectue_le),
        tTypes(m.type),
        m.produit_code,
        m.produit_nom,
        m.numero_lot,
        m.quantite,
        m.unite,
        m.source_nom,
        m.destination_nom,
        [m.commande_numero, m.motif].filter(Boolean).join(" · "),
        m.effectue_par_nom,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("stockMouvements")} />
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
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label={t("groupes.label")}>
            {GROUPES.map((cle) => (
              <button
                key={cle}
                type="button"
                aria-pressed={groupe === cle}
                onClick={() => changer(setGroupe)(cle)}
                className={cn(
                  "rounded-2xl border bg-white px-5 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                  groupe === cle
                    ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                    : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
                )}
              >
                <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`groupes.${cle}`)}</span>
                <span className="mt-1 block text-xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
                  {formatNombre(trouves.filter((m) => estDansLeGroupe(m, cle)).length)}
                </span>
              </button>
            ))}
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
                      value={filtres.type}
                      onChange={filtrer("type")}
                      aria-label={t("filtres.type")}
                      options={[{ value: TOUS, label: t("filtres.tousTypes") }, ...TYPES_MOUVEMENT.map((s) => ({ value: s, label: tTypes(s) }))]}
                    />
                    <OptionSelect
                      value={filtres.endroit}
                      onChange={filtrer("endroit")}
                      aria-label={t("filtres.endroit")}
                      options={[
                        { value: TOUS, label: t("filtres.tousEndroits") },
                        ...data.emplacements.map((e) => ({
                          value: e.id,
                          label: e.type === "agent" ? t("filtres.commercial", { nom: e.nom }) : e.nom,
                        })),
                      ]}
                    />
                    <OptionSelect
                      value={filtres.produit}
                      onChange={filtrer("produit")}
                      aria-label={t("filtres.produit")}
                      options={[{ value: TOUS, label: t("filtres.tousProduits") }, ...data.produits.map((p) => ({ value: p.id, label: p.nom }))]}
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
                <Button variant="outline" nativeButton={false} render={<Link to={paths.stockInventaire} />}>
                  <TaskIcon />
                  {t("inventaire")}
                </Button>
                <Button type="button" onClick={() => setSaisie(true)}>
                  <PlusIcon />
                  {t("ajouter")}
                </Button>
              </div>
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {data.mouvements.length === 0 ? t("aucun") : t("aucunFiltre")}
              </p>
            ) : (
              <>
                <TableMouvements mouvements={visibles} />
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
            <p className="border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
              {t("legende")}
            </p>
          </Card>

          <MouvementDialog open={saisie} onOpenChange={setSaisie} onDone={reload} />
        </div>
      )}
    </>
  );
}
