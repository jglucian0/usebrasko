/**
 * Varredura estática (sem banco) que procura `update(tabela)` e `delete(tabela)` de tabelas de negócio SEM mencionar a
 * loja (`tenantId`/`tenant_id`) no mesmo comando. Serve de rede de segurança no lugar do RLS, que o driver HTTP do Neon
 * não comporta: um comando novo sem filtro de loja só entra se alguém justificar na lista de exceções do teste.
 *
 * As leituras (`.from(tabela)`) seguem a mesma regra, olhando do `from` em diante (citar `tenantId` só na lista de
 * colunas não conta).
 *
 * É uma heurística de texto, não uma prova. Limites conhecidos: só vê o nome da tabela direto (não vê alias, SQL cru nem
 * tabela que entra só por join); aceita a menção a `tenantId` em qualquer lugar do trecho (não prova que está no
 * `where`); e o filtro guardado em variável fora do comando aparece como acusação (vai para a lista, com motivo).
 */

/** Nomes (export) das tabelas do schema do Drizzle que têm a coluna `tenant_id`. */
export function tenantTablesOf(schemaSource: string): Set<string> {
  const starts: { name: string; at: number }[] = [];
  const declaration = /export const (\w+) = pgTable\(/g;
  let match: RegExpExecArray | null;
  while ((match = declaration.exec(schemaSource))) starts.push({ name: match[1], at: match.index });

  const tables = new Set<string>();
  starts.forEach((start, index) => {
    const block = schemaSource.slice(start.at, index + 1 < starts.length ? starts[index + 1].at : schemaSource.length);
    if (/["']tenant_id["']/.test(block)) tables.add(start.name);
  });
  return tables;
}

export type UnscopedWrite = { operation: "update" | "delete"; table: string; line: number };

/** Fim do comando que começa em `from`: `;` ou `,` fora de parênteses, ou o fechamento do que o contém. */
function statementEnd(source: string, from: number): number {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    const char = source[i];
    if (char === "(" || char === "[" || char === "{") depth++;
    else if (char === ")" || char === "]" || char === "}") {
      depth--;
      if (depth < 0) return i;
    } else if ((char === ";" || char === ",") && depth <= 0) return i;
  }
  return source.length;
}

export function findUnscopedWrites(source: string, tenantTables: Set<string>): UnscopedWrite[] {
  const found: UnscopedWrite[] = [];
  const call = /\b(update|delete)\(\s*(\w+)\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = call.exec(source))) {
    const [, operation, table] = match;
    if (!tenantTables.has(table)) continue;
    const statement = source.slice(match.index, statementEnd(source, match.index));
    if (/tenantId|tenant_id/.test(statement)) continue;
    found.push({ operation: operation as "update" | "delete", table, line: source.slice(0, match.index).split("\n").length });
  }
  return found;
}

export type UnscopedRead = { table: string; line: number };

export function findUnscopedReads(source: string, tenantTables: Set<string>): UnscopedRead[] {
  const found: UnscopedRead[] = [];
  const call = /\.from\(\s*(\w+)\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = call.exec(source))) {
    const table = match[1];
    if (!tenantTables.has(table)) continue;
    const statement = source.slice(match.index, statementEnd(source, match.index));
    if (/tenantId|tenant_id/.test(statement)) continue;
    found.push({ table, line: source.slice(0, match.index).split("\n").length });
  }
  return found;
}
