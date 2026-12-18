import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { commandePath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { Commande } from "@/lib/commandes";
import { cn } from "@/utils";
import { formatDate, formatMontant } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import { PaiementBadge, StatutCommandeBadge } from "./badges";

interface TableCommandesProps {
  commandes: Commande[];
  /** Sur la fiche d'un commercial on montre le revendeur, et inversement. */
  colonne: "revendeur" | "commercial";
}

/** Les commandes d'un commercial ou d'un revendeur, les plus récentes d'abord. */
export function TableCommandes({ commandes, colonne }: TableCommandesProps) {
  const t = useTranslations("commandes");
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(commandes.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = commandes.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <>
      <div className="relative max-w-full overflow-x-auto">
        <Table>
          <TableHeader className={tableClasses.head}>
            <TableRow>
              {(["numero", colonne, "statut"] as const).map((cle) => (
                <TableCell key={cle} isHeader className={tableClasses.headCell}>
                  {t(`colonnes.${cle}`)}
                </TableCell>
              ))}
              <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.total")}</TableCell>
              <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.reste")}</TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className={tableClasses.body}>
            {visibles.map((c) => {
              const ouverte = c.statut !== "devis" && c.statut !== "annulee";
              return (
                <TableRow key={c.id}>
                  <TableCell className={tableClasses.cell}>
                    <Link
                      to={commandePath(c.id)}
                      className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                    >
                      {c.numero}
                    </Link>
                    <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>{formatDate(c.date_commande)}</p>
                  </TableCell>
                  <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                    {colonne === "revendeur"
                      ? c.revendeur_nom
                      : (c.agent_nom ?? <span className={tableClasses.muted}>{t("bureau")}</span>)}
                  </TableCell>
                  <TableCell className={tableClasses.cell}>
                    <StatutCommandeBadge statut={c.statut} />
                  </TableCell>
                  <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                    {formatMontant(c.montant_total)}
                  </TableCell>
                  <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                    {ouverte ? (
                      <>
                        <p>{formatMontant(c.reste_du)}</p>
                        <PaiementBadge statut={c.statut_paiement} enRetard={c.en_retard} />
                      </>
                    ) : (
                      <span className={tableClasses.muted}>—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {commandes.length > PAGE_SIZE && (
        <TablePagination page={currentPage} total={commandes.length} onPageChange={setPage} />
      )}
    </>
  );
}
