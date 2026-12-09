import type { RGB, RGBA } from "./image";
import { gridToImage, removeBackground, removeGreenSpill, removeKeyPockets, removeOrphans, selOut, thinOutline, type IndexGrid } from "./postprocess";

/**
 * Conversão "pixel falso → pixel real" com grade conhecida (docs/pesquisa-ia-sprites.md):
 * a imagem da IA representa uma grade n×n (gerada num múltiplo inteiro, ex. 32 → 512/640).
 * 1. tira o fundo; 2. quantiza a imagem GRANDE para poucas cores (k-means) antes de reduzir;
 * 3. acha o deslocamento da grade (fase) que deixa as células mais "puras";
 * 4. cada célula vira a cor mais votada do miolo dela (sem média: nada de cor borrada);
 * 5. alfa por maioria; tira pixel solto; contorno preto fino e sel-out como no resto do app.
 */
export function knownGridConvert(
  src: RGBA,
  n: number,
  opts: { bg?: "magenta" | "green" | "none"; colors?: number; finish?: boolean; thin?: boolean } = {},
): RGBA {
  const bg = opts.bg ?? "magenta";
  let clean = src;
  if (bg !== "none") {
    clean = removeBackground(src, 70, bg);
    removeKeyPockets(clean, bg);
    if (bg === "green") removeGreenSpill(clean);
  }
  const { w, h, data: d } = clean;
  const palette = kmeans(clean, opts.colors ?? 32);
  const label = new Int16Array(w * h).fill(-1);
  const near = nearestOf(palette);
  for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] > 127) label[p] = near(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);

  const k = w / n;
  // fase: testa deslocamentos dentro de uma célula; a certa maximiza a pureza das células
  const step = Math.max(1, Math.round(k / 6));
  let best = { ox: 0, oy: 0, score: -1 };
  for (let oy = 0; oy < k; oy += step)
    for (let ox = 0; ox < k; ox += step) {
      const s = purity(label, w, h, n, k, ox, oy);
      if (s > best.score) best = { ox, oy, score: s };
    }
  const grid: IndexGrid = { w: n, h: n, idx: new Int16Array(n * n).fill(-1) };
  const votes = new Int32Array(palette.length);
  for (let gy = 0; gy < n; gy++)
    for (let gx = 0; gx < n; gx++) {
      const x0 = best.ox + gx * k, y0 = best.oy + gy * k;
      // alfa: maioria da célula inteira
      let op = 0, all = 0;
      for (let y = Math.floor(y0); y < Math.min(h, Math.floor(y0 + k)); y++)
        for (let x = Math.floor(x0); x < Math.min(w, Math.floor(x0 + k)); x++) ((all++), label[y * w + x] >= 0 && op++);
      if (!all) continue;
      if (op * 2 <= all) {
        // fio fino e brilhante (raio, faísca): 1–2 px da IA numa célula de 16 perdia na maioria e
        // sumia. Com opts.thin, célula com ≥ 12% de pixels claros fica, com a cor clara mais votada.
        if (!opts.thin) continue;
        votes.fill(0);
        let bright = 0;
        for (let y = Math.floor(y0); y < Math.min(h, Math.floor(y0 + k)); y++)
          for (let x = Math.floor(x0); x < Math.min(w, Math.floor(x0 + k)); x++) {
            const l = label[y * w + x];
            if (l >= 0 && isBright(palette[l])) ((bright++), votes[l]++);
          }
        if (bright * 100 < all * 12) continue;
        let bi = -1, bv = 0;
        for (let i = 0; i < votes.length; i++) if (votes[i] > bv) ((bv = votes[i]), (bi = i));
        if (bi >= 0) grid.idx[gy * n + gx] = bi;
        continue;
      }
      // cor: voto no miolo (60% central), longe da costura entre células
      votes.fill(0);
      const m = k * 0.2;
      for (let y = Math.floor(y0 + m); y < Math.min(h, Math.ceil(y0 + k - m)); y++)
        for (let x = Math.floor(x0 + m); x < Math.min(w, Math.ceil(x0 + k - m)); x++) {
          const l = label[y * w + x];
          if (l >= 0) votes[l]++;
        }
      let bi = -1, bv = 0;
      for (let i = 0; i < votes.length; i++) if (votes[i] > bv) ((bv = votes[i]), (bi = i));
      if (bi >= 0) grid.idx[gy * n + gx] = bi;
    }
  removeOrphans(grid);
  if (opts.finish !== false) {
    thinOutline(grid, palette, opts.thin);
    selOut(grid, palette);
  }
  return gridToImage(grid, palette);
}

/** Cor clara de efeito (raio, faísca, brilho): canal mais forte alto. */
// brilho rosado/esverdeado é o fundo misturado (manchas rosas no teste "espada de raio"): não conta
export const isBright = (c: RGB) =>
  Math.max(c[0], c[1], c[2]) >= 190 && !(Math.min(c[0], c[2]) >= c[1] + 40) && !(c[1] >= c[0] + 40 && c[1] >= c[2] + 40);

function purity(label: Int16Array, w: number, h: number, n: number, k: number, ox: number, oy: number) {
  let same = 0, tot = 0;
  // amostra: compara cada pixel com o centro da sua célula
  const s = Math.max(1, Math.floor(k / 4));
  for (let y = Math.floor(oy); y < h; y += s)
    for (let x = Math.floor(ox); x < w; x += s) {
      const gx = Math.floor((x - ox) / k), gy = Math.floor((y - oy) / k);
      if (gx >= n || gy >= n) continue;
      const cx = Math.floor(ox + (gx + 0.5) * k), cy = Math.floor(oy + (gy + 0.5) * k);
      if (cx >= w || cy >= h) continue;
      const a = label[y * w + x], b = label[cy * w + cx];
      if (a < 0 && b < 0) continue;
      tot++;
      if (a === b) same++;
    }
  return tot ? same / tot : 0;
}

function nearestOf(palette: RGB[]) {
  const cache = new Map<number, number>();
  return (r: number, g: number, b: number) => {
    const key = (r << 16) | (g << 8) | b;
    let hit = cache.get(key);
    if (hit !== undefined) return hit;
    let bd = Infinity;
    hit = 0;
    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const dd = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2;
      if (dd < bd) ((bd = dd), (hit = i));
    }
    cache.set(key, hit);
    return hit;
  };
}

/** k-means determinístico (k-means++ com semente fixa) nos pixels opacos, amostrados. */
function kmeans(img: RGBA, k: number): RGB[] {
  const d = img.data;
  const pts: RGB[] = [];
  const total = d.length / 4;
  const stride = Math.max(1, Math.floor(total / 40000));
  for (let p = 0; p < total; p += stride) if (d[p * 4 + 3] > 127) pts.push([d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]);
  if (!pts.length) return [[0, 0, 0]];
  const dist = (a: RGB, b: RGB) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff);
  const cs: RGB[] = [pts[Math.floor(rnd() * pts.length)]];
  const dm = pts.map((p) => dist(p, cs[0]));
  while (cs.length < Math.min(k, pts.length)) {
    const sum = dm.reduce((a, b) => a + b, 0);
    if (!sum) break;
    let r = rnd() * sum, i = 0;
    while (r > dm[i] && i < dm.length - 1) r -= dm[i++];
    cs.push(pts[i]);
    for (let j = 0; j < pts.length; j++) dm[j] = Math.min(dm[j], dist(pts[j], pts[i]));
  }
  const asg = new Int32Array(pts.length);
  for (let it = 0; it < 12; it++) {
    for (let j = 0; j < pts.length; j++) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < cs.length; c++) {
        const dd = dist(pts[j], cs[c]);
        if (dd < bd) ((bd = dd), (bi = c));
      }
      asg[j] = bi;
    }
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (let j = 0; j < pts.length; j++) {
      const a = acc[asg[j]];
      ((a[0] += pts[j][0]), (a[1] += pts[j][1]), (a[2] += pts[j][2]), a[3]++);
    }
    for (let c = 0; c < cs.length; c++) if (acc[c][3]) cs[c] = [Math.round(acc[c][0] / acc[c][3]), Math.round(acc[c][1] / acc[c][3]), Math.round(acc[c][2] / acc[c][3])];
  }
  return cs;
}
