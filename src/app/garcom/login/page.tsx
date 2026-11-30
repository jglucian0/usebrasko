import { redirect } from "next/navigation";

import { getStaffBrand } from "@/infra/brand/get-brand";
import { WaiterLoginForm } from "@/components/waiter/waiter-login-form";
import { getWaiterSession } from "@/infra/auth/waiter-session";

export const dynamic = "force-dynamic";

export default async function WaiterLoginPage() {
  if (await getWaiterSession()) redirect("/garcom");
  const { brand, logoUrl, platform } = await getStaffBrand();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <WaiterLoginForm store={{ name: brand.name, logoUrl, flagship: brand.flagship, platform }} />
    </main>
  );
}
