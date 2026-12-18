import { SortableHeader } from "@/components/shared/sortable-header";
import { tableClasses } from "@/components/shared/table-classes";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { revendeurPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { Revendeur } from "@/lib/revendeurs";
import { cn } from "@/utils";
import { formatDate, formatDepuis, formatMontant, formatTelephone } from "@/utils/format";
import { Link } from "react-router";
import type { RevendeurAction, Sort, SortKey } from "./data";
import { EtatBadge, NiveauBadge } from "./etat-badge";
import { RevendeurMenu } from "./revendeur-menu";

interface RevendeursTableProps {
  revendeurs: Revendeur[];
  isAdmin: boolean;
  sort: Sort;
  onSort: (key: SortKey) => void;
  onAction: (action: RevendeurAction) => void;
}

/** Une ligne par point de vente : qui, où, à qui, combien il doit, depuis quand il n'a pas commandé. */
export function RevendeursTable({ revendeurs, isAdmin, sort, onSort, onAction }: RevendeursTableProps) {
  const t = useTranslations("revendeurs");
  const tTypes = useTranslations("revendeurs.form.types");
  const tCommon = useTranslations("common");

  const sortable = (key: SortKey, label: string, end = false) => (
    <SortableHeader
      label={label}
      sortLabel={t("trierPar", { colonne: label })}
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
            {sortable("nom", t("colonnes.revendeur"))}
            <TableCell isHeader className={tableClasses.headCell}>
              {t("colonnes.contact")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("colonnes.zone")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("colonnes.commercial")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>
              {t("colonnes.etat")}
            </TableCell>
            {sortable("encours", t("colonnes.encours"), true)}
            {sortable("derniereCommande", t("colonnes.derniereCommande"))}
            <TableCell isHeader className={tableClasses.headCell}>
              <span className="sr-only">{tCommon("actions")}</span>
            </TableCell>
          </TableRow>
        </TableHeader>

        <TableBody className={tableClasses.body}>
          {revendeurs.map((revendeur) => (
            <TableRow key={revendeur.id}>
              <TableCell className={tableClasses.cell}>
                <Link
                  to={revendeurPath(revendeur.id)}
                  className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                >
                  {revendeur.nom}
                </Link>
                <p className={cn("flex items-center gap-1.5 text-xs whitespace-nowrap", tableClasses.muted)}>
                  {revendeur.code} · {tTypes(revendeur.type_pdv)}
                  <NiveauBadge niveau={revendeur.niveau} />
                </p>
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                <p>{revendeur.nom_gerant ?? "—"}</p>
                <p className={cn("text-xs", tableClasses.muted)}>{formatTelephone(revendeur.telephone)}</p>
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                <p>{revendeur.zone_nom ?? t("sansZone")}</p>
                {revendeur.region_nom && revendeur.region_nom !== revendeur.zone_nom && (
                  <p className={cn("text-xs", tableClasses.muted)}>{revendeur.region_nom}</p>
                )}
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                {revendeur.commercial_nom ?? <span className={tableClasses.muted}>{t("sansCommercial")}</span>}
              </TableCell>
              <TableCell className={tableClasses.cell}>
                <EtatBadge revendeur={revendeur} />
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                <p>{formatMontant(revendeur.encours)}</p>
                {revendeur.en_retard > 0 && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {t("dontRetard", { montant: formatMontant(revendeur.en_retard) })}
                  </p>
                )}
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                <p>
                  {revendeur.derniere_commande_le
                    ? formatDate(revendeur.derniere_commande_le)
                    : t("jamaisCommande")}
                </p>
                <p className={cn("text-xs", tableClasses.muted)}>
                  {revendeur.derniere_visite_le
                    ? t("visite", { depuis: formatDepuis(revendeur.derniere_visite_le) })
                    : t("jamaisVisite")}
                </p>
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "text-end")}>
                <RevendeurMenu
                  revendeur={revendeur}
                  isAdmin={isAdmin}
                  onAction={(type) => onAction({ type, revendeur })}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
