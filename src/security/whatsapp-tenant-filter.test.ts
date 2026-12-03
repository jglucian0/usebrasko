/**
 * Trava contra regressão: TODA consulta às tabelas do WhatsApp precisa citar a loja. O banco só garante a loja na
 * gravação (coluna obrigatória); leitura, atualização e exclusão sem filtro misturariam lojas em silêncio.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const QUERY = /\.(from|update|delete)\(\s*whatsapp(Sessions|Messages|InboxBuffer|Followups)\s*\)/g;
/** Formas aceitas de filtrar pela loja (ver `infra/whatsapp/tenant-data.ts`). */
const SCOPED = /tenantId|sessionWhere|sessionAnyWhere|pendingWhere/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.startsWith("migrate-") ? [path] : [];
  });
}

/** A instrução inteira (até o `;` fora de parênteses) e, se o filtro for uma variável `xWhere`/`where`, a declaração dela. */
function statementAt(code: string, start: number): string {
  let depth = 0;
  let end = start;
  for (; end < code.length; end++) {
    const c = code[end];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    if (depth < 0 || (depth === 0 && (c === ";" || c === ","))) break;
  }
  const statement = code.slice(start, end);
  const named = [...statement.matchAll(/\.where\((\w*[wW]here)\)/g)].map((m) => {
    const declared = code.lastIndexOf(`const ${m[1]} =`, start);
    return declared < 0 ? "" : code.slice(declared, code.indexOf(";", declared));
  });
  return [statement, ...named].join("\n");
}

describe("consultas do WhatsApp sempre filtram a loja", () => {
  it("nenhum from/update/delete sem tenant", () => {
    const offenders: string[] = [];
    let found = 0;
    for (const path of sources(SRC)) {
      const code = readFileSync(path, "utf8");
      for (const match of code.matchAll(QUERY)) {
        found++;
        if (!SCOPED.test(statementAt(code, match.index))) offenders.push(`${path.slice(SRC.length + 1)}:${code.slice(0, match.index).split("\n").length}`);
      }
    }
    expect(found).toBeGreaterThan(30);
    expect(offenders).toEqual([]);
  });
});
