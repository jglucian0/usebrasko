import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getCheckoutCustomer, getStorefrontData } from "@/actions/storefront";
import { CheckoutForm } from "@/components/storefront/checkout-form";
import { effectiveMinOrderCents } from "@/core/store/min-order";
import { isOnlinePaymentAvailable } from "@/infra/payments/tenant-account";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export const metadata: Metadata = { title: "Finalizar pedido", robots: { index: false, follow: false } };

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const [data, customer] = await Promise.all([getStorefrontData(), getCheckoutCustomer()]);

  /* Endereço sem loja: 404 contextual (identidade Brasko), não uma frase solta. */
  if (!data) notFound();

  const catalog = data.categories.flatMap((c) => c.products);
  /* Sem conta de cobrança a opção nem aparece (o servidor recusa do mesmo jeito). */
  const onlinePaymentAvailable = await isOnlinePaymentAvailable(data.tenant.id);

  return (
    <StorefrontShell tenant={data.tenant} store={data.store} showCartBar={false} categories={data.categories}>
      <CheckoutForm
        flagship={data.tenant.brand.flagship}
        onlinePaymentAvailable={onlinePaymentAvailable}
        pickupAvailable={data.tenant.hasPhysicalAddress !== false}
        area={data.tenant.deliveryArea}
        etaMinutes={data.tenant.estimatedDeliveryMinutes}
        storeAddress={data.tenant.brand.address}
        storeMapsQuery={data.tenant.brand.mapsQuery}
        catalog={catalog}
        zones={data.zones}
        minOrderCents={effectiveMinOrderCents(data.tenant.minOrderCents)}
        storeOpen={data.store.isOpen}
        /* Sem sessão: visitante (confirma o WhatsApp por código no fim). Cadastro incompleto: pede só nome/CPF. */
        customer={customer ? { name: customer.name, phone: customer.phone, needsRegistration: customer.needsRegistration } : null}
        prefill={customer ? { documentNumber: customer.documentNumber, lastAddress: customer.lastAddress } : undefined}
      />
    </StorefrontShell>
  );
}
