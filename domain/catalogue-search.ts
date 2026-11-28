/**
 * Monster catalogue matching shared by the server's local 5etools copy and the
 * browser's dnd5e.lamagra.link search, so both sources find the same monsters
 * for the same query.
 */

/** Most monsters one catalogue search returns. */
export const CATALOGUE_RESULT_LIMIT = 50;
/** Shortest query, after trimming, that searches. */
export const CATALOGUE_MIN_QUERY = 2;
/** File names 5etools uses for bestiary books, e.g. `bestiary-mm.json`. */
export const BESTIARY_FILE_PATTERN = /^bestiary-[a-z0-9_-]+\.json$/i;

/** Case- and space-insensitive identity of a monster within a catalogue. */
export function catalogueKey(name: string, source: string): string {
  return `${name.trim()}::${source.trim()}`.toLowerCase();
}

/** The lowercase text a query is matched against. */
export function catalogueSearchText(name: string, source: string): string {
  return `${name} ${source}`.toLowerCase();
}

/**
 * The normalized search term (trimmed, lowercase, at most `maxLength`
 * characters), or null when the query is too short to search.
 */
export function catalogueTerm(
  query: string,
  maxLength = Number.POSITIVE_INFINITY,
): string | null {
  const term = query.trim().toLowerCase().slice(0, maxLength);
  return term.length < CATALOGUE_MIN_QUERY ? null : term;
}

/** The first `CATALOGUE_RESULT_LIMIT` items whose search text contains `term`. */
export function matchCatalogue<T extends { name: string; source: string }>(
  term: string | null,
  items: readonly T[],
  searchText: (item: T) => string = (item) =>
    catalogueSearchText(item.name, item.source),
): T[] {
  if (term === null) return [];
  const matches: T[] = [];
  for (const item of items) {
    if (!searchText(item).includes(term)) continue;
    matches.push(item);
    if (matches.length === CATALOGUE_RESULT_LIMIT) break;
  }
  return matches;
}
