import jpeg from "jpeg-js";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { decodeQrFromImage } from "./receipt-ocr";

/** Foto sintética: QR real renderizado em RGBA (com margem branca) e codificado como JPEG. */
function qrJpeg(text: string, scale: number): Buffer {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const margin = 4;
  const size = (n + margin * 2) * scale;
  const data = Buffer.alloc(size * size * 4, 255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(x, y)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + margin) * scale + dy) * size + (x + margin) * scale + dx) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }
  }
  return Buffer.from(jpeg.encode({ data, width: size, height: size }, 85).data);
}

describe("decodeQrFromImage", () => {
  const URL_NFCE = "https://www.fazenda.pr.gov.br/nfce/qrcode?p=41261112345678000190650010000012341000012349|2|1|1|ABCDEF";

  it("decodifica o QR de uma foto JPEG", () => {
    expect(decodeQrFromImage({ buffer: qrJpeg(URL_NFCE, 4), mimeType: "image/jpeg" })).toBe(URL_NFCE);
  });
  it("decodifica foto grande (reduz a escala quando necessário)", () => {
    expect(decodeQrFromImage({ buffer: qrJpeg(URL_NFCE, 14), mimeType: "image/jpeg" })).toBe(URL_NFCE);
  });
  it("sem QR, formato não suportado ou arquivo corrompido: null, sem lançar erro", () => {
    const blank = Buffer.from(jpeg.encode({ data: Buffer.alloc(200 * 200 * 4, 255), width: 200, height: 200 }, 80).data);
    expect(decodeQrFromImage({ buffer: blank, mimeType: "image/jpeg" })).toBeNull();
    expect(decodeQrFromImage({ buffer: qrJpeg(URL_NFCE, 4), mimeType: "image/png" })).toBeNull();
    expect(decodeQrFromImage({ buffer: Buffer.from("lixo"), mimeType: "image/jpeg" })).toBeNull();
  });
});
