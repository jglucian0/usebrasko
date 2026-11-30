import { redirect } from "next/navigation";

import { getStaffBrand } from "@/infra/brand/get-brand";
import { CourierLoginForm } from "@/components/courier/courier-login-form";
import { getCourierSession } from "@/infra/auth/courier-session";

export const dynamic = "force-dynamic";

export default async function CourierLoginPage() {
  if (await getCourierSession()) redirect("/entregador");
  const { brand, logoUrl, platform } = await getStaffBrand();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <CourierLoginForm store={{ name: brand.name, logoUrl, flagship: brand.flagship, platform }} />
    </main>
  );
}
