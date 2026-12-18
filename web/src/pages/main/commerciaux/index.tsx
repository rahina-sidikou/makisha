import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { StatCard } from "@/components/shared/stat-card";
import {
  PAGE_SIZE,
  TablePagination,
} from "@/components/shared/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import {
  ClockIcon,
  DollarIcon,
  DownloadIcon,
  PieChartIcon,
  PlusIcon,
  TrashBinIcon,
  UsersIcon,
} from "@/icons";
import { chargerPageCommerciaux, type Commercial } from "@/lib/comptes";
import { exportCsv } from "@/utils/export-csv";
import {
  formatDateHeure,
  formatMontant,
  formatNombre,
  formatTelephone,
} from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { CommercialDialogs } from "./commercial-dialogs";
import { CommerciauxTable } from "./commerciaux-table";
import {
  avancement,
  comparateurs,
  defaultSort,
  type CommercialAction,
  type Sort,
  type SortKey,
} from "./data";

const TOUS = "tous";
const SANS_SUPERVISEUR = "aucun";

type Statut = typeof TOUS | "actifs" | "inactifs" | "journee";

const statutCorrespond = (commercial: Commercial, statut: Statut) => {
  if (statut === "actifs") return commercial.actif;
  if (statut === "inactifs") return !commercial.actif;
  if (statut === "journee") return commercial.journee_en_cours;
  return true;
};

export default function CommerciauxPage() {
  const t = useTranslations("commerciaux");
  const tPages = useTranslations("pages");
  const tStatus = useTranslations("comptes.status");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";

  const { data, failed, loading, reload } = useRemoteData(
    chargerPageCommerciaux,
    null,
  );

  const [search, setSearch] = useState("");
  const [region, setRegion] = useState(TOUS);
  const [superviseur, setSuperviseur] = useState(TOUS);
  const [statut, setStatut] = useState<Statut>(TOUS);
  const [trash, setTrash] = useState(false);
  const [sort, setSort] = useState<Sort>(() => defaultSort("nom"));
  const [page, setPage] = useState(1);

  // L'action reste en mémoire après la fermeture, le temps de l'animation.
  const [action, setAction] = useState<CommercialAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const openDialog = (next: CommercialAction) => {
    setAction(next);
    setDialogOpen(true);
  };

  // Chaque filtre ramène à la première page.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const tous = data?.commerciaux ?? [];
  const presents = tous.filter((commercial) => commercial.deleted_at === null);
  const supprimes = tous.filter((commercial) => commercial.deleted_at !== null);
  const showTrash = trash && isAdmin;

  const regionOptions = [
    { value: TOUS, label: t("filters.allRegions") },
    ...(data?.zones ?? [])
      .filter((zone) => zone.niveau === "region")
      .map((zone) => ({ value: zone.id, label: zone.nom })),
  ];

  const superviseurs = new Map<string, string>();
  for (const commercial of presents) {
    if (commercial.superviseur_id && commercial.superviseur_nom) {
      superviseurs.set(commercial.superviseur_id, commercial.superviseur_nom);
    }
  }

  const superviseurOptions = [
    { value: TOUS, label: t("filters.allSupervisors") },
    ...[...superviseurs]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr")),
    { value: SANS_SUPERVISEUR, label: t("filters.noSupervisor") },
  ];

  const statutOptions = [
    { value: TOUS, label: t("filters.allStatuses") },
    { value: "actifs", label: t("filters.active") },
    { value: "inactifs", label: t("filters.inactive") },
    { value: "journee", label: t("filters.inDay") },
  ];

  const filtres = (showTrash ? supprimes : presents)
    .filter(
      (commercial) =>
        matchesSearch(
          search,
          [commercial.nom_complet, commercial.code_agent],
          commercial.telephone,
        ) &&
        (region === TOUS || commercial.region_id === region) &&
        (superviseur === TOUS ||
          (superviseur === SANS_SUPERVISEUR
            ? commercial.superviseur_id === null
            : commercial.superviseur_id === superviseur)) &&
        (showTrash || statutCorrespond(commercial, statut)),
    )
    .sort((a, b) => {
      const order = comparateurs[sort.key](a, b);
      return sort.descending ? -order : order;
    });

  const pageCount = Math.max(1, Math.ceil(filtres.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = filtres.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const sortBy = (key: SortKey) => {
    setSort((current) =>
      current.key === key
        ? { key, descending: !current.descending }
        : defaultSort(key),
    );
    setPage(1);
  };

  const exporter = () => {
    exportCsv(
      t("csv.file"),
      [
        t("csv.code"),
        t("csv.name"),
        t("csv.phone"),
        t("csv.zone"),
        t("csv.region"),
        t("csv.supervisor"),
        t("csv.status"),
        t("csv.day"),
        t("csv.lastActivity"),
        t("csv.caMonth"),
        t("csv.objective"),
        t("csv.progress"),
        t("csv.visits"),
        t("csv.newResellers"),
        t("csv.resellers"),
      ],
      filtres.map((commercial) => [
        commercial.code_agent,
        commercial.nom_complet,
        commercial.telephone ? formatTelephone(commercial.telephone) : null,
        commercial.zone_nom,
        commercial.region_nom,
        commercial.superviseur_nom,
        tStatus(commercial.actif ? "actif" : "inactif"),
        t(commercial.journee_en_cours ? "csv.yes" : "csv.no"),
        commercial.derniere_activite
          ? formatDateHeure(commercial.derniere_activite)
          : null,
        commercial.ca_mois,
        commercial.objectif_ca,
        avancement(commercial.ca_mois, commercial.objectif_ca),
        commercial.visites_mois,
        commercial.nouveaux_revendeurs_mois,
        commercial.nb_revendeurs,
      ]),
    );
  };

  const emptyMessage = showTrash
    ? t("emptyTrash")
    : presents.length === 0
      ? t("emptyAll")
      : t("empty");

  return (
    <>
      <PageMeta title={t("title")} description={tPages("commerciaux")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton
                key={index}
                className="h-22 rounded-xl bg-gray-200 dark:bg-gray-800"
              />
            ))}
          </div>
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={UsersIcon}
              label={t("stats.active")}
              value={formatNombre(
                presents.filter((commercial) => commercial.actif).length,
              )}
              hint={t("stats.activeOf", {
                total: formatNombre(presents.length),
              })}
            />
            <StatCard
              icon={ClockIcon}
              label={t("stats.inDay")}
              value={formatNombre(
                presents.filter((commercial) => commercial.journee_en_cours)
                  .length,
              )}
            />
            <StatCard
              icon={DollarIcon}
              label={t("stats.caDay")}
              value={formatMontant(
                presents.reduce((sum, commercial) => sum + commercial.ca_jour, 0),
              )}
            />
            <StatCard
              icon={PieChartIcon}
              label={t("stats.caMonth")}
              value={formatMontant(
                presents.reduce((sum, commercial) => sum + commercial.ca_mois, 0),
              )}
            />
          </div>

          <Card className="gap-0 p-0 sm:p-0">
            <div className="grid gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <SearchInput
                  value={search}
                  onChange={filter(setSearch)}
                  placeholder={t("search")}
                  className="lg:max-w-sm"
                />

                {!showTrash && (
                  <div className="flex flex-wrap items-center gap-3">
                    {isAdmin && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setTrash(true);
                          setPage(1);
                        }}
                      >
                        <TrashBinIcon />
                        {t("trash")}
                        {supprimes.length > 0 && (
                          <span className="text-gray-500 tabular-nums dark:text-gray-400">
                            {formatNombre(supprimes.length)}
                          </span>
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={exporter}
                      disabled={filtres.length === 0}
                    >
                      <DownloadIcon />
                      {t("export")}
                    </Button>
                    <Button
                      type="button"
                      onClick={() => openDialog({ type: "create" })}
                    >
                      <PlusIcon />
                      {t("add")}
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:max-w-3xl">
                <OptionSelect
                  value={region}
                  onChange={filter(setRegion)}
                  options={regionOptions}
                  aria-label={t("filters.region")}
                />
                <OptionSelect
                  value={superviseur}
                  onChange={filter(setSuperviseur)}
                  options={superviseurOptions}
                  aria-label={t("filters.supervisor")}
                />
                {!showTrash && (
                  <OptionSelect
                    value={statut}
                    onChange={(value) => filter(setStatut)(value as Statut)}
                    options={statutOptions}
                    aria-label={t("filters.status")}
                  />
                )}
              </div>

              {showTrash && (
                <Alert variant="warning">
                  <TrashBinIcon />
                  <AlertDescription className="text-gray-700 dark:text-gray-300">
                    <p>{t("trashNotice")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setTrash(false);
                        setPage(1);
                      }}
                    >
                      {t("leaveTrash")}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {filtres.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {emptyMessage}
              </p>
            ) : (
              <>
                <CommerciauxTable
                  commerciaux={visibles}
                  isAdmin={isAdmin}
                  sort={sort}
                  onSort={sortBy}
                  onAction={openDialog}
                />
                <TablePagination
                  page={currentPage}
                  total={filtres.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>

          <CommercialDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            commerciaux={presents}
            zones={data.zones}
            responsables={data.responsables}
            onChanged={reload}
          />
        </div>
      )}
    </>
  );
}
