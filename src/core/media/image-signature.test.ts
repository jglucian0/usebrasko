import { describe, expect, it } from "vitest";

import { detectImageType } from "./image-signature";

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = (value: string) => new TextEncoder().encode(value);
const withTail = (head: Uint8Array) => Uint8Array.from([...head, ...new Array(20).fill(0)]);

describe("detectImageType", () => {
  it("reconhece JPEG, PNG, WebP e AVIF pelos primeiros bytes", () => {
    expect(detectImageType(withTail(bytes(0xff, 0xd8, 0xff, 0xe0)))).toBe("image/jpeg");
    expect(detectImageType(withTail(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)))).toBe("image/png");
    expect(detectImageType(withTail(Uint8Array.from([...text("RIFF"), 1, 2, 3, 4, ...text("WEBPVP8 ")])))).toBe("image/webp");
    expect(detectImageType(withTail(Uint8Array.from([0, 0, 0, 24, ...text("ftypavif")])))).toBe("image/avif");
    expect(detectImageType(withTail(Uint8Array.from([0, 0, 0, 24, ...text("ftypavis")])))).toBe("image/avif");
  });

  it("recusa HTML, SVG, script, texto e arquivo vazio, mesmo se o nome fosse .png", () => {
    expect(detectImageType(text("<!DOCTYPE html><script>alert(1)</script>"))).toBeNull();
    expect(detectImageType(text("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"))).toBeNull();
    expect(detectImageType(text("#!/bin/sh\nrm -rf /"))).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
  });

  it("recusa contêineres parecidos que não são imagem (RIFF de áudio, MP4 de vídeo)", () => {
    expect(detectImageType(withTail(Uint8Array.from([...text("RIFF"), 1, 2, 3, 4, ...text("WAVEfmt ")])))).toBeNull();
    expect(detectImageType(withTail(Uint8Array.from([0, 0, 0, 24, ...text("ftypisom")])))).toBeNull();
  });

  it("recusa assinatura truncada", () => {
    expect(detectImageType(bytes(0xff, 0xd8))).toBeNull();
    expect(detectImageType(bytes(0x89, 0x50, 0x4e))).toBeNull();
  });
});
