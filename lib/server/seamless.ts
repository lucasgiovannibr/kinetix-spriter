/**
 * Piso repetível com o próprio Flux (dez/2026). Sem nó de "tiling" no ComfyUI, então:
 * gera; desloca meia imagem (as emendas vão para uma cruz no meio) e o Flux repinta só essa cruz
 * → imagem que repete consigo mesma. Copiar a borda para o meio e pedir ao Flux para misturar
 * foi testado e deixou uma "estrada" clara no meio; a mistura entre tiles fica no seamlessTiles.
 */
import { decode, encodePng } from "./codec";
import type { RGBA } from "../pixel/image";
import type { ImageProvider, GenerateImageInput } from "./providers/types";

const S = 1024;

function roll(img: RGBA, dx: number, dy: number): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data.length) };
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const a = (((y + dy) % img.h) * img.w + ((x + dx) % img.w)) * 4, b = (y * img.w + x) * 4;
      for (let c = 0; c < 4; c++) out.data[b + c] = img.data[a + c];
    }
  return out;
}

/** Máscara (branco = repinta) a partir de uma função 0..1 por pixel. */
function mask(f: (x: number, y: number) => number): RGBA {
  const m: RGBA = { w: S, h: S, data: new Uint8ClampedArray(S * S * 4) };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const v = Math.round(Math.max(0, Math.min(1, f(x, y))) * 255), o = (y * S + x) * 4;
      m.data[o] = m.data[o + 1] = m.data[o + 2] = v; m.data[o + 3] = 255;
    }
  return m;
}

/** 1 na distância < a do centro da faixa, cai até 0 em b. */
const band = (d: number, a: number, b: number) => (d <= a ? 1 : d >= b ? 0 : 1 - (d - a) / (b - a));

export async function seamlessGround(provider: ImageProvider, input: GenerateImageInput): Promise<Buffer> {
  const h = S / 2;
  const raw = await decode(await provider.generate(input), S);
  if (raw.w !== S || raw.h !== S) return encodePng(raw);
  // passo 2: emendas no meio, repinta a cruz
  const rolled = roll(raw, h, h);
  const cross = mask((x, y) => Math.max(band(Math.abs(x - h), 24, 90), band(Math.abs(y - h), 24, 90)));
  const seam = await decode(await provider.generate({ ...input, reference: await encodePng(rolled), keep: await encodePng(cross), denoise: 0.9 }), S);
  return encodePng(seam);
}
