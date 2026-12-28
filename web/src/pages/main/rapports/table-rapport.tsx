import { tableClasses } from "@/components/shared/table-classes";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useTranslations } from "@/i18n";
import type { Colonne, Ligne, Tableau } from "@/lib/rapports";
import { cn } from "@/utils";
import { estNumerique, useMiseEnForme } from "./mise-en-forme";

/** Le tableau d'un rapport, avec sa ligne de total. */
export function TableRapport({ tableau, imprimable = false }: { tableau: Tableau; imprimable?: boolean }) {
  const t = useTranslations("rapports");
  const { titre, texte } = useMiseEnForme();
  const cellule = (c: Colonne, l: Ligne, gras = false) => (
    <TableCell
      key={c.cle}
      className={cn(
        imprimable ? "border-b border-gray-200 px-2 py-1.5 text-[11px]" : tableClasses.cell,
        estNumerique(c) ? "text-end whitespace-nowrap tabular-nums" : c.format === "motifs" ? "min-w-48" : "whitespace-nowrap",
        gras && "font-semibold",
        c.format === "evolution" && l[c.cle] !== null && l[c.cle] !== undefined &&
          (Number(l[c.cle]) >= 0 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"),
      )}
    >
      {texte(c, l[c.cle])}
    </TableCell>
  );

  return (
    <div className={imprimable ? "" : "relative max-w-full overflow-x-auto"}>
      <Table className={imprimable ? "w-full border-collapse" : undefined}>
        <TableHeader className={imprimable ? "border-y border-gray-400" : tableClasses.head}>
          <TableRow>
            {tableau.colonnes.map((c) => (
              <TableCell
                key={c.cle}
                isHeader
                className={cn(
                  imprimable ? "px-2 py-1.5 text-start text-[10px] font-semibold text-gray-600 uppercase" : tableClasses.headCell,
                  estNumerique(c) && "text-end",
                )}
              >
                {titre(c)}
              </TableCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className={imprimable ? undefined : tableClasses.body}>
          {tableau.lignes.map((l, index) => (
            <TableRow key={typeof l.id === "string" ? l.id : typeof l.cle === "string" ? l.cle : index}>{tableau.colonnes.map((c) => cellule(c, l))}</TableRow>
          ))}
          {tableau.total && (
            <TableRow className={imprimable ? "border-t-2 border-gray-400" : "bg-gray-50 dark:bg-white/[0.03]"}>
              {tableau.colonnes.map((c, index) =>
                index === 0 ? (
                  <TableCell key={c.cle} className={cn(imprimable ? "px-2 py-1.5 text-[11px]" : tableClasses.cell, "font-semibold")}>
                    {t("total")}
                  </TableCell>
                ) : c.cle in (tableau.total ?? {}) ? (
                  cellule(c, tableau.total as Ligne, true)
                ) : (
                  <TableCell key={c.cle} className={imprimable ? "px-2 py-1.5" : tableClasses.cell} />
                ),
              )}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
