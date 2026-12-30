export const MAX_SEARCH_QUERY_LENGTH = 80;

/**
 * Normalizes free-text search input by removing ASCII control characters,
 * collapsing repeated whitespace, trimming, and bounding length by Unicode
 * code points so multi-codepoint Tamil strings are never corrupted.
 */
export function normalizeSearchQuery(
  rawQuery: string | null | undefined,
  maxLength = MAX_SEARCH_QUERY_LENGTH
): string {
  if (!rawQuery) {
    return "";
  }

  const cleaned = rawQuery
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return "";
  }

  return Array.from(cleaned).slice(0, maxLength).join("").trim();
}

/**
 * Strips PostgREST `.or()` / `LIKE` metacharacters (`(`, `)`, `,`, `*`, `%`,
 * `_`, `\`, `"`, `'`, `;`) before interpolating a search term into PostgREST
 * filter strings, while preserving Unicode characters and `.` initials.
 */
export function sanitizePostgrestSearchTerm(
  rawQuery: string | null | undefined,
  maxLength = MAX_SEARCH_QUERY_LENGTH
): string {
  const normalized = normalizeSearchQuery(rawQuery, maxLength);
  if (!normalized) {
    return "";
  }

  return normalized
    .replace(/[(),*%_\\"';`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds a PostgREST `.or(...)` filter clause matching student name, parent name,
 * parent phone, student phone, or student code, or returns `null` if empty.
 */
export function buildStudentSearchOrFilter(
  rawQuery: string | null | undefined
): string | null {
  const term = sanitizePostgrestSearchTerm(rawQuery);
  if (!term) {
    return null;
  }

  return [
    `full_name.ilike.%${term}%`,
    `parent_name.ilike.%${term}%`,
    `parent_phone.ilike.%${term}%`,
    `student_phone.ilike.%${term}%`,
    `student_code.ilike.%${term}%`,
  ].join(",");
}
