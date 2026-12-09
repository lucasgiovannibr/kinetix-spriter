import { BORDER_KEYS, type BorderKey } from "../templates";
import { colorDist2, createImage, getPx, hash2, setPx, type RGB, type RGBA } from "./image";

/**
 * Gera as 12 bordas automáticas a partir de um tile de piso, sem IA:
 * cada borda é o próprio piso recortado por uma máscara de beirada irregular.
 * Assim as bordas sempre combinam 100% com o piso.
 *
 * Convenção: a borda é desenhada no tile VIZINHO ao piso.
 *  edge_n   → o piso está ao norte (a borda invade o topo do tile)
 *  outer_ne → o piso está só na diagonal nordeste
 *  inner_ne → o piso está ao norte E a leste
 */

const S = 32;

function depth(t: number, seed: number) {
  // Profundidade da beirada: 8–13 px (as bordas do cliente têm ~12–16 px), variando ao longo do lado.
  const a = hash2(Math.floor(t / 4), 0, seed);
  const b = hash2(Math.floor(t / 4) + 1, 0, seed);
  const f = (t % 4) / 4;
  return 8 + Math.round((a * (1 - f) + b * f) * 5);
}

function edgeMask(side: "n" | "e" | "s" | "w", x: number, y: number, seed: number) {
  switch (side) {
    case "n": return y < depth(x, seed);
    case "s": return S - 1 - y < depth(x, seed + 1);
    case "w": return x < depth(y, seed + 2);
    case "e": return S - 1 - x < depth(y, seed + 3);
  }
}

function cornerMask(corner: "ne" | "nw" | "se" | "sw", x: number, y: number, seed: number) {
  const cx = corner.includes("e") ? S : 0;
  const cy = corner.includes("n") ? 0 : S;
  const r = 8 + hash2(x >> 2, y >> 2, seed) * 3;
  return (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r;
}

function maskFor(key: BorderKey, x: number, y: number, seed: number): boolean {
  if (key.startsWith("edge_")) return edgeMask(key.slice(5) as "n", x, y, seed);
  if (key.startsWith("outer_")) return cornerMask(key.slice(6) as "ne", x, y, seed);
  // inner_xy = as duas beiradas + o canto preenchido entre elas
  const c = key.slice(6) as "ne";
  const a = c[0] as "n" | "s";
  const b = c[1] as "e" | "w";
  return edgeMask(a, x, y, seed) || edgeMask(b, x, y, seed) || cornerMask(c, x, y, seed + 7);
}

function nearestIn(palette: RGB[], r: number, g: number, b: number): RGB {
  let best = palette[0];
  let bestD = Infinity;
  for (const p of palette) {
    const d = colorDist2(r, g, b, p[0], p[1], p[2]);
    if (d < bestD) ((bestD = d), (best = p));
  }
  return best;
}

export function generateBorders(ground: RGBA, palette: RGB[], seed = 1): Record<BorderKey, RGBA> {
  const out = {} as Record<BorderKey, RGBA>;
  for (const key of BORDER_KEYS) {
    const img = createImage(S, S);
    const inMask = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < S && y < S && maskFor(key, x, y, seed);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (!inMask(x, y)) continue;
        let [r, g, b] = getPx(ground, x % ground.w, y % ground.h);
        // Escurece a última fileira da beirada para o piso "terminar" com definição.
        const atEdge =
          (!inMask(x - 1, y) && x > 0) ||
          (!inMask(x + 1, y) && x < S - 1) ||
          (!inMask(x, y - 1) && y > 0) ||
          (!inMask(x, y + 1) && y < S - 1);
        if (atEdge) [r, g, b] = nearestIn(palette, r * 0.7, g * 0.7, b * 0.7);
        setPx(img, x, y, r, g, b, 255);
      }
    }
    out[key] = img;
  }
  return out;
}

/** Decide quais bordas desenhar num tile, dado onde está o piso ao redor. */
export function bordersForNeighbors(n: {
  n: boolean; e: boolean; s: boolean; w: boolean;
  ne: boolean; nw: boolean; se: boolean; sw: boolean;
}): BorderKey[] {
  const keys: BorderKey[] = [];
  const used = { n: false, e: false, s: false, w: false };
  const pairs: [keyof typeof used, keyof typeof used, BorderKey][] = [
    ["n", "e", "inner_ne"], ["n", "w", "inner_nw"], ["s", "e", "inner_se"], ["s", "w", "inner_sw"],
  ];
  for (const [a, b, k] of pairs) {
    if (n[a] && n[b]) {
      keys.push(k);
      used[a] = used[b] = true;
    }
  }
  for (const side of ["n", "e", "s", "w"] as const) if (n[side] && !used[side]) keys.push(`edge_${side}`);
  if (n.ne && !n.n && !n.e) keys.push("outer_ne");
  if (n.nw && !n.n && !n.w) keys.push("outer_nw");
  if (n.se && !n.s && !n.e) keys.push("outer_se");
  if (n.sw && !n.s && !n.w) keys.push("outer_sw");
  return keys;
}
