# Hero de cada loja

O hero (cabeçalho do cardápio) de cada loja é montado à mão pelo operador. O dono da loja não edita nada disto.

## Onde mexer

| O que | Onde |
| --- | --- |
| Textos, título, diferenciais, bilhete e cartões da loja | `heroes/<slug>.ts` (ex.: `armazem-dona-luiza.ts`) |
| Fotos (fundo e cartões) | `public/heroes/<slug>/` e os caminhos no arquivo acima (`/heroes/<slug>/fundo-1600.webp`) |
| Qual conteúdo cada loja usa | `heroes/registry.ts` (pelo `slug`) |
| Estrutura do hero (layout, cores, animação) | `../hero.tsx` (comum a todas as lojas) |

O conteúdo da Passaporte fica em `heroes/passaporte.ts` e é o padrão de qualquer loja sem arquivo próprio.

## Título

`*palavra*` vira destaque (cor de realce) e quebra de linha vira nova linha: `"SABOR *ARTESANAL*\nEM CADA *PAUSA*"`.

## Loja nova

1. Copie `heroes/armazem-dona-luiza.ts` para `heroes/<slug>.ts` e troque os textos.
2. Crie `public/heroes/<slug>/` e coloque as fotos (fundo em 828, 1600 e 2752 px de largura; cartão 509×801).
3. Registre em `heroes/registry.ts`.

## Cartões do carrossel

Cada cartão tem `destination` (código, título, cidade, cor, carimbo), `artworkUrl` (imagem pronta do cartão; `null` = cartão desenhado
com os selos de `cardBrand`) e `productMatch` (trecho do nome do produto ou da categoria que liga o cartão a um item do cardápio, para a
foto e o botão "Pedir"). Com `cards: null` a loja usa os destinos da Passaporte.

## Vitrine alternativa

O hero "Vitrine Assinatura" (`../signature-showcase-hero.tsx`) só aparece para a loja com `tenants.hero_theme = 'STANDARD_SHOWCASE'`.
