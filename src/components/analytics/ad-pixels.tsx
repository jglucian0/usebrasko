import Script from "next/script";

/**
 * Meta Pixel e Google Analytics 4. Só carregam se NEXT_PUBLIC_META_PIXEL_ID / NEXT_PUBLIC_GA_ID estiverem definidos
 * (sem as variáveis, não há nenhum script de terceiros).
 */
export function AdPixels() {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
  const gaId = process.env.NEXT_PUBLIC_GA_ID?.trim();
  if (!pixelId && !gaId) return null;
  const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "");

  return (
    <>
      {pixelId ? (
        <>
          {/* Stub mínimo (sem rede): enfileira init + PageView e eventos antecipados (AddToCart etc.) até a biblioteca chegar. */}
          <Script id="meta-pixel" strategy="afterInteractive">
            {`!function(f){if(f.fbq)return;var n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[]}(window);fbq("init","${safe(pixelId)}");fbq("track","PageView");`}
          </Script>
          {/* A biblioteca (~100 KB) só baixa depois do load: não disputa banda/CPU com o LCP. A fila acima é processada ao chegar. */}
          <Script id="meta-pixel-lib" src="https://connect.facebook.net/en_US/fbevents.js" strategy="lazyOnload" />
        </>
      ) : null}
      {gaId ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${safe(gaId)}`} strategy="lazyOnload" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('js',new Date());gtag('config','${safe(gaId)}');`}
          </Script>
        </>
      ) : null}
    </>
  );
}
