const sansAccents = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Vrai si la recherche se retrouve dans l'un des textes (sans tenir compte des
 * accents ni des majuscules) ou dans le numéro de téléphone.
 */
export function matchesSearch(
  search: string,
  texts: (string | null)[],
  telephone: string | null = null,
) {
  const needle = sansAccents(search.trim());
  if (!needle) return true;

  if (texts.some((text) => text && sansAccents(text).includes(needle))) {
    return true;
  }

  const digits = needle.replace(/\s/g, "");
  return /^\+?\d+$/.test(digits) && (telephone ?? "").includes(digits);
}
