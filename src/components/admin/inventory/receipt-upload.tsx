"use client";

import { Camera } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/** "Fotografar / Enviar Notinha": no celular abre a câmera; mesmo motor do WhatsApp (só cria o rascunho). */
export function ReceiptUploadButton({ className, variant = "primary" }: { className?: string; variant?: "primary" | "outline" }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/admin/estoque/notinha", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !json.id) return setError(json.error ?? "Não foi possível ler a notinha.");
      router.push(`/admin/estoque/conferir/${json.id}`);
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className={className}>
      <Button type="button" variant={variant} disabled={busy} onClick={() => input.current?.click()}>
        <Camera className="mr-2 h-4 w-4" /> {busy ? "Lendo a notinha…" : "Fotografar / Enviar Notinha"}
      </Button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
