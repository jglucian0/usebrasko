"use client";

import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from "react";

/**
 * <img> que nunca mostra o ícone de imagem quebrada: se a foto não carregar (CDN fora do ar, arquivo apagado, endereço
 * antigo), mostra o `fallback` (ex.: a inicial da loja). Trocar o `src` tenta de novo.
 */
export function SafeImage({
  src,
  alt = "",
  fallback = null,
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: string | null | undefined; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src || failed) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...rest} src={src} alt={alt} onError={() => setFailed(true)} />;
}
