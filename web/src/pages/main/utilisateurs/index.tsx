import { CompteAvatar } from "@/components/shared/comptes/compte-avatar";
import { CompteFormDialog } from "@/components/shared/comptes/compte-form-dialog";
import { CorbeilleDialog } from "@/components/shared/comptes/corbeille-dialog";
import { MotDePasseDialog } from "@/components/shared/comptes/mot-de-passe-dialog";
import { StatutBadge } from "@/components/shared/comptes/statut-badge";
import { StatutDialog } from "@/components/shared/comptes/statut-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import {
  PAGE_SIZE,
  TablePagination,
} from "@/components/shared/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth, useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { PlusIcon, TrashBinIcon } from "@/icons";
import {
  chargerPageUtilisateurs,
  ROLES_COMPTE,
  type RoleCompte,
} from "@/lib/comptes";
import { cn } from "@/utils";
import { formatDate, formatNombre, formatTelephone } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { CompteMenu } from "./compte-menu";
import type { CompteAction } from "./types";

const TOUS = "tous";

const roleColors = {
  administrateur: "primary",
  superviseur: "info",
  commercial: "light",
} as const;

export default function UtilisateursPage() {
  const t = useTranslations("utilisateurs");
  const tPages = useTranslations("pages");
  const tRoles = useTranslations("roles");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const { refreshProfile } = useAuth();

  const { data, failed, loading, reload } = useRemoteData(
    chargerPageUtilisateurs,
    null,
  );

  const [search, setSearch] = useState("");
  const [role, setRole] = useState(TOUS);
  const [statut, setStatut] = useState(TOUS);
  const [trash, setTrash] = useState(false);
  const [page, setPage] = useState(1);

  // L'action reste en mémoire après la fermeture, le temps de l'animation.
  const [action, setAction] = useState<CompteAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const openDialog = (next: CompteAction) => {
    setAction(next);
    setDialogOpen(true);
  };

  // Chaque filtre ramène à la première page.
  const filter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  const showTrash = (value: boolean) => {
    setTrash(value);
    setPage(1);
  };

  // Le nom affiché en haut de l'écran suit une modification de son propre compte.
  const changed = () => {
    reload();
    void refreshProfile();
  };

  const tous = data?.comptes ?? [];
  const presents = tous.filter((compte) => compte.deleted_at === null);
  const supprimes = tous.filter((compte) => compte.deleted_at !== null);

  const filtres = (trash ? supprimes : presents).filter(
    (compte) =>
      matchesSearch(
        search,
        [compte.nom_complet, compte.email, compte.code_agent],
        compte.telephone,
      ) &&
      (role === TOUS || compte.role === role) &&
      (trash ||
        statut === TOUS ||
        (statut === "actifs" ? compte.actif : !compte.actif)),
  );

  const pageCount = Math.max(1, Math.ceil(filtres.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = filtres.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const roleOptions = [
    { value: TOUS, label: t("filters.allRoles") },
    ...ROLES_COMPTE.map((value) => ({ value, label: tRoles(value) })),
  ];

  const statutOptions = [
    { value: TOUS, label: t("filters.allStatuses") },
    { value: "actifs", label: t("filters.active") },
    { value: "inactifs", label: t("filters.inactive") },
  ];

  const type = action?.type;
  const compte = action && action.type !== "create" ? action.compte : null;
  // On ne change pas son propre rôle : le choix n'est pas proposé.
  const roles: readonly RoleCompte[] =
    type === "edit" && compte?.id === user.id ? [compte.role] : ROLES_COMPTE;

  return (
    <>
      <PageMeta title={t("title")} description={tPages("utilisateurs")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <>
          <Card className="gap-0 p-0 sm:p-0">
            <div className="grid gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <SearchInput
                  value={search}
                  onChange={filter(setSearch)}
                  placeholder={t("search")}
                  className="lg:max-w-sm"
                />

                {!trash && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => showTrash(true)}
                    >
                      <TrashBinIcon />
                      {t("trash")}
                      {supprimes.length > 0 && (
                        <span className="text-gray-500 tabular-nums dark:text-gray-400">
                          {formatNombre(supprimes.length)}
                        </span>
                      )}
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

              <div className="grid gap-3 sm:grid-cols-2 lg:max-w-lg">
                <OptionSelect
                  value={role}
                  onChange={filter(setRole)}
                  options={roleOptions}
                  aria-label={t("filters.role")}
                />
                {!trash && (
                  <OptionSelect
                    value={statut}
                    onChange={filter(setStatut)}
                    options={statutOptions}
                    aria-label={t("filters.status")}
                  />
                )}
              </div>

              {trash && (
                <Alert variant="warning">
                  <TrashBinIcon />
                  <AlertDescription className="text-gray-700 dark:text-gray-300">
                    <p>{t("trashNotice")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => showTrash(false)}
                    >
                      {t("leaveTrash")}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {filtres.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {trash ? t("emptyTrash") : t("empty")}
              </p>
            ) : (
              <>
                <div className="relative max-w-full overflow-x-auto">
                  <Table className="">
                    <TableHeader className={tableClasses.head}>
                      <TableRow>
                        <TableCell isHeader className={tableClasses.headCell}>
                          {t("columns.account")}
                        </TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          {t("columns.role")}
                        </TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          {t("columns.login")}
                        </TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          {t("columns.status")}
                        </TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          {t("columns.createdAt")}
                        </TableCell>
                        <TableCell isHeader className={tableClasses.headCell}>
                          <span className="sr-only">{tCommon("actions")}</span>
                        </TableCell>
                      </TableRow>
                    </TableHeader>

                    <TableBody className={tableClasses.body}>
                      {visibles.map((ligne) => {
                        const isSelf = ligne.id === user.id;

                        return (
                          <TableRow key={ligne.id}>
                            <TableCell className={tableClasses.cell}>
                              <div className="flex items-center gap-3">
                                <CompteAvatar
                                  nom={ligne.nom_complet}
                                  photoUrl={ligne.photo_url}
                                  muted={
                                    !ligne.actif || ligne.deleted_at !== null
                                  }
                                />
                                <div className="min-w-0">
                                  <p className="flex items-center gap-2 font-medium whitespace-nowrap text-gray-800 dark:text-white/90">
                                    {ligne.nom_complet}
                                    {isSelf && (
                                      <Badge size="sm" color="primary">
                                        {t("you")}
                                      </Badge>
                                    )}
                                  </p>
                                  {ligne.code_agent && (
                                    <p
                                      className={cn(
                                        "text-xs",
                                        tableClasses.muted,
                                      )}
                                    >
                                      {ligne.code_agent}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className={tableClasses.cell}>
                              <Badge size="sm" color={roleColors[ligne.role]}>
                                {tRoles(ligne.role)}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className={cn(
                                tableClasses.cell,
                                "whitespace-nowrap",
                              )}
                            >
                              {ligne.email ??
                                (ligne.telephone
                                  ? formatTelephone(ligne.telephone)
                                  : "—")}
                            </TableCell>
                            <TableCell className={tableClasses.cell}>
                              <StatutBadge
                                actif={ligne.actif}
                                deletedAt={ligne.deleted_at}
                                motDePasseProvisoire={
                                  ligne.mot_de_passe_provisoire
                                }
                              />
                            </TableCell>
                            <TableCell
                              className={cn(
                                tableClasses.cell,
                                "whitespace-nowrap",
                              )}
                            >
                              {formatDate(ligne.created_at)}
                            </TableCell>
                            <TableCell
                              className={cn(tableClasses.cell, "text-end")}
                            >
                              <CompteMenu
                                compte={ligne}
                                isSelf={isSelf}
                                onAction={(next) =>
                                  openDialog({ type: next, compte: ligne })
                                }
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination
                  page={currentPage}
                  total={filtres.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>

          <CompteFormDialog
            open={dialogOpen && (type === "create" || type === "edit")}
            onOpenChange={setDialogOpen}
            compte={type === "edit" ? compte : null}
            roles={roles}
            zones={data.zones}
            responsables={data.responsables}
            onSaved={changed}
          />
          <MotDePasseDialog
            open={dialogOpen && type === "motDePasse"}
            onOpenChange={setDialogOpen}
            compte={compte}
            onDone={changed}
          />
          <StatutDialog
            open={dialogOpen && type === "statut"}
            onOpenChange={setDialogOpen}
            compte={compte}
            commercial={
              data.commerciaux.find((item) => item.id === compte?.id) ?? null
            }
            onDone={changed}
          />
          <CorbeilleDialog
            open={dialogOpen && type === "corbeille"}
            onOpenChange={setDialogOpen}
            compte={compte}
            onDone={changed}
          />
        </>
      )}
    </>
  );
}
