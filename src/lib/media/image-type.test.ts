import { describe, expect, it } from "vitest";
import { sniffImageType } from "./image-type";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("sniffImageType", () => {
  it("recognises PNG", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toBe(
      "image/png",
    );
  });

  it("recognises JPEG", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
  });

  it("recognises both GIF versions", () => {
    expect(sniffImageType(text("GIF89a\x01\x00"))).toBe("image/gif");
    expect(sniffImageType(text("GIF87a\x01\x00"))).toBe("image/gif");
  });

  it("recognises WEBP", () => {
    expect(sniffImageType(text("RIFF\x24\x00\x00\x00WEBPVP8 "))).toBe("image/webp");
  });

  it("rejects other RIFF containers", () => {
    expect(sniffImageType(text("RIFF\x24\x00\x00\x00WAVEfmt "))).toBeNull();
  });

  it("rejects SVG and HTML text", () => {
    expect(sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImageType(text("<!doctype html><script>alert(1)</script>"))).toBeNull();
  });

  it("rejects an empty or truncated buffer", () => {
    expect(sniffImageType(new Uint8Array(0))).toBeNull();
    expect(sniffImageType(bytes(0x89, 0x50))).toBeNull();
    expect(sniffImageType(bytes(0xff, 0xd8))).toBeNull();
  });
});
