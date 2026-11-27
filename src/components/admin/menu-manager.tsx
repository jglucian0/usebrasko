"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ClipboardList, GripVertical, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { reorderProducts, toggleProductAvailability } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { CatalogProduct } from "@/core/schemas/product";
import type { CatalogCategoryWithStatus } from "@/infra/db/queries";
import { cn, formatCents } from "@/lib/utils";

import { AddonManager } from "./addon-manager";
import { useModules } from "./modules-context";
import { CategoryForm, ProductForm } from "./menu-form";
import { PageHeader } from "./page-header";
import { useRunAction } from "./use-run-action";

type Editing =
  | { kind: "category"; categoryId: string | null }
  | { kind: "product"; productId: string | null; categoryId: string }
  | null;

function ProductRow({
  product,
  onEdit,
  dragDisabled,
}: {
  product: CatalogProduct;
  onEdit: () => void;
  dragDisabled: boolean;
}) {
  const modules = useModules();
  const { run, isPending, error } = useRunAction();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: product.id,
    disabled: dragDisabled,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform ? { ...transform, x: 0 } : null), transition }}
      className={cn("relative space-y-1 bg-surface py-3", isDragging && "z-10 rounded-xl shadow-lg")}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className={cn("truncate font-semibold", !product.isAvailable && "text-muted line-through")}>
            {product.name}
          </p>
          <p className="text-xs text-muted">
            {formatCents(product.priceCents)}
            {product.isFeatured ? " • Destaque" : ""}
            {product.addonGroups.length > 0 ? ` • ${product.addonGroups.length} grupo(s)` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden text-xs text-muted sm:block">{product.isAvailable ? "Ativo" : "Pausado"}</span>
          <Switch
            aria-label={`Pausa rápida de ${product.name}`}
            checked={product.isAvailable}
            disabled={isPending}
            onCheckedChange={(checked) => run(() => toggleProductAvailability({ id: product.id, isAvailable: checked }))}
          />
          {modules.erpFinance ? (
            <Link
              href="/admin/estoque?aba=fichas"
              aria-label={`Ficha técnica de ${product.name}`}
              title="Ficha técnica"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <ClipboardList className="h-4 w-4" />
            </Link>
          ) : null}
          <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Editar ${product.name}`} onClick={onEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
          <button
            type="button"
            ref={setActivatorNodeRef}
            aria-label={`Arrastar para reordenar ${product.name}`}
            title="Arraste para mudar a ordem"
            disabled={dragDisabled}
            className="flex h-9 w-7 cursor-grab touch-none items-center justify-center rounded-md text-muted hover:bg-surface-2 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-5 w-5" />
          </button>
        </div>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </li>
  );
}

/** Lista de produtos de uma categoria; arrastar pela alça reordena e grava a nova ordem. */
function CategoryProducts({
  categoryId,
  products,
  onEdit,
}: {
  categoryId: string;
  products: CatalogProduct[];
  onEdit: (productId: string) => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState(products);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Quando a tela revalida (router.refresh), volta a refletir o que está no servidor. */
  useEffect(() => setItems(products), [products]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((p) => p.id === active.id);
    const to = items.findIndex((p) => p.id === over.id);
    if (from < 0 || to < 0) return;

    const previous = items;
    const next = arrayMove(items, from, to);
    setItems(next);
    setSaving(true);
    setError(null);
    try {
      const result = await reorderProducts({ categoryId, orderedIds: next.map((p) => p.id) });
      if (!result.ok) {
        setItems(previous);
        setError(result.error);
      } else {
        router.refresh();
      }
    } catch {
      setItems(previous);
      setError("Não foi possível salvar a nova ordem. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={items.map((p) => p.id)} strategy={verticalListSortingStrategy}>
          <ul className="divide-y divide-border px-4">
            {items.map((product) => (
              <ProductRow key={product.id} product={product} dragDisabled={saving} onEdit={() => onEdit(product.id)} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {error ? <p className="px-4 pb-3 text-xs text-red-600">{error}</p> : null}
    </>
  );
}

export function MenuManager({ categories }: { categories: CatalogCategoryWithStatus[] }) {
  // "+ Novo Produto" do Cardápio abre esta tela com ?novo=produto (já com o formulário aberto).
  const wantsNewProduct = useSearchParams().get("novo") === "produto";
  const [editing, setEditing] = useState<Editing>(() =>
    wantsNewProduct && categories[0] ? { kind: "product", productId: null, categoryId: categories[0].id } : null,
  );
  const close = () => setEditing(null);

  const allProducts = categories.flatMap((c) => c.products);
  const editingProduct =
    editing?.kind === "product" && editing.productId
      ? (allProducts.find((p) => p.id === editing.productId) ?? null)
      : null;
  const editingCategory =
    editing?.kind === "category" && editing.categoryId
      ? (categories.find((c) => c.id === editing.categoryId) ?? null)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gerenciar cardápio"
        description="Categorias, produtos, preços, fotos e grupos de adicionais."
        actions={
          <>
            <Button
              variant="outline"
              className="border-slate-200 text-slate-700"
              onClick={() => setEditing({ kind: "category", categoryId: null })}
            >
              <Plus className="h-4 w-4" /> Nova categoria
            </Button>
            <Button
              className="bg-[#F59E0B] text-[#0B131E] hover:bg-[#d98a09]"
              disabled={categories.length === 0}
              onClick={() => categories[0] && setEditing({ kind: "product", productId: null, categoryId: categories[0].id })}
            >
              <Plus className="h-4 w-4" /> Novo Produto
            </Button>
          </>
        }
      />

      {categories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted">
          Nenhuma categoria cadastrada. Crie a primeira para começar.
        </p>
      ) : null}

      {categories.map((category) => (
        <section key={category.id} className="rounded-2xl border border-border bg-surface">
          <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate font-extrabold">{category.name}</h2>
              {!category.isActive ? (
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-600">Oculta</span>
              ) : null}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing({ kind: "category", categoryId: category.id })}
              >
                <Pencil className="h-4 w-4" /> Editar
              </Button>
              <Button
                size="sm"
                onClick={() => setEditing({ kind: "product", productId: null, categoryId: category.id })}
              >
                <Plus className="h-4 w-4" /> Produto
              </Button>
            </div>
          </header>

          {category.products.length === 0 ? (
            <p className="p-4 text-xs text-muted">Sem produtos nesta categoria.</p>
          ) : (
            <CategoryProducts
              categoryId={category.id}
              products={category.products}
              onEdit={(productId) => setEditing({ kind: "product", productId, categoryId: category.id })}
            />
          )}
        </section>
      ))}

      <Sheet
        open={editing?.kind === "category"}
        onOpenChange={(open) => !open && close()}
        title="Categoria"
        side="right"
      >
        {editing?.kind === "category" ? (
          <div className="flex-1 overflow-y-auto">
            <CategoryForm
              key={editing.categoryId ?? "new"}
              category={editingCategory}
              onDone={close}
            />
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={editing?.kind === "product"}
        onOpenChange={(open) => !open && close()}
        title="Produto"
        side="right"
      >
        {editing?.kind === "product" ? (
          <div className="flex-1 overflow-y-auto">
            <ProductForm
              key={`product-${editing.productId ?? "new"}`}
              product={editingProduct}
              defaultCategoryId={editing.categoryId}
              categories={categories.map((c) => ({ id: c.id, name: c.name }))}
              // Após criar, fecha o painel: reabrir o produto recém-criado antes da lista atualizar deixava o
              // formulário em branco e o botão "Salvar" sem efeito. Ao editar, o painel segue aberto.
              onSaved={() => setEditing((prev) => (prev?.kind === "product" && !prev.productId ? null : prev))}
              onDeleted={close}
            />
            {editingProduct ? (
              <AddonManager key={`addons-${editingProduct.id}`} product={editingProduct} />
            ) : (
              <p className="border-t border-border p-4 text-xs text-muted">
                Salve o produto e abra-o novamente para cadastrar grupos de adicionais.
              </p>
            )}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
