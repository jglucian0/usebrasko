import { NextResponse } from "next/server";

import { getActiveAdminSession } from "@/infra/auth/active-session";
import { createReceiptDraft } from "@/infra/receipts/drafts";
import { checkRateLimit } from "@/infra/security/rate-limit";
import { extractReceipt } from "@/services/fiscal/receipt-ocr";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Upload da foto da notinha pelo painel: mesmo motor do WhatsApp; só cria o rascunho (nada é lançado). Só dono. */
export async function POST(request: Request) {
  const session = await getActiveAdminSession();
  if (!session) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (session.role !== "OWNER") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const limit = await checkRateLimit({ identifier: session.userId, route: "receipt-upload", limit: 20, windowSeconds: 600 });
  if (!limit.allowed) return NextResponse.json({ error: "Muitos envios seguidos. Aguarde alguns minutos." }, { status: 429 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Envie a foto da notinha." }, { status: 400 });
  if (!ALLOWED.has(file.type)) return NextResponse.json({ error: "Use uma foto JPG, PNG ou WebP." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Foto maior que 8 MB." }, { status: 400 });

  const result = await extractReceipt({ buffer: Buffer.from(await file.arrayBuffer()), mimeType: file.type });
  if (!result.ok) {
    return NextResponse.json({ error: "Não consegui ler a notinha. Tire a foto de frente, com boa luz (cupom fiscal: QR Code inteiro)." }, { status: 422 });
  }
  const draft = await createReceiptDraft(session.tenantId, { source: "UPLOAD", method: result.method, receipt: result.receipt });
  if (!draft) return NextResponse.json({ error: "Não foi possível salvar o rascunho." }, { status: 500 });
  return NextResponse.json({ id: draft.id });
}
