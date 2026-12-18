/** Mise en forme commune des tableaux de liste. */
export const tableClasses = {
  head: "border-b border-gray-200 dark:border-gray-800",
  headCell:
    "px-5 py-3 text-start text-xs font-medium whitespace-nowrap text-gray-500 dark:text-gray-400",
  body: "divide-y divide-gray-200 dark:divide-gray-800",
  cell: "px-5 py-3.5 text-start text-sm text-gray-700 dark:text-gray-300",
  /** Texte secondaire : valeur absente, précision sous le nom. */
  muted: "text-gray-500 dark:text-gray-400",
} as const;
