import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getCustomerOrders, getStorefrontData } from "@/actions/storefront";
import { OrdersView } from "@/components/storefront/orders-view";
import { PhoneLookup } from "@/components/storefront/phone-lookup";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { resolveCustomerPortal } from "@/core/customer/portal";
import { getRequestBrand } from "@/infra/brand/get-brand";

export async function generateMetadata(): Promise<Metadata> {
  const flagship = (await getRequestBrand())?.brand.flagship ?? false;
  return { title: flagship ? "Meu Passaporte" : "Meus pedidos", robots: { index: false, follow: false } };
}
export const dynamic = "force-dynamic";

export default async function MyOrdersPage() {
  const [storefront, customerData] = await Promise.all([getStorefrontData(), getCustomerOrders()]);

  /* Endereço sem loja: 404 contextual (identidade Brasko), não uma frase solta. */
  if (!storefront) notFound();

  const { tenant, categories, store, zones } = storefront;
  const portal = resolveCustomerPortal({ theme: tenant.customerPortalTheme, enableStampsCollection: tenant.enableStampsCollection });
  const flagship = portal.theme === "PASSPORT_TRAVEL";

  return (
    <StorefrontShell tenant={tenant} store={store} categories={categories}>
      {/* Faixa escura integrada à navbar */}
      <div className="bg-[#071329] px-4 pb-10 pt-8 text-center">
        <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
          {flagship ? (
            <>
              Meu <span className="text-[#F59E0B]">Passaporte</span>
            </>
          ) : (
            <>
              Meus <span className="text-[#F59E0B]">Pedidos</span>
            </>
          )}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-[#CBD5E1]">
          {flagship ? "Acompanhe seu voo, colecione carimbos e acesse seus pedidos." : "Acompanhe seus pedidos e acesse sua conta."}
        </p>
      </div>

      <div className="min-h-[calc(100dvh-64px)] bg-[#F4F6F9] px-4 pb-24 pt-6 text-[#0A2540]">
        <div className="mx-auto max-w-4xl">
          {customerData && customerData.needsRegistration ? (
            <PhoneLookup startAtRegister initialPhone={customerData.customerPhone} flagship={flagship} />
          ) : customerData ? (
            <OrdersView
              tenantId={tenant.id}
              customerName={customerData.customerName}
              customerPhone={customerData.customerPhone}
              orders={customerData.orders}
              miles={customerData.miles}
              categories={categories}
              zones={zones}
              fallbackMinutes={tenant.estimatedDeliveryMinutes}
              whatsapp={tenant.phoneWhatsapp}
              niche={tenant.niche}
              portal={portal}
              primaryColor={tenant.primaryColor}
              marketingEnabled={tenant.moduleMarketing ?? false}
              loyalty={{ name: tenant.loyaltyProgramName, unitLabel: tenant.loyaltyUnitLabel, mode: tenant.loyaltyMode as never, icon: tenant.loyaltyIcon as never }}
            />
          ) : (
            <PhoneLookup flagship={flagship} />
          )}
        </div>
      </div>
    </StorefrontShell>
  );
}
