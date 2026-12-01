import type { ArtKind } from "@/core/storefront/hero";

/** Ilustração vetorial minimalista (traço claro) dos cards sem foto: café, folha/kombucha, padaria ou pote de empório. */
export function ProductArt({ kind, className }: { kind: ArtKind; className?: string }) {
  const common = {
    viewBox: "0 0 120 120",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className,
  };

  if (kind === "coffee") {
    return (
      <svg {...common} data-art="coffee">
        <path d="M26 50h58v18a24 24 0 0 1-24 24h-10a24 24 0 0 1-24-24V50Z" />
        <path d="M84 56h6a10 10 0 0 1 0 20h-8" />
        <path d="M18 100h74" />
        <path d="M44 38c-4-5 4-8 0-14M62 38c-4-5 4-8 0-14" />
      </svg>
    );
  }
  if (kind === "leaf") {
    return (
      <svg {...common} data-art="leaf">
        <path d="M24 92C20 52 48 24 98 22c2 48-24 76-64 72" />
        <path d="M24 92c14-22 30-38 52-52" />
        <path d="M46 70c4-8 10-14 18-20" />
      </svg>
    );
  }
  if (kind === "bakery") {
    return (
      <svg {...common} data-art="bakery">
        <path d="M14 76c0-22 20-40 46-40s46 18 46 40c0 6-4 10-10 10H24c-6 0-10-4-10-10Z" />
        <path d="M42 40l8 46M60 36v50M78 40l-8 46" />
        <path d="M24 96h72" />
      </svg>
    );
  }
  return (
    <svg {...common} data-art="jar">
      <rect x="32" y="22" width="56" height="12" rx="4" />
      <path d="M36 34h48v10c6 4 8 10 8 18v30a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8V62c0-8 2-14 8-18V34Z" />
      <path d="M38 66h44M38 80h44" />
    </svg>
  );
}
