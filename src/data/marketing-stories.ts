/**
 * "Histórias reais" da home: carrossel de vídeos verticais.
 *
 * ONDE COLAR OS VÍDEOS EM PRODUÇÃO: no array `STORY_VIDEOS`, abaixo.
 * 1. Grave na vertical (9:16), em MP4. Mire em até 10 MB por vídeo.
 * 2. Salve em `public/stories/` (ou no CDN de mídia) o vídeo e uma imagem de capa.
 * 3. Preencha `videoUrl` (ex.: "/stories/pizzaria.mp4") e `posterUrl` ("/stories/pizzaria.webp"). Ele toca sozinho,
 *    sem som, quando estiver no centro. Endereço de outro site que não seja o CDN de mídia é bloqueado pelo navegador.
 *
 * Só publique com autorização escrita de uso de imagem. Ao preencher `videoUrl`, reescreva `title` e `metricHighlight`
 * sobre aquele cliente, só com resultado que você consiga comprovar. Havendo ao menos um vídeo, os cartões sem vídeo
 * deixam de aparecer. Nos cartões sem vídeo, `metricHighlight` descreve o produto, não um resultado.
 */
export type StoryVideo = {
  id: string;
  title: string;
  segment: string;
  metricHighlight: string | null;
  posterUrl: string | null;
  videoUrl: string | null;
};

export const STORIES_SECTION = {
  eyebrow: "Histórias reais",
  /* O trecho entre *asteriscos* vai na segunda linha, em laranja. */
  title: "O balcão é seu. *O delivery também.*",
  text: "Donos de restaurante contando como é cuidar do próprio canal, do primeiro pedido ao cliente que volta.",
  emptyText: "A rotina de quem cuida do próprio canal, do primeiro pedido ao cliente que volta.",
  placeholder: "Vídeo em gravação",
};

const pending = (id: string, segment: string, title: string, metricHighlight: string): StoryVideo => ({ id, segment, title, metricHighlight, posterUrl: null, videoUrl: null });

export const STORY_VIDEOS: StoryVideo[] = [
  pending("hamburgueria", "Hamburgueria", "O pico de sexta sem comanda perdida", "0% de comissão"),
  pending("pizzaria", "Pizzaria", "O cliente que volta pelo seu canal", "Recompra com a Malu"),
  pending("cafeteria", "Cafeteria", "Um motivo para pedir de novo", "Fidelidade própria"),
  pending("acaiteria", "Açaiteria", "Pedido que começa no WhatsApp", "Atendimento 24/7"),
  pending("restaurante", "Restaurante", "Salão e delivery na mesma fila", "7 frentes em 1"),
  pending("lanchonete", "Lanchonete", "Entrega própria organizada", "Rota e acerto no app"),
  pending("delivery", "Delivery", "Saber quanto sobra no mês", "Do pedido ao lucro"),
];
