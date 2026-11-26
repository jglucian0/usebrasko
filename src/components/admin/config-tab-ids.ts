export type ConfigTab = "loja" | "bot" | "impressao" | "salao" | "equipe";

export const CONFIG_TAB_IDS: readonly ConfigTab[] = ["loja", "bot", "impressao", "salao", "equipe"];

/** Lê o `?aba=` da URL; qualquer valor desconhecido cai em "loja". Módulo sem "use client" para o servidor poder usar. */
export function parseConfigTab(value: unknown): ConfigTab {
  return CONFIG_TAB_IDS.find((id) => id === value) ?? "loja";
}
