/**
 * Confere, no navegador, se uma imagem recém-enviada realmente abre pelo endereço público (CDN). Sem isso o painel
 * gravaria uma URL que ainda não funciona (domínio do CDN sem ligar, propagação, rota errada) e a foto ficaria quebrada.
 */
export type ImageLoader = (url: string, timeoutMs: number) => Promise<boolean>;

/** Carrega a imagem de verdade (como o <img> da página faria). Não depende de CORS. */
export const browserImageLoader: ImageLoader = (url, timeoutMs) =>
  new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => {
      image.src = "";
      resolve(false);
    }, timeoutMs);
    image.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    image.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    image.src = url;
  });

export type VerifyOptions = {
  attempts?: number;
  delayMs?: number;
  timeoutMs?: number;
  load?: ImageLoader;
  sleep?: (ms: number) => Promise<void>;
};

/** A cada nova tentativa muda um parâmetro da URL: o objeto é o mesmo, mas um 404 antigo em cache não atrapalha. */
export function withAttempt(url: string, attempt: number): string {
  if (attempt === 0) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${attempt}`;
}

/** true = abriu. Tenta algumas vezes (o CDN pode levar um instante para enxergar o arquivo novo). */
export async function verifyImageUrl(url: string, options: VerifyOptions = {}): Promise<boolean> {
  const { attempts = 3, delayMs = 1200, timeoutMs = 8000, load = browserImageLoader, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = options;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (await load(withAttempt(url, attempt), timeoutMs)) return true;
    if (attempt < attempts - 1) await sleep(delayMs);
  }
  return false;
}
