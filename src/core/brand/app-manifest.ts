import type { StoreBrand } from "./store-brand";
import { storePhrases } from "../store/store-article";

export type AppKind = "entregador" | "garcom";

const COPY: Record<AppKind, { suffix: string; short: string; description: (name: string) => string }> = {
  entregador: {
    suffix: "Entregador",
    short: "Entregas",
    description: (name) => `App do entregador ${storePhrases(name).of}: pegue, rota e conclua as entregas.`,
  },
  garcom: {
    suffix: "Garçom",
    short: "Garçom",
    description: (name) => `App do garçom ${storePhrases(name).of}: abra mesas, lance pedidos e sirva.`,
  },
};

/**
 * Manifesto do app instalável (PWA) de UMA loja: o nome que aparece na tela inicial é o da loja. A loja de marca
 * própria mantém os ícones do projeto; as demais usam a logo cadastrada (se houver) ou os ícones padrão.
 */
export function buildAppManifest(kind: AppKind, brand: StoreBrand, logoUrl: string | null) {
  const copy = COPY[kind];
  const dir = `/${kind}`;
  const shortName = brand.flagship ? `Passaporte ${copy.short}` : `${brand.appShortName}`.slice(0, 12) + (brand.appShortName.length > 12 ? "…" : "");
  const flagshipIcons = [
    { src: `${dir}/icon-192.webp`, sizes: "192x192", type: "image/webp", purpose: "any" },
    { src: `${dir}/icon-512.webp`, sizes: "512x512", type: "image/webp", purpose: "any" },
    { src: `${dir}/icon-maskable-512.webp`, sizes: "512x512", type: "image/webp", purpose: "maskable" },
  ];
  // Loja sem logo cadastrada: ícone da plataforma (Brasko).
  const platformIcons = [
    { src: "/brasko/app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/brasko/app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/brasko/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ];
  const defaultIcons = brand.flagship ? flagshipIcons : platformIcons;
  const icons = !brand.flagship && logoUrl ? [{ src: logoUrl, sizes: "512x512", purpose: "any" }] : defaultIcons;
  return {
    id: dir,
    name: `${brand.name} — ${copy.suffix}`,
    short_name: shortName,
    description: copy.description(brand.name),
    lang: "pt-BR",
    start_url: dir,
    scope: dir,
    display: "standalone",
    orientation: "portrait",
    background_color: "#0C0E11",
    theme_color: "#0C0E11",
    icons,
  };
}
