export type CardImageSlot = -1 | 0 | 1 | 2;

export type CardImageLoading = {
  loading: "eager" | "lazy";
  fetchPriority: "high" | "auto" | "low";
};

/**
 * Prioridade de download da arte de cada cartão do carrossel da Hero. Só o central é o LCP (alta);
 * os dois vizinhos aparecem no primeiro paint (padrão); os escondidos (slot 2, opacidade 0) não podem
 * disputar banda 4G com o LCP: preguiçosos e de baixa prioridade.
 */
export function cardImageLoading(slot: CardImageSlot): CardImageLoading {
  if (slot === 0) return { loading: "eager", fetchPriority: "high" };
  if (slot === 2) return { loading: "lazy", fetchPriority: "low" };
  return { loading: "eager", fetchPriority: "auto" };
}
