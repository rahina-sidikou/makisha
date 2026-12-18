import { tableClasses } from "@/components/shared/table-classes";
import { TableCell } from "@/components/ui/table";
import { ArrowDownIcon, ArrowUpIcon, ChevronUpDownIcon } from "@/icons";
import { cn } from "@/utils";

interface SortableHeaderProps {
  label: string;
  /** Nom du bouton pour les lecteurs d'écran : « Trier par : … ». */
  sortLabel: string;
  active: boolean;
  descending: boolean;
  end?: boolean;
  onSort: () => void;
}

/** Titre de colonne cliquable qui trie le tableau. */
export function SortableHeader({
  label,
  sortLabel,
  active,
  descending,
  end = false,
  onSort,
}: SortableHeaderProps) {
  const Icon = !active ? ChevronUpDownIcon : descending ? ArrowDownIcon : ArrowUpIcon;

  return (
    <TableCell
      isHeader
      className={cn(tableClasses.headCell, end && "text-end")}
      aria-sort={active ? (descending ? "descending" : "ascending") : undefined}
    >
      <button
        type="button"
        onClick={onSort}
        aria-label={sortLabel}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 rounded-sm outline-hidden hover:text-gray-700 focus-visible:ring-3 focus-visible:ring-brand-500/20 dark:hover:text-gray-200",
          active && "text-gray-800 dark:text-white/90",
        )}
      >
        {label}
        <Icon className="size-3.5" />
      </button>
    </TableCell>
  );
}
