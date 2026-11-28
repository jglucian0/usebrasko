import { buildAppManifest } from "@/core/brand/app-manifest";
import { getBrandOrDefault } from "@/infra/brand/get-brand";

/** Manifesto do app instalável desta loja (o nome na tela inicial é o da loja que atende o endereço). */
export async function GET() {
  const { brand, logoUrl } = await getBrandOrDefault();
  return new Response(JSON.stringify(buildAppManifest("entregador", brand, logoUrl)), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
