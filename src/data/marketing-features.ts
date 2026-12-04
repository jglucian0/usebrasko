/** Textos das páginas /funcionalidades/[slug]. Em títulos, *trecho* sai em destaque. */
import type { FeatureSlug } from "@/core/platform-site/routes";

import type { ArtId, FaqItem, TitledText } from "./marketing-content";

export type FeaturePage = {
  slug: FeatureSlug;
  label: string;
  seoTitle: string;
  seoDescription: string;
  title: string;
  subtitle: string;
  /** Ilustração mostrada no topo da página. */
  art: ArtId;
  highlights: (TitledText & { anchor?: string })[];
  compare: { with: string[]; without: string[] };
  steps: TitledText[];
  faq: FaqItem[];
};

export const FEATURE_PAGES: Record<FeatureSlug, FeaturePage> = {
  whatsapp: {
    slug: "whatsapp",
    label: "Malu & WhatsApp",
    seoTitle: "Malu: atendente com IA no WhatsApp",
    seoDescription: "A Malu entende texto, áudio e imagem, envia o Cardápio Rápido, avisa o pedido, recupera carrinho e chama sua equipe quando precisa.",
    title: "A Malu *vendendo* no pico",
    subtitle: "Ela entende texto, áudio e imagem, envia o Cardápio Rápido com um toque e mantém o cliente informado até a entrega.",
    art: "whatsapp",
    highlights: [
      { title: "Personalidade da sua loja", text: "Nome, estilo, tom de voz, emojis e base de conhecimento." },
      { title: "Cardápio Rápido", text: "Link com a sessão do cliente: ele escolhe e finaliza sem digitar o pedido na conversa." },
      { title: "Recompra automática", text: "Carrinho abandonado, convite ao 2º pedido, resgate de sumidos e aviso de saldo vencendo." },
      { title: "Avaliação pós-entrega", text: "Nota de 1 a 5, com alerta para a equipe quando a experiência foi ruim." },
    ],
    compare: {
      with: ["Resposta imediata", "Preço sempre calculado pelo sistema", "Equipe assume a conversa quando precisa", "Histórico ligado ao atendimento"],
      without: ["Cliente esperando resposta", "Pedido anotado à mão e sujeito a erro", "Robô de botões sem saída", "Conversas soltas no celular"],
    },
    steps: [
      { title: "Conectamos o número", text: "No WhatsApp oficial da Meta, com a nossa equipe junto." },
      { title: "Você ensina a loja", text: "Horários, base de conhecimento e mensagens automáticas." },
      { title: "O cliente chama", text: "Recebe o cardápio e finaliza o pedido." },
      { title: "A cozinha recebe", text: "O pedido aparece no gestor e o cliente é avisado." },
    ],
    faq: [
      { question: "A assistente fecha o pedido por texto?", answer: "O pedido é fechado no Cardápio Rápido, para que itens e valores saiam corretos. A conversa tira dúvidas e leva o cliente até lá." },
      { question: "E se o cliente quiser falar com uma pessoa?", answer: "A assistente pausa e a conversa fica sinalizada para a equipe." },
      { question: "Há custo de mensagem?", answer: "Mensagens fora da janela de 24 horas usam modelos aprovados pela Meta, que podem ser cobrados por ela." },
    ],
  },
  "cardapio-digital": {
    slug: "cardapio-digital",
    label: "Cardápio Digital & Link na Bio",
    seoTitle: "Cardápio digital próprio sem comissão",
    seoDescription: "Cardápio digital com sua marca, 0% de comissão por pedido, Pix e cartão na sua conta, link da bio e domínio próprio.",
    title: "Um cardápio *seu*, no seu endereço",
    subtitle: "O cliente pede direto com a sua marca, marca o endereço no mapa e paga online na sua conta ou na hora.",
    art: "cardapio",
    highlights: [
      { title: "Sua identidade", text: "Nome, logo e cores da sua loja." },
      { title: "Checkout completo", text: "Adicionais, cupons, frete por distância no mapa e Pix ou cartão na conta Asaas da loja." },
      { anchor: "link-na-bio", title: "Link na Bio", text: "Uma página com os seus botões para o Instagram e o WhatsApp." },
      { anchor: "dominio-proprio", title: "Domínio próprio e unidades", text: "Use o seu .com.br. Cada unidade pode ter a própria loja, com endereço, cardápio e painel separados." },
    ],
    compare: {
      with: ["0% de comissão por pedido", "Cliente cadastrado na sua base", "Sua marca em destaque", "Promoções nas suas regras"],
      without: ["Parte de cada venda retida", "Cliente do aplicativo", "Concorrentes na mesma tela", "Cardápio em PDF ou foto"],
    },
    steps: [
      { title: "Cadastre os produtos", text: "Categorias, fotos, preços e adicionais." },
      { title: "Defina entrega e pagamento", text: "Área, taxas, retirada e conta de recebimento." },
      { title: "Divulgue o link", text: "Na bio, no WhatsApp e em QR Code." },
      { title: "Receba pedidos", text: "Direto no gestor, prontos para a cozinha." },
    ],
    faq: [
      { question: "O cliente precisa baixar aplicativo?", answer: "Não. O cardápio abre no navegador do celular." },
      { question: "Posso pausar um produto?", answer: "Sim. Itens indisponíveis saem da venda pelo painel." },
      { question: "Consigo medir meus anúncios?", answer: "Sim. Você cria links e QR Codes com cupom e vê de onde vem cada venda, com Meta Pixel e Google Analytics." },
    ],
  },
  "gestor-pedidos": {
    slug: "gestor-pedidos",
    label: "Pedidos, Salão & Entregas",
    seoTitle: "Pedidos, cozinha, salão, app do garçom e do entregador",
    seoDescription: "Pedidos ao vivo na cozinha, caixa, comanda impressa, Saipos, QR de mesa, app do garçom e app do entregador em um só sistema.",
    title: "Cozinha, balcão e salão *em sincronia*",
    subtitle: "Cada pedido segue um quadro claro, da análise à entrega, com impressão e equipe conectada.",
    art: "pedidos",
    highlights: [
      { title: "Pedidos ao vivo", text: "Toda a equipe vê em que etapa está cada pedido, com pedido de balcão e caixa do dia." },
      { title: "Impressão e Saipos", text: "A comanda sai na sua impressora e, para quem usa Saipos, o pedido vai para lá sozinho." },
      { anchor: "salao", title: "Salão & App do Garçom", text: "QR de mesa, chamar garçom, junção de mesas, conta dividida, reservas e comissão." },
      { anchor: "entregadores", title: "App do Entregador", text: "Turno, fila, bipagem do QR da comanda, rota no Maps ou Waze, despacho em lote e acerto." },
    ],
    compare: {
      with: ["Um quadro para todos os canais", "Comanda sai sozinha", "Garçom lança na mesa", "Acerto de entregadores calculado"],
      without: ["Pedidos espalhados em várias telas", "Papel anotado à mão", "Fila no caixa", "Conta feita na mão no fim da noite"],
    },
    steps: [
      { title: "O pedido entra", text: "Do cardápio, do WhatsApp, da mesa ou do balcão." },
      { title: "A cozinha prepara", text: "Com a comanda impressa e o status atualizado." },
      { title: "Sai para entrega ou mesa", text: "Entregador ou garçom acompanha pelo app." },
      { title: "Fecha e confere", text: "Pagamento registrado e relatórios atualizados." },
    ],
    faq: [
      { question: "Preciso de um computador na cozinha?", answer: "Para imprimir automaticamente, sim: um computador com Windows ligado à impressora. O painel também abre em tablet e celular." },
      { question: "Duas telas imprimem a mesma comanda?", answer: "Não. Cada comanda é reservada antes de imprimir." },
      { question: "O salão é obrigatório?", answer: "Não. É um módulo que você liga quando precisar." },
    ],
  },
  "fidelidade-cupons": {
    slug: "fidelidade-cupons",
    label: "Fidelidade & Cupons",
    seoTitle: "Cashback, pontos e cupons para delivery",
    seoDescription: "Programa de fidelidade com pontos e cashback, cupons com regras e campanhas para o cliente voltar a pedir.",
    title: "O cliente *volta* pelo seu canal",
    subtitle: "Pontos, cashback e cupons com regra, usados no seu próprio canal.",
    art: "fidelidade",
    highlights: [
      { title: "Pontos e cashback", text: "Acúmulo por pedido pago, com níveis e benefícios." },
      { anchor: "cupons", title: "Cupons com regra", text: "Percentual, valor fixo, frete grátis ou brinde, com validade, dia, horário e limite por cliente." },
      { title: "Régua de relacionamento", text: "Convite ao segundo pedido e resgate de quem sumiu." },
      { title: "Links de campanha", text: "Link e QR Code que já aplicam o cupom." },
    ],
    compare: {
      with: ["Benefício que traz o cliente ao seu canal", "Regras definidas por você", "Cupom validado pelo sistema", "Resultado medido"],
      without: ["Desconto bancado para o cliente do app", "Cartão de papel que se perde", "Cupom conferido no olho", "Sem saber o que funcionou"],
    },
    steps: [
      { title: "Ligue o programa", text: "A mecânica é escolhida junto com a nossa equipe." },
      { title: "Crie as regras", text: "Cupons, validade e mínimos." },
      { title: "O cliente acumula", text: "A cada pedido pago." },
      { title: "Ele volta para resgatar", text: "No seu cardápio, sem comissão." },
    ],
    faq: [
      { question: "O desconto pode dar prejuízo?", answer: "Você define pedido mínimo, limites e janelas. Só um cupom vale por pedido." },
      { question: "O cliente pode parar de receber mensagens?", answer: "Sim. O pedido de saída é respeitado." },
      { question: "O saldo vence?", answer: "A validade é configurável e é possível avisar antes do vencimento." },
    ],
  },
  relatorios: {
    slug: "relatorios",
    label: "Financeiro, Estoque & Fiscal",
    seoTitle: "Gestão financeira e relatórios de lucro para delivery",
    seoDescription: "Lucro do mês, estoque, custo dos pratos, compras por foto da notinha e nota fiscal para o seu negócio de comida.",
    title: "Saiba quanto *sobra*, não só quanto entra",
    subtitle: "Das vendas ao estoque: os números do mês organizados para decidir.",
    art: "relatorios",
    highlights: [
      { title: "Vendas e produtos", text: "Faturamento, campeões de venda e funil do cardápio." },
      { title: "Lucro do mês", text: "O resultado organizado, conferido com o extrato do banco e pronto para o contador." },
      { anchor: "estoque", title: "Estoque e CMV", text: "O estoque baixa a cada pedido, a compra entra por foto da notinha e você compara o custo esperado com o real." },
      { anchor: "fiscal", title: "Impostos e NFC-e", text: "Provisão do Simples Nacional e NFC-e por um emissor fiscal contratado pela loja." },
    ],
    compare: {
      with: ["Vendas viram lançamentos", "Baixa de estoque pela ficha técnica", "CMV teórico comparado ao realizado", "Mês fechado e protegido"],
      without: ["Planilha atualizada quando sobra tempo", "Estoque no olho", "Lucro estimado de cabeça", "Números que mudam depois"],
    },
    steps: [
      { title: "Cadastre custos", text: "Insumos, fichas técnicas e despesas." },
      { title: "Venda normalmente", text: "Os pedidos alimentam os relatórios." },
      { title: "Confira o extrato", text: "Concilie o que realmente caiu na conta." },
      { title: "Decida com o DRE", text: "Preço, cardápio e compras com base em número." },
    ],
    faq: [
      { question: "Substitui o contador?", answer: "Não. Organiza as informações e exporta para o contador." },
      { question: "Preciso de estoque completo para começar?", answer: "Não. Vendas e despesas já funcionam; o estoque pode vir depois." },
      { question: "Quem vê o financeiro?", answer: "Somente o proprietário da loja." },
    ],
  },
};
