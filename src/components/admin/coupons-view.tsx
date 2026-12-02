"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";

import type { AdminCoupon } from "@/actions/admin";
import { Button } from "@/components/ui/button";

import { unitWording } from "@/core/loyalty/voice";
import { usePanelBrand } from "@/components/admin/panel-brand-context";
import { CouponsManager, type CouponProduct } from "./coupons-manager";
import { PageHeader } from "./page-header";
import { TabBar } from "./tab-bar";

type View = "promo" | "personal";

/** Tela de Cupons: cabeçalho próprio ("Cupons Promocionais") e sub-abas Promocionais | Pessoais. */
export function CouponsView({ coupons, products }: { coupons: AdminCoupon[]; products: CouponProduct[] }) {
  const points = unitWording(usePanelBrand().loyalty?.unitLabel);
  const [view, setView] = useState<View>("promo");
  const [creating, setCreating] = useState(false);
  const counts = useMemo(() => {
    const personal = coupons.filter((c) => c.personal).length;
    return { promo: coupons.length - personal, personal };
  }, [coupons]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cupons Promocionais"
        description={
          view === "promo"
            ? "Crie e controle os cupons promocionais da loja."
            : `Cupons gerados para clientes específicos (campanhas, carrinho e ${points.unit}).`
        }
        tabs={
          <TabBar
            label="Tipo de cupom"
            value={view}
            onChange={(id) => {
              setView(id);
              if (id === "personal") setCreating(false);
            }}
            tabs={[
              { id: "promo", label: `Promocionais (${counts.promo})` },
              { id: "personal", label: `Pessoais (${counts.personal})` },
            ]}
          />
        }
        actions={
          view === "promo" && !creating ? (
            <Button className="bg-[#FF5A1F] text-white hover:bg-[#E04A12]" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Novo Cupom
            </Button>
          ) : null
        }
      />
      <CouponsManager coupons={coupons} products={products} view={view} creating={creating} onCreatingChange={setCreating} />
    </div>
  );
}
