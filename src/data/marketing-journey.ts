/** Textos das seções de jornada do cliente e integrações da home. Integração que ainda não existe vai com `soon: true`. */
import type { IconName, TitledText } from "./marketing-content";

export const JOURNEY_SECTION: {
  title: string;
  text: string;
  stages: (TitledText & { icon: IconName; points: string[]; event: { label: string; detail: string } })[];
  note: string;
} = {
  title: "Do primeiro oi no WhatsApp *ao cliente que volta*",
  text: "Quatro momentos do mesmo pedido, sem trocar de sistema.",
  stages: [
    {
      icon: "whatsapp",
      title: "Atendimento",
      text: "A Malu recebe e mostra o caminho.",
      points: ["Resposta sem fila", "Entende texto, áudio e imagem", "Tom de voz da sua loja"],
      event: { label: "Cardápio Rápido enviado", detail: "Lucas • agora" },
    },
    {
      icon: "menu",
      title: "Pedido",
      text: "O cliente monta e paga no seu cardápio.",
      points: ["Sem baixar aplicativo", "Frete calculado no mapa", "Pix e cartão na sua conta"],
      event: { label: "Pedido #1048 pago no Pix", detail: "R$ 87,80 • entrega" },
    },
    {
      icon: "kanban",
      title: "Operação",
      text: "A cozinha e a rua recebem na hora.",
      points: ["Comanda impressa", "Quadro em tempo real", "Entregador com rota"],
      event: { label: "Saiu para entrega", detail: "Cliente avisado no WhatsApp" },
    },
    {
      icon: "repeat",
      title: "Retorno",
      text: "O pedido vira o começo do próximo.",
      points: ["Avaliação pós-entrega", "Cashback com validade", "Régua para quem sumiu"],
      event: { label: "Cupom de volta usado", detail: "2º pedido do cliente" },
    },
  ],
  note: "Avisos com dados fictícios.",
};

/**
 * Integração em volta do logo. Quando uma ficar pronta, apague o `soon`: o selo "Em breve" some sozinho.
 * Logotipo (opcional): salve o arquivo oficial em `public/integrations/` e informe o caminho em `logo`
 * (ex.: "/integrations/saipos.svg"). Sem logotipo, aparecem as iniciais de `mark`.
 */
export type OrbitIntegration = { name: string; mark: string; logo?: string; soon?: boolean };

export const INTEGRATIONS: {
  eyebrow: string;
  title: string;
  text: string;
  orbit: OrbitIntegration[];
  alsoTitle: string;
  also: string[];
  note: string;
} = {
  eyebrow: "Integrações",
  title: "Conecta com *tudo* que você *já usa.*",
  text: "Seu pagamento, seu sistema de caixa, seus anúncios e o WhatsApp trabalhando junto com o cardápio. O que está marcado como “Em breve” ainda não está disponível.",
  /* No sentido horário, a partir do topo. */
  orbit: [
    { name: "iFood", mark: "iF", soon: true },
    { name: "99 Food", mark: "99", soon: true },
    { name: "Google Analytics", mark: "GA" },
    { name: "Meta Pixel", mark: "MP" },
    { name: "Google Tag Manager", mark: "TM", soon: true },
    { name: "Saipos", mark: "Sp" },
    { name: "Foody", mark: "Fo", soon: true },
    { name: "Asaas", mark: "As" },
    { name: "WhatsApp", mark: "WA" },
    { name: "Colibri", mark: "Co", soon: true },
  ],
  alsoTitle: "Também já funciona",
  also: ["Inteligência artificial do Google", "Google Maps e Waze", "Impressora térmica", "Extrato do banco", "Notas de compra", "Nota fiscal para o cliente"],
  note: "Algumas integrações exigem conta e configuração no próprio provedor. Nomes e marcas pertencem aos respectivos donos.",
};
