import type { RGBA } from "./image";

/**
 * Checagem de VOLUME e LIMPEZA: mede se a cor da sprite cria a sensação de 3D (luz de cima,
 * sombra colada no contorno, brilho pontual) e se os pixels estão organizados em blocos ou
 * espalhados como ruído. Origem das medidas: docs/estudo-magicpixel-cor-volume.md (MagicPixel)
 * e as faixas calibradas no cliente do Tibia com scripts/volume-calibrate.ts.
 * Só mede; quem decide os avisos é o styleCheck (faixas por tipo de sprite).
 */
export interface VolumeMetrics {
  /** % de pixels internos cuja cor não aparece em nenhum dos 8 vizinhos (ruído). */
  orphanPct: number;
  /** Cores "de verdade": grupos de cores a ≤ 20 níveis RGB uma da outra. */
  realColors: number;
  /** Cores totais ÷ cores de verdade. ~1 = paleta limpa; ≫ 1 = tons quase iguais espalhados. */
  nearDupRatio: number;
  /** Luminância do terço de cima menos a do terço de baixo (> 0 = luz de cima). */
  topLight: number;
  /** Anel logo dentro do contorno, lado baixo-direita, menos o corpo (< 0 = sombra colada no contorno). */
  contourShadeSE: number;
  /** % de pixels do corpo nos tons médios (fora dos 15% mais escuros e 15% mais claros de cada material). */
  midtonePct: number;
  /** Altura média do brilho (7% mais claros), de 0 = topo a 1 = base da sprite. */
  glintY: number;
  /** Tamanho mediano dos grupos de pixels de brilho, em px. */
  glintSize: number;
  /** % dos pixels de brilho encostados em um pixel escuro (contraste de reflexo). */
  glintContrast: number;
}

const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const r1 = (v: number) => Math.round(v * 10) / 10;
const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function measureVolume(img: RGBA): VolumeMetrics {
  const { w, h, data: d } = img;
  const N = w * h;
  const op = new Uint8Array(N), L = new Float32Array(N), key = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    op[i] = d[o + 3] > 0 ? 1 : 0;
    L[i] = lum(d[o], d[o + 1], d[o + 2]);
    key[i] = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
  }
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && op[y * w + x] === 1;
  // anéis: 1 = contorno, 2 = logo dentro, 3+ = miolo
  const ring = new Uint8Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!op[y * w + x]) continue;
      ring[y * w + x] = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1) ? 1 : 3;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (ring[i] !== 3) continue;
      const n = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
      if (n.some(([a, b]) => ring[b * w + a] === 1)) ring[i] = 2;
    }

  // corpo = dentro do contorno e não quase preto (linhas internas ficam de fora)
  const body: number[] = [];
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < N; i++)
    if (ring[i] >= 2 && L[i] >= 40) {
      body.push(i);
      const x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  const empty: VolumeMetrics = { orphanPct: 0, realColors: 0, nearDupRatio: 1, topLight: 0, contourShadeSE: 0, midtonePct: 0, glintY: 0, glintSize: 0, glintContrast: 0 };
  if (body.length < 20) return empty;
  const bodyMean = body.reduce((s, i) => s + L[i], 0) / body.length;

  // ruído: pixel interno sem vizinho (8) da mesma cor
  let inner = 0, orphan = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (ring[i] < 2) continue;
      inner++;
      let same = false;
      for (let dy = -1; dy <= 1 && !same; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const j = (y + dy) * w + x + dx;
          if (op[j] && key[j] === key[i]) { same = true; break; }
        }
      if (!same) orphan++;
    }

  // cores de verdade: agrupamento guloso por frequência, tolerância de 20 por canal
  const count = new Map<number, number>();
  for (let i = 0; i < N; i++) if (op[i]) count.set(key[i], (count.get(key[i]) ?? 0) + 1);
  const reps: number[][] = [];
  for (const [k] of [...count].sort((a, b) => b[1] - a[1])) {
    const c = [k >> 16, (k >> 8) & 255, k & 255];
    if (!reps.some((r) => Math.abs(r[0] - c[0]) <= 20 && Math.abs(r[1] - c[1]) <= 20 && Math.abs(r[2] - c[2]) <= 20)) reps.push(c);
  }

  // luz de cima: terço de cima menos terço de baixo
  const third = (y1 - y0 + 1) / 3;
  const top: number[] = [], bot: number[] = [];
  for (const i of body) {
    const y = (i / w) | 0;
    if (y < y0 + third) top.push(L[i]);
    else if (y >= y0 + 2 * third) bot.push(L[i]);
  }
  const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

  // sombra colada no contorno: anel 2 no quadrante baixo-direita
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const se: number[] = [];
  for (let i = 0; i < N; i++)
    if (ring[i] === 2 && L[i] >= 40 && i % w > cx && ((i / w) | 0) > cy) se.push(L[i]);

  // tons médios por material: grupos de matiz de 30° (cinza à parte), corta 15% de cada ponta
  const groups = new Map<string, number[]>();
  for (const i of body) {
    const o = i * 4, r = d[o], g = d[o + 1], b = d[o + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    let hh = 0;
    if (c) hh = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
    const k = !mx || c / mx < 0.2 ? "g" : String(Math.floor((((hh * 60) + 360) % 360) / 30));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(L[i]);
  }
  let mid = 0;
  for (const g of groups.values()) {
    const s = [...g].sort((a, b) => a - b);
    const lo = s[Math.floor(s.length * 0.15)], hi = s[Math.min(s.length - 1, Math.floor(s.length * 0.85))];
    mid += g.filter((v) => v > lo && v < hi).length + (lo === hi ? g.length : 0);
  }

  // brilho: 7% mais claros do corpo
  const thr = [...body].map((i) => L[i]).sort((a, b) => a - b)[Math.floor(body.length * 0.93)];
  const glint = new Uint8Array(N);
  for (const i of body) if (L[i] >= thr) glint[i] = 1;
  const seen = new Uint8Array(N), sizes: number[] = [], ys: number[] = [];
  let touch = 0, total = 0;
  for (const i of body) {
    if (!glint[i]) continue;
    total++;
    const x = i % w, y = (i / w) | 0;
    ys.push((y - y0) / Math.max(1, y1 - y0));
    if ([[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => at(a, b) && L[b * w + a] < 60)) touch++;
    if (seen[i]) continue;
    let n = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      n++;
      const jx = j % w, jy = (j / w) | 0;
      for (const [a, b] of [[jx - 1, jy], [jx + 1, jy], [jx, jy - 1], [jx, jy + 1]]) {
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const q = b * w + a;
        if (glint[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
      }
    }
    sizes.push(n);
  }

  return {
    orphanPct: r1((100 * orphan) / Math.max(1, inner)),
    realColors: reps.length,
    nearDupRatio: r1(count.size / Math.max(1, reps.length)),
    topLight: r1(avg(top) - avg(bot)),
    contourShadeSE: r1(se.length ? avg(se) - bodyMean : 0),
    midtonePct: r1((100 * mid) / body.length),
    glintY: Math.round(avg(ys) * 100) / 100,
    glintSize: r1(median(sizes)),
    glintContrast: r1((100 * touch) / Math.max(1, total)),
  };
}
