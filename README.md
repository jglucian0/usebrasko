<h1 align="center">Brasko — do pedido ao lucro 🍔</h1>

<p align="center">
<b>Plataforma multiloja de delivery e gestão para hamburguerias, pizzarias, restaurantes, cafeterias e açaiterias:</b><br>
cardápio digital, checkout, atendente de WhatsApp com IA, painel de pedidos, salão, entregadores, fidelidade, marketing, financeiro, estoque e fiscal.
</p>

<p align="center">
<a href="#visao">Visão geral</a> •
<a href="#entrega">O que o sistema entrega</a> •
<a href="#telas">Telas</a> •
<a href="#funcoes">Funções em detalhe</a> •
<a href="#integracoes">Integrações</a> •
<a href="#arquitetura">Arquitetura</a> •
<a href="#comecando">Primeiros passos</a> •
<a href="#deploy">Deploy</a> •
<a href="#seguranca">Segurança</a> •
<a href="#api">API</a> •
<a href="#english">English</a>
</p>

---

<h2 id="visao">🧭 Visão geral</h2>

Um único código e um único banco atendem várias lojas. A loja é identificada pelo **endereço** acessado; cada uma tem marca, cardápio, clientes, equipe e integrações próprias, isolados por `tenant_id`. A **Passaporte Burguer** (Maringá-PR) é a loja de marca própria, com visual e textos exclusivos; as demais usam a marca **Brasko**.

| Endereço | O que abre |
| --- | --- |
| `usebrasko.com.br` e `www` | Site institucional da Brasko |
| `app.usebrasko.com.br` | Painel único (a loja vem do usuário que faz login) e `/super-admin` |
| `<slug>.usebrasko.com.br` | Cardápio da loja, painel, apps do garçom e do entregador, QR de mesa |
| Domínio próprio da loja | Cardápio e áreas da loja |
| `painel.<domínio da loja>` | Painel da loja |

**Princípios do produto**

- Todo preço, cupom, frete e horário é calculado no **servidor**; o valor do navegador nunca é usado.
- Dinheiro é sempre `integer` em centavos.
- O pagamento online cai direto na conta Asaas **da própria loja**.
- Com todas as lojas fechadas o banco **dorme** (scale-to-zero).

<h2 id="entrega">📦 O que o sistema entrega</h2>

| Área | Entregas |
| --- | --- |
| **Venda** | Cardápio digital com a marca da loja, página de links (bio), checkout com mapa e frete por distância, Pix, cartão ou pagamento na entrega, cupons, retirada ou entrega |
| **WhatsApp** | Atendente com IA (Malu), Cardápio Rápido por link assinado, avisos do pedido, avaliação pós-entrega, recuperação de carrinho e de pagamento, campanhas |
| **Operação** | Painel de pedidos (KDS) em tempo real, pedido manual, caixa, impressão automática de comandas, integração com o PDV Saipos, tela de falhas |
| **Salão** | Mesas, QR de mesa, app do garçom, junção de mesas, conta dividida, reservas, comissão e acerto |
| **Entregas** | App do entregador com turno, fila, bipagem, rota, push e acerto; despacho em lote |
| **Crescimento** | Fidelidade (pontos e/ou cashback), cupons, régua de disparos, links e QR Code com UTM, funil, produtos campeões, Meta Pixel, API de Conversões e GA4 |
| **Gestão** | DRE, plano de contas, lançamentos, conciliação bancária OFX, fechamento de mês, estoque com ficha técnica, CMV, importação de NF-e, notinha por foto, tributação e NFC-e |
| **Plataforma** | Multiloja, domínios, onboarding guiado, módulos opcionais, painel do operador, saúde das lojas, alertas e auditoria |

<h2 id="telas">🖥️ Telas</h2>

### Site institucional (`usebrasko.com.br`)

| Rota | Tela |
| --- | --- |
| `/` | Apresentação: réplica interativa do painel de pedidos, sete frentes, resumo da perda em reais e do plano, indicadores, Malu, jornada do cliente, integrações, histórias em vídeo, comparativo, segurança, implantação, FAQ e chamada final |
| `/funcionalidades/whatsapp` | Atendimento e pedidos no WhatsApp |
| `/funcionalidades/cardapio-digital` | Cardápio digital, link na bio e domínio próprio |
| `/funcionalidades/gestor-pedidos` | Gestor de pedidos, cozinha e salão |
| `/funcionalidades/fidelidade-cupons` | Fidelidade e cupons |
| `/funcionalidades/relatorios` | Relatórios, DRE, estoque e CMV |
| `/planos` | Plano único por faixa de faturamento, simulador de perdas contra marketplace e o que é cobrado à parte |
| `/calculadora-cmv` | Calculadora de CMV gratuita |
| `/sobre` | Sobre a Brasko |
| `/comecar` | Pedido de implantação (envia por e-mail e WhatsApp) |
| `/termos`, `/privacidade` | Termos e privacidade da plataforma |

Os textos ficam em `src/data/marketing-*.ts`.

### Loja e cliente

| Rota | Tela |
| --- | --- |
| `/` | Página inicial da loja, com hero próprio por loja e cardápio |
| `/cardapio` | Cardápio digital: categorias, busca, destaques, adicionais e sacola |
| `/checkout` | Endereço no mapa, entrega ou retirada, frete, cupom e pagamento |
| `/pagamento/[orderId]`, `/pedido/[orderId]/pagamento` | Pagamento Pix ou cartão |
| `/meus-pedidos` | Pedidos do cliente com status ao vivo e cancelamento quando permitido |
| `/milhas` | Saldo, níveis, benefícios e resgates do programa de fidelidade |
| `/cardapio-rapido` | Cardápio aberto pelo link do WhatsApp |
| `/carrinho/[token]` | Restaura o carrinho salvo |
| `/completar-cadastro` | Cadastro depois do contato pelo WhatsApp |
| `/links` | Página de links editável (Instagram, WhatsApp, mapa, avaliação) |
| `/mesa/[token]` | Cardápio da mesa por QR Code, chamar garçom e pedir a conta |
| `/termos`, `/privacidade` | Páginas legais da loja |

### Painel da loja (`/admin`)

Cargos: **Proprietário** (acesso total) e **Operador** (operação do dia).

| Menu | Rota | O que faz | Acesso |
| --- | --- | --- | --- |
| Pedidos | `/admin/pedidos` | KDS em tempo real, status, pedido manual, histórico e linha do tempo, caixa, conversas do WhatsApp, chamados de mesa, impressão, NFC-e (dono), abrir/fechar a loja e checklist "Loja pronta para vender" | Todos |
| Mesas | `/admin/mesas`, `/admin/mesas/qr` | Quadro de mesas, contas, reservas, junção de mesas e folha de QR Codes | Todos (módulo Salão) |
| Cardápio | `/admin/cardapio`, `/admin/cardapio/gerenciar` | Disponibilidade; categorias, produtos, adicionais, fotos e ordem por arrastar | Todos |
| Entregas | `/admin/despacho` | Atribuição em lote e acompanhamento dos entregadores | Todos |
| Marketing | `/admin/marketing` | Visão geral e funil, resgate automático, origem e produtos, links e QR Code | Dono (módulo Marketing) |
| Fidelidade | `/admin/milhas` (ou `/admin/fidelidade`) | Regras do programa, níveis, recompensas e missões | Dono (módulo Marketing) |
| Cupons | `/admin/cupons` | Criação e regras de cupons | Dono (módulo Marketing) |
| Financeiro | `/admin/financeiro` | Visão geral, DRE, lançamentos e compras, plano de contas, impostos e fiscal, conciliação | Dono |
| Garçons | `/admin/garcons` | Desempenho, comissão e acerto | Dono (módulo Salão) |
| Entregadores | `/admin/entregadores` | Acerto dos entregadores | Dono |
| Estoque | `/admin/estoque`, `/admin/estoque/importar-xml`, `/admin/estoque/conferir/[id]` | Insumos, fichas técnicas, Kardex, NF-e e conferência de notinha | Dono (módulo Gestão avançada) |
| Clientes | `/admin/clientes` | Base de clientes, observação interna e bloqueio | Dono |
| Áreas e Frete | `/admin/entregas` | Regras de entrega, faixas de frete e simulador | Dono |
| Falhas | `/admin/falhas` | Saipos, cobranças, mensagens recusadas e clientes sem resposta | Dono |
| Configurações | `/admin/config` | Ver abas abaixo | Dono |
| Meu perfil | `/admin/perfil` | Foto, dados, senha e e-mail | Todos |
| Ativação | `/admin/ativacao` | Roteiro guiado de configuração de loja nova | Dono |
| Acesso | `/admin/login`, `/admin/recuperar-senha` | Login e recuperação de senha por e-mail | Público |

**Abas de Configurações:** Loja & Horários · Bot & IA · Impressão · Salão & Mesas · Equipe & Entregadores · Pagamentos · Integrações · Módulos & Recursos · Página de links.

### Apps da equipe (PWA instalável)

| Rota | App |
| --- | --- |
| `/entregador`, `/entregador/login` | Entregador: turno, fila, minhas entregas, bipagem, rota e acerto |
| `/garcom`, `/garcom/login` | Garçom: mesas, lançamento de pedidos, avisos e créditos |

### Operador da plataforma (`/super-admin`)

| Rota | O que faz |
| --- | --- |
| `/super-admin` | Criar, editar, suspender e excluir lojas; domínios, nicho, fidelidade, módulos, SEO e senha do dono |
| `/super-admin/saude` | Semáforo de saúde por loja e alertas por e-mail |
| `/super-admin/marketing` | Entrega das mensagens automáticas e disparo de teste |
| `/super-admin/whatsapp` | Conexão dos números e modelos de mensagem prontos para copiar |
| `/super-admin/simulador` | Simulador de conversa por loja |
| `/super-admin/registro` | Registro de auditoria das ações do operador |
| `/super-admin/seguranca`, `/super-admin/login` | Autenticador (TOTP) obrigatório e acesso |

<h2 id="funcoes">⚙️ Funções em detalhe</h2>

<details open>
<summary><b>🛒 Cardápio, checkout e pagamento</b></summary>

- Categorias, produtos, fotos, grupos de adicionais (mínimo e máximo de escolhas), disponibilidade e destaques.
- Checkout só para cliente logado com WhatsApp validado e cadastro completo (nome e CPF).
- Login sem senha por código no WhatsApp, protegido por Cloudflare Turnstile e limites de envio.
- Frete por distância a partir da área da própria loja, com faixas configuráveis; opção de restringir à cidade. Loja pode operar só com retirada ou sem endereço físico.
- Pix, cartão online, cartão na entrega e dinheiro com troco. Pagamento online só aparece com a conta de cobrança pronta.
- Pedido online não pago expira em 30 minutos; as cobranças pendentes são removidas no Asaas antes.
- Estados: `AWAITING_PAYMENT → RECEIVED → PREPARING → OUT_FOR_DELIVERY | READY_FOR_PICKUP → DELIVERED`, com `CANCELED` a partir de estados não finais.
- Idempotência: repetir o envio não duplica pedido, cobrança, campanha ou envio ao PDV.

</details>

<details>
<summary><b>🎟️ Cupons e fidelidade</b></summary>

- Percentual, valor fixo, frete grátis ou brinde.
- Validade, pedido mínimo, limite total, limite por cliente, só primeiro pedido, dias da semana e janela de horário.
- Cupons pessoais (campanha, fidelidade, carrinho). Vale um só por pedido: o de maior benefício.
- Link `?cupom=CODIGO` aplica o cupom sozinho.
- Fidelidade com nome, unidade, ícone e mecânica (pontos, cashback ou ambos) definidos pelo operador: acúmulo por pedido pago, níveis, benefícios mensais, cashback, item grátis, boas-vindas, missões, validade renovável e aviso de saldo vencendo.

</details>

<details>
<summary><b>💬 WhatsApp e a atendente Malu</b></summary>

- Entende texto, áudio e imagem; usa Google Gemini com modelos e chaves de reserva.
- Pedido **somente** pelo Cardápio Rápido; a Malu não calcula valores nem inventa dados.
- Personalidade configurável (estilo, tom, emojis e textos próprios), nome da atendente, base de conhecimento e mensagens automáticas editáveis.
- Chama uma pessoa quando precisa; a equipe assume a conversa pelo painel. "PARAR" cancela os envios.
- Número, histórico, fila e links isolados por loja; tetos diários de uso por loja e globais.
- Relatório de entrega das mensagens (status devolvido pela Meta) e pedidos feitos depois.

**Dentro e fora da janela de 24 h da Meta**

| Disparo | Fora das 24 h |
| --- | --- |
| Aviso de abertura (mesmo dia) | descartado |
| Convite a quem conversou e não pediu | ignorado |
| Carrinho abandonado (~10–15 min) | modelo `WHATSAPP_TEMPLATE_CART` (exige carrinho salvo) |
| Pagamento pendente | ignorado |
| Pedido de nota (1–5) | ignorado |
| Cliente fiel | ignorado |
| Resgate de clientes sumidos | modelo `WHATSAPP_TEMPLATE_WINBACK` |
| Convite ao 2º pedido | modelo `WHATSAPP_TEMPLATE_SECOND_ORDER` |
| Saldo vencendo | modelo `WHATSAPP_TEMPLATE_MILES_EXPIRY` |

Modelos cobrados pela Meta. O texto e a ordem das variáveis têm fonte única em `src/core/whatsapp/templates.ts`.

</details>

<details>
<summary><b>📈 Marketing e relatórios de venda</b></summary>

- Régua automática: novo cliente (2º pedido), fiéis, em risco e perdidos, com limite diário.
- Recuperação de carrinho e relatório dos pedidos recuperados.
- Avaliação pós-entrega; nota alta convida ao Google, nota baixa chama a equipe.
- Links e QR Code com UTM; atribuição por último clique (30 dias).
- Funil do cardápio, origem das vendas, campeões e menos vendidos.
- Meta Pixel, API de Conversões e GA4 por loja.

</details>

<details>
<summary><b>🧾 Operação: pedidos, caixa e impressão</b></summary>

- Quadro de pedidos com aviso sonoro, pedido manual, histórico e abertura automática conforme o horário.
- Caixa: abertura, suprimento, sangria, fechamento e comprovante.
- **Agente de impressão** (Node.js sem dependências para Windows, em `public/print-agent/`): imprime ESC/POS em impressora USB ou de rede, com fila, novas tentativas e registro de falha.
- Alternativa pelo navegador do computador da cozinha. Modos: desligado, contingência do Saipos ou todos os pedidos. A mesma comanda nunca sai duas vezes.

</details>

<details>
<summary><b>🍽️ Salão e mesas</b></summary>

- Mesas com estado derivado (livre, ocupada, reservada, a limpar) e uma conta aberta por mesa.
- Pedido pelo QR da mesa, pelo garçom ou pelo caixa, com o mesmo cardápio e preço do servidor.
- Chamar garçom e pedir a conta; junção de mesas para grupos.
- Taxa de serviço, pagamentos divididos por valor ou por itens, pré-conta de conferência.
- Cancelamento de item com motivo e transferência entre mesas, com histórico e ajuste de estoque e financeiro.
- Reservas com confirmação e lembrete por WhatsApp dentro das 24 h.
- Desempenho por garçom, comissão e acerto lançado na DRE.

</details>

<details>
<summary><b>🛵 Entregadores</b></summary>

- Conta separada do painel (celular e senha); turno online/offline.
- Pegar, devolver e concluir entregas; bipar o QR da comanda; registrar "não consegui entregar".
- Rota com várias paradas e navegação no Google Maps ou Waze; mapa de ruas ou satélite.
- Mostra só o necessário (endereço, contato, valor a cobrar, troco e itens), nunca CPF.
- Web Push com o app fechado; despacho em lote e acerto no painel.

</details>

<details>
<summary><b>💰 Financeiro, estoque e fiscal</b></summary>

- Plano de contas e razão alimentados automaticamente por pedidos, estornos e repasses.
- DRE por competência ou caixa, taxa real do Asaas, exportação para o contador.
- Fechamento de mês com trava e reabertura auditada.
- Conciliação bancária OFX, um para um ou em lote.
- Estoque com custo médio ponderado, fichas técnicas (inclusive combos), baixa automática e estoque mínimo.
- CMV teórico comparado ao realizado.
- Entrada de compras por XML de NF-e, foto do cupom (QR da NFC-e ou leitura por IA) ou texto enviado ao WhatsApp da plataforma, sempre com conferência antes de lançar.
- Provisão de impostos (Simples Nacional, produtos monofásicos) e NFC-e por emissor externo (formato Focus NFe) ou simulado sem valor fiscal.

</details>

<details>
<summary><b>🏢 Plataforma multiloja</b></summary>

- Loja resolvida pelo endereço; e-mail do painel único no sistema.
- Marca, SEO (metadados, JSON-LD, robots e sitemap), logos do cardápio e do painel, manifestos dos apps e hero por loja.
- Ativação guiada com a assistente e módulos opcionais (Salão, Marketing, Gestão avançada).
- Nicho da loja ajusta o vocabulário das mensagens.
- Suspensão de loja, monitor de saúde, alertas e auditoria do operador.

</details>

<h2 id="integracoes">🔌 Integrações</h2>

| Serviço | Uso |
| --- | --- |
| **Asaas** | Pix e cartão na conta de cada loja, com webhook por loja |
| **Saipos** | Envio de pedidos ao PDV, reenvio automático e retorno de status |
| **Meta WhatsApp Cloud API** | Conversas, avisos, modelos e status de entrega |
| **Google Gemini** | Atendente Malu e leitura de notinhas |
| **Cloudflare** | Workers, R2, Durable Objects, Cron Triggers e Turnstile |
| **Neon** | Postgres serverless |
| **Resend** | E-mails de recuperação de senha, alertas e contatos do site |
| **Meta Pixel / CAPI / GA4** | Medição de anúncios |
| **OpenStreetMap / Esri** | Mapas, com satélite dentro de um orçamento mensal |
| **Emissor fiscal (formato Focus NFe)** | NFC-e |

<h2 id="arquitetura">🏗️ Arquitetura</h2>

```mermaid
flowchart LR
    C[Cliente / Cardápio / Mesa] --> W
    A[Painel / KDS] --> W
    E[Apps do entregador e garçom] --> W
    P[Agente de impressão] --> W
    WA[Meta WhatsApp] --> W
    AS[Asaas] --> W
    SP[Saipos] <--> W
    subgraph CF[Cloudflare]
      W[Worker: Next.js via OpenNext]
      CR[[Cron Triggers]] --> W
      R2[(R2: mídia, cache e relatórios)]
      DO[(Durable Object: cache por tags)]
    end
    W --> R2
    W --> DO
    W --> N[(Neon Postgres)]
    W --> GM[Gemini]
    W --> WA
    W --> AS
```

### Tecnologias

Next.js 15 (App Router, Server Actions) · React 19 · TypeScript `strict` · Tailwind CSS 3 + shadcn/ui + Lucide · Drizzle ORM + Neon · Cloudflare Workers (OpenNext) + Wrangler 4 · Zod · `jose` + `bcryptjs` · Leaflet · `@dnd-kit` · `fast-xml-parser` · `qrcode`/`jsqr` · Web Push · Vitest + PGlite.

### Estrutura

```text
src/
├── app/            # (marketing) (storefront) (customer) (admin) (legal), apps, super-admin e api/
├── core/           # regra de negócio pura, sem Next nem Drizzle, com testes
├── actions/        # Server Actions por domínio
├── infra/          # banco, auth, pagamentos, WhatsApp, finanças, estoque, mesas, impressão...
├── components/     # ui, storefront, quick-menu, admin, courier, waiter, marketing
├── data/           # textos do site institucional
├── lib/            # cache, cron, ESC/POS, Saipos, atribuição
└── test/           # PostgreSQL em memória para testes de integração
worker.ts           # fetch + agendamentos do Worker
public/print-agent/ # agente de impressão
```

### Banco de dados

Schema em `src/infra/db/schema.ts`.

| Domínio | Tabelas |
| --- | --- |
| Lojas | `tenants`, `tenant_domains`, `store_settings`, `tenant_integrations`, `tenant_payment_credentials`, `tenant_whatsapp_channels`, `tenant_tax_settings` |
| Acesso | `admin_users`, `admin_password_resets`, `customers`, `sessions`, `password_resets`, `whatsapp_otps`, `rate_limits`, `couriers`, `waiters` |
| Catálogo e pedidos | `categories`, `products`, `addon_groups`, `addons`, `delivery_zones`, `orders`, `order_items`, `order_timeline_events`, `customer_addresses`, `coupons`, `payments`, `payment_events` |
| WhatsApp e marketing | `whatsapp_sessions`, `whatsapp_messages`, `whatsapp_inbox_buffer`, `whatsapp_followups`, `whatsapp_deliveries`, `marketing_settings`, `marketing_sends`, `marketing_run_status`, `funnel_events`, `abandoned_carts` |
| Fidelidade | `miles_settings`, `miles_rewards`, `miles_ledger`, `miles_missions`, `miles_mission_awards` |
| Salão | `dining_tables`, `table_sessions`, `table_session_links`, `table_reservations`, `table_item_events` |
| Financeiro e fiscal | `chart_of_accounts`, `financial_entries`, `finance_settings`, `accounting_lock_events`, `bank_transactions`, `bank_transaction_entries`, `cash_drawer_shifts`, `cash_drawer_supplies`, `monthly_inventory_snapshots`, `fiscal_documents` |
| Estoque | `ingredients`, `product_recipes`, `stock_movements`, `supplier_item_mappings`, `nfe_imports`, `receipt_drafts` |
| Operação e plataforma | `print_agents`, `print_jobs`, `courier_push_subscriptions`, `map_usage`, `operator_alerts`, `operator_heartbeats`, `operator_audit_log`, `super_admin_totp` |

### Agendamentos e scale-to-zero

| Cron (UTC) | Horário de Brasília | Rota | Função |
| --- | --- | --- | --- |
| `*/5 9-23,0-5 * * *` | 06:00–02:59 | `/api/cron/whatsapp-followups` | Fila de mensagens, campanhas, cobranças pendentes, notas e lembretes |
| `*/2 9-23,0-5 * * *` | 06:00–02:59 | `/api/cron/saipos-retry` | Reenvio de pedidos ao Saipos |
| `*/4 9-23,0-5 * * *` | 06:00–02:59 | `/api/health` | Mantém o banco acordado no expediente |
| `0 2 * * *` | 23:00 | `/api/cron/expire-orders` | Expira pedidos não pagos e roda rotinas diárias da fidelidade |

Os triggers são um envelope largo: cada rota consulta o horário **em cache** e só toca o banco se houver loja em funcionamento. Cardápio, configurações e endereços são lidos do cache em R2, invalidado por tags; as telas que fazem consulta periódica respondem sem banco fora do expediente.

<h2 id="comecando">🚀 Primeiros passos</h2>

**Requisitos:** Node.js `>=20.6` (o CI usa 24), Git e um banco Neon. Para o deploy, conta Cloudflare com Workers e R2.

```bash
git clone https://github.com/jglucian0/usebrasko.git
cd usebrasko
npm install
cp .env.example .env.local     # preencha os valores
npm run db:push                # cria as tabelas num banco novo
npm run db:seed                # loja, usuário e cardápio de exemplo
npm run dev
```

Para testar várias lojas localmente, use `PLATFORM_BASE_DOMAIN="brasko.localhost"` e `PLATFORM_PANEL_HOST="app.brasko.localhost"`:

- `http://brasko.localhost:3000`: site institucional
- `http://app.brasko.localhost:3000`: painel único
- `http://<slug>.brasko.localhost:3000`: loja

### Variáveis de ambiente

O [.env.example](.env.example) documenta cada uma. Nunca versione arquivos `.env` reais. As `NEXT_PUBLIC_*` entram no **build**.

| Grupo | Variáveis |
| --- | --- |
| Ambiente e núcleo | `APP_ENV`, `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `DEFAULT_TENANT_SLUG` |
| Endereços | `PLATFORM_BASE_DOMAIN`, `PLATFORM_PANEL_HOST`, `NOINDEX_HOSTS`, `TENANT_HOST_STRICT` |
| Mídia | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`, `MEDIA_EXTRA_HOSTS`, `R2_REPORTS_BUCKET_NAME` |
| Chaves de cifra | `FISCAL_ENCRYPTION_KEY`, `PAYMENTS_ENCRYPTION_KEY`, `WHATSAPP_ENCRYPTION_KEY`, `INTEGRATIONS_ENCRYPTION_KEY` |
| Login por WhatsApp | `STORE_WHATSAPP`, `WHATSAPP_AUTH_MODE`, `WHATSAPP_OTP_DELIVERY`, `WHATSAPP_OTP_TEMPLATE`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `OTP_DAILY_SEND_CAP`, `OTP_STORE_DAILY_SEND_CAP` |
| WhatsApp e IA | `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_SESSION_SECRET`, `WHATSAPP_BUSINESS_NUMBER`, `PLATFORM_WHATSAPP_*`, `GEMINI_API_KEY*`, `GEMINI_MODEL`, `GEMINI_RECEIPT_MODEL`, `BOT_DAILY_TURN_CAP`, `BOT_STORE_DAILY_TURN_CAP` |
| Modelos | `WHATSAPP_TEMPLATE_*` |
| Pagamentos e PDV | `ASAAS_API_URL`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `SAIPOS_*` |
| Anúncios | `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_GA_ID`, `META_CAPI_TOKEN` |
| Push e mapas | `VAPID_*`, `ARCGIS_API_KEY`, `ARCGIS_MONTHLY_TILE_BUDGET` |
| E-mail, operador e site | `RESEND_API_KEY`, `RESEND_FROM`, `SUPER_ADMIN_USERS`, `OPERATOR_ALERT_EMAILS`, `BRASKO_SALES_WHATSAPP`, `BRASKO_LEADS_EMAILS` |

`SAIPOS_*`, Pixel e GA4 por variável valem só para a loja padrão; as demais cadastram os próprios em Configurações → Integrações.

### Comandos

| Comando | Função |
| --- | --- |
| `npm run dev` | Desenvolvimento |
| `npm test` | Testes (306 arquivos, 2567 testes na data desta atualização) |
| `npx tsc --noEmit` | Checagem de tipos |
| `npm run env:check` | Confere o ambiente e barra cruzamento com produção |
| `npm run db:migrate:dev` / `db:migrate:prod` | Migrações com trava de segurança |
| `npm run db:migrate-<nome>` | Uma migração específica em `.env.local` |
| `npm run db:seed`, `db:seed-zones` | Dados de exemplo |
| `npm run tenant:create` (`:prod`) | Cria loja, dono e endereço |
| `npm run whatsapp:connect` (`:prod`) | Conecta o número de uma loja |
| `npm run super-admin:hash` | Gera o acesso de um operador |
| `npm run push:keys` | Gera as chaves VAPID |
| `npm run secrets:check` | Confere os segredos de produção |
| `npm run r2:migrate-brasko` | Copia a mídia para os buckets da plataforma |
| `npm run brand:upload`, `photos:upload`, `img:webp` | Identidade e fotos |

O banco evolui por scripts idempotentes `src/infra/db/migrate-*.ts`. Coluna nova no schema **exige** a migração em produção **antes** do deploy.

<h2 id="deploy">☁️ Deploy</h2>

| Branch | Ambiente | Fluxo |
| --- | --- | --- |
| `dev` | Staging (`dev.usebrasko.com.br`) | Tipos, testes, build e deploy (`deploy-staging.yml`) |
| `main` | Produção (`usebrasko.com.br`) | Tipos, testes, build, migrações, deploy e conferência de saúde (`deploy-production.yml`) |

Manual:

```bash
npx opennextjs-cloudflare build && npx wrangler deploy
npx opennextjs-cloudflare preview     # runtime de Workers local
```

Guias: [ambientes e deploy](docs/DEPLOY_E_AMBIENTES.md) · [Cloudflare, domínios e buckets](CLOUDFLARE.md) · [recuperação de desastre](docs/disaster-recovery.md).

**Backups:** `.github/workflows/backup-neon.yml` gera um `pg_dump` duas vezes ao dia para o R2.

<h2 id="seguranca">🔒 Segurança</h2>

| Tema | Implementação |
| --- | --- |
| Isolamento | Toda consulta de negócio filtra a loja, cobrado por teste (`test/tenant-scope.guard.test.ts`) |
| Sessões | Cinco públicos separados (cliente, painel, entregador, garçom e operador), cookies HttpOnly; uma não abre a área da outra |
| Operador | Senha própria por operador e TOTP obrigatório; ações sensíveis pedem novo código |
| Segredos de lojas | Chaves de pagamento, WhatsApp, integrações e fiscal cifradas com AES-GCM |
| CSRF e headers | `Origin` conferido nas rotas que alteram estado; CSP, HSTS e `X-Frame-Options` |
| Abuso | Limites por IP, telefone, loja e mesa; teto diário de OTP e de IA |
| Webhooks | Assinatura ou token por origem, comparação em tempo constante e processamento idempotente |
| Privacidade | Dados mascarados em telas por token; número do cartão nunca é armazenado; painel e rotas privadas com `noindex` |

<h2 id="api">📍 API</h2>

| Grupo | Rotas |
| --- | --- |
| Conta do cliente | `/api/auth/whatsapp/init`, `/api/auth/whatsapp/check`, `/api/auth/check-account`, `/api/auth/register`, `/api/auth/me`, `/api/auth/logout` |
| Pedidos e vitrine | `/api/orders/[orderId]/payment`, `/api/orders/live`, `/api/track`, `/api/address/{search,geocode,reverse}`, `/api/maps/{provider,usage}` |
| Cardápio Rápido | `/api/whatsapp/{cart-submit,quick-coupon,complete-registration}` |
| Painel | `/api/admin/orders`, `/api/admin/orders/{poll,ping}`, `/api/admin/store-status`, `/api/admin/tables`, `/api/admin/whatsapp-chats`, `/api/admin/cities`, `/api/admin/locate`, `/api/admin/estoque/notinha`, `/api/admin/financeiro/{export,contador}`, `/api/upload/presigned` |
| Equipe | `/api/courier/orders`, `/api/waiter/tables` |
| Impressão | `/api/print-agent/jobs`, `/api/print-agent/jobs/[id]/result` |
| Webhooks | `/api/webhooks/whatsapp`, `/api/webhooks/asaas`, `/api/webhooks/asaas/[key]`, `/api/webhooks/saipos`, `/api/webhooks/saipos/[key]` |
| Agendamentos e saúde | `/api/cron/{whatsapp-followups,saipos-retry,expire-orders,revalidate-cache}`, `/api/health` |
| Mídia | `/api/marketing/photo` |

As operações de escrita do painel e da loja são Server Actions em `src/actions/`.

## 🚧 Limitações conhecidas

- Domínio próprio de cliente ainda é ligado manualmente na Cloudflare.
- A busca de endereço do cliente ainda parte de Maringá.
- Alguns textos de campanha e a área de fidelidade do cliente ainda usam o tema da Passaporte.
- O Saipos não é avisado do cancelamento de um item isolado de mesa.
- Sem estorno automático no Asaas ao cancelar pedido pago.
- O sistema não detecta falta de papel na impressão pelo navegador.

## 📫 Contribuição

1. Trabalhe a partir da `dev`.
2. Commits curtos, em inglês, minúsculos, no formato `tipo: descrição`, sem escopo (`feat`, `fix`, `chore`).
3. `npx tsc --noEmit` limpo e `npm test` sem falhas.
4. `main` só recebe a `dev` por Pull Request.

As regras completas estão no [CLAUDE.md](CLAUDE.md).

## 🤝 Autor

<a href="https://github.com/jglucian0"><img src="https://github.com/jglucian0.png" width="80" alt="João Gabriel Luciano"><br><sub><b>João Gabriel Luciano</b></sub></a>

---

<h2 id="english">🇺🇸 English summary</h2>

**Brasko** is a multi-tenant delivery and management platform for food businesses: branded digital menu and checkout, Pix and card payments into each store's own account, an AI WhatsApp attendant, real-time kitchen display, thermal printing, dine-in tables with a waiter app, a courier app, loyalty, coupons and marketing automation, income statement, inventory, bank reconciliation, tax and receipt tooling, and a platform operator console.

It runs on Next.js 15 / React 19 / TypeScript, deployed to Cloudflare Workers with OpenNext, using Drizzle on Neon Postgres and scaling to zero outside business hours.

```bash
npm install && cp .env.example .env.local
npm run db:push && npm run db:seed && npm run dev
```

The detailed documentation above is written in Brazilian Portuguese.
