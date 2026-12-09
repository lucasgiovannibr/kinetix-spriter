/**
 * Limpeza de outfit (09/12), no estilo dos outfits do cliente: poucas cores chapadas, sem pixel solto,
 * contorno escuro de 1 px. Roda nas 4 direções juntas para o traje ter a mesma paleta em todas as vistas.
 */
import type { RGBA } from "./image";

type C = [number, number, number];
const dist = (a: C, b: C) => (a[0] - b[0]) ** 2 * 0.3 + (a[1] - b[1]) ** 2 * 0.59 + (a[2] - b[2]) ** 2 * 0.11;

/** k-means simples (k-means++ determinístico) sobre os pixels opacos de todas as imagens. */
function palette(imgs: RGBA[], k: number): C[] {
  const px: C[] = [];
  for (const im of imgs)
    for (let o = 0; o < im.data.length; o += 4) if (im.data[o + 3] >= 128) px.push([im.data[o], im.data[o + 1], im.data[o + 2]]);
  if (px.length <= k) return px;
  const cs: C[] = [px[0]];
  const dmin = px.map((p) => dist(p, cs[0]));
  while (cs.length < k) {
    let best = 0;
    for (let i = 1; i < px.length; i++) if (dmin[i] > dmin[best]) best = i;
    cs.push(px[best]);
    for (let i = 0; i < px.length; i++) dmin[i] = Math.min(dmin[i], dist(px[i], px[best]));
  }
  for (let it = 0; it < 12; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let b = 0;
      for (let j = 1; j < cs.length; j++) if (dist(p, cs[j]) < dist(p, cs[b])) b = j;
      sum[b][0] += p[0]; sum[b][1] += p[1]; sum[b][2] += p[2]; sum[b][3]++;
    }
    sum.forEach((s, j) => s[3] && (cs[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]));
  }
  return cs.map((c) => c.map(Math.round) as C);
}

export function cleanOutfit(imgs: RGBA[], k = Number(process.env.OUTFIT_COLORS) || 14): void {
  const pal = palette(imgs, k);
  for (const im of imgs) {
    const { w, h, data: d } = im;
    const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128;
    // 1) quantiza para a paleta comum
    for (let o = 0; o < d.length; o += 4) {
      if (d[o + 3] < 128) { d[o + 3] = 0; continue; }
      const p: C = [d[o], d[o + 1], d[o + 2]];
      let b = pal[0];
      for (const c of pal) if (dist(p, c) < dist(p, b)) b = c;
      d[o] = b[0]; d[o + 1] = b[1]; d[o + 2] = b[2]; d[o + 3] = 255;
    }
    // 2) pixel solto: nenhum dos 4 vizinhos tem a mesma cor e ≥3 deles concordam entre si → vira essa cor
    for (let pass = 0; pass < 2; pass++)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const o = (y * w + x) * 4;
          if (!d[o + 3]) continue;
          const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => op(a, b)).map(([a, b]) => (b * w + a) * 4);
          if (nb.length < 4) continue;
          const key = (q: number) => (d[q] << 16) | (d[q + 1] << 8) | d[q + 2];
          const me = key(o);
          if (nb.some((q) => key(q) === me)) continue;
          const cnt = new Map<number, number>();
          for (const q of nb) cnt.set(key(q), (cnt.get(key(q)) ?? 0) + 1);
          const [top, n] = [...cnt].sort((a, b) => b[1] - a[1])[0];
          if (n >= 3) ((d[o] = top >> 16), (d[o + 1] = (top >> 8) & 255), (d[o + 2] = top & 255));
        }
    // 3) contorno: borda do boneco = cor de dentro escurecida (o cliente usa contorno da cor do material)
    const edge: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (op(x, y) && (!op(x + 1, y) || !op(x - 1, y) || !op(x, y + 1) || !op(x, y - 1))) edge.push(y * w + x);
    for (const i of edge) {
      const o = i * 4;
      const L = 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2];
      if (L < 45) continue; // já é contorno
      const f = Math.min(0.4, 40 / Math.max(1, L));
      d[o] = Math.round(d[o] * f); d[o + 1] = Math.round(d[o + 1] * f); d[o + 2] = Math.round(d[o + 2] * f);
    }
  }
}
