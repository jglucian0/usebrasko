import { redirect } from "next/navigation";

import { CourierLoginForm } from "@/components/courier/courier-login-form";
import { getCourierSession } from "@/infra/auth/courier-session";

export const dynamic = "force-dynamic";

export default async function CourierLoginPage() {
  if (await getCourierSession()) redirect("/entregador");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <CourierLoginForm />
    </main>
  );
}
