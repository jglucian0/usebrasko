import { redirect } from "next/navigation";

import { CourierApp } from "@/components/courier/courier-app";
import { getCourierSession } from "@/infra/auth/courier-session";
import { loadCourierBoard } from "@/infra/db/courier-orders";

export const dynamic = "force-dynamic";

export default async function CourierHomePage() {
  const session = await getCourierSession();
  if (!session) redirect("/entregador/login");
  const board = await loadCourierBoard(session.tenantId, session.courierId);
  return <CourierApp name={session.name} initial={board ?? { orders: [], deliveredToday: 0, signature: "" }} />;
}
