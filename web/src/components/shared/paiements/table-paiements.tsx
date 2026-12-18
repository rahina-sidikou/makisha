import { tableClasses } from "@/components/shared/table-classes";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useTranslations } from "@/i18n";
import type { Paiement } from "@/lib/paiements";
import { cn } from "@/utils";
import { formatDateHeure, formatMontant } from "@/utils/format";
import { StatutPaiementBadge } from "./badges";

interface TablePaiementsProps {
  paiements: Paiement[];
  onOuvrir: (id: string) => void;
  /** Sur la fiche d'un revendeur, sa colonne est inutile. */
  sansRevendeur?: boolean;
}

/** Les encaissements : reçu, revendeur, montant, mode, qui, statut. */
export function TablePaiements({ paiements, onOuvrir, sansRevendeur = false }: TablePaiementsProps) {
  const t = useTranslations("paiements.colonnes");
  return (
    <div className="relative max-w-full overflow-x-auto">
      <Table>
        <TableHeader className={tableClasses.head}>
          <TableRow>
            <TableCell isHeader className={tableClasses.headCell}>{t("recu")}</TableCell>
            {!sansRevendeur && <TableCell isHeader className={tableClasses.headCell}>{t("revendeur")}</TableCell>}
            <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("montant")}</TableCell>
            <TableCell isHeader className={tableClasses.headCell}>{t("mode")}</TableCell>
            <TableCell isHeader className={tableClasses.headCell}>{t("par")}</TableCell>
            <TableCell isHeader className={tableClasses.headCell}>{t("statut")}</TableCell>
          </TableRow>
        </TableHeader>
        <TableBody className={tableClasses.body}>
          {paiements.map((p) => (
            <TableRow key={p.id}>
              <TableCell className={tableClasses.cell}>
                <button
                  type="button"
                  onClick={() => onOuvrir(p.id)}
                  className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                >
                  {p.numero ?? "—"}
                </button>
                <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>{formatDateHeure(p.encaisse_le)}</p>
              </TableCell>
              {!sansRevendeur && (
                <TableCell className={tableClasses.cell}>
                  <p className="whitespace-nowrap">{p.revendeur_nom}</p>
                  <p className={cn("text-xs", tableClasses.muted)}>{p.zone_nom ?? "—"}</p>
                </TableCell>
              )}
              <TableCell className={cn(tableClasses.cell, "text-end font-medium whitespace-nowrap tabular-nums")}>
                {formatMontant(p.montant)}
              </TableCell>
              <TableCell className={tableClasses.cell}>
                <p className="whitespace-nowrap">{p.mode_libelle}</p>
                {p.reference_transaction && <p className={cn("text-xs", tableClasses.muted)}>{p.reference_transaction}</p>}
              </TableCell>
              <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                {p.par_commercial ? p.encaisse_par_nom : t("bureau")}
              </TableCell>
              <TableCell className={tableClasses.cell}>
                <StatutPaiementBadge statut={p.statut} />
                {p.statut === "rejete" && p.motif_rejet && (
                  <p className={cn("mt-1 max-w-48 text-xs", tableClasses.muted)}>{p.motif_rejet}</p>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
