/**
 * Links de campanha: UTM (origem) + cupom que se aplica sozinho quando o cliente chega pelo link.
 * Os nomes dos parâmetros são os que `attributionFromSearch` (origem) e `AttributionCapture` (cupom) leem.
 */

export const COUPON_PARAM = "cupom";
export const COUPON_COOKIE = "pb_cupom";
export const COUPON_COOKIE_DAYS = 7;

const COUPON_RE = /^[A-Za-z0-9_-]{3,20}$/;

/** Código de cupom vindo de URL/cookie: só letras, números, - e _ (3–20), em maiúsculas. null se inválido. */
export function sanitizeCouponCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return COUPON_RE.test(code) ? code : null;
}

export type CampaignSource = { id: string; label: string; source: string; medium: string };

/** Origens prontas: o dono só escolhe, sem decorar UTM. */
export const CAMPAIGN_SOURCES: readonly CampaignSource[] = [
  { id: "instagram-bio", label: "Instagram (bio / stories)", source: "instagram", medium: "social" },
  { id: "instagram-ads", label: "Instagram (anúncio pago)", source: "instagram", medium: "paid" },
  { id: "facebook-ads", label: "Facebook (anúncio pago)", source: "facebook", medium: "paid" },
  { id: "google-ads", label: "Google (anúncio pago)", source: "google", medium: "cpc" },
  { id: "tiktok", label: "TikTok", source: "tiktok", medium: "social" },
  { id: "whatsapp", label: "WhatsApp (lista / status)", source: "whatsapp", medium: "social" },
  { id: "qrcode", label: "QR Code (panfleto, balcão, embalagem)", source: "qrcode", medium: "offline" },
  { id: "influencer", label: "Influenciador", source: "influenciador", medium: "referral" },
];

/** "Burger do Mês!" -> "burger-do-mes" (UTM sem espaço nem acento). */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export type CampaignLinkInput = {
  baseUrl: string;
  source: string;
  medium: string;
  campaign?: string;
  content?: string;
  coupon?: string;
};

/** Monta o link da campanha. Lança se o endereço base for inválido. */
export function buildCampaignLink(input: CampaignLinkInput): string {
  const url = new URL(input.baseUrl);
  const params = url.searchParams;
  const source = slugify(input.source);
  const medium = slugify(input.medium);
  if (source) params.set("utm_source", source);
  if (medium) params.set("utm_medium", medium);
  const campaign = slugify(input.campaign ?? "");
  if (campaign) params.set("utm_campaign", campaign);
  const content = slugify(input.content ?? "");
  if (content) params.set("utm_content", content);
  const coupon = sanitizeCouponCode(input.coupon);
  if (coupon) params.set(COUPON_PARAM, coupon);
  return url.toString();
}
