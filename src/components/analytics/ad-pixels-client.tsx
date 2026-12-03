"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { isTrackableLocation, trackableUrl } from "@/core/integrations/tracking";

type Queue = ((...args: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...args: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean };

function addScript(id: string, src: string) {
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.src = src;
  script.async = true;
  document.head.appendChild(script);
}

/** Fila do Pixel antes da biblioteca. Sem rastreio automático: cada página liberada é enviada por aqui. */
function startPixel(pixelId: string) {
  const w = window as unknown as { fbq?: Queue; _fbq?: Queue };
  if (w.fbq) return;
  const fbq: Queue = (...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  };
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.disablePushState = true;
  w.fbq = fbq;
  w._fbq = fbq;
  fbq("set", "autoConfig", false, pixelId);
  fbq("init", pixelId);
  addScript("meta-pixel-lib", "https://connect.facebook.net/en_US/fbevents.js");
}

function startAnalytics(gaId: string) {
  const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
  if (w.gtag) return;
  w.dataLayer = w.dataLayer ?? [];
  w.gtag = function gtag() {
    // O GA4 exige o objeto `arguments`, não um array.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("js", new Date());
  w.gtag("config", gaId, { send_page_view: false });
  addScript("ga4-lib", `https://www.googletagmanager.com/gtag/js?id=${gaId}`);
}

export function AdPixelsClient({ pixelId, gaId }: { pixelId: string | null; gaId: string | null }) {
  const pathname = usePathname();
  const sent = useRef<string | null>(null);

  useEffect(() => {
    const allowed = isTrackableLocation(window.location.pathname, window.location.search);
    if (gaId) (window as unknown as Record<string, unknown>)[`ga-disable-${gaId}`] = !allowed;
    if (!allowed || sent.current === pathname) return;
    sent.current = pathname;
    const url = trackableUrl(window.location.href);
    if (pixelId) {
      startPixel(pixelId);
      window.fbq?.("track", "PageView");
    }
    if (gaId) {
      startAnalytics(gaId);
      window.gtag?.("set", { page_location: url });
      window.gtag?.("event", "page_view", { page_location: url });
    }
  }, [pathname, pixelId, gaId]);

  return null;
}
