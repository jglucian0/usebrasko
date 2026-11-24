import { redirect } from "next/navigation";

import { CourierApp } from "@/components/courier/courier-app";
import { getCourierSession } from "@/infra/auth/courier-session";
import { STORE_ORIGIN } from "@/core/delivery/quote";
import { getCachedStoreOrigin } from "@/lib/cache/store-cache";
import { loadCourierBoard, loadCourierShift } from "@/infra/db/courier-orders";

export const dynamic = "force-dynamic";

export default async function CourierHomePage() {
  const session = await getCourierSession();
  if (!session) redirect("/entregador/login");
  const [online, storePoint] = await Promise.all([loadCourierShift(session.tenantId, session.courierId), getCachedStoreOrigin(session.tenantId).catch(() => null)]);
  // OFFLINE: não monta a fila (poupa o banco); ao ficar ONLINE o app busca na hora.
  const board = online ? await loadCourierBoard(session.tenantId, session.courierId) : null;
  return <CourierApp name={session.name} initialOnline={online} origin={storePoint ?? { lat: STORE_ORIGIN.lat, lon: STORE_ORIGIN.lon }} pushKey={process.env.VAPID_PUBLIC_KEY || null} initial={board ?? { orders: [], deliveredToday: 0, signature: "" }} />;
}
