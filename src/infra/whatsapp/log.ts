/**
 * Resumo de erro seguro para log (LGPD).
 * As mensagens de erro do drizzle trazem uma linha `params: ...` com os valores da query
 * (telefone, texto do cliente, CPF). Aqui só sobra nome, código e a 1ª linha (a SQL com placeholders).
 */
export function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "erro desconhecido";
  const e = error as Error & { code?: string; cause?: { code?: string } };
  const code = e.code ?? e.cause?.code;
  const firstLine = error.message.split("\n")[0].slice(0, 900);
  return `${error.name}${code ? ` [${code}]` : ""}: ${firstLine}`;
}

/**
 * Motivo curto de uma falha de ENVIO para guardar no registro (aparece na tela de Falhas). Erro da Meta vira
 * "Meta #código: mensagem" (o corpo já vem sem token e com telefones mascarados); o resto, o resumo seguro do erro.
 */
export function sendErrorReason(error: unknown): string {
  const e = error as { errorBody?: unknown; code?: unknown; status?: unknown } | null;
  if (e && typeof e.errorBody === "string") {
    let detail = "";
    try {
      const parsed = JSON.parse(e.errorBody) as { error?: { message?: string; error_data?: { details?: string } } };
      detail = parsed.error?.error_data?.details || parsed.error?.message || "";
    } catch {
      detail = e.errorBody;
    }
    const code = typeof e.code === "number" ? `#${e.code}` : typeof e.status === "number" ? `HTTP ${e.status}` : "";
    return `Meta ${code}: ${detail}`.replace(/\s+/g, " ").trim().slice(0, 220);
  }
  return errorSummary(error).slice(0, 220);
}
