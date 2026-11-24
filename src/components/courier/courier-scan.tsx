"use client";

import jsQR from "jsqr";
import { Keyboard, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { parseOrderCode } from "@/core/courier/status";
import { cn } from "@/lib/utils";

type DetectorLike = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type CameraState = "loading" | "on" | { error: string };

/** Explica por que a câmera não abriu (permissão negada, sem câmera, HTTP...), em vez de só dizer "indisponível". */
function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "A câmera está bloqueada. Libere a permissão de câmera para este app nas configurações do navegador/celular e abra de novo.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Nenhuma câmera encontrada neste aparelho.";
  if (name === "NotReadableError") return "A câmera está em uso por outro app. Feche-o e tente de novo.";
  return "Não foi possível abrir a câmera.";
}

/**
 * "Bipar comanda": lê o QR impresso na comanda com a câmera ou aceita o código curto digitado. A permissão de câmera é
 * sempre pedida ao abrir. Usa o BarcodeDetector do navegador quando existe e, sem ele (iPhone/Safari e vários Androids),
 * decodifica os quadros com jsQR.
 */
export function CourierScan({ busy, error, onSubmit, onClose }: { busy: boolean; error: string | null; onSubmit: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState<CameraState>("loading");

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({ error: window.isSecureContext ? "Este navegador não permite usar a câmera." : "A câmera só funciona em conexão segura (https)." });
      return;
    }
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const Detector = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorLike }).BarcodeDetector;
    let detector: DetectorLike | null = null;
    try {
      detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
    } catch {
      detector = null;
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const read = async (video: HTMLVideoElement): Promise<string | null> => {
      if (detector) {
        const found = await detector.detect(video);
        return found.map((f) => f.rawValue).find((v) => parseOrderCode(v) !== null) ?? null;
      }
      if (!ctx || video.videoWidth === 0) return null;
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
      return hit && parseOrderCode(hit.data) !== null ? hit.data : null;
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = s;
        void video.play().catch(() => undefined);
        setCamera("on");
        const tick = async () => {
          if (stopped) return;
          try {
            const hit = await read(video);
            if (hit) {
              stopped = true;
              onSubmit(hit);
              return;
            }
          } catch {
            /* quadro sem leitura: tenta de novo */
          }
          timer = window.setTimeout(tick, 250);
        };
        void tick();
      })
      .catch((e: unknown) => setCamera({ error: cameraErrorMessage(e) }));

    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // onSubmit muda a cada render do pai; a leitura roda uma vez por abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-4 overflow-y-auto bg-[#071329]/95 p-4 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <ScanLine className="h-5 w-5 text-amber-300" /> Bipar comanda
        </p>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="mx-auto w-full max-w-md space-y-4">
        {typeof camera === "object" ? (
          <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm font-semibold text-amber-100">{camera.error} Você pode digitar o código abaixo.</p>
        ) : (
          <div className="relative aspect-square overflow-hidden rounded-2xl border-2 border-amber-400/70 bg-black">
            <video ref={videoRef} muted playsInline autoPlay className="h-full w-full object-cover" />
            {camera === "loading" ? <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/70">Abrindo a câmera… se aparecer o pedido de permissão, toque em Permitir.</p> : null}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) onSubmit(code);
          }}
          className="space-y-2"
        >
          <label htmlFor="order-code" className="flex items-center gap-2 text-sm font-semibold text-white/80">
            <Keyboard className="h-4 w-4" /> Ou digite o código (número da comanda)
          </label>
          <input
            id="order-code"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Ex.: 123"
            className="h-14 w-full rounded-xl border border-white/20 bg-white/10 px-4 text-center text-2xl font-black tracking-widest text-white placeholder:text-white/30"
          />
          <button type="submit" disabled={busy || !code.trim()} className={cn("flex h-14 w-full items-center justify-center rounded-xl bg-[#F59E0B] text-base font-bold text-[#0A2540] disabled:opacity-50")}>
            Assumir entrega
          </button>
        </form>

        {error ? (
          <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/10 p-3 text-sm font-semibold text-red-200">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
