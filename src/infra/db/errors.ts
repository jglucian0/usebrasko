/**
 * Violação de unicidade do Postgres (SQLSTATE 23505), em qualquer driver. O Drizzle embrulha o erro do driver
 * em `DrizzleQueryError` com o original em `cause`: o código só aparece ali, então percorremos a cadeia.
 */
export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    if ((current as { code?: unknown }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Tabela inexistente (SQLSTATE 42P01): migração ainda não aplicada neste ambiente. Percorre `cause` como acima.
 * Serve para telas que dependem de uma tabela opcional degradarem em vez de derrubar a página inteira.
 */
export function isUndefinedTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    if ((current as { code?: unknown }).code === "42P01") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
