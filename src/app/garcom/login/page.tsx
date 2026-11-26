import { redirect } from "next/navigation";

import { WaiterLoginForm } from "@/components/waiter/waiter-login-form";
import { getWaiterSession } from "@/infra/auth/waiter-session";

export const dynamic = "force-dynamic";

export default async function WaiterLoginPage() {
  if (await getWaiterSession()) redirect("/garcom");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <WaiterLoginForm />
    </main>
  );
}
