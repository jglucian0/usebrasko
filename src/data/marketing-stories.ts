/**
 * "Histórias reais" da home: vídeos de clientes.
 *
 * COMO PUBLICAR UM VÍDEO
 * 1. Grave na vertical (9:16), em MP4. Mire em até 10 MB por vídeo.
 * 2. Salve em `public/stories/` (ou no CDN de mídia) o vídeo e uma imagem de capa.
 * 3. Troque um item abaixo, por exemplo:
 *    { tag: "Pizzaria", store: "Nome da loja", video: "/stories/nome-da-loja.mp4", poster: "/stories/nome-da-loja.webp" }
 *
 * Só publique com autorização escrita de uso de imagem. `tag` com resultado ("+30% vendas") só com número comprovado.
 * Itens sem `video` aparecem como espaço reservado; quando houver ao menos um vídeo, os reservados somem.
 */
export type Story = { tag: string; store?: string; video?: string; poster?: string };

export const STORIES_SECTION = {
  eyebrow: "Histórias reais",
  /* O trecho entre *asteriscos* vai na segunda linha, em laranja. */
  title: "O balcão é seu. *O delivery também.*",
  text: "Donos de restaurante contando como é cuidar do próprio canal, do primeiro pedido ao cliente que volta.",
  emptyText: "Em breve, donos que usam a Brasko mostram aqui o dia a dia no próprio canal.",
  placeholder: "Vídeo em breve",
};

export const STORIES: Story[] = [
  { tag: "Hamburgueria" },
  { tag: "Pizzaria" },
  { tag: "Cafeteria" },
  { tag: "Açaiteria" },
  { tag: "Restaurante" },
  { tag: "Lanchonete" },
  { tag: "Delivery" },
];
