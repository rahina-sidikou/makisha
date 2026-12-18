import { tableClasses } from "@/components/shared/table-classes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { revendeurPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { ArrowLeftRightIcon } from "@/icons";
import type { RevendeurPortefeuille } from "@/lib/comptes";
import { cn } from "@/utils";
import { formatMontant, formatTelephone } from "@/utils/format";
import { Link } from "react-router";

interface FichePortefeuilleProps {
  portefeuille: RevendeurPortefeuille[];
  /** Absent pour un compte à la corbeille : son portefeuille ne bouge plus. */
  onReattribuer?: () => void;
}

const statutColors = {
  actif: "success",
  inactif: "gray",
  suspendu: "error",
} as const;

/** Onglet « Portefeuille » : les revendeurs confiés au commercial. */
export function FichePortefeuille({
  portefeuille,
  onReattribuer,
}: FichePortefeuilleProps) {
  const t = useTranslations("commerciaux.fiche");

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
        <p className="text-base font-medium text-gray-800 dark:text-white/90">
          {t("portfolio.count", { count: portefeuille.length })}
        </p>
        {onReattribuer && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={portefeuille.length === 0}
            onClick={onReattribuer}
          >
            <ArrowLeftRightIcon />
            {t("portfolio.reassign")}
          </Button>
        )}
      </div>

      {portefeuille.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
          {t("portfolio.empty")}
        </p>
      ) : (
        <div className="relative max-w-full overflow-x-auto">
          <Table className="">
            <TableHeader className={tableClasses.head}>
              <TableRow>
                <TableCell isHeader className={tableClasses.headCell}>
                  {t("portfolio.reseller")}
                </TableCell>
                <TableCell isHeader className={tableClasses.headCell}>
                  {t("portfolio.manager")}
                </TableCell>
                <TableCell isHeader className={tableClasses.headCell}>
                  {t("portfolio.phone")}
                </TableCell>
                <TableCell isHeader className={tableClasses.headCell}>
                  {t("portfolio.zone")}
                </TableCell>
                <TableCell isHeader className={tableClasses.headCell}>
                  {t("portfolio.status")}
                </TableCell>
                <TableCell
                  isHeader
                  className={cn(tableClasses.headCell, "text-end")}
                >
                  {t("portfolio.due")}
                </TableCell>
                <TableCell
                  isHeader
                  className={cn(tableClasses.headCell, "text-end")}
                >
                  {t("portfolio.late")}
                </TableCell>
              </TableRow>
            </TableHeader>

            <TableBody className={tableClasses.body}>
              {portefeuille.map((revendeur) => (
                <TableRow key={revendeur.id}>
                  <TableCell className={tableClasses.cell}>
                    <Link
                      to={revendeurPath(revendeur.id)}
                      className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                    >
                      {revendeur.nom}
                    </Link>
                    {revendeur.code && (
                      <p className={cn("text-xs", tableClasses.muted)}>
                        {revendeur.code}
                      </p>
                    )}
                  </TableCell>
                  <TableCell
                    className={cn(tableClasses.cell, "whitespace-nowrap")}
                  >
                    {revendeur.nom_gerant ?? "—"}
                  </TableCell>
                  <TableCell
                    className={cn(tableClasses.cell, "whitespace-nowrap")}
                  >
                    {revendeur.telephone
                      ? formatTelephone(revendeur.telephone)
                      : "—"}
                  </TableCell>
                  <TableCell
                    className={cn(tableClasses.cell, "whitespace-nowrap")}
                  >
                    {revendeur.zone_nom ?? "—"}
                  </TableCell>
                  <TableCell className={tableClasses.cell}>
                    <Badge size="sm" color={statutColors[revendeur.statut]}>
                      {t(`resellerStatus.${revendeur.statut}`)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      tableClasses.cell,
                      "text-end whitespace-nowrap tabular-nums",
                    )}
                  >
                    {formatMontant(revendeur.total_du)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      tableClasses.cell,
                      "text-end whitespace-nowrap tabular-nums",
                      revendeur.total_en_retard > 0 &&
                        "font-medium text-red-600 dark:text-red-400",
                    )}
                  >
                    {formatMontant(revendeur.total_en_retard)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
