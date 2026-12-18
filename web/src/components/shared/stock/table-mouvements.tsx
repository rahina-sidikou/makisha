import { tableClasses } from "@/components/shared/table-classes";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { commandePath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { ArrowRightIcon } from "@/icons";
import type { Mouvement } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDateHeure, formatQuantite } from "@/utils/format";
import { Link } from "react-router";
import { TypeMouvementBadge } from "./type-mouvement-badge";

interface TableMouvementsProps {
  mouvements: Mouvement[];
  /**
   * Endroit vu par la fiche (commercial, revendeur…) : la quantité est alors
   * signée, + quand le stock y entre, − quand il en sort.
   */
  point?: string;
}

/** Journal des mouvements : quoi, combien, d'où, vers où, qui. */
export function TableMouvements({ mouvements, point }: TableMouvementsProps) {
  const t = useTranslations("stock.mouvements");

  return (
    <div className="relative max-w-full overflow-x-auto">
      <Table>
        <TableHeader className={tableClasses.head}>
          <TableRow>
            {(["date", "type", "produit"] as const).map((cle) => (
              <TableCell key={cle} isHeader className={tableClasses.headCell}>
                {t(`colonnes.${cle}`)}
              </TableCell>
            ))}
            <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>
              {t("colonnes.quantite")}
            </TableCell>
            <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.trajet")}</TableCell>
            <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.par")}</TableCell>
          </TableRow>
        </TableHeader>
        <TableBody className={tableClasses.body}>
          {mouvements.map((m) => {
            const signe = point ? (m.destination_id === point ? 1 : -1) : 0;
            return (
              <TableRow key={m.id}>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{formatDateHeure(m.effectue_le)}</TableCell>
                <TableCell className={tableClasses.cell}>
                  <TypeMouvementBadge type={m.type} />
                </TableCell>
                <TableCell className={tableClasses.cell}>
                  <p className="text-gray-800 dark:text-white/90">{m.produit_nom}</p>
                  <p className={cn("text-xs", tableClasses.muted)}>
                    {m.produit_code}
                    {m.numero_lot && ` · ${t("lot", { numero: m.numero_lot })}`}
                  </p>
                </TableCell>
                <TableCell
                  className={cn(
                    tableClasses.cell,
                    "text-end font-medium whitespace-nowrap tabular-nums",
                    signe > 0 && "text-green-600 dark:text-green-400",
                    signe < 0 && "text-red-600 dark:text-red-400",
                  )}
                >
                  {signe > 0 ? "+" : signe < 0 ? "−" : ""}
                  {formatQuantite(m.quantite, m.unite)}
                </TableCell>
                <TableCell className={tableClasses.cell}>
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span>{m.source_nom ?? t(m.type === "reception" ? "fournisseur" : "dehors")}</span>
                    <ArrowRightIcon data-flip-rtl className="size-3.5 shrink-0 text-gray-400" />
                    <span>{m.destination_nom ?? t("sortie")}</span>
                  </p>
                  {(m.motif || m.commande_numero) && (
                    <p className={cn("text-xs", tableClasses.muted)}>
                      {m.commande_id && m.commande_numero && (
                        <Link to={commandePath(m.commande_id)} className="hover:text-brand-500">
                          {m.commande_numero}
                        </Link>
                      )}
                      {m.commande_numero && m.motif && " · "}
                      {m.motif}
                    </p>
                  )}
                </TableCell>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{m.effectue_par_nom ?? "—"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
