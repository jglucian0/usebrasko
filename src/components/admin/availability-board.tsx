"use client";

import { ArrowDown, ArrowUp, ChevronDown, ImageOff, Pencil, Plus, Search, Settings2, Smartphone, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { reorderCategories } from "@/actions/menu-admin";
import { buildPreviewMenu, moveCategory } from "@/core/menu/preview";
import {
  quickEditProduct,
  saveCategory,
  toggleAddonAvailability,
  toggleAddonGroupAvailability,
  toggleProductAvailability,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { AdminRole } from "@/core/schemas/common";
import type { CatalogAddon, CatalogAddonGroup, CatalogProduct } from "@/core/schemas/product";
import type { CatalogCategoryWithStatus } from "@/infra/db/queries";
import { cn, formatCents } from "@/lib/utils";

import { MenuPhonePreview, type PreviewStore } from "./menu-phone-preview";
import { PageHeader } from "./page-header";
import { centsToReais, reaisToCents } from "./money";
import { useRunAction } from "./use-run-action";

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function StockSwitch({
  checked,
  label,
  disabled,
  offLabel = "Esgotado",
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  offLabel?: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span
        className={cn(
          "rounded-full px-2.5 py-0.5 text-xs font-semibold",
          checked ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
        )}
      >
        {checked ? "Disponível" : offLabel}
      </span>
      <Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function AddonRow({ addon }: { addon: CatalogAddon }) {
  const { run, isPending, error } = useRunAction();
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-2">
        <p className={cn("min-w-0 flex-1 truncate text-sm", !addon.isAvailable && "text-muted line-through")}>
          {addon.name}
          {addon.priceCents > 0 ? (
            <span className="text-xs text-muted"> • +{formatCents(addon.priceCents)}</span>
          ) : null}
        </p>
        <StockSwitch
          checked={addon.isAvailable}
          label={`Disponibilidade de ${addon.name}`}
          disabled={isPending}
          onChange={(value) => run(() => toggleAddonAvailability({ id: addon.id, isAvailable: value }))}
        />
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

function GroupRow({ group }: { group: CatalogAddonGroup }) {
  const { run, isPending, error } = useRunAction();
  const [open, setOpen] = useState(false);
  const available = group.addons.length > 0 && group.addons.every((a) => a.isAvailable);
  const partial = !available && group.addons.some((a) => a.isAvailable);

  return (
    <li className="space-y-1 py-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm font-semibold"
          aria-expanded={open}
        >
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition", open && "rotate-180")} />
          <span className="truncate">{group.name}</span>
          <span className="shrink-0 text-xs font-normal text-muted">
            {group.addons.length} item(ns){partial ? " • parcial" : ""}
          </span>
        </button>
        <StockSwitch
          checked={available}
          label={`Disponibilidade do grupo ${group.name}`}
          disabled={isPending || group.addons.length === 0}
          onChange={(value) => run(() => toggleAddonGroupAvailability({ id: group.id, isAvailable: value }))}
        />
      </div>
      {open ? (
        <ul className="ml-5 divide-y divide-border/60 border-l border-border pl-3">
          {group.addons.map((addon) => (
            <AddonRow key={addon.id} addon={addon} />
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

function QuickEdit({ product, onClose }: { product: CatalogProduct; onClose: () => void }) {
  const { run, isPending, error, setError } = useRunAction();
  const [price, setPrice] = useState(centsToReais(product.priceCents));
  const [description, setDescription] = useState(product.description ?? "");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const priceCents = reaisToCents(price);
    if (priceCents === null) {
      setError("Preço inválido (ex: 35,90).");
      return;
    }
    run(() => quickEditProduct({ id: product.id, priceCents, description }), onClose);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field label="Preço (R$)">
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} />
        </Field>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" size="sm" disabled={isPending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

function ProductRow({
  product,
  category,
  canEdit,
}: {
  product: CatalogProduct;
  category: string;
  canEdit: boolean;
}) {
  const { run, isPending, error } = useRunAction();
  const [editing, setEditing] = useState(false);
  const [showGroups, setShowGroups] = useState(false);

  return (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300">
      <div className="flex items-start gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.imageUrl}
              alt={product.name}
              width={56}
              height={56}
              loading="lazy"
              className={cn("h-full w-full object-cover", !product.isAvailable && "opacity-50 grayscale")}
            />
          ) : (
            <ImageOff className="h-5 w-5" aria-label="Sem foto" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate font-semibold text-slate-900", !product.isAvailable && "text-slate-400 line-through")}>
            {product.name}
          </p>
          <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">{formatCents(product.priceCents)}</p>
          {product.description ? <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{product.description}</p> : null}
        </div>
        {canEdit ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 border-slate-200 text-slate-700"
            aria-label={`Editar preço e descrição de ${product.name}`}
            onClick={() => setEditing((v) => !v)}
          >
            <Pencil className="h-4 w-4" />
            <span className="hidden sm:inline">Editar</span>
          </Button>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <span className="truncate text-xs text-slate-500">{category}</span>
        <StockSwitch
          checked={product.isAvailable}
          offLabel="Pausado"
          label={`Disponibilidade de ${product.name}`}
          disabled={isPending}
          onChange={(value) => run(() => toggleProductAvailability({ id: product.id, isAvailable: value }))}
        />
      </div>
      {product.addonGroups.length > 0 ? (
        <button type="button" onClick={() => setShowGroups((v) => !v)} className="text-xs font-semibold text-brand">
          {showGroups ? "Ocultar" : "Ver"} {product.addonGroups.length} grupo(s) de adicionais
        </button>
      ) : null}
      {showGroups ? (
        <ul className="divide-y divide-border/60 rounded-xl bg-surface-2/50 px-3">
          {product.addonGroups.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </ul>
      ) : null}
      {editing ? <QuickEdit product={product} onClose={() => setEditing(false)} /> : null}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

function CategoryRow({
  category,
  selected,
  canEdit,
  isFirst,
  isLast,
  onSelect,
  onMove,
}: {
  category: CatalogCategoryWithStatus;
  selected: boolean;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const { run, isPending } = useRunAction();
  return (
    <li
      className={cn(
        "flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition",
        selected ? "border-[#FF5A1F] bg-orange-50" : "border-slate-200 bg-white hover:border-slate-300",
      )}
    >
      <button type="button" onClick={onSelect} aria-pressed={selected} className="min-w-0 flex-1 px-1 py-1 text-left">
        <span className={cn("block truncate text-sm font-semibold", category.isActive ? "text-slate-900" : "text-slate-400")}>
          {category.name}
        </span>
        <span className="text-xs text-slate-500">
          {category.products.length} {category.products.length === 1 ? "item" : "itens"}
          {category.isActive ? "" : " • oculta"}
        </span>
      </button>
      {canEdit ? (
        <>
          <div className="flex flex-col">
            <button
              type="button"
              aria-label={`Subir ${category.name}`}
              disabled={isFirst || isPending}
              onClick={() => onMove(-1)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-900 disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Descer ${category.name}`}
              disabled={isLast || isPending}
              onClick={() => onMove(1)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-900 disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <Switch
            aria-label={category.isActive ? `Ocultar ${category.name} do cardápio` : `Mostrar ${category.name} no cardápio`}
            checked={category.isActive}
            disabled={isPending}
            onCheckedChange={(value) =>
              run(
                () => saveCategory({ id: category.id, name: category.name, sortOrder: category.sortOrder, isActive: value }),
                undefined,
                value ? "Categoria visível no cardápio." : "Categoria oculta do cardápio.",
              )
            }
          />
        </>
      ) : null}
    </li>
  );
}

export function AvailabilityBoard({
  categories,
  role,
  store,
}: {
  categories: CatalogCategoryWithStatus[];
  role: AdminRole;
  store: PreviewStore;
}) {
  const [query, setQuery] = useState("");
  const [onlyOut, setOnlyOut] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [previewOpen, setPreviewOpen] = useState(false);
  const { run: runReorder } = useRunAction();
  const isOwner = role === "OWNER";

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return categories
      .filter((category) => categoryFilter === "all" || category.id === categoryFilter)
      .map((category) => ({
        ...category,
        products: category.products.filter((p) => {
          const allAvailable = p.isAvailable && p.addonGroups.every((g) => g.addons.every((a) => a.isAvailable));
          if (onlyOut && allAvailable) return false;
          if (!q) return true;
          return (
            normalize(p.name).includes(q) ||
            p.addonGroups.some(
              (g) => normalize(g.name).includes(q) || g.addons.some((a) => normalize(a.name).includes(q)),
            )
          );
        }),
      }))
      .filter((c) => c.products.length > 0);
  }, [categories, query, onlyOut, categoryFilter]);

  /* O preview usa as mesmas categorias já carregadas na tela: nenhuma consulta a mais. */
  const previewMenu = useMemo(() => buildPreviewMenu(categories), [categories]);
  const previewSelected = categoryFilter === "all" ? null : categoryFilter;

  function move(id: string, direction: -1 | 1) {
    const next = moveCategory(categories, id, direction);
    if (!next) return;
    runReorder(() => reorderCategories({ orderedIds: next.map((c) => c.id) }), undefined, "Ordem das categorias salva.");
  }

  const previewButton = (
    <Button type="button" variant="outline" className="border-slate-200 text-slate-700 2xl:hidden" onClick={() => setPreviewOpen(true)}>
      <Smartphone className="h-4 w-4" /> Pré-visualizar celular
    </Button>
  );

  const actions = (
    <>
      {previewButton}
      {isOwner ? (
        <>
          <Button asChild variant="outline" className="border-slate-200 text-slate-700">
            <Link href="/admin/cardapio/gerenciar">
              <Settings2 className="h-4 w-4" /> Gerenciar cardápio
            </Link>
          </Button>
          <Button asChild className="bg-[#FF5A1F] text-white hover:bg-[#E64A12]">
            <Link href="/admin/cardapio/gerenciar?novo=produto">
              <Plus className="h-4 w-4" /> Novo Produto
            </Link>
          </Button>
        </>
      ) : null}
    </>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Cardápio" description="Pause itens em falta com 1 clique — reflete na loja na hora." actions={actions} />

      <div className="grid items-start gap-5 xl:grid-cols-[240px_minmax(0,1fr)] 2xl:grid-cols-[240px_minmax(0,1fr)_340px]">
        {/* Coluna 1: categorias (no celular vira uma faixa rolável) */}
        <aside className="space-y-3 xl:sticky xl:top-20" aria-label="Categorias">
          <div role="tablist" aria-label="Filtrar por categoria" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] xl:hidden">
            {[{ id: "all", name: "Todas" }, ...categories.map((c) => ({ id: c.id, name: c.name }))].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === c.id}
                onClick={() => setCategoryFilter(c.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition",
                  categoryFilter === c.id
                    ? "border-[#121417] bg-[#121417] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="hidden space-y-2 xl:block">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              aria-pressed={categoryFilter === "all"}
              className={cn(
                "w-full rounded-xl border px-3 py-2 text-left text-sm font-semibold transition",
                categoryFilter === "all" ? "border-[#FF5A1F] bg-orange-50 text-slate-900" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
              )}
            >
              Todas as categorias
            </button>
            <ul className="space-y-2">
              {categories.map((category, index) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  selected={categoryFilter === category.id}
                  canEdit={isOwner}
                  isFirst={index === 0}
                  isLast={index === categories.length - 1}
                  onSelect={() => setCategoryFilter(category.id)}
                  onMove={(direction) => move(category.id, direction)}
                />
              ))}
            </ul>
            {isOwner ? (
              <Button asChild variant="outline" className="w-full border-dashed border-slate-300 text-slate-700">
                <Link href="/admin/cardapio/gerenciar">
                  <Plus className="h-4 w-4" /> Nova categoria
                </Link>
              </Button>
            ) : null}
          </div>
        </aside>

        {/* Coluna 2: produtos da categoria */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar produto, grupo ou adicional…"
                className="border-slate-200 bg-white pl-9"
                aria-label="Buscar no cardápio"
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <Switch checked={onlyOut} onCheckedChange={setOnlyOut} aria-label="Mostrar só esgotados" />
              Só esgotados
            </label>
          </div>

          {visible.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
              Nada encontrado.
            </p>
          ) : null}

          {visible.map((category) => (
            <section key={category.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <h2 className="border-b border-slate-200/80 px-4 py-3 font-extrabold text-slate-900">{category.name}</h2>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
                {category.products.map((product) => (
                  <ProductRow key={product.id} product={product} category={category.name} canEdit={isOwner} />
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Coluna 3: preview ao vivo (só no desktop largo; no celular abre por botão) */}
        <aside className="sticky top-20 hidden 2xl:block" aria-label="Prévia no celular">
          <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">Como o cliente vê</p>
          <MenuPhonePreview store={store} categories={previewMenu} selectedCategoryId={previewSelected} />
        </aside>
      </div>

      {previewOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 2xl:hidden" role="dialog" aria-modal="true" aria-label="Pré-visualização no celular">
          <div className="relative max-h-full overflow-y-auto">
            <button
              type="button"
              aria-label="Fechar pré-visualização"
              onClick={() => setPreviewOpen(false)}
              className="absolute -right-1 -top-1 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-700 shadow-lg"
            >
              <X className="h-5 w-5" />
            </button>
            <MenuPhonePreview store={store} categories={previewMenu} selectedCategoryId={previewSelected} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
