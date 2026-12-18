import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon } from "@/icons";
import { formatNombre } from "@/utils/format";

export const PAGE_SIZE = 10;

interface TablePaginationProps {
  /** Page affichée, à partir de 1. */
  page: number;
  total: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
}

/** Pied de tableau : « 1 à 10 sur 42 » et les boutons Précédent / Suivant. */
export function TablePagination({
  page,
  total,
  pageSize = PAGE_SIZE,
  onPageChange,
}: TablePaginationProps) {
  const t = useTranslations("pagination");

  if (total === 0) return null;

  const pageCount = Math.ceil(total / pageSize);
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t("range", {
          from: formatNombre(from),
          to: formatNombre(to),
          total: formatNombre(total),
        })}
      </p>

      {pageCount > 1 && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeftIcon data-flip-rtl />
            {t("previous")}
          </Button>
          <span className="px-1 text-sm text-gray-500 tabular-nums dark:text-gray-400">
            {t("page", { page, count: pageCount })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            {t("next")}
            <ChevronRightIcon data-flip-rtl />
          </Button>
        </div>
      )}
    </div>
  );
}
