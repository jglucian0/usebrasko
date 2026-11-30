/** Combos: separa por número de pessoas (1, 2 ou 4) pelo nome. Outras categorias não mudam. Usado pelo cardápio do cliente e pela prévia do painel. */
export function comboSections<P extends { name: string }>(category: { name: string; products: P[] }) {
  if (!/combo/i.test(category.name)) {
    return [{ title: null as string | null, products: category.products }];
  }
  const size = (n: string) => (/familia|4 batata/i.test(n) ? 4 : /2 batata/i.test(n) ? 2 : 1);
  return [
    { title: "Para 1 pessoa", products: category.products.filter((p) => size(p.name) === 1) },
    { title: "Para 2 pessoas", products: category.products.filter((p) => size(p.name) === 2) },
    { title: "Para 4 pessoas", products: category.products.filter((p) => size(p.name) === 4) },
  ].filter((g) => g.products.length > 0);
}
