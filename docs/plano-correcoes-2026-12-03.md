# Plano de correções — a partir da auditoria de 03/12/2026

Base: `docs/auditoria-completa-2026-12-03.md`. Tamanho: **P** até meio dia · **M** 1 a 2 dias · **G** 3 dias ou mais (estimativas de esforço, não prazos).

**Regra de cada entrega:** um commit por mudança, testes com SQL real quando envolver isolamento ou duplicidade, `tsc`, suíte completa e build antes de publicar. Migração sempre idempotente e rodada antes do deploy.

---

## Fase 0 — Publicar o que já está pronto

Nada das próximas fases deve começar sobre uma produção desatualizada.

| # | Passo | Quem |
|---|---|---|
| 0.1 | Confirmar no Asaas que a chave antiga do histórico do Git foi revogada | Dono |
| 0.2 | Gerar token permanente da Meta e atualizar `WHATSAPP_ACCESS_TOKEN` | Dono |
| 0.3 | Conferir: `NEXT_PUBLIC_APP_URL` = painel; domínio `passaporteburguer.com.br` cadastrado na Passaporte; `PAYMENTS_ENCRYPTION_KEY` nos segredos do Worker | Dono |
| 0.4 | **Migrar o banco de staging antes do envio** (o workflow de staging publica ao receber a `dev` e não roda migrações; ver `docs/DEPLOY_E_AMBIENTES.md`). Depois enviar a `dev` e testar: "Oi" e "tem combo?" no WhatsApp, abrir o link, ir até o pagamento; painel de duas lojas (Falhas e conversas separadas); tela Configurações → Integrações | Juntos |
| 0.5 | Promover para `main` fora do pico (a migração do WhatsApp troca a chave primária: há uma janela curta em que o código antigo falha) e conferir o aviso da migração de integrações sobre pedidos de outras lojas no Saipos | Juntos |

**Pronto quando:** a Passaporte recebe um pedido completo pelo WhatsApp e nenhuma outra loja enxerga dados dela.

---

## Fase 1 — Duplicidade e integridade (primeiro, porque corrompe dado)

**Situação: 1.1 a 1.4 e 2.1 implementados** (migração `db:migrate-send-claims`); falta publicar.

| # | Item | O que fazer | Migração | Teste de aceite | Tam. |
|---|---|---|---|---|---|
| 1.1 | Índices únicos fora do `schema.ts` | Declarar os 6 (`miles_ledger_*` e `product_recipes_*`) com o mesmo nome e filtro | Não | Creditar o mesmo pedido duas vezes gera um lançamento; teste que compara migrações x schema | P |
| 1.2 | Pedido de mesa, garçom e manual duplicável | Gerar chave no cliente por tentativa e usar `orders.idempotency_key` (índice já existe) | Não | Mesmo envio repetido devolve o mesmo pedido e imprime uma comanda | M |
| 1.3 | Saipos pode receber duas vezes | Reservar o pedido (`UPDATE` condicional com prazo) antes do envio | Sim (coluna de reserva) | Envio e reenvio disparados juntos chamam a API uma vez | P |
| 1.4 | Campanha pode mandar em dobro | Reserva única por loja, cliente e dia antes de enviar | Sim (coluna do dia + índice) | Duas execuções juntas enviam uma mensagem | P |

---

## Fase 2 — Falhas funcionais e isolamento restante

**Situação: 2.1 a 2.5 implementados; 2.6 parcial.** Sem migração. Em 2.5, link externo e caminho do próprio site continuam aceitos (decisão anterior); só foto do nosso armazenamento precisa ser da própria loja. Em 2.6 restam: Zod (exige a versão 4), PostCSS dentro do Next (exige o Next 16) e, só em desenvolvimento, Vitest e Wrangler.

| # | Item | O que fazer | Teste de aceite | Tam. |
|---|---|---|---|---|
| 2.1 | Google Analytics sem compras | Chamar `trackPurchase` quando o pagamento confirma e no pedido pago na entrega, uma vez por pedido (mesmo `eventID` da API de Conversões) | Evento disparado uma vez; nunca em página com token | P |
| 2.2 | Sem alerta ativo | Aviso ao operador para: cron sem rodar, token da Meta recusado, webhook recusado, fila de impressão parada. Com limite para não repetir | Token inválido gera um aviso, não um por ciclo | M |
| 2.3 | Webhook antigo do Asaas sem filtro de loja | Restringir à loja padrão | Evento com pedido de outra loja é ignorado | P |
| 2.4 | Leituras por ID sem trava | Estender a trava existente para `select`; revisar cada exceção e justificar | Consulta nova sem loja quebra o teste | G |
| 2.5 | Foto de produto de outra loja aceita | Exigir a pasta da própria loja | URL de outra pasta é recusada | P |
| 2.6 | Dependências com alerta | `npm audit fix`, remover `git-filter-repo`; avaliar Zod 4 em tarefa separada | `npm audit` sem crítico | P |

---

## Fase 3 — Controle no super-admin

**Situação: 3.1 a 3.4 e 2.2 implementados** (migrações `db:migrate-operator-controls` e `db:migrate-operator-alerts`); falta publicar. Pendente fora do código: um monitor externo de disponibilidade, para o caso de TODOS os agendamentos pararem.

| # | Item | Detalhe | Migração | Tam. |
|---|---|---|---|---|
| 3.1 | **Suspender e reativar loja** (manual) | Estado na loja (ativa, suspensa, arquivada). Suspensa: **cardápio continua visível e aparece como loja fechada**, não cria pedido, bot e agendador não enviam, painel mostra o motivo. **Webhooks de pagamento continuam**, para não perder dinheiro | Sim | M |
| 3.2 | **Registro de ações do operador** | Quem, quando, o quê, em qual loja; sem segredos. Vem antes das demais ações sensíveis | Sim | P |
| 3.3 | **Segurança do operador** | Segundo fator por aplicativo autenticador (confirmado); pedir senha de novo para excluir, suspender ou trocar senha de dono | Sim | M |
| 3.4 | **Painel de saúde por loja** | WhatsApp (token testado), Asaas, Saipos, agente de impressão, último pedido, falhas em 24 h; semáforo na lista de lojas | Não | M |
| 3.5 | Usuários da loja | Listar, desativar, derrubar sessões | Não | P |
| 3.6 | Plano, vencimento e limites | Plano por loja; limites de IA, códigos e mapas editáveis; substitui a regra "marca própria = slug padrão" | Sim | M |
| 3.7 | Consumo por loja | Pedidos, respostas da IA, códigos, templates pagos, armazenamento, por mês | Sim | M |
| 3.8 | Acessar como a loja | Somente leitura, com prazo curto, aviso na tela e registro | Não | M |
| 3.9 | Exclusão em duas etapas | Arquivar primeiro; apagar depois, com exportação dos dados e limpeza no R2 | Usa 3.1 | M |

---

## Fase 4 — Independência e personalização

| # | Item | O que fazer | Tam. |
|---|---|---|---|
| 4.1 | Cache invalidado para todas as lojas | Tags com o ID da loja | M |
| 4.2 | Topo do cardápio em código | Conteúdo e fotos no banco/R2, **editor só no super-admin** (ainda não há modelo padrão), com os arquivos atuais migrados | G |
| 4.3 | Fuso fixo | **Adiado para o fim** (não há previsão de loja fora do horário de Brasília) | G |
| 4.4 | Agendador não escala | Fila da Cloudflare, um trabalho por loja, com nova tentativa | M |
| 4.5 | Modelos da Meta globais | Nomes por número conectado, com o do servidor como reserva | P |
| 4.6 | Mapas e OTP compartilhados | Contagem por loja | P |
| 4.7 | Dados legais por loja | Instagram, CNPJ e razão social nas telas | P |
| 4.8 | Nome antigo "Demais bairros de Maringá" | Renomear e mover para o tema | P |

---

## Fase 5 — LGPD, desempenho e limpeza

| # | Item | O que fazer | Tam. |
|---|---|---|---|
| 5.1 | Exclusão e anonimização de cliente | Ação no painel que anonimiza sem apagar o registro fiscal | M |
| 5.2 | Prazo de descarte | Limpeza diária de `whatsapp_messages`, fila de entrada e eventos do funil com mais de **6 meses**. **Nunca apagar `whatsapp_sessions`** (guarda o "PARAR" do cliente) | P |
| 5.3 | Campanhas e saldo carregam tudo | Consultar em lotes, só os candidatos | M |
| 5.4 | Índices por loja | As 7 tabelas listadas na auditoria | P |
| 5.5 | Código morto | Remover funções sem uso, `_db.cjs`, scripts de uso único e imagens (conferindo URLs gravadas no banco) | P |
| 5.6 | ESLint e arquivos grandes | Configurar o ESLint no CI; dividir `actions/admin.ts` por domínio | M |

---

## Ordem recomendada

1. Fase 0 (publicar).
2. 1.1, 1.2, 1.3, 1.4 e 2.1.
3. 3.1, 3.2, 3.3, 3.4 e 2.2 — o mínimo para vender com segurança.
4. 2.3 a 2.6, 4.1, 3.5 a 3.7.
5. 4.2 a 4.8, 3.8, 3.9 e Fase 5.

## Decisões (respondidas em 03/12/2026)

| Pergunta | Decisão |
|---|---|
| Loja suspensa | Mantém o cardápio e mostra a loja fechada |
| Suspensão | Manual |
| Segundo fator do operador | Aplicativo autenticador |
| Fuso diferente de Brasília | Sem previsão: fica por último |
| Histórico de conversas | Descartar após 6 meses |
| Topo do cardápio | Só o operador edita, por enquanto |

### Por que 6 meses de conversa é suficiente

O sistema olha pouco para trás: a assistente usa as últimas 12 mensagens do pedido atual; Falhas e relatório de recuperação, até 30 dias; pedido de avaliação, 30 dias; origem de anúncio, 7 dias. Vendas, clientes e relatórios saem dos **pedidos**, que não são descartados. O que se perde é só consultar conversas muito antigas numa reclamação tardia.
