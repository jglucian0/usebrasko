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

## 8. Chaves e segredos de produção

### 8.1 Conferir se tudo foi enviado

- [ ] `npm run secrets:check` termina com "Todos os obrigatórios estão no Worker". Ele mostra só os nomes, o que falta, o que sobra e o formato da sua cópia local.
- [ ] A Cloudflare **não mostra valores**: o nome presente não garante o valor certo. Confirme pelo uso: os itens abaixo.
- [ ] `curl https://app.usebrasko.com.br/api/health` responde `"status":"ok"`, `"env":"production"`, `"envOk":true`.
- [ ] Banco: o cardápio abre. Imagens: trocar a foto de um produto funciona.
- [ ] E-mail: "Esqueci minha senha" no painel chega.
- [ ] Turnstile e OTP: login de cliente no site envia o código.
- [ ] WhatsApp: teste em `/super-admin/marketing`; "oi" no número e a assistente responde (Gemini).
- [ ] Asaas: pedido pequeno pago e baixado sozinho.
- [ ] Cifras: o login do operador com autenticador funciona; WhatsApp da loja continua enviando.
- [ ] GitHub (Settings → Secrets and variables → Actions): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NEON_DATABASE_URL_PROD`, `NEON_DATABASE_URL`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_ENDPOINT`. Variáveis: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `R2_PUBLIC_URL`, `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_GA_ID`. O Environment "production" precisa enxergar os de deploy.

### 8.2 O que trocar agora

- [ ] **Chave do Asaas**: revogar a antiga (está no histórico do Git) e criar uma de produção.
- [ ] **Reconectar o Asaas da Passaporte** em Configurações → Pagamentos: a conexão salva não abre mais com a chave de cifra atual. Até lá o pagamento online dela não funciona.
- [ ] **Remover o sandbox**: `ASAAS_API_URL` e `ASAAS_API_KEY` de produção e apagar `ALLOW_ASAAS_SANDBOX` do `wrangler.jsonc`.
- [ ] **Token da Meta**: confirmar que é o permanente (usuário do sistema), não o de 24 h.
- [ ] **Apagar do Worker o que sobra** (lista do `secrets:check`). Se a senha de `SEED_ADMIN_PASSWORD` ainda é a de algum usuário do painel, troque em Meu perfil.
- [ ] Qualquer chave que já tenha ido para print, conversa, e-mail ou repositório: trocar.

### 8.3 NÃO trocar nem acrescentar

- `PAYMENTS_ENCRYPTION_KEY`: o autenticador do operador depende dela.
- `WHATSAPP_ENCRYPTION_KEY`: o token do número conectado depende dela.
- `FISCAL_ENCRYPTION_KEY`: cifra a configuração fiscal.
- `INTEGRATIONS_ENCRYPTION_KEY`: **não crie agora**; ela passaria na frente e o autenticador pararia de abrir.
- Guarde as cifras num gerenciador de senhas. Perdidas, não há recuperação.

### 8.4 Como enviar

```
npx wrangler secret put NOME      # cole o valor quando pedir
npx wrangler secret delete NOME   # apagar
```

O que começa com `NEXT_PUBLIC_` entra no build: altere em GitHub → Variables e publique de novo.

### 8.5 Geração manual

```
# AUTH_SECRET (trocar desloga todo mundo)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# CRON_SECRET, ASAAS_WEBHOOK_TOKEN, WHATSAPP_VERIFY_TOKEN, SAIPOS_WEBHOOK_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# WHATSAPP_SESSION_SECRET (trocar invalida os links já enviados aos clientes)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Chave de cifra NOVA (só para um ambiente que ainda não guardou nada)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# SUPER_ADMIN_USERS (pede e-mail e senha de 12 a 72 caracteres)
npm run super-admin:hash

# VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (trocar obriga os entregadores a ativar o aviso de novo)
npm run push:keys
```

`ASAAS_WEBHOOK_TOKEN` e `WHATSAPP_VERIFY_TOKEN` precisam ser digitados iguais no Asaas e na Meta. `CRON_SECRET` só fica no Worker.

### 8.6 Onde pegar cada chave

| Chave | Onde |
|---|---|
| `DATABASE_URL`, `NEON_DATABASE_URL_PROD` | Neon → projeto → Connect (com pooler) |
| `NEON_DATABASE_URL` (backup, GitHub) | Neon → Connect, **sem** pooler |
| Trocar a senha do banco | Neon → Roles → Reset password; depois atualizar as três acima |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `BACKUP_R2_*` | Cloudflare → R2 → Manage API tokens (o endereço e o Account ID estão na mesma tela) |
| `R2_BUCKET_NAME`, `R2_PUBLIC_URL`, `R2_REPORTS_BUCKET_NAME` | `brasko-media`, `https://cdn.usebrasko.com.br`, `brasko-reports` |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → modelo "Edit Cloudflare Workers" |
| `ASAAS_API_KEY` | Asaas (conta de produção) → Integrações → Chaves de API |
| `ASAAS_API_URL` | `https://api.asaas.com/v3` |
| `WHATSAPP_ACCESS_TOKEN`, `PLATFORM_WHATSAPP_ACCESS_TOKEN` | Meta Business → Configurações → Usuários do sistema → Gerar token (permissões `whatsapp_business_messaging` e `whatsapp_business_management`, sem expiração) |
| `WHATSAPP_PHONE_NUMBER_ID`, `PLATFORM_WHATSAPP_PHONE_NUMBER_ID` | developers.facebook.com → app → WhatsApp → Configuração da API |
| `WHATSAPP_APP_SECRET` (e `_2`) | developers.facebook.com → app → Configurações → Básico → Chave secreta |
| `WHATSAPP_TEMPLATE_*` | Nome do modelo aprovado (textos em `/super-admin/whatsapp`) |
| `GEMINI_API_KEY*` | aistudio.google.com/apikey |
| `TURNSTILE_SECRET_KEY` e site key | Cloudflare → Turnstile |
| `RESEND_API_KEY` | resend.com → API Keys |
| `META_CAPI_TOKEN`, pixel | Meta → Gerenciador de Eventos → Pixel → Configurações |
| `NEXT_PUBLIC_GA_ID` | Google Analytics → Admin → Fluxos de dados |
| `SAIPOS_*` | Suporte da Saipos |
| `ARCGIS_API_KEY` | location.arcgis.com → API keys (só Mapas Base) |
