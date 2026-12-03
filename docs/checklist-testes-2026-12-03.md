# Checklist de testes — 03/12/2026

Marque o que passou. Se algo falhar, anote a loja, o horário e o que apareceu na tela.

## 0. Antes do envio

- [ ] Conferir que o `.env.local` aponta para o banco de **staging** (branch de desenvolvimento do Neon).
- [ ] `npm install` (as dependências mudaram).
- [ ] `npm run db:migrate:dev` — o staging **não** roda migração sozinho.
- [ ] Segredos do staging: `SUPER_ADMIN_USERS`, `PAYMENTS_ENCRYPTION_KEY`, `CRON_SECRET`, `RESEND_API_KEY`.
- [ ] `git push origin dev` e esperar o workflow de staging ficar verde.
- [ ] `https://dev.usebrasko.com.br/api/health` responde `"status":"ok"` e `"env":"staging"`.

## 1. Operador (`app.dev.usebrasko.com.br/super-admin`)

- [ ] Primeiro acesso com o código em branco leva à tela do autenticador; ler o QR e confirmar.
- [ ] Sair e entrar de novo: sem código é recusado; com código entra.
- [ ] Código errado ou repetido é recusado.
- [ ] Editar uma loja de teste → **Suspender loja** (motivo + código). A lista mostra "Suspensa".
- [ ] Cardápio dela: continua abrindo, como **fechada**; não deixa fazer pedido.
- [ ] Painel dela: mostra o aviso e não deixa reabrir.
- [ ] Reativar: volta ao normal.
- [ ] A Passaporte não pode ser suspensa.
- [ ] Redefinir a senha de um dono e excluir uma loja de teste pedem código novo.
- [ ] Aba **Registro** mostra tudo acima, sem senha nem código.

## 2. Saúde e alertas

- [ ] Aba **Saúde** abre; cada loja mostra só o que é dela; o ponto na lista de lojas bate com a aba.
- [ ] **Testar agora** informa quantos tokens testou.
- [ ] Staging não tem agendamento automático. No horário de uma loja, chamar à mão:
      `curl -H "Authorization: Bearer <CRON_SECRET de staging>" https://dev.usebrasko.com.br/api/cron/whatsapp-followups`
- [ ] Com um problema aberto, o e-mail chega **uma vez**; chamar de novo não repete.
- [ ] Impressão (se houver computador de teste): desligar o agente por mais de 15 min com a loja aberta, chamar o agendamento e ver o alerta; ligar e ver encerrar.

## 3. Pedido e pagamento (afetado pelos filtros novos)

- [ ] Pedido no site até o Pix; pagamento confirma e o pedido vai para a cozinha.
- [ ] Link de pagamento do WhatsApp aberto em aba anônima mostra o resumo do pedido.
- [ ] "Meus pedidos" e a área de fidelidade abrem com o cliente logado.
- [ ] Cupom normal, cupom "só 1º pedido", limite por cliente e cupom com brinde (o nome do brinde aparece).
- [ ] Pedido pago aparece no Financeiro (DRE) e baixa o estoque, se houver ficha.
- [ ] Saipos (se a loja de teste tiver): o pedido chega com cliente e itens.
- [ ] Repetir o clique em "finalizar" não cria dois pedidos.

## 4. Salão

- [ ] Abrir mesa, pedir pelo painel, pelo garçom e pelo QR.
- [ ] Vários envios seguidos pelo QR: o limite por mesa continua funcionando.
- [ ] "Chamar garçom" e "Pedir conta"; "Atendi" limpa o aviso.
- [ ] Juntar mesas, pedir de uma mesa extra, separar.
- [ ] Cancelar um item com motivo e transferir um item para outra mesa.
- [ ] Reserva: criar, tentar sobrepor no mesmo horário (recusa).
- [ ] Fechar a conta com divisão por itens; mesa fica "a limpar" e libera.
- [ ] Renomear uma mesa com conta aberta atualiza o nome nos pedidos dela.

## 5. Cardápio

- [ ] Trocar a foto de um produto pelo botão de envio funciona.
- [ ] Salvar um produto sem mexer na foto continua funcionando (inclusive os antigos).
- [ ] Cadastrar produto com foto na tela de ativação funciona.

## 6. WhatsApp (precisa de número de teste; senão, testar em produção)

- [ ] "Oi" e "tem combo?": a assistente responde e o **link do cardápio vem junto**, abrindo a loja certa.
- [ ] Insistir em pedir pelo chat: na segunda vez avisa que uma atendente vai ajudar.
- [ ] Lembrete de pagamento e aviso de status saem pelo número da loja.
- [ ] Loja sem número não envia nada.
- [ ] Nota alta: pede avaliação só se a loja tiver o link do Google na página de links.
- [ ] Duas lojas: conversas e **Falhas** separadas.
- [ ] Textos usam "do/no" com o nome da loja corretamente.

## 6b. Correções de 03/12 (tarde)

- [ ] Cardápio Rápido, pagar na entrega: "Voltar ao WhatsApp" abre a conversa do número **conectado** da loja.
- [ ] Loja sem Asaas (Armazém, Divino): o site e o Cardápio Rápido não mostram "Pagar online".
- [ ] Depois de reconectar o Asaas (8.2), a Passaporte volta a mostrar Pix e cartão.
- [ ] Visitante confirma o código; se o pedido falhar e ele tentar de novo, **não** recebe outro código.
- [ ] Cabeçalho mostra o nome da conta logada (não o de um login anterior no mesmo aparelho).
- [ ] Computador: o menu do site mostra o programa de fidelidade; com o módulo desligado, some (também no celular).
- [ ] Configurações: todas as abas aparecem, inclusive "Página de links", no computador e no celular.
- [ ] `/super-admin/marketing`: enviar um teste para o seu número; o status vira "Entregue" e depois "Lida".
- [ ] Marketing da loja: o quadro "Suas mensagens estão chegando?" mostra o teste do cliente real (testes do operador não contam).

## 7. Publicar em produção

- [ ] Confirmar no Asaas que a chave antiga do histórico do Git foi revogada.
- [ ] Token permanente da Meta em `WHATSAPP_ACCESS_TOKEN`.
- [ ] Secrets de produção: `RESEND_API_KEY`, `PAYMENTS_ENCRYPTION_KEY`, `SUPER_ADMIN_USERS`; opcional `OPERATOR_ALERT_EMAILS`.
- [ ] Pull Request `dev` → `main`, fora do pico (o workflow roda as migrações antes do deploy).
- [ ] Logo após: ligar o autenticador em produção.
- [ ] Um pedido real pequeno na Passaporte, com a baixa do pagamento. O webhook antigo do Asaas mudou: **é o teste mais importante**.
- [ ] No painel do Asaas, conferir que o webhook não tem fila parada.
- [ ] Depois de 10 min no horário da loja, a aba **Saúde** mostra a hora dos agendamentos.
- [ ] Opcional: monitor externo apontando para `/api/health`.
