/**
 * Fluxo de pedidos da demonstração do painel no site: as três colunas do quadro real e o contador do histórico. Regra
 * pura; clientes, endereços e valores são fictícios (em centavos).
 */
/** Mesmos títulos e textos de coluna vazia do quadro real do painel. */
export const DEMO_COLUMNS = [
  { title: "Novos", empty: "Aguardando novos pedidos" },
  { title: "Na Chapa", empty: "Nada na chapa agora" },
  { title: "Em Rota / Pronto", empty: "Nenhum pedido em rota, pronto ou p/ servir" },
] as const;

export const DEMO_FILTERS = ["Todos", "Entrega", "Retirada", "Mesa"] as const;
export type DemoFilter = (typeof DEMO_FILTERS)[number];

export type DemoCard = {
  number: number;
  type: Exclude<DemoFilter, "Todos">;
  /** Hora do pedido e minutos decorridos, como no cartão. */
  time: string;
  minutes: number;
  /** Salão não tem cliente: mostra a mesa e o garçom. */
  customer?: string;
  waiter?: string;
  address?: string;
  items: { name: string; addons?: string }[];
  notes?: string;
  /** Mesmos nomes de pagamento do painel. */
  payment: "PIX" | "Cartão online" | "Cartão na entrega" | "Dinheiro";
  totalCents: number;
  /** Índice em DEMO_COLUMNS. */
  column: number;
  /** Destaque só da demonstração do site: cliente que voltou pela régua da Malu. */
  recovered?: boolean;
};

export type DemoPipeline = { cards: DemoCard[]; history: number; nextNumber: number };

type Template = Omit<DemoCard, "number" | "minutes" | "column">;

const INCOMING: Template[] = [
  { type: "Entrega", time: "20:52", customer: "Bruna Alves", address: "Rua das Palmeiras, 48 • Centro", items: [{ name: "1x Combo da casa + Refri lata" }], payment: "PIX", totalCents: 5290 },
  { type: "Retirada", time: "20:55", customer: "Caio Nunes", items: [{ name: "1x X-Salada" }, { name: "1x Batata da casa" }], payment: "Cartão online", totalCents: 4400 },
  { type: "Mesa", time: "20:58", waiter: "Ana", items: [{ name: "2x Smash Duplo" }], payment: "Cartão na entrega", totalCents: 6980 },
];

export const INITIAL_PIPELINE: DemoPipeline = {
  history: 2,
  nextNumber: 107,
  cards: [
    { number: 103, type: "Retirada", time: "20:18", minutes: 27, customer: "Júlia Prado", items: [{ name: "1x Smash Duplo + Coca-Cola 350ml" }], payment: "PIX", totalCents: 3990, column: 2 },
    {
      number: 104,
      type: "Entrega",
      time: "20:29",
      minutes: 16,
      customer: "Rafael Lima",
      address: "Avenida Central, 845 • Jardim das Flores",
      items: [{ name: "1x X-Salada + Batata + Refri 350ml" }],
      notes: "Pagamento: cartão de CRÉDITO na máquina.",
      payment: "Cartão na entrega",
      totalCents: 5098,
      column: 1,
    },
    { number: 102, type: "Mesa", time: "20:24", minutes: 21, waiter: "Ana", items: [{ name: "2x X-Egg" }, { name: "1x Batata da casa" }], payment: "Cartão na entrega", totalCents: 7260, column: 1 },
    { number: 105, type: "Retirada", time: "20:41", minutes: 4, customer: "Pedro Martins", items: [{ name: "1x X-Bacon" }, { name: "2x Suco natural" }], payment: "PIX", totalCents: 6190, column: 0, recovered: true },
    {
      number: 106,
      type: "Entrega",
      time: "20:45",
      minutes: 0,
      customer: "Marina Souza",
      address: "Rua das Flores, 120 • Centro",
      items: [{ name: "2x Smash Duplo", addons: "Bacon, Cheddar extra" }],
      payment: "PIX",
      totalCents: 8780,
      column: 0,
    },
  ],
};

/** Texto do botão que avança o cartão, como no painel. */
export function advanceActionLabel(card: Pick<DemoCard, "column" | "type">): string {
  if (card.column === 0) return "Aceitar Pedido";
  if (card.column === 1) return "Pronto / Despachar";
  if (card.type === "Mesa") return "Marcar como servido";
  return card.type === "Retirada" ? "Concluir Retirada" : "Concluir Entrega";
}

/** Cartões da coluna no filtro escolhido; como no painel, o mais antigo vem primeiro. */
export function columnCards(state: DemoPipeline, column: number, filter: DemoFilter = "Todos"): DemoCard[] {
  return state.cards.filter((c) => c.column === column && (filter === "Todos" || c.type === filter)).sort((a, b) => a.number - b.number);
}

export const columnTotalCents = (cards: readonly DemoCard[]) => cards.reduce((sum, c) => sum + c.totalCents, 0);

/** Avança o cartão uma coluna; da última ele sai do quadro e vai para o histórico do dia. */
export function advanceCard(state: DemoPipeline, number: number): DemoPipeline {
  const card = state.cards.find((c) => c.number === number);
  if (!card) return state;
  const rest = state.cards.filter((c) => c.number !== number);
  if (card.column >= DEMO_COLUMNS.length - 1) return { ...state, cards: rest, history: state.history + 1 };
  return { ...state, cards: [...rest, { ...card, column: card.column + 1 }] };
}

export function receiveCard(state: DemoPipeline): DemoPipeline {
  const template = INCOMING[state.nextNumber % INCOMING.length];
  return { ...state, nextNumber: state.nextNumber + 1, cards: [...state.cards, { ...template, number: state.nextNumber, minutes: 0, column: 0 }] };
}
