import { redirect } from "next/navigation";

import { CourierApp } from "@/components/courier/courier-app";
import { getCourierSession } from "@/infra/auth/courier-session";
import { getCachedStoreConfig, getCachedStoreOrigin } from "@/lib/cache/store-cache";
import { loadCourierBoard, loadCourierShift } from "@/infra/db/courier-orders";
import { deliveryAreaFor } from "@/core/delivery/area";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

export const dynamic = "force-dynamic";

export default async function CourierHomePage() {
  const session = await getCourierSession();
  if (!session) redirect("/entregador/login");
  const [online, storePoint] = await Promise.all([loadCourierShift(session.tenantId, session.courierId), getCachedStoreOrigin(session.tenantId).catch(() => null)]);
  /* Sem ponto marcado: o da área da própria loja; sem nenhum, um ponto neutro (centro do país), nunca o de outra loja. */
  const config = storePoint ? null : await getCachedStoreConfig(session.tenantId).catch(() => null);
  const areaOrigin = config ? deliveryAreaFor(isPassportBrand(config.tenant.slug), config.settings.deliveryRules).origin : null;
  // OFFLINE: não monta a fila (poupa o banco); ao ficar ONLINE o app busca na hora.
  const board = online ? await loadCourierBoard(session.tenantId, session.courierId) : null;
  return <CourierApp name={session.name} initialOnline={online} origin={storePoint ?? areaOrigin ?? { lat: -15.7801, lon: -47.9292 }} pushKey={process.env.VAPID_PUBLIC_KEY || null} initial={board ?? { orders: [], deliveredToday: 0, signature: "" }} />;
}
