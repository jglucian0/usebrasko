"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { SafeImage } from "@/components/ui/safe-image";
import { ACCEPTED_IMAGE_TYPES, uploadImage } from "@/lib/upload-image";

/** Upload direto ao Cloudflare R2 via Presigned URL (o bucket precisa de CORS liberando PUT). */
export function ImageUpload({
  value,
  onChange,
  folder = "products",
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  folder?: "products" | "logo";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(original: File) {
    setError(null);

    setUploading(true);
    try {
      /* Mesmo caminho do painel: reduz e converte para WebP, envia e CONFERE que a imagem abre antes de aceitar. */
      onChange(await uploadImage(original, folder));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível enviar a imagem. Tente de novo.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-2">
          {value ? (
            <SafeImage src={value} alt="Pré-visualização" className="h-full w-full object-cover" fallback={<ImagePlus className="h-6 w-6 text-muted" />} />
          ) : (
            <ImagePlus className="h-6 w-6 text-muted" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {value ? "Trocar imagem" : "Enviar imagem"}
          </Button>
          {value ? (
            <Button type="button" variant="ghost" size="sm" disabled={uploading} onClick={() => onChange(null)}>
              <Trash2 className="h-4 w-4" /> Remover
            </Button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
