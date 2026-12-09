/**
 * Experimento (dez/2026): conversão 1024 → 64 por MÉDIA de célula (gradiente suave, estilo MagicPixel)
 * em vez de voto de cor (k-means 48). Lê os -cru.png da flux-matriz e grava <id>-media.png ao lado.
 *   npx tsx scripts/conv-exp.ts 1-flux-dev 5-render-krea
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decode, encodePng } from "../lib/server/codec";
import { removeFreeBackground } from "../lib/server/fit";
import type { RGBA } from "../lib/pixel/image";

const OUT = join(__dirname, "..", "testes-ia", "flux-matriz");
const IDS = ["fogo", "raio", "aco", "escudo", "machado"];

function bgOf(img: RGBA): "magenta" | "green" {
  const d = img.data;
  return d[1] > d[0] && d[1] > d[2] ? "green" : "magenta";
}

/** Média por célula com alfa pré-multiplicado; célula opaca se ≥ 50% coberta. */
function meanDown(src: RGBA, n: number): RGBA {
  const k = src.w / n;
  const out = new Uint8ClampedArray(n * n * 4);
  for (let gy = 0; gy < n; gy++)
    for (let gx = 0; gx < n; gx++) {
      let r = 0, g = 0, b = 0, a = 0, cnt = 0;
      // só o miolo da célula (evita a costura entre células do Flux)
      const x0 = Math.floor(gx * k + k * 0.2), x1 = Math.ceil((gx + 1) * k - k * 0.2);
      const y0 = Math.floor(gy * k + k * 0.2), y1 = Math.ceil((gy + 1) * k - k * 0.2);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const p = (y * src.w + x) * 4, al = src.data[p + 3] / 255;
          r += src.data[p] * al; g += src.data[p + 1] * al; b += src.data[p + 2] * al; a += al; cnt++;
        }
      const o = (gy * n + gx) * 4;
      if (a / cnt >= 0.5) {
        out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = 255;
      }
    }
  return { w: n, h: n, data: out };
}

/** Contorno: a borda de 1 px do objeto vira a cor escurecida (contorno colorido, como no MagicPixel). */
function outline(img: RGBA): RGBA {
  const { w, h, data: d } = img;
  const out = new Uint8ClampedArray(d);
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!op(x, y)) continue;
      if (op(x - 1, y) && op(x + 1, y) && op(x, y - 1) && op(x, y + 1)) continue;
      const p = (y * w + x) * 4;
      out[p] = d[p] * 0.22; out[p + 1] = d[p + 1] * 0.22; out[p + 2] = d[p + 2] * 0.25;
    }
  return { w, h, data: out };
}

(async () => {
  for (const cfg of process.argv.slice(2)) {
    for (const id of IDS) {
      const raw = await decode(readFileSync(join(OUT, cfg, `${id}-cru.png`)), 1024);
      const clean = removeFreeBackground(raw, bgOf(raw));
      writeFileSync(join(OUT, cfg, `${id}-media.png`), await encodePng(outline(meanDown(clean, 64))));
    }
    console.log("ok", cfg);
  }
})();
