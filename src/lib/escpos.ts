/**
 * ESC/POS: o idioma que as impressoras térmicas (Elgin, Epson, Bematech, Daruma, Tanca...) entendem.
 * Aqui só se montam os bytes; quem os entrega à impressora é o agente instalado na loja.
 */

export type Codepage = 850 | 1252;

/** Byte de seleção de página de código (ESC t n): 850 = 2, Windows-1252 = 16. */
const CODEPAGE_ID: Record<Codepage, number> = { 850: 2, 1252: 16 };

/** Letras do português na página 850 (o resto do ASCII passa igual). */
const CP850: Record<string, number> = {
  Ç: 0x80, ü: 0x81, é: 0x82, â: 0x83, à: 0x85, ç: 0x87, ê: 0x88, í: 0xa1, ó: 0xa2, ú: 0xa3, ñ: 0xa4, Ñ: 0xa5,
  ª: 0xa6, º: 0xa7, É: 0x90, ô: 0x93, Ü: 0x9a, á: 0xa0, Á: 0xb5, Â: 0xb6, À: 0xb7, ã: 0xc6, Ã: 0xc7, Ê: 0xd2,
  Í: 0xd6, Ó: 0xe0, Ô: 0xe2, Õ: 0xe5, õ: 0xe4, Ú: 0xe9, "°": 0xf8, "×": 0x9e,
};

/** Troca o que a impressora não imprime (emoji, espaço especial) por algo seguro; nunca sai byte inválido. */
function normalize(text: string): string {
  return text
    .replace(/[   ]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/•/g, "*")
    .replace(/\t|\r/g, " ");
}

export function encodeText(text: string, codepage: Codepage): number[] {
  const bytes: number[] = [];
  for (const ch of normalize(text)) {
    const code = ch.codePointAt(0) ?? 63;
    if (ch === "\n") bytes.push(0x0a);
    else if (code >= 0x20 && code < 0x7f) bytes.push(code);
    else if (codepage === 850 && CP850[ch] !== undefined) bytes.push(CP850[ch]);
    else if (codepage === 1252 && code >= 0xa0 && code <= 0xff) bytes.push(code);
    else {
      // Sem a letra na página: tira o acento (ex.: œ) ou, não havendo, descarta emoji e símbolos.
      const plain = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (plain !== ch && plain.length > 0 && plain.charCodeAt(0) < 0x7f) bytes.push(plain.charCodeAt(0));
      else if (code > 0xffff || (code >= 0x2190 && code <= 0x2bff) || (code >= 0xfe00 && code <= 0xfe0f) || code === 0x200d) continue;
      else bytes.push(0x3f);
    }
  }
  return bytes;
}

/** Montador de comandos ESC/POS. */
export class EscPos {
  private readonly out: number[] = [];

  constructor(private readonly codepage: Codepage) {
    this.out.push(0x1b, 0x40); // ESC @: reinicia a impressora
    this.out.push(0x1b, 0x74, CODEPAGE_ID[codepage]); // ESC t n: página de código
  }

  text(value: string): this {
    this.out.push(...encodeText(value, this.codepage));
    return this;
  }

  line(value = ""): this {
    return this.text(value).feed(1);
  }

  feed(lines: number): this {
    for (let i = 0; i < lines; i++) this.out.push(0x0a);
    return this;
  }

  align(mode: "left" | "center" | "right"): this {
    this.out.push(0x1b, 0x61, mode === "left" ? 0 : mode === "center" ? 1 : 2);
    return this;
  }

  bold(on: boolean): this {
    this.out.push(0x1b, 0x45, on ? 1 : 0);
    return this;
  }

  /** Tamanho do texto: 1 = normal; 2 = dobro (largura e/ou altura). */
  size(width: 1 | 2, height: 1 | 2): this {
    this.out.push(0x1d, 0x21, ((width - 1) << 4) | (height - 1));
    return this;
  }

  /** Texto branco sobre fundo preto (faixas de destaque). */
  invert(on: boolean): this {
    this.out.push(0x1d, 0x42, on ? 1 : 0);
    return this;
  }

  /** QR Code nativo (modelo 2, correção M). `moduleSize` 1–16 pontos por módulo. */
  qr(data: string, moduleSize = 6): this {
    const bytes = Array.from(Buffer.from(data, "utf8"));
    const len = bytes.length + 3;
    this.out.push(0x1d, 0x28, 0x6b, 4, 0, 49, 65, 50, 0);
    this.out.push(0x1d, 0x28, 0x6b, 3, 0, 49, 67, Math.min(16, Math.max(1, moduleSize)));
    this.out.push(0x1d, 0x28, 0x6b, 3, 0, 49, 69, 49);
    this.out.push(0x1d, 0x28, 0x6b, len & 0xff, len >> 8, 49, 80, 48, ...bytes);
    this.out.push(0x1d, 0x28, 0x6b, 3, 0, 49, 81, 48);
    return this;
  }

  /** Avança o papel e corta (corte parcial). */
  cut(): this {
    this.feed(4);
    this.out.push(0x1d, 0x56, 0x42, 0x00);
    return this;
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.out);
  }
}

export const bytesToBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");
export const base64ToBytes = (b64: string): Uint8Array => Uint8Array.from(Buffer.from(b64, "base64"));
