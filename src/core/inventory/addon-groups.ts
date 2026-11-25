/**
 * No cardápio cada produto tem a sua cópia dos grupos de adicionais (o "Bacon" aparece uma vez por produto).
 * Para a ficha técnica isso é o MESMO adicional: agrupamos pelo trio grupo + nome + preço (preço diferente = outra
 * coisa, ex.: "10 unidades" de nugget x de anel de cebola) e a ficha é editada uma vez e gravada em todas as cópias.
 */

export type AddonRow = { id: string; name: string; group: string; productName: string; priceCents: number };

export type AddonCluster = {
  /** Id canônico (o menor): é o que a tela usa como identificador. */
  id: string;
  name: string;
  group: string;
  memberIds: string[];
  /** Produtos em que este adicional aparece (sem repetição, em ordem alfabética). */
  usedIn: string[];
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export function groupDuplicateAddons(rows: readonly AddonRow[]): AddonCluster[] {
  const clusters = new Map<string, AddonCluster>();
  for (const r of rows) {
    const key = `${norm(r.group)}|${norm(r.name)}|${r.priceCents}`;
    const c = clusters.get(key) ?? { id: r.id, name: r.name, group: r.group, memberIds: [], usedIn: [] };
    c.memberIds.push(r.id);
    if (!c.usedIn.includes(r.productName)) c.usedIn.push(r.productName);
    clusters.set(key, c);
  }
  return [...clusters.values()]
    .map((c) => {
      const memberIds = [...c.memberIds].sort();
      return { ...c, id: memberIds[0], memberIds, usedIn: [...c.usedIn].sort((a, b) => a.localeCompare(b, "pt-BR")) };
    })
    .sort((a, b) => a.group.localeCompare(b.group, "pt-BR") || a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id));
}
