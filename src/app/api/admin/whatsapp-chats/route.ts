import { NextResponse } from "next/server";

import { listWhatsAppChats } from "@/actions/whatsapp-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Lista de conversas do WhatsApp para a gaveta do admin (GET: o polling não pode ser Server Action). */
export async function GET() {
  const result = await listWhatsAppChats();
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 401 });
  return NextResponse.json(result.data, { headers: { "Cache-Control": "no-store" } });
}
