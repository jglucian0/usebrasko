# Auditoria white-label (Etapa 1): mapa de vazamentos da Passaporte Burguer

Levantamento feito antes de qualquer alteração. Linha de base: `npm test` com 278 arquivos e 2348 testes, todos passando.

Gravidade: **A** = outra loja recebe dado, preço ou identidade errada. **B** = outra loja vê estética ou texto da Passaporte. **C** = regra espalhada (funciona hoje, mas fura a fonte única).

## A. Dados e regras de negócio errados em outras lojas

| Onde | O que acontece |
|---|---|
| `src/infra/whatsapp/shared.ts:63` (`getTenantId`) usado por `app/cardapio-rapido/page.tsx:82`, `quick-cart.ts:104`, `quick-coupon.ts:59`, `registration.ts:80,120`, `order-flow.ts:205` | Nas páginas e APIs web do Cardápio Rápido não existe escopo de número: a loja cai na **loja padrão**. Cliente de outra loja teria conta, cupom, preço e pedido procurados na Passaporte. |
| `src/infra/whatsapp/shared.ts:34,37` (`appUrl`) | Sem escopo, links de pagamento/cadastro saem com o domínio da Passaporte. |
| `src/infra/whatsapp/order-flow.ts:84`, `quick-checkout.ts:115`, `draft-flow.ts:171`, `components/quick-menu/quick-checkout-form.tsx:131` | Frete do WhatsApp calculado **a partir de Maringá** para todas as lojas. |
| `src/infra/whatsapp/order-flow.ts:86-88`, `draft-flow.ts:174-176` | Exige a zona "Demais bairros de Maringá"; loja sem tabela de bairros não fecha entrega. |
| `src/infra/whatsapp/geocode.ts:29-75` | Geocodificação do bot fixa em Maringá-PR. |
| `src/core/delivery/area.ts:26`, `quote.ts:12-56` | Área padrão (Maringá) é o valor implícito de `calculateDeliveryQuote` e dos mapas (`address-map.tsx:51`, `address-picker.tsx:70`, `checkout-form.tsx:114`, `api/address/_lib.ts:65`). |
| `src/core/store/delivery-rules.ts:6-21` | Loja sem regras salvas herda cidade, endereço e faixas da Passaporte. |
| `src/infra/whatsapp/quick-cart.ts:104` (`businessWhatsAppNumber`) | "Voltar para o WhatsApp" aponta para o número do ambiente (Passaporte). |
| `src/lib/saipos.ts:15,131` | Todo pedido enviado ao PDV leva `[Passaporte Burguer]`. |
| `src/lib/saipos.ts:165`, `lib/courier-order.ts:61,113` | Cidade ausente vira "Maringá". |
| `src/infra/brand/get-brand.ts:68-77` | Sem loja resolvida, a marca de reserva é a Passaporte. |
| `public/print-agent/agente-impressao.mjs:3,27,29`, `instalar.bat:4` | Instalador de impressão com nome e URL da Passaporte. |

## B. Estética e textos que vazam

| Onde | O que vaza |
|---|---|
| Todo o site do cliente (26 arquivos com `#F59E0B`, `#0A2540`, `#071329`, `amber-*`) | Loja sem tema cadastrado exibe azul-marinho e âmbar; `primaryColor` quase não é usado. |
| `components/storefront/menu.tsx:75-105,340-500` + `destinations.ts` | Produto chamado "México", "Tokyo" etc. em **qualquer** loja liga filtro de destinos, carimbos e "Passaporte completo!". |
| `product-card.tsx:134`, `product-modal.tsx:468,542` | Carimbo de passaporte no lugar da foto. |
| `product-modal.tsx:150,590-604`, `cart-drawer.tsx:195` | Fundo de cidade, "Embarque Primeira Classe", "Complete seu embarque", "Algo mais antes do embarque?". |
| `checkout-form.tsx:113`, `phone-lookup.tsx:114`, `miles-view.tsx:76`, `meus-pedidos/page.tsx:12`, `milhas/page.tsx:18` | `flagship` assume **true** quando falta o dado. |
| `heroes/registry.ts:31`, `passport-carousel.tsx:97`, `digital-boarding-pass.tsx:31` | Padrões "Passaporte" e "MGA". |
| `quick-checkout-form.tsx:455` | "Entregamos só em Maringá-PR." |
| `admin/store-settings-form.tsx:221,255` | Placeholders com telefone e endereço da Passaporte. |
| `admin/print-settings-form.tsx:265,330` | Pasta `ImpressaoPassaporte` e URL da Passaporte. |
| `admin/admin-shell.tsx:58`, `miles-manager.tsx:119`, `infra/miles/reminders.ts:20` | Avião e "milhas" como padrão. |
| `legal/privacidade/page.tsx:47,88,124`, `termos/page.tsx:38`, `infra/auth/otp.ts:122-142` | "Código de embarque" e prefixo `PASS-` para clientes de todas as lojas. |
| `infra/whatsapp/guardrails.ts:55-92`, `start-flow.ts:12`, `store-context.ts:117`, `tools.ts:214` | Textos/padrões do bot com a Passaporte. |
| `app/layout.tsx` (`themeColor: "#03257a"`) | Cor da barra do navegador fixa. |

## C. Regra de identidade espalhada

`slug === (process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer")` repetido em: `actions/links-admin.ts:36`, `actions/storefront.ts:185,189,292`, `actions/super-admin.ts:92`, `admin/cardapio/page.tsx:30`, `infra/brand/get-brand.ts:40`, `infra/miles/unit.ts:14`, `infra/payments/tenant-account.ts:18`, `infra/super-admin/tenants.ts:87`, `infra/super-admin/whatsapp.ts:50`, `infra/tenant/request-delivery-area.ts:18`, `infra/tenant/resolve.ts:58`, `infra/tenant/storefront-origin.ts:23`, `infra/whatsapp/{channel.ts:43,69, followups.ts:373, notifications.ts:50, shared.ts:66,76, store-context.ts:166, store-voice.ts:17}`, `middleware.ts:101` e scripts de migração/seed.

Textos editoriais fora de um módulo de tema: `core/brand/store-brand.ts:45-66`, `core/store/bot-brand.ts:55-80`, `core/delivery/area.ts:26`, `lib/site.ts`, `app/links/page.tsx:26-28,110-150`.

## D. Hero, /links, configurações

- **Hero editável pelo lojista:** `admin/store-settings-form.tsx` (selo, título, subtítulo), `core/schemas/admin.ts:42-44`, `actions/admin.ts:910-912`.
- **/links bloqueado na Passaporte:** `app/links/page.tsx:88-155` (lista fixa) e `admin/links-page-form.tsx:49` (editor recusado).
- **Endereço duplicado:** `store_settings.address` (Config → Loja) e `deliveryRules.baseAddress` (Config → Entregas). Não existe como ocultar o endereço de dark kitchen.
- **Telefones separados:** público em Config → Loja; do proprietário em Estoque → Importar XML (`importar-xml/page.tsx:53`).

## Fora do escopo desta rodada (registrado)

- Crons de follow-up e campanhas ainda processam só a loja padrão (Fase 4, item 5, do `CLAUDE.md`).
- `infra/db/seed*.ts`, `scripts/*` de carga e homologação e `core/media/urls.ts` (CDN antigo, transição) citam a Passaporte de propósito.

## Situação após a correção

Os itens das seções A, B, C e D foram corrigidos. Ressalvas:

- O vocabulário de viagem continua escrito dentro dos componentes (menu, área do cliente, milhas, hero), mas só é exibido quando a loja é a de marca própria. Nome, cidade, slug, cores de links, textos de SEO, rodapé e do bot foram para `core/themes/passport-travel`.
- As classes de cor literais continuam nos componentes; nas demais lojas elas são trocadas pelo tema derivado da cor da loja.
- Textos de vitrine já gravados no banco (`hero_badge_text`, `hero_title`, `hero_subtitle`) continuam valendo; o lojista só não os edita mais.
- O telefone do proprietário hoje serve só para receber notinhas de compra: o sistema ainda não envia alertas de pedido nem fechamento de caixa para ele.
- Antes do deploy: `npm run db:migrate-single-source` no banco de produção.
