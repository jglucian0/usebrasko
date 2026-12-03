# Auditoria completa — Brasko / Passaporte Burguer (03/12/2026)

Base: árvore de trabalho da `dev` (inclui as mudanças ainda sem commit). Método: leitura de código, varreduras próprias (código morto, consultas sem loja, rotas, histórico do Git) e `npm audit`. **Não houve teste de invasão, teste no ambiente publicado nem acesso ao banco de produção.** Nada foi alterado no código.

Gravidade: **P0** agir agora · **P1** antes de vender para a próxima loja · **P2** próximas semanas · **P3** limpeza.

---

## 0. Urgente (P0)

| # | Problema | O que fazer |
|---|---|---|
| 0.1 | **Produção está atrás do código.** Mais de 100 arquivos sem commit corrigem falhas ativas: link do WhatsApp da Passaporte caindo no painel, WhatsApp misturado entre lojas, pedidos de qualquer loja indo ao Saipos da Passaporte, pixel compartilhado. | Commitar em partes, testar em staging, publicar. |
| 0.2 | **Chave de API do Asaas no histórico do Git** (commit `a1d07dc`, dois arquivos de teste, formato de produção). O commit `5e9a7b2` trocou por uma falsa, mas a antiga continua no histórico. Não coincide com nenhum `.env` local atual, então pode já ter sido trocada. | Confirmar no painel do Asaas que aquela chave foi **revogada**. Reescrever o histórico é opcional depois disso. |
| 0.3 | `NEXT_PUBLIC_APP_URL` é o endereço do **painel** e está correto (`app.usebrasko.com.br`). O erro era o código antigo montar com ele os links dos clientes da Passaporte. | Não mudar a variável: publicar o código novo, em que cada loja usa o próprio endereço. Conferir se a variável do GitHub tem o mesmo valor. |
| 0.4 | Avisos agendados da Passaporte falharam com `Meta #190` (token recusado). | Gerar token permanente e atualizar o segredo do Worker. |
| 0.5 | O workflow de produção migra o banco **antes** do deploy e o comentário diz que é seguro porque só acrescenta. A migração `whatsapp-tenancy` **troca a chave primária** e torna a loja obrigatória: o código antigo não grava no WhatsApp nesse intervalo. | Publicar fora do horário de pico, desta vez, e corrigir o comentário. |

---

## 1. Isolamento entre lojas (vazamento)

**Corrigido nesta sequência de trabalho (ainda sem deploy):** tabelas do WhatsApp por loja; cron por loja; Saipos, pixel, CAPI, GA e avaliação por loja; endereço dos links por loja.

**Conferido e correto:** sessões de dono, cliente, entregador, garçom e operador são separadas e presas à loja; ações do painel exigem sessão (as abertas são públicas de propósito); cobrança Asaas e webhook por loja; fila de impressão filtra pela loja do agente; caches principais com a loja na chave; upload na pasta da própria loja; travas automáticas para `update/delete` sem loja e para qualquer consulta do WhatsApp.

**O que ainda resta:**

| Grav. | Achado | Detalhe / correção |
|---|---|---|
| P2 | **Leituras por ID sem filtro de loja** não têm trava automática (fora do WhatsApp). Varredura anterior: 129 de 658 consultas não citam a loja. Nas amostras abertas, o ID vem de consulta já filtrada; **não foram revisadas uma a uma.** | Estender `tenant-scope.guard.test.ts` para `select`, com exceções justificadas. |
| P3 | Webhook antigo do Asaas (`/api/webhooks/asaas`) procura o pagamento sem filtrar loja. Só quem tem o token do ambiente chega ali. | Restringir à loja padrão, como foi feito no Saipos. |
| P3 | Produto aceita foto hospedada na pasta de outra loja (o CDN é público). | Validar a pasta, como já se faz com o logo. |
| P3 | Código de acesso (OTP) é global por telefone: pedir em uma loja apaga o pendente de outra. | Incluir a loja no código, se quiser independência total. |
| P3 | `/api/maps/usage` é público: alguém pode inflar o contador e desligar o satélite de **todas** as lojas (há limite por IP). | Contar por loja. |

---

## 2. Independência entre lojas

| Grav. | Recurso compartilhado | Efeito | Sugestão |
|---|---|---|---|
| P1 | Cache público com tags globais (`menu`, `store-config`), invalidadas em cerca de 40 pontos | Salvar algo em uma loja invalida o cache de **todas**; mais consultas ao Neon conforme crescer | Tag com o ID da loja |
| P1 | Cron do WhatsApp: 4 lojas por vez, teto de 60 s | Com dezenas de números, lojas ficam sem atendimento no ciclo | Fila (Cloudflare Queues), um job por loja |
| P2 | Uma chave Gemini, um bucket R2, um orçamento de mapas | Há teto por loja para IA e OTP; mapas e armazenamento não | Medir consumo por loja |
| P2 | Nomes dos modelos da Meta são variáveis do servidor | Todas as lojas precisam usar os mesmos nomes | Guardar no canal de cada loja |
| P2 | Fuso `America/Sao_Paulo` fixo em cerca de 40 arquivos | Loja no AM, MT ou AC abre, fecha, manda campanha e fecha o caixa na hora errada | Campo de fuso na loja |
| P3 | "Loja de marca própria" = slug igual a `DEFAULT_TENANT_SLUG` | Renomear o slug muda comportamento; não dá para ter duas lojas white-label | Campo de plano/marca na loja |
| P3 | Zona de reserva chamada "Demais bairros de Maringá" (`maringa-zones.ts`) | Nome antigo preso no código comum | Mover para o tema e renomear |

---

## 3. Personalização

**O lojista já controla:** nome, logo (cardápio e painel), cor, endereço, horários, frete, cardápio, página de links, textos e personalidade do bot, base de conhecimento, impressão, equipe, módulos, Asaas, Saipos, pixel/GA.

**Só o operador controla:** tema do site, fidelidade (nome, unidade, ícone), nicho, domínio, SEO, módulos, WhatsApp.

**Falta:**

| Grav. | Item |
|---|---|
| P1 | **Hero (topo do cardápio) é um arquivo de código por loja** (`components/storefront/heroes/`). Cada cliente novo exige alteração e deploy. Mover para o banco, com editor no super-admin. |
| P2 | Instagram, CNPJ e razão social por loja em todas as telas legais. |
| P2 | Textos de campanha e de pós-venda com opção de edição por loja. |
| P3 | Cores e tema do painel por loja. |

---

## 4. Idempotência (ação repetida)

**Protegidos:** pedido do site (chave de idempotência), link do Cardápio Rápido (uso único), webhooks do Asaas, razão financeiro, estoque, NF-e, avisos de pedido, fila de retornos, pedido de nota, entregador pegando entrega, conta de mesa.

| Grav. | Brecha | Efeito | Correção |
|---|---|---|---|
| P1 | **Pedido por QR de mesa, pelo garçom e manual do painel não têm chave de idempotência.** O botão trava na tela, mas reenvio por rede ruim passa. | Pedido e comanda em duplicidade | Mesma `idempotencyKey` do site |
| P1 | **6 índices únicos existem só nas migrações, não no `schema.ts`** (`miles_ledger_order_type_uq`, `miles_ledger_welcome_uq` e 4 de `product_recipes`) | `db:push` pode removê-los; os testes com SQL real **não os aplicam**, então a proteção contra pontos em dobro não é testada | Declarar no `schema.ts` |
| P2 | Envio ao Saipos não reserva o pedido antes de enviar | Envio inicial lento + reenvio podem duplicar no PDV | Reservar com `UPDATE ... WHERE status` |
| P2 | Campanha de marketing não reserva o cliente antes de enviar | Duas execuções sobrepostas mandam duas mensagens | Índice único por cliente e dia |

---

## 5. Falhas funcionais e segurança

| Grav. | Achado |
|---|---|
| P1 | **`trackPurchase` nunca é chamada.** O Google Analytics não recebe compra nenhuma; a Meta só recebe pela API de Conversões. |
| P1 | **Sem alerta ativo.** Token da Meta vencido, cron falhando ou webhook recusado só aparecem se alguém abrir "Falhas". Enviar aviso ao operador (e-mail/WhatsApp) e usar um coletor de erros. |
| P2 | Dependências com alerta: `zod` (alta; correção exige a versão 4), `next`/`postcss` (moderada/alta, no build), `cross-spawn` (crítica, indireta) e `uuid` (via `git-filter-repo`, que nem é usado). Rodar `npm audit fix` e remover o pacote. |
| P2 | **LGPD:** a política promete exclusão e anonimização, mas não há função para isso; mensagens do WhatsApp e eventos do funil crescem sem prazo de descarte. |
| P2 | `loadCustomerProfiles` carrega todos os clientes e pedidos a cada ciclo de campanha; o aviso de saldo vencendo lê o extrato inteiro. Vai pesar com volume. |
| P3 | Tabelas sem índice começando pela loja: `milesLedger`, `marketingSends`, `abandonedCarts`, `courierPushSubscriptions`, `tableItemEvents`, `tableSessionLinks`, `bankTransactionEntries`. |
| P3 | Arquivos muito grandes: `actions/admin.ts` (1700 linhas), `orders-view.tsx`, `checkout-form.tsx`, `tables.ts`. Não há ESLint configurado. |

---

## 6. Código morto (P3)

**Arquivos e sobras**
- `_db.cjs` na raiz, versionado: script antigo que editava o `schema.ts`.
- `scripts/` de uso único: `rename-armazem-slug.ts`, `set-armazem-links.ts`, `set-armazem-theme.ts`, `seed-armazem-dona-luiza.ts`, `seed-divino-burguer.ts`, `migrate-r2-to-brasko.ts` (confirmar que já cumpriram o papel).
- `public/heroes/armazemdonaluiza/backgorund-hero.png` (2,7 MB; o site usa as versões `.webp`).
- Vários arquivos em `public/stamps/`, `public/brasko/` e `public/bebidas/` sem referência no código. **Podem ser usados por URL gravada no banco ou no R2: conferir antes de apagar.**

**Funções exportadas que ninguém chama**
`getDrawer`, `getDineInSettings` (ações de servidor expostas sem uso), `trackPurchase` (ver item 5), `runAutoCheckout`, `checkoutMessage`, `isFlagshipTenant`, `saveOwnerPhone`, `cancelOrderCharges`, `requireAuthSession`, `revokeAllSessions`, `decodeOfxBytes`, `loadFiscalDocsByOrder`, `loadRecentItemCancellations`, `lastClosedSession`, `isPushConfigured`, `parseSavedItems`, `normalizeCode`, `maskEmail`, `absoluteUrl`, `attributionLabel`, `base64ToBytes`, `Barcode`, `requestMenuSearch`, além de constantes (`TIER_LABEL`, `SERVICE_CITY`, `DELIVERY_MODES`, `PRINT_CHOICES`, `DEFAULT_MIN_ORDER_CENTS` e outras).

Há ainda cerca de 180 `export` usados só no próprio arquivo e funções que apenas os testes usam.

---

## 7. Super-admin: o que existe e o que falta

**Existe:** criar, editar e excluir loja; redefinir senha do dono; módulos; fidelidade; tema; domínio; SEO; conectar WhatsApp; simulador de conversa.

| Prioridade | Falta | Por quê |
|---|---|---|
| 1 | **Suspender / reativar loja** (não há campo de status) | Hoje a única forma de cortar um inadimplente é excluir tudo |
| 2 | **Painel de saúde por loja:** WhatsApp (token válido), Asaas, Saipos, último pedido, falhas em 24 h, agente de impressão | Você descobre o problema antes do cliente ligar |
| 3 | **Log de auditoria do operador** (quem criou, editou, excluiu, trocou senha) | Responsabilidade e suporte |
| 4 | **Segundo fator** no login do operador e **nova senha** para excluir loja | Uma senha vazada apaga a plataforma |
| 5 | **Plano e cobrança:** plano, vencimento, limites por loja (IA, OTP, mapas) editáveis | Base do negócio SaaS |
| 6 | **Consumo por loja:** pedidos, respostas da IA, códigos enviados, templates pagos, armazenamento | Precificação e abuso |
| 7 | Usuários de cada loja (listar, desativar, derrubar sessões) | Suporte |
| 8 | **Acessar como a loja**, somente leitura e registrado no log | Suporte sem pedir senha |
| 9 | Integrações por loja visíveis (sem mostrar segredos) e WhatsApp com teste de envio | Implantação |
| 10 | Exportar dados da loja e **exclusão em duas etapas** (arquivar, apagar depois), limpando fotos no R2 e relatórios | Evita perda irreversível |

---

## 8. Ordem sugerida

1. **Hoje:** itens 0.2 e 0.4; entregar a correção do link do WhatsApp.
2. **Esta semana:** commit em partes, staging, deploy (0.1, 0.5).
3. **Antes da próxima loja:** índices no `schema.ts`, idempotência de mesa/garçom/manual, `trackPurchase`, suspender loja, painel de saúde, alertas.
4. **Depois:** tags de cache por loja, hero no banco, fuso por loja, trava de leituras, LGPD, fila para o cron.
5. **Contínuo:** limpeza de código morto, dependências, ESLint, dividir arquivos grandes.

## Alcance e limites

- Leitura estática: um comportamento só em produção (segredos do Worker, DNS, configuração da Meta, do Asaas e do Saipos) não foi verificado.
- Áreas vistas por amostragem: telas do cliente, componentes do painel, fiscal e conciliação bancária.
- A lista de código morto vem de uma varredura por nome; confirme cada item ao apagar.
