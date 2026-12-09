import type { RGBA } from "./image";
import type { Range, SpriteSpec } from "../spec";

/**
 * Checagem de FORMA: tamanho ocupado, onde o objeto pisa, ancoragem, cores e quanto sai do tile,
 * comparados com as faixas medidas no cliente (lib/spec.ts). Só avisos, como o styleCheck.
 */
export interface ShapeMetrics {
  width: number;
  height: number;
  baseY: number;
  rightX: number;
  colors: number;
  /** % dos pixels opacos fora do tile de baixo-direita (quadros maiores que 32). */
  outsideTile: number;
}

export interface ShapeReport {
  specId: string;
  metrics: ShapeMetrics;
  warnings: string[];
}

/**
 * Folga além do p10–p90, em px: 10% das sprites oficiais já ficam fora de cada ponta.
 * Para baixo a folga é larga (3 px): sprite um pouco menor ainda lê bem. Para cima é curta (1 px):
 * o erro típico da IA é encher o tile (um anel de 29×31 quando o cliente usa ~18×17).
 */
const SLACK_LOW = 3;
const SLACK_HIGH = 1;

export function measureShape(img: RGBA, scale = 1): ShapeMetrics | null {
  const w = Math.floor(img.w / scale), h = Math.floor(img.h / scale);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, opaque = 0, outside = 0;
  const colors = new Set<number>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * scale * img.w + x * scale) * 4;
      if (!img.data[o + 3]) continue;
      opaque++;
      colors.add((img.data[o] << 16) | (img.data[o + 1] << 8) | img.data[o + 2]);
      if (x < w - 32 || y < h - 32) outside++;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  if (!opaque) return null;
  return {
    width: x1 - x0 + 1,
    height: y1 - y0 + 1,
    baseY: y1,
    rightX: x1,
    colors: colors.size,
    outsideTile: Math.round((100 * outside) / opaque),
  };
}

function out(v: number, r: Range, low: number, high = low): "low" | "high" | null {
  if (v < r.min - low) return "low";
  if (v > r.max + high) return "high";
  return null;
}

/** `scale`: a sprite foi entregue ampliada (outfit 2×); mede na grade da arte. */
export function checkShape(img: RGBA, spec: SpriteSpec, scale = 1): ShapeReport | undefined {
  const m = measureShape(img, scale);
  if (!m) return undefined;
  const warnings: string[] = [];
  const [cw, ch] = spec.canvas;
  const gw = Math.floor(img.w / scale), gh = Math.floor(img.h / scale);
  if (gw !== cw || gh !== ch) warnings.push(`Quadro ${gw}×${gh}; ${spec.label} usa ${cw}×${ch}.`);
  const size = (v: number, r: Range, what: string) => {
    const o = out(v, r, SLACK_LOW, SLACK_HIGH);
    if (o) warnings.push(`${what} ${o === "low" ? "pequena" : "grande"} demais para ${spec.label.toLowerCase()} (${v} px; no cliente ${r.min}–${r.max}).`);
  };
  size(m.width, spec.width, "Largura");
  size(m.height, spec.height, "Altura");
  if (spec.baseY) {
    const o = out(m.baseY, spec.baseY, SLACK_LOW);
    if (o === "low") warnings.push(`Objeto flutuando: a base está na linha ${m.baseY}, no cliente fica em ${spec.baseY.min}–${spec.baseY.max}.`);
  }
  if (spec.rightX && out(m.rightX, spec.rightX, SLACK_LOW) === "low")
    warnings.push(`Fora da ancoragem: a criatura deve encostar embaixo-direita (lado direito em x=${m.rightX}, esperado ${spec.rightX.min}–${spec.rightX.max}).`);
  if (spec.outsideTile && gw > 32 && out(m.outsideTile, spec.outsideTile, 5) === "high")
    warnings.push(`${m.outsideTile}% da sprite sai do tile de baixo-direita (no cliente até ~${spec.outsideTile.max}%): o corpo deve morar no tile dele.`);
  if (spec.colors) {
    const o = out(m.colors, spec.colors, 0);
    if (o === "high") warnings.push(`Cores demais (${m.colors}; no cliente até ${spec.colors.max}): parece degradê, não pixel art.`);
    if (o === "low") warnings.push(`Poucas cores (${m.colors}; no cliente a partir de ${spec.colors.min}): sprite chapada.`);
  }
  return { specId: spec.id, metrics: m, warnings };
}
