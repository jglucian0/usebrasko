import { buildAppManifest } from "@/core/brand/app-manifest";
import { getStaffBrand } from "@/infra/brand/get-brand";

// Depende do endereço (loja) da requisição e lê o banco: nunca pré-gerar no build.
export const dynamic = "force-dynamic";

/** Manifesto do app instalável desta loja (o nome na tela inicial é o da loja que atende o endereço). */
export async function GET() {
  const { brand, logoUrl } = await getStaffBrand();
  return new Response(JSON.stringify(buildAppManifest("entregador", brand, logoUrl)), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
