import type { CitySuggestion } from "@/core/delivery/city";

/** Busca cidades no servidor (só painel). Lança Error com mensagem para o usuário quando o serviço de mapas está fora. */
export async function fetchCities(query: string, signal?: AbortSignal): Promise<CitySuggestion[]> {
  const res = await fetch(`/api/admin/cities?q=${encodeURIComponent(query)}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error("Não foi possível buscar cidades agora. Tente de novo.");
  const data = (await res.json()) as { results?: CitySuggestion[] };
  return data.results ?? [];
}
