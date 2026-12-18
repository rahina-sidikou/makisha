import { CompteAvatar } from "@/components/shared/comptes/compte-avatar";
import { StatutBadge } from "@/components/shared/comptes/statut-badge";
import { SortableHeader } from "@/components/shared/sortable-header";
import { tableClasses } from "@/components/shared/table-classes";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { commercialPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { Commercial } from "@/lib/comptes";
import { cn } from "@/utils";
import {
  formatDepuis,
  formatHeure,
  formatMontant,
  formatTelephone,
} from "@/utils/format";
import { Link } from "react-router";
import { CommercialMenu } from "./commercial-menu";
import {
  avancement,
  formatPourcentage,
  type CommercialAction,
  type Sort,
  type SortKey,
} from "./data";

interface CommerciauxTableProps {
  commerciaux: Commercial[];
  isAdmin: boolean;
  sort: Sort;
  onSort: (key: SortKey) => void;
  onAction: (action: CommercialAction) => void;
}

/** Le tableau des commerciaux : une ligne par personne, avec ses chiffres du mois. */
export function CommerciauxTable({
  commerciaux,
  isAdmin,
  sort,
  onSort,
  onAction,
}: CommerciauxTableProps) {
  const t = useTranslations("commerciaux");
  const tCommon = useTranslations("common");

  const sortable = (key: SortKey, label: string, end = false) => (
    <SortableHeader
      label={label}
      sortLabel={t("sortBy", { column: label })}
      active={sort.key === key}
      descending={sort.descending}
      end={end}
      onSort={() => onSort(key)}
    />
  );

  return (
    <div className="relative max-w-full overflow-x-auto">
      <Table className="">
        <TableHeader className={tableClasses.head}>
          <TableRow>
            {sortable("nom", t("columns.commercial"))}
            <TableCell isHeader className={tableClasses.headCell}>
              {t("columns.phone")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("columns.zone")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("columns.supervisor")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("columns.status")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("columns.day")}
            </TableCell>
            {sortable("activite", t("columns.lastActivity"))}
            {sortable("ca", t("columns.caMonth"), true)}
            {sortable("objectif", t("columns.objective"))}
            <TableCell isHeader className={tableClasses.headCell}>
              <span className="sr-only">{tCommon("actions")}</span>
            </TableCell>
          </TableRow>
        </TableHeader>

        <TableBody className={tableClasses.body}>
          {commerciaux.map((commercial) => {
            const progression = avancement(
              commercial.ca_mois,
              commercial.objectif_ca,
            );

            return (
              <TableRow key={commercial.id}>
                <TableCell className={tableClasses.cell}>
                  <div className="flex items-center gap-3">
                    <CompteAvatar
                      nom={commercial.nom_complet}
                      photoUrl={commercial.photo_url}
                      muted={!commercial.actif || commercial.deleted_at !== null}
                    />
                    <div className="min-w-0">
                      <Link
                        to={commercialPath(commercial.id)}
                        className="block font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                      >
                        {commercial.nom_complet}
                      </Link>
                      {commercial.code_agent && (
                        <span className={cn("text-xs", tableClasses.muted)}>
                          {commercial.code_agent}
                        </span>
                      )}
                    </div>
                  </div>
                </TableCell>

                <TableCell
                  className={cn(tableClasses.cell, "whitespace-nowrap")}
                >
                  {commercial.telephone
                    ? formatTelephone(commercial.telephone)
                    : "—"}
                </TableCell>

                <TableCell
                  className={cn(tableClasses.cell, "whitespace-nowrap")}
                >
                  {commercial.zone_nom ? (
                    <>
                      {commercial.zone_nom}
                      {commercial.region_nom &&
                        commercial.region_nom !== commercial.zone_nom && (
                          <span
                            className={cn("block text-xs", tableClasses.muted)}
                          >
                            {commercial.region_nom}
                          </span>
                        )}
                    </>
                  ) : (
                    <span className={tableClasses.muted}>{t("noZone")}</span>
                  )}
                </TableCell>

                <TableCell
                  className={cn(tableClasses.cell, "whitespace-nowrap")}
                >
                  {commercial.superviseur_nom ?? (
                    <span className={tableClasses.muted}>
                      {t("noSupervisor")}
                    </span>
                  )}
                </TableCell>

                <TableCell className={tableClasses.cell}>
                  <StatutBadge
                    actif={commercial.actif}
                    deletedAt={commercial.deleted_at}
                    motDePasseProvisoire={commercial.mot_de_passe_provisoire}
                  />
                </TableCell>

                <TableCell
                  className={cn(tableClasses.cell, "whitespace-nowrap")}
                >
                  {commercial.journee_en_cours &&
                  commercial.journee_debut_le ? (
                    <Badge size="sm" color="info">
                      {t("day.running", {
                        time: formatHeure(commercial.journee_debut_le),
                      })}
                    </Badge>
                  ) : (
                    <span className={tableClasses.muted}>
                      {t("day.notStarted")}
                    </span>
                  )}
                </TableCell>

                <TableCell
                  className={cn(tableClasses.cell, "whitespace-nowrap")}
                >
                  {commercial.derniere_activite ? (
                    formatDepuis(commercial.derniere_activite)
                  ) : (
                    <span className={tableClasses.muted}>{t("never")}</span>
                  )}
                </TableCell>

                <TableCell
                  className={cn(
                    tableClasses.cell,
                    "text-end font-medium whitespace-nowrap text-gray-800 tabular-nums dark:text-white/90",
                  )}
                >
                  {formatMontant(commercial.ca_mois)}
                </TableCell>

                <TableCell className={tableClasses.cell}>
                  {progression === null ? (
                    <span className={cn("whitespace-nowrap", tableClasses.muted)}>
                      {t("noObjective")}
                    </span>
                  ) : (
                    <div className="flex w-36 items-center gap-2.5">
                      <Progress
                        value={Math.min(progression, 100)}
                        aria-label={t("columns.objective")}
                        className="flex-1"
                      />
                      <span className="w-12 text-end text-sm font-medium whitespace-nowrap tabular-nums">
                        {formatPourcentage(progression)}
                      </span>
                    </div>
                  )}
                </TableCell>

                <TableCell className={cn(tableClasses.cell, "text-end")}>
                  <CommercialMenu
                    commercial={commercial}
                    isAdmin={isAdmin}
                    showView
                    onAction={(type) => onAction({ type, commercial })}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
