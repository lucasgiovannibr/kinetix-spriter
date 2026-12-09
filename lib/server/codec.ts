import sharp from "sharp";
import type { RGBA } from "../pixel/image";

/** Decodifica qualquer imagem (PNG, JPG, WebP) e reduz para no máximo `maxSide` px. */
export async function decode(buf: Buffer, maxSide = 384): Promise<RGBA> {
  const { data, info } = await sharp(buf)
    .ensureAlpha()
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true, kernel: "nearest" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
}

export async function encodePng(img: RGBA): Promise<Buffer> {
  return sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), {
    raw: { width: img.w, height: img.h, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export function toDataUrl(png: Buffer) {
  return `data:image/png;base64,${png.toString("base64")}`;
}

export function fromDataUrl(url: string): Buffer {
  const comma = url.indexOf(",");
  return Buffer.from(url.slice(comma + 1), "base64");
}
