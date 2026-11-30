import { mediaKeyOf, toPlatformMediaUrl } from "./urls";

/**
 * Lógica pura da migração de mídia (bucket antigo -> brasko-media). O script só lista, executa e imprime; todas as
 * decisões (o que copiar, o que pular, que URL reescrever) ficam aqui, testadas. Nunca apaga nem altera o bucket antigo.
 */
export type ObjectInfo = { key: string; size: number };

export type CopyPlan = {
  /** Ausentes no destino: serão copiados com a mesma chave. */
  copy: ObjectInfo[];
  /** Já existem no destino com o mesmo tamanho: nada a fazer (idempotência). */
  alreadyThere: ObjectInfo[];
  /** Existem no destino com tamanho DIFERENTE: não sobrescreve, só avisa. */
  conflicts: Array<ObjectInfo & { destSize: number }>;
  copyBytes: number;
};

export function planCopy(source: ObjectInfo[], destination: ObjectInfo[]): CopyPlan {
  const dest = new Map(destination.map((o) => [o.key, o.size]));
  const plan: CopyPlan = { copy: [], alreadyThere: [], conflicts: [], copyBytes: 0 };
  for (const object of source) {
    // "Pastas" vazias criadas por alguns clientes (chave terminando em /) não são arquivos.
    if (object.key.endsWith("/")) continue;
    const destSize = dest.get(object.key);
    if (destSize === undefined) {
      plan.copy.push(object);
      plan.copyBytes += object.size;
    } else if (destSize === object.size) plan.alreadyThere.push(object);
    else plan.conflicts.push({ ...object, destSize });
  }
  return plan;
}

/**
 * Nova URL para um valor gravado no banco: só reescreve URL do CDN ANTIGO e só se o arquivo já existe no bucket novo
 * (`destKeys`). Qualquer outro valor (URL nova, de outro host, caminho local, vazio) volta como está.
 */
export function rewriteStoredUrl(value: string | null | undefined, destKeys: ReadonlySet<string>): string | null | undefined {
  const next = toPlatformMediaUrl(value);
  if (!value || next === value) return value;
  const key = mediaKeyOf(value);
  return key && destKeys.has(key) ? next : value;
}

export type UrlRow = { id: string; value: string | null };

/** Linhas cuja URL muda (e só elas); as demais ficam fora do UPDATE. */
export function planUrlUpdates(rows: UrlRow[], destKeys: ReadonlySet<string>): Array<{ id: string; from: string; to: string }> {
  const out: Array<{ id: string; from: string; to: string }> = [];
  for (const row of rows) {
    const to = rewriteStoredUrl(row.value, destKeys);
    if (row.value && to && to !== row.value) out.push({ id: row.id, from: row.value, to });
  }
  return out;
}
