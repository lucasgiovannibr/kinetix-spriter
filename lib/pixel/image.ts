/** Imagem RGBA simples, independente de canvas ou sharp (roda no servidor e no navegador). */
export interface RGBA {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export type RGB = [number, number, number];

export function createImage(w: number, h: number): RGBA {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

export function cloneImage(img: RGBA): RGBA {
  return { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
}

export function getPx(img: RGBA, x: number, y: number): [number, number, number, number] {
  const i = (y * img.w + x) * 4;
  const d = img.data;
  return [d[i], d[i + 1], d[i + 2], d[i + 3]];
}

export function setPx(img: RGBA, x: number, y: number, r: number, g: number, b: number, a = 255) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

/** Distância de cor "redmean": barata e mais próxima da percepção que RGB puro. */
export function colorDist2(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function luminance([r, g, b]: RGB) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Recorta uma região da imagem. */
export function crop(img: RGBA, x0: number, y0: number, w: number, h: number): RGBA {
  const out = createImage(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = getPx(img, x0 + x, y0 + y);
      setPx(out, x, y, r, g, b, a);
    }
  }
  return out;
}

/** Amplia por fator inteiro sem interpolação. */
export function scaleNearest(img: RGBA, factor: number): RGBA {
  const out = createImage(img.w * factor, img.h * factor);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const [r, g, b, a] = getPx(img, Math.floor(x / factor), Math.floor(y / factor));
      setPx(out, x, y, r, g, b, a);
    }
  }
  return out;
}

/** Hash determinístico 0..1 para ruído reproduzível. */
export function hash2(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
