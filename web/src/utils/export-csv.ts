import { format } from "date-fns";

type Cell = string | number | null | undefined;

// Un tableur lit une cellule qui commence ainsi comme une formule.
const FORMULA_START = /^[=+\-@\t\r]/;

const toCell = (value: Cell) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);

  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/**
 * Télécharge un fichier CSV lisible par Excel (point-virgule, UTF-8).
 * Le nom du fichier reçoit la date du jour : « commerciaux-2026-12-18.csv ».
 */
export function exportCsv(name: string, headers: string[], rows: Cell[][]) {
  const content = [headers, ...rows]
    .map((row) => row.map(toCell).join(";"))
    .join("\r\n");

  const url = URL.createObjectURL(
    new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${format(new Date(), "yyyy-MM-dd")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
