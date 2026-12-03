import { ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { getStorefrontData } from "@/actions/storefront";
import { RestoreCart } from "@/components/storefront/restore-cart";
import { restoreSavedCart } from "@/core/cart/saved-cart";
import { findCartTenantId, loadCartSnapshotByToken } from "@/infra/carts";
import { redirectToStoreHost } from "@/infra/tenant/link-redirect";

export const dynamic = "force-dynamic";

/* O token vive na URL: sem indexação e sem vazar em Referer. */
export const metadata: Metadata = {
  title: "Seu carrinho",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#071329] p-8 text-center text-white">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
        <ShoppingBag className="h-8 w-8" />
      </span>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="max-w-sm text-sm text-white/70">{text}</p>
      <Link href="/cardapio" className="rounded-2xl bg-[#F59E0B] px-6 py-3 font-bold text-[#0A2540]">
        Ver o cardápio
      </Link>
    </main>
  );
}

/** Link do lembrete de carrinho: devolve o carrinho como o cliente deixou (só o que ainda está disponível) e abre o checkout. */
export default async function RestoreCartPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await redirectToStoreHost(await findCartTenantId(token), `/carrinho/${encodeURIComponent(token)}`);
  const data = await getStorefrontData();
  if (!data) return <Notice title="Loja indisponível" text="Não conseguimos carregar o cardápio agora. Tente de novo em instantes." />;

  const snapshot = await loadCartSnapshotByToken(data.tenant.id, token);
  if (!snapshot) {
    return <Notice title="Esse carrinho não está mais salvo" text="O link venceu ou o pedido já foi feito. Escolha seus itens de novo no cardápio." />;
  }

  const restored = restoreSavedCart(
    snapshot.items,
    data.categories.flatMap((c) => c.products),
  );
  if (restored.lines.length === 0) {
    return <Notice title="Os itens do seu carrinho saíram do cardápio" text="Dê uma olhada no cardápio: tem novidade esperando por você." />;
  }

  return <RestoreCart tenantId={data.tenant.id} lines={restored.lines} dropped={restored.dropped} adjusted={restored.adjusted} />;
}
