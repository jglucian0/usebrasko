"use client";

import { Camera, Loader2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { showAdminToast } from "./admin-toaster";
import { ACCEPTED_IMAGE_TYPES, uploadImage } from "@/lib/upload-image";

/**
 * Envolve um avatar (foto ou inicial): ao tocar abre o seletor de imagem, envia e chama `onUploaded(url)`.
 * Sem permissão (`disabled`), só mostra o avatar.
 */
export function ImagePickerButton({
  children,
  folder,
  label,
  disabled = false,
  onUploaded,
}: {
  children: ReactNode;
  folder: "logo" | "avatar";
  label: string;
  disabled?: boolean;
  onUploaded: (url: string) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  if (disabled) return <>{children}</>;

  async function handleFile(file: File) {
    setBusy(true);
    try {
      const url = await uploadImage(file, folder);
      await onUploaded(url);
    } catch (error) {
      showAdminToast(error instanceof Error ? error.message : "Não foi possível enviar a imagem.", "error");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label={label}
        title={label}
        className="group relative shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F]"
      >
        {children}
        <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/55 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </span>
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/55 text-white">
            <Loader2 className="h-4 w-4 animate-spin" />
          </span>
        ) : null}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
    </>
  );
}
