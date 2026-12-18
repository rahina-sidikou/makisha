import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon, PlusIcon, TrashBinIcon, UploadIcon } from "@/icons";
import { chargerPageRevendeurs } from "@/lib/revendeurs";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatDate, formatMontant, formatNombre, formatTelephone } from "@/utils/format";
import { useState } from "react";
import {
  comparateurs,
  defaultSort,
  estDansLaVue,
  FILTRES_VIDES,
  garder,
  VUES,
  type Filtres,
  type RevendeurAction,
  type Sort,
  type SortKey,
  type Vue,
} from "./data";
import { FiltresRevendeurs } from "./filtres";
import { RevendeurDialogs } from "./revendeur-dialogs";
import { RevendeursTable } from "./revendeurs-table";

export default function RevendeursPage() {
  const t = useTranslations("revendeurs");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const tTypes = useTranslations("revendeurs.form.types");
  const tNiveaux = useTranslations("revendeurs.form.niveaux");
  const tStatuts = useTranslations("revendeurs.form.statuts");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";

  const { data, failed, loading, reload } = useRemoteData(chargerPageRevendeurs, null);

  const [search, setSearch] = useState("");
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES);
  const [vue, setVue] = useState<Vue>("tous");
  const [trash, setTrash] = useState(false);
  const [sort, setSort] = useState<Sort>(() => defaultSort("nom"));
  const [page, setPage] = useState(1);

  // L'action reste en mémoire après la fermeture, le temps de l'animation.
  const [action, setAction] = useState<RevendeurAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const openDialog = (next: RevendeurAction) => {
    setAction(next);
    setDialogOpen(true);
  };

  const tous = data?.revendeurs ?? [];
  const presents = tous.filter((r) => r.deleted_at === null);
  const supprimes = tous.filter((r) => r.deleted_at !== null);
  const showTrash = trash && isAdmin;

  // Les chiffres du haut tiennent compte de la recherche et des filtres.
  const filtresPresents = presents.filter((r) => garder(r, filtres, search));
  const liste = (showTrash ? supprimes.filter((r) => garder(r, filtres, search)) : filtresPresents)
    .filter((r) => showTrash || estDansLaVue(r, vue))
    .sort((a, b) => {
      const ordre = comparateurs[sort.key](a, b);
      return sort.descending ? -ordre : ordre;
    });

  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const changerPage = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const sortBy = (key: SortKey) => {
    setSort((current) => (current.key === key ? { key, descending: !current.descending } : defaultSort(key)));
    setPage(1);
  };

  const chiffres: Record<Vue, { valeur: string; detail: string | null }> = {
    tous: {
      valeur: formatNombre(filtresPresents.length),
      detail: null,
    },
    retard: {
      valeur: formatNombre(filtresPresents.filter((r) => estDansLaVue(r, "retard")).length),
      detail: formatMontant(filtresPresents.reduce((somme, r) => somme + r.en_retard, 0)),
    },
    inactif: {
      valeur: formatNombre(filtresPresents.filter((r) => estDansLaVue(r, "inactif")).length),
      detail: null,
    },
    sansPosition: {
      valeur: formatNombre(filtresPresents.filter((r) => estDansLaVue(r, "sansPosition")).length),
      detail: null,
    },
  };

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [
        t("csv.code"),
        t("csv.nom"),
        t("csv.gerant"),
        t("csv.telephone"),
        t("csv.type"),
        t("csv.region"),
        t("csv.zone"),
        t("csv.commercial"),
        t("csv.niveau"),
        t("csv.statut"),
        t("csv.encours"),
        t("csv.enRetard"),
        t("csv.plafond"),
        t("csv.derniereCommande"),
        t("csv.derniereVisite"),
      ],
      liste.map((r) => [
        r.code,
        r.nom,
        r.nom_gerant,
        formatTelephone(r.telephone),
        tTypes(r.type_pdv),
        r.region_nom,
        r.zone_nom,
        r.commercial_nom,
        tNiveaux(r.niveau),
        tStatuts(r.statut),
        r.encours,
        r.en_retard,
        r.plafond_credit,
        r.derniere_commande_le ? formatDate(r.derniere_commande_le) : null,
        r.derniere_visite_le ? formatDate(r.derniere_visite_le) : null,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("revendeurs")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-20 rounded-xl bg-gray-200 dark:bg-gray-800" />
            ))}
          </div>
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {!showTrash && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label={t("vues.label")}>
              {VUES.map((cle) => (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={vue === cle}
                  onClick={() => changerPage(setVue)(cle)}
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
                      cle === "retard" && chiffres.retard.valeur !== "0"
                        ? "text-red-600 dark:text-red-400"
                        : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {chiffres[cle].valeur}
                  </span>
                  {chiffres[cle].detail && (
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {t("vues.montantRetard", { montant: chiffres[cle].detail })}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <Card className="gap-0 p-0 sm:p-0">
            <div className="grid gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <SearchInput
                    value={search}
                    onChange={changerPage(setSearch)}
                    placeholder={t("recherche")}
                    className="sm:w-72"
                  />
                  <FiltresRevendeurs
                    zones={data.zones}
                    commerciaux={data.commerciaux}
                    filtres={filtres}
                    onChange={changerPage(setFiltres)}
                  />
                </div>

                {!showTrash && (
                  <div className="flex flex-wrap items-center gap-3">
                    {isAdmin && (
                      <Button type="button" variant="outline" onClick={() => changerPage(setTrash)(true)}>
                        <TrashBinIcon />
                        {t("corbeille")}
                        {supprimes.length > 0 && (
                          <span className="text-gray-500 tabular-nums dark:text-gray-400">
                            {formatNombre(supprimes.length)}
                          </span>
                        )}
                      </Button>
                    )}
                    <Button type="button" variant="outline" onClick={exporter} disabled={liste.length === 0}>
                      <DownloadIcon />
                      {t("exporter")}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => openDialog({ type: "import" })}>
                      <UploadIcon />
                      {t("importer")}
                    </Button>
                    <Button type="button" onClick={() => openDialog({ type: "create" })}>
                      <PlusIcon />
                      {t("ajouter")}
                    </Button>
                  </div>
                )}
              </div>

              {showTrash && (
                <Alert variant="warning">
                  <TrashBinIcon />
                  <AlertDescription className="text-gray-700 dark:text-gray-300">
                    <p>{t("corbeilleNotice")}</p>
                    <Button type="button" variant="outline" size="xs" onClick={() => changerPage(setTrash)(false)}>
                      {t("quitterCorbeille")}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {liste.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {showTrash ? t("corbeilleVide") : presents.length === 0 ? t("aucun") : t("aucunFiltre")}
              </p>
            ) : (
              <>
                <RevendeursTable
                  revendeurs={visibles}
                  isAdmin={isAdmin}
                  sort={sort}
                  onSort={sortBy}
                  onAction={openDialog}
                />
                <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
              </>
            )}
          </Card>

          <RevendeurDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            revendeurs={tous}
            zones={data.zones}
            commerciaux={data.commerciaux}
            onChanged={reload}
          />
        </div>
      )}
    </>
  );
}
