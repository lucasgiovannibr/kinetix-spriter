import { colorDist2, createImage, crop, getPx, luminance, setPx, type RGB, type RGBA } from "./image";
import type { ValidationResult } from "../types";
import { checkStyle, type StyleKind } from "./styleCheck";
import { checkShape } from "./shapeCheck";
import { isBright, knownGridConvert } from "./gridConvert";
import type { SpriteSpec } from "../spec";

/**
 * Pipeline que transforma a imagem "solta" da IA numa sprite com as regras do Tibia:
 * fundo transparente → recorte → quantização na paleta → redução por blocos → limpeza → contorno.
 */

const MAGENTA: RGB = [255, 0, 255];

/** Remove o fundo: usa o alfa se a imagem já vier transparente; senão, flood fill a partir das bordas. */
export function removeBackground(img: RGBA, tolerance = 70, key?: "magenta" | "green"): RGBA {
  const { w, h, data } = img;
  const out = { w, h, data: new Uint8ClampedArray(data) };

  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) transparent++;
  if (transparent > w * h * 0.02) {
    for (let i = 3; i < out.data.length; i += 4) out.data[i] = out.data[i] < 128 ? 0 : 255;
    return out;
  }

  // Cores de fundo = cores dominantes em anéis da moldura, em várias profundidades.
  // Vários anéis porque a IA às vezes desenha uma moldura fina (ex.: linha preta) por cima do fundo.
  const tol2 = tolerance * tolerance * 3;
  const counts = new Map<number, { n: number; c: RGB }>();
  let samples = 0;
  const sample = (x: number, y: number) => {
    const [r, g, b] = getPx(img, x, y);
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = counts.get(key);
    samples++;
    if (e) e.n++;
    else counts.set(key, { n: 1, c: [r, g, b] });
  };
  for (const f of [0, 0.01, 0.02, 0.035, 0.05]) {
    const dx = Math.floor(w * f), dy = Math.floor(h * f);
    for (let x = dx; x < w - dx; x++) (sample(x, dy), sample(x, h - 1 - dy));
    for (let y = dy; y < h - dy; y++) (sample(dx, y), sample(w - 1 - dx, y));
  }
  const bgs: RGB[] = [MAGENTA];
  // Com a cor-chave conhecida (molde), só conta como fundo o que parece a chave: o item que encosta
  // na borda da imagem (livro aberto ocupando o quadro) entrava na amostra e a capa roxa era apagada.
  const keyLike = ([r, g, b]: RGB) =>
    key === "green" ? g > r + 50 && g > b + 50 : key === "magenta" ? Math.min(r, b) > g + 50 : true;
  for (const e of counts.values()) if (e.n >= samples * 0.08 && keyLike(e.c)) bgs.push(e.c);
  if (key === "green") bgs.push([0, 255, 0]);

  // Fundo magenta com degradê: o Flux pinta o "magenta" pedido com vinheta, tons de vinho e sombra.
  // Se a moldura é magenta, qualquer tom dessa matiz (285–350°, saturado) ligado à borda também é fundo,
  // claro ou escuro. Ferro (cinza), gema vermelha (~0°) e roxo (~270°) ficam de fora.
  const magentaHue = (r: number, g: number, b: number) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 12 || mx - mn < 0.25 * mx || g !== mn) return false; // verde tem de ser o menor canal
    const hue = r === mx ? (60 * (g - b)) / (mx - mn) + 360 : 240 + (60 * (r - g)) / (mx - mn);
    const hh = hue % 360;
    return hh >= 285 && hh <= 350;
  };
  const frameMagenta = bgs.slice(1).some((c) => magentaHue(c[0], c[1], c[2]));
  // Com moldura magenta a regra da matiz faz o trabalho; a tolerância larga (70) pegava madeira,
  // couro e roxo quando o "magenta" do Flux vem escuro (vinho).
  const tolBg2 = frameMagenta ? 25 * 25 * 3 : tol2;
  const isBg = (i: number) =>
    bgs.some((c) => colorDist2(data[i], data[i + 1], data[i + 2], c[0], c[1], c[2]) < tolBg2);
  const isMagentaBg = (i: number) => frameMagenta && magentaHue(data[i], data[i + 1], data[i + 2]);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (seen[p]) return;
    if (isBg(p * 4) || isMagentaBg(p * 4)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) (push(x, 0), push(x, h - 1));
  for (let y = 0; y < h; y++) (push(0, y), push(w - 1, y));
  while (stack.length) {
    const p = stack.pop()!;
    out.data[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  // Fundo preso dentro do objeto (gola de armadura, vão entre as alças): áreas grandes e lisas
  // com a cor exata do fundo. Tolerância bem justa, porque um brilho pintado nunca é tão liso.
  const tight = 10 * 10 * 3;
  const flatBg = bgs.slice(1);
  if (flatBg.length) {
    const hole = new Uint8Array(w * h);
    const isFlat = (p: number) =>
      out.data[p * 4 + 3] !== 0 && flatBg.some((c) => colorDist2(data[p * 4], data[p * 4 + 1], data[p * 4 + 2], c[0], c[1], c[2]) < tight);
    for (let s = 0; s < w * h; s++) {
      if (hole[s] || !isFlat(s)) continue;
      const blob: number[] = [s];
      hole[s] = 1;
      for (let k = 0; k < blob.length; k++) {
        const p = blob[k], x = p % w, y = (p / w) | 0;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
          if (q >= 0 && !hole[q] && isFlat(q)) ((hole[q] = 1), blob.push(q));
      }
      if (blob.length < w * h * 0.002) continue;
      // fundo de verdade é liso (desvio médio < 3); metal pintado varia mais
      let r = 0, g = 0, b = 0;
      for (const p of blob) ((r += data[p * 4]), (g += data[p * 4 + 1]), (b += data[p * 4 + 2]));
      ((r /= blob.length), (g /= blob.length), (b /= blob.length));
      let dev = 0;
      for (const p of blob) dev += Math.abs(data[p * 4] - r) + Math.abs(data[p * 4 + 1] - g) + Math.abs(data[p * 4 + 2] - b);
      if (dev / blob.length / 3 < 3) for (const p of blob) out.data[p * 4 + 3] = 0;
    }
  }
  // Restos de magenta presos dentro do objeto (ex.: entre as pernas de uma mesa).
  for (let i = 0; i < out.data.length; i += 4) {
    if (colorDist2(out.data[i], out.data[i + 1], out.data[i + 2], 255, 0, 255) < tol2) out.data[i + 3] = 0;
    else if (out.data[i + 3] !== 0) out.data[i + 3] = 255;
  }
  return out;
}

export function contentBounds(img: RGBA) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.data[(y * img.w + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Grade de índices da paleta; -1 = transparente. */
export interface IndexGrid {
  w: number;
  h: number;
  idx: Int16Array;
}

function nearestFactory(palette: RGB[]) {
  const cache = new Map<number, number>();
  return (r: number, g: number, b: number) => {
    const key = (r << 16) | (g << 8) | b;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const d = colorDist2(r, g, b, pr, pg, pb);
      if (d < bestD) ((bestD = d), (best = i));
    }
    cache.set(key, best);
    return best;
  };
}

/**
 * Reduz uma região da imagem de origem para tw×th pixels.
 * Cada pixel final é a cor de paleta mais frequente no bloco de origem correspondente
 * (quantizar antes e votar depois mantém os pixels nítidos, sem cores borradas).
 */
export function downscaleToPalette(
  img: RGBA,
  region: { x: number; y: number; w: number; h: number },
  tw: number,
  th: number,
  palette: RGB[],
  opts: { fit: "contain" | "cover"; margin: number; fill?: number; minCover?: number },
): IndexGrid {
  const nearest = nearestFactory(palette);
  const grid: IndexGrid = { w: tw, h: th, idx: new Int16Array(tw * th).fill(-1) };

  // Escala: quantos pixels de origem por pixel final.
  const fill = opts.fill ?? 1;
  const fullW = tw - opts.margin * 2;
  const fullH = th - opts.margin * 2;
  const availW = Math.max(1, Math.round(fullW * fill));
  const availH = Math.max(1, Math.round(fullH * fill));
  const scale =
    opts.fit === "cover"
      ? Math.min(region.w / availW, region.h / availH)
      : Math.max(region.w / availW, region.h / availH);
  const outW = Math.min(availW, Math.round(region.w / scale));
  const outH = Math.min(availH, Math.round(region.h / scale));
  const offX = opts.margin + Math.floor((fullW - outW) / 2);
  // Objetos ficam "apoiados" no chão: alinhados embaixo, com a margem.
  const offY = opts.fit === "cover" ? opts.margin : opts.margin + (fullH - outH);
  const srcX0 = region.x + (region.w - outW * scale) / 2;
  const srcY0 = region.y + (region.h - outH * scale) / 2;

  const votes = new Map<number, number>();
  for (let ty = 0; ty < outH; ty++) {
    for (let tx = 0; tx < outW; tx++) {
      const sx0 = Math.floor(srcX0 + tx * scale);
      const sy0 = Math.floor(srcY0 + ty * scale);
      const sx1 = Math.max(sx0 + 1, Math.floor(srcX0 + (tx + 1) * scale));
      const sy1 = Math.max(sy0 + 1, Math.floor(srcY0 + (ty + 1) * scale));
      votes.clear();
      let opaque = 0;
      let total = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) continue;
          total++;
          const i = (sy * img.w + sx) * 4;
          if (img.data[i + 3] === 0) continue;
          opaque++;
          const p = nearest(img.data[i], img.data[i + 1], img.data[i + 2]);
          votes.set(p, (votes.get(p) ?? 0) + 1);
        }
      }
      if (total === 0 || opaque < total * (opts.minCover ?? 0.5)) continue;
      let best = -1;
      let bestN = 0;
      for (const [p, n] of votes) if (n > bestN) ((bestN = n), (best = p));
      grid.idx[(offY + ty) * tw + offX + tx] = best;
    }
  }
  return grid;
}

/** Remove pixels opacos isolados (sem vizinhos), que viram "sujeira" na redução. */
export function removeOrphans(grid: IndexGrid) {
  const { w, h, idx } = grid;
  const copy = new Int16Array(idx);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (copy[y * w + x] < 0) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && copy[ny * w + nx] >= 0) n++;
        }
      if (n === 0) idx[y * w + x] = -1;
    }
  }
}

/** Contorno de 1 px com a cor mais escura da paleta (por fora da silhueta). */
export function addOutline(grid: IndexGrid, palette: RGB[]) {
  let darkest = 0;
  for (let i = 1; i < palette.length; i++)
    if (luminance(palette[i]) < luminance(palette[darkest])) darkest = i;
  const { w, h, idx } = grid;
  const copy = new Int16Array(idx);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (copy[y * w + x] >= 0) continue;
      const touches =
        (x > 0 && copy[y * w + x - 1] >= 0) ||
        (x < w - 1 && copy[y * w + x + 1] >= 0) ||
        (y > 0 && copy[(y - 1) * w + x] >= 0) ||
        (y < h - 1 && copy[(y + 1) * w + x] >= 0);
      if (touches) idx[y * w + x] = darkest;
    }
  }
}

export function gridToImage(grid: IndexGrid, palette: RGB[]): RGBA {
  const out = createImage(grid.w, grid.h);
  for (let i = 0; i < grid.idx.length; i++) {
    const p = grid.idx[i];
    if (p < 0) continue;
    const [r, g, b] = palette[p];
    out.data.set([r, g, b, 255], i * 4);
  }
  return out;
}

/**
 * Paleta adaptativa: as cores mais representativas da própria imagem (median cut) + a paleta do estilo.
 * O cliente usa 50–400 cores por sprite; prender tudo nas ~22 cores do estilo deixava as sprites "chapadas".
 * A paleta do estilo continua junto para garantir contorno escuro e tons de apoio.
 */
export function adaptivePalette(src: RGBA, base: RGB[], n: number): RGB[] {
  const px: RGB[] = [];
  const step = Math.max(1, Math.floor((src.w * src.h) / 40000));
  for (let i = 0; i < src.w * src.h; i += step) {
    const o = i * 4;
    if (src.data[o + 3] === 0) continue;
    px.push([src.data[o], src.data[o + 1], src.data[o + 2]]);
  }
  if (!px.length) return base;
  let boxes: RGB[][] = [px];
  while (boxes.length < n) {
    // divide a caixa com maior extensão de cor (ponderada pelo nº de pixels)
    let bi = -1, bestScore = 0, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255, hi = 0;
        for (const c of b) ((lo = Math.min(lo, c[ch])), (hi = Math.max(hi, c[ch])));
        const score = (hi - lo) * Math.sqrt(b.length);
        if (score > bestScore) ((bestScore = score), (bi = i), (bestCh = ch));
      }
    });
    if (bi < 0 || bestScore < 8) break;
    const b = boxes[bi].sort((a, c) => a[bestCh] - c[bestCh]);
    const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  const out: RGB[] = boxes.map((b) => {
    let r = 0, g = 0, bl = 0;
    for (const c of b) ((r += c[0]), (g += c[1]), (bl += c[2]));
    return [Math.round(r / b.length), Math.round(g / b.length), Math.round(bl / b.length)] as RGB;
  });
  const seen = new Set<number>();
  return [...out, ...base].filter(([r, g, b]) => {
    const k = (r << 16) | (g << 8) | b;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** Quantas cores a IA pode "ganhar" além da paleta do estilo. */
export const OBJECT_COLORS = 64; // itens do cliente: 50–200 cores
export const TEXTURE_COLORS = 32;

/** Confere as regras do Tibia na sprite final. */
export function validateSprite(
  img: RGBA,
  palette: RGB[],
  opts: { fullCoverage: boolean; kind?: StyleKind; spec?: SpriteSpec; scale?: number },
): ValidationResult {
  const issues: string[] = [];
  if (img.w % 32 !== 0 || img.h % 32 !== 0) issues.push(`Tamanho ${img.w}×${img.h} não é múltiplo de 32 px.`);

  const allowed = new Set(palette.map(([r, g, b]) => (r << 16) | (g << 8) | b));
  let opaque = 0;
  let offPalette = 0;
  let semi = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const a = img.data[i + 3];
    if (a !== 0 && a !== 255) semi++;
    if (a === 0) continue;
    opaque++;
    if (!allowed.has((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2])) offPalette++;
  }
  const total = img.w * img.h;
  if (semi) issues.push(`${semi} pixels semitransparentes.`);
  if (offPalette) issues.push(`${offPalette} pixels fora da paleta.`);
  if (opts.fullCoverage && opaque < total) issues.push(`Piso não cobre o tile inteiro (${total - opaque} px vazios).`);
  if (!opts.fullCoverage) {
    const cov = opaque / total;
    if (cov < 0.015) issues.push("Sprite quase vazia: o objeto sumiu na redução.");
    if (cov > 0.97) issues.push("Sprite ocupa o tile inteiro: provavelmente o fundo não foi removido.");
  }
  const scale = opts.scale ?? 1;
  const shape = opts.spec ? checkShape(img, opts.spec, scale) : undefined;
  return {
    ok: issues.length === 0,
    issues,
    ...(opts.kind ? { style: checkStyle(img, opts.kind, scale) } : {}),
    ...(shape ? { shape } : {}),
  };
}

/**
 * Sombras fundas como nos itens do cliente: nos equipamentos oficiais 40–52% dos pixels são
 * quase pretos (canal máximo < 50) e o brilho fica só nas bordas de luz. A IA entrega tudo
 * mais "lavado". Curva de potência adaptativa: o percentil 30 do brilho vai para ~45,
 * os claros quase não mudam (a curva prende o 255).
 */
export function deepenShadows(img: RGBA): RGBA {
  const vals: number[] = [];
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3]) vals.push(Math.max(img.data[i], img.data[i + 1], img.data[i + 2]));
  if (vals.length < 50) return img;
  vals.sort((a, b) => a - b);
  const p30 = Math.max(1, vals[Math.floor(vals.length * 0.3)]);
  if (p30 <= 45) return img;
  const g = Math.min(2.2, Math.max(1, Math.log(45 / 255) / Math.log(p30 / 255)));
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  for (let i = 0; i < out.data.length; i += 4) {
    if (!out.data[i + 3]) continue;
    const v = Math.max(out.data[i], out.data[i + 1], out.data[i + 2]);
    if (!v) continue;
    const k = (255 * Math.pow(v / 255, g)) / v;
    out.data[i] *= k;
    out.data[i + 1] *= k;
    out.data[i + 2] *= k;
  }
  return out;
}

/**
 * Tira o "chuvisco": pixel sem nenhum vizinho (8 lados) da mesma cor, cuja cor é quase igual
 * (luminância a menos de 24) à cor mais comum em volta, vira essa cor. Arestas e detalhes
 * de contraste ficam; só some a variação fina que a redução cria.
 */
function despeckle(grid: IndexGrid, palette: RGB[]) {
  const { w, h } = grid;
  const src = Int16Array.from(grid.idx);
  const count = new Map<number, number>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const me = src[y * w + x];
      if (me < 0) continue;
      count.clear();
      let same = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const v = src[ny * w + nx];
          if (v < 0) continue;
          if (v === me) same++;
          count.set(v, (count.get(v) ?? 0) + 1);
        }
      if (same) continue;
      let best = -1, bestN = 0;
      for (const [v, n] of count) if (n > bestN) ((bestN = n), (best = v));
      if (best >= 0 && bestN >= 3 && Math.abs(luminance(palette[best]) - luminance(palette[me])) < 24) grid.idx[y * w + x] = best;
    }
}

/** Pipeline completo para um objeto (item, parede…). */
export function processObject(
  src: RGBA,
  palette: RGB[],
  opts: { width: number; height: number; outline: boolean; fill?: number; deepShadows?: boolean },
): { image: RGBA; validation: ValidationResult } {
  let clean = removeBackground(src);
  if (opts.deepShadows) clean = deepenShadows(clean);
  // Recorta o objeto e reduz para caber em `fill` do tile, apoiado embaixo.
  const bounds = contentBounds(clean) ?? { x: 0, y: 0, w: clean.w, h: clean.h };
  palette = adaptivePalette(clean, palette, OBJECT_COLORS);
  const margin = opts.outline ? 1 : 0;
  // Objetos finos (arco, besta, varinha): ocupam pouco do retângulo. Com o corte de 50% a corda
  // e os braços do arco sumiam na redução; para eles basta 1/4 da célula coberta.
  let solid = 0;
  for (let y = bounds.y; y < bounds.y + bounds.h; y++)
    for (let x = bounds.x; x < bounds.x + bounds.w; x++) if (clean.data[(y * clean.w + x) * 4 + 3]) solid++;
  const minCover = solid < 0.3 * bounds.w * bounds.h ? 0.25 : 0.5;
  const grid = downscaleToPalette(clean, bounds, opts.width, opts.height, palette, { fit: "contain", margin, fill: opts.fill, minCover });
  removeOrphans(grid);
  if (opts.deepShadows) despeckle(grid, palette);
  // contorno fino dentro da silhueta (ver thinOutline): somar um por fora deixava 2 px de preto
  if (opts.outline) thinOutline(grid, palette);
  const image = gridToImage(grid, palette);
  return { image, validation: validateSprite(image, palette, { fullCoverage: false, kind: "item" }) };
}

/**
 * Pipeline para textura (piso/parede): cobre a área inteira, sem fundo e sem contorno.
 * Devolve também a paleta usada, que as bordas/paredes derivadas devem reaproveitar.
 *
 * - zoom: usa só o centro da imagem (1/zoom do lado), deixando os elementos maiores.
 *   No lote 2 os blocos de pedra saíram com ~6 px; no cliente têm 8–10 px.
 * - smooth: remove "chuvisco" (pixels isolados de cor diferente), que aparece quando a IA
 *   desenha detalhes finos demais, como folhinhas de grama.
 */
/**
 * Tira a vinheta (bordas mais escuras/claras que o meio) sem mexer no detalhe: média de brilho em
 * blocos grandes, interpolada, e cada pixel é puxado para o brilho médio da imagem. Só o
 * gradiente de baixa frequência muda; cor e textura ficam. No piso a vinheta virava uma grade
 * escura entre os tiles (dez/2026). Ganho limitado a 0,7–1,45 para não estourar.
 */
export function flattenLight(img: RGBA, blocks = 6, wrap = false): void {
  const bw = img.w / blocks, bh = img.h / blocks;
  const mean = new Float64Array(blocks * blocks), cnt = new Float64Array(blocks * blocks);
  let all = 0;
  for (let y = 0; y < img.h; y += 2)
    for (let x = 0; x < img.w; x += 2) {
      const o = (y * img.w + x) * 4, l = 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
      const k = Math.min(blocks - 1, Math.floor(y / bh)) * blocks + Math.min(blocks - 1, Math.floor(x / bw));
      mean[k] += l; cnt[k]++; all += l;
    }
  for (let k = 0; k < mean.length; k++) mean[k] /= Math.max(1, cnt[k]);
  const g = all / mean.reduce((a, _b, k) => a + cnt[k], 0);
  // wrap: textura repetível — o nivelamento também repete (bloco da borda conversa com o do outro lado)
  const lim = (v: number) => (wrap ? ((v % blocks) + blocks) % blocks : Math.max(0, Math.min(blocks - 1, v)));
  const at = (bx: number, by: number) => mean[lim(by) * blocks + lim(bx)];
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const fx = x / bw - 0.5, fy = y / bh - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const m = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      const k = Math.max(0.7, Math.min(1.45, g / Math.max(1, m)));
      const o = (y * img.w + x) * 4;
      for (let c = 0; c < 3; c++) img.data[o + c] = Math.min(255, img.data[o + c] * k);
    }
}

export function processTexture(
  src: RGBA,
  palette: RGB[],
  size: number,
  opts: { zoom?: number; smooth?: boolean; flatten?: boolean; wrap?: boolean } = {},
): { image: RGBA; palette: RGB[] } {
  const opaque: RGBA = { w: src.w, h: src.h, data: new Uint8ClampedArray(src.data) };
  for (let i = 3; i < opaque.data.length; i += 4) opaque.data[i] = 255;
  if (opts.flatten) flattenLight(opaque, 6, opts.wrap);
  const zoom = Math.max(1, opts.zoom ?? 1);
  const rw = Math.round(src.w / zoom);
  const rh = Math.round(src.h / zoom);
  const region = { x: Math.floor((src.w - rw) / 2), y: Math.floor((src.h - rh) / 2), w: rw, h: rh };
  const pal = adaptivePalette(crop(opaque, region.x, region.y, rw, rh), palette, TEXTURE_COLORS);
  const grid = downscaleToPalette(opaque, region, size, size, pal, { fit: "cover", margin: 0 });
  if (opts.smooth) smoothGrid(grid, 1);
  return { image: gridToImage(grid, pal), palette: pal };
}

/**
 * Filtro de moda 3×3 com repetição (a textura é contínua, então as bordas dão a volta).
 * Só troca pixels que têm no máximo 1 vizinho da mesma cor: estrutura fica, ruído some.
 */
function smoothGrid(grid: IndexGrid, passes: number) {
  const { w, h } = grid;
  for (let pass = 0; pass < passes; pass++) {
    const src = Int16Array.from(grid.idx);
    const count = new Map<number, number>();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const me = src[y * w + x];
        count.clear();
        let same = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const v = src[((y + dy + h) % h) * w + ((x + dx + w) % w)];
            if (v === me) same++;
            count.set(v, (count.get(v) ?? 0) + 1);
          }
        if (same > 1) continue;
        let best = me, bestN = 0;
        for (const [v, n] of count) if (n > bestN) ((bestN = n), (best = v));
        grid.idx[y * w + x] = best;
      }
  }
}

/** Ajustes de textura por tipo (ver processTexture). */
export const TEXTURE_OPTS = {
  // Pisos do Tibia são "ruidosos" de propósito (corrida média de cor = 1,4 px): sem suavizar.
  // zoom 1.3: a IA às vezes escurece/azula as bordas da imagem (vinheta) e isso virava uma grade
  // entre os tiles do piso (neve de Natal, dez/2026); recortar a margem tira a vinheta.
  ground: { smooth: false, zoom: 1.3, flatten: true },
  wall: { zoom: 1.5 },
} as const;

export { setPx };

/**
 * Contorno fino, como no cliente (medido em 89 itens oficiais, referencias-cliente/wiki-itens):
 * o 1º anel de pixels do objeto é escuro em 94% (80% preto puro), mas o 2º anel só em 17%.
 * A IA já desenha um contorno; somar outro por fora (addOutline) deixava 2 px de preto.
 * Aqui não se adiciona nada: o anel de fora vira preto e, no 2º anel, o preto que sobrou do
 * contorno da IA recebe a cor do vizinho de dentro.
 */
export function thinOutline(grid: IndexGrid, palette: RGB[], keepBright = false) {
  const { w, h, idx } = grid;
  let black = 0;
  for (let i = 1; i < palette.length; i++) if (luminance(palette[i]) < luminance(palette[black])) black = i;
  // no cliente o contorno é quase sempre preto puro
  if (luminance(palette[black]) > 12) ((black = palette.length), palette.push([0, 0, 0]));
  const dist = new Int16Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : idx[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (idx[y * w + x] < 0) continue;
      const edge = at(x - 1, y) < 0 || at(x + 1, y) < 0 || at(x, y - 1) < 0 || at(x, y + 1) < 0;
      dist[y * w + x] = edge ? 1 : 0;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (idx[p] < 0 || dist[p]) continue;
      const n = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
      if (n.some(([a, b]) => dist[b * w + a] === 1)) dist[p] = 2;
    }
  const dark = (i: number) => Math.max(...palette[i]) < 50;
  const copy = new Int16Array(idx);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      // keepBright: fio de raio de 1 px é todo "borda" e virava rabisco preto; cor clara fica
      if (dist[p] === 1) {
        if (!(keepBright && isBright(palette[copy[p]]))) idx[p] = black;
      }
      else if (dist[p] === 2 && dark(copy[p])) {
        // vizinho de dentro (nem borda nem 2º anel) que não seja escuro
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], [x - 1, y - 1], [x + 1, y + 1], [x - 1, y + 1], [x + 1, y - 1]]) {
          if (a < 0 || b < 0 || a >= w || b >= h) continue;
          const q = b * w + a;
          if (copy[q] >= 0 && dist[q] === 0 && !dark(copy[q])) {
            idx[p] = copy[q];
            break;
          }
        }
      }
    }
}

/**
 * Redução que preserva luz e sombra (medido em 89 itens oficiais vs. os nossos):
 * o oficial tem ~99 cores por item, brilho forte (luminância p95 ≈ 203) e muito contraste entre
 * pixels vizinhos (≈ 58). A redução por "voto da maioria" escolhia sempre o tom do meio:
 * brilho e reflexo, que ocupam pouco da célula, sumiam (p95 171, contraste 45, 38 cores).
 *
 * Aqui cada pixel final é um pixel REAL da imagem da IA (nada de média, que borra):
 * - célula mais clara que as vizinhas → pega um pixel claro dela (percentil 85): o brilho fica;
 * - célula mais escura que as vizinhas → pega um pixel escuro (percentil 15): a sombra fica;
 * - senão, o pixel do meio (mediana).
 */
export function reduceDetailed(img: RGBA, size: number): RGBA {
  const out = createImage(size, size);
  const cw = img.w / size, ch = img.h / size;
  const lumOf = (o: number) => 0.3 * img.data[o] + 0.59 * img.data[o + 1] + 0.11 * img.data[o + 2];
  const cells: { px: number[]; med: number }[] = [];
  for (let ty = 0; ty < size; ty++)
    for (let tx = 0; tx < size; tx++) {
      const px: number[] = [];
      let total = 0;
      for (let y = Math.floor(ty * ch); y < Math.floor((ty + 1) * ch); y++)
        for (let x = Math.floor(tx * cw); x < Math.floor((tx + 1) * cw); x++) {
          total++;
          const o = (y * img.w + x) * 4;
          if (img.data[o + 3]) px.push(o);
        }
      if (px.length * 2 < total) {
        cells.push({ px: [], med: -1 });
        continue;
      }
      px.sort((a, b) => lumOf(a) - lumOf(b));
      cells.push({ px, med: lumOf(px[px.length >> 1]) });
    }
  for (let ty = 0; ty < size; ty++)
    for (let tx = 0; tx < size; tx++) {
      const c = cells[ty * size + tx];
      if (!c.px.length) continue;
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = tx + dx, y = ty + dy;
          if ((dx || dy) && x >= 0 && y >= 0 && x < size && y < size && cells[y * size + x].med >= 0) ((sum += cells[y * size + x].med), n++);
        }
      const around = n ? sum / n : c.med;
      const q = c.med > around + 4 ? 0.85 : c.med < around - 4 ? 0.15 : 0.5;
      const o = c.px[Math.min(c.px.length - 1, Math.floor(q * c.px.length))];
      setPx(out, tx, ty, img.data[o], img.data[o + 1], img.data[o + 2], 255);
    }
  return out;
}

/**
 * Ajusta os tons para a faixa do cliente: brilho mais alto (p95 da luminância → ~205, só nos
 * tons claros, a sombra não muda) e saturação um pouco menor quando a IA exagera (cliente ≈ 0,47).
 */
export function clientTones(img: RGBA, target = 205, maxGain = 1.6): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  const lums: number[] = [], sats: number[] = [];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    if (mx < 50) continue;
    lums.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
    sats.push((mx - Math.min(d[i], d[i + 1], d[i + 2])) / mx);
  }
  if (lums.length < 20) return out;
  lums.sort((a, b) => a - b);
  const med = lums[lums.length >> 1], p95 = lums[Math.floor(lums.length * 0.95)];
  const gain = p95 < target && p95 > med + 5 ? (target - med) / (p95 - med) : 1;
  const satMean = sats.reduce((a, b) => a + b, 0) / sats.length;
  // dourado e couro do cliente são bem saturados: só tira o excesso extremo
  const desat = satMean > 0.7 ? 0.7 / satMean : 1;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    let r = d[i], g = d[i + 1], b = d[i + 2];
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    if (desat < 1) ((r = l + (r - l) * desat), (g = l + (g - l) * desat), (b = l + (b - l) * desat));
    if (gain > 1 && l > med) {
      const k = (med + (l - med) * Math.min(gain, maxGain)) / l;
      ((r *= k), (g *= k), (b *= k));
    }
    ((d[i] = r), (d[i + 1] = g), (d[i + 2] = b));
  }
  return out;
}

/**
 * A IA desenha uma sombra elíptica no chão sob o item. Reduzida para 32 px, ela vira uma linha
 * escura colada embaixo do objeto e um pouco MAIS LARGA que ele. Um contorno de verdade nunca passa
 * da largura da linha de cima (o contorno fica dentro da silhueta), então: a última linha, se for
 * toda escura e passar da linha de cima por algum lado, é sombra. Sai a linha e a nova borda de
 * baixo vira contorno (a cor mais escura da sprite). Repete uma vez (sombra de 2 px).
 */
export function dropGroundShadow(img: RGBA): RGBA {
  const { w, h, data: d } = img;
  const op = (x: number, y: number) => d[(y * w + x) * 4 + 3] > 0;
  const dark = (x: number, y: number) => Math.max(d[(y * w + x) * 4], d[(y * w + x) * 4 + 1], d[(y * w + x) * 4 + 2]) < 70;
  const span = (y: number) => {
    let x0 = -1, x1 = -1;
    for (let x = 0; x < w; x++) if (op(x, y)) ((x0 = x0 < 0 ? x : x0), (x1 = x));
    return [x0, x1] as const;
  };
  // contorno: a cor opaca mais escura
  let ink = -1, inkL = Infinity;
  for (let p = 0; p < w * h; p++) {
    if (!d[p * 4 + 3]) continue;
    const l = d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2];
    if (l < inkL) ((inkL = l), (ink = p));
  }
  if (ink < 0) return img;
  // a sombra tem 1–2 linhas e "asas" escuras dos lados; a largura do objeto vem de 2 linhas acima
  let cut = false;
  for (let pass = 0; pass < 3; pass++) {
    let yb = h - 1;
    while (yb > 2 && span(yb)[0] < 0) yb--;
    const [b0, b1] = span(yb), [r0, r1] = span(yb - 2);
    if (b0 < 0 || r0 < 0) break;
    let all = true;
    for (let x = b0; x <= b1 && all; x++) if (op(x, yb) && !dark(x, yb)) all = false;
    if (all && (b0 < r0 || b1 > r1) && b1 - b0 + 1 >= 6) {
      for (let x = 0; x < w; x++) d[(yb * w + x) * 4 + 3] = 0; // linha inteira de sombra
      cut = true;
      continue;
    }
    // asas: pixels escuros desta linha que passam da largura do objeto
    for (let x = 0; x < w; x++)
      if (op(x, yb) && dark(x, yb) && (x < r0 || x > r1)) ((d[(yb * w + x) * 4 + 3] = 0), (cut = true));
    break;
  }
  if (!cut) return img;
  // a nova borda de baixo vira contorno
  for (let y = Math.max(0, h - 5); y < h; y++)
    for (let x = 0; x < w; x++)
      if (op(x, y) && (y === h - 1 || !op(x, y + 1))) d.copyWithin((y * w + x) * 4, ink * 4, ink * 4 + 4);
  return img;
}

/**
 * Pipeline de item feito em cima de uma sprite-molde (img2img): a imagem da IA já está na
 * grade do molde (32×32 células), então reduz direto na grade, sem recortar nem reescalar.
 * Assim o item novo mantém o tamanho e a posição do molde oficial e os pixels não "escorregam".
 */
export function processOnGrid(src: RGBA, palette: RGB[], size: number, bg: "magenta" | "green" = "magenta"): { image: RGBA; validation: ValidationResult } {
  // Padrão (dez/2026): conversão fiel. Cada célula vira a cor mais votada da imagem da IA
  // (knownGridConvert), sem mexer em brilho, saturação nem rampas. A cadeia antiga (abaixo,
  // ITEM_POST=classic) clareava, tirava saturação e apagava os pretos: as armaduras saíam
  // acinzentadas e lavadas (testes-ia/comparacao-pos-processamento.png). A conversão fiel fica
  // tão perto das medidas do cliente quanto a antiga: contorno 100% escuro, luz de cima-esquerda,
  // ~6,5 tons por material, hue-shift ~8°.
  if (process.env.ITEM_POST !== "classic") {
    const image = dropGroundShadow(knownGridConvert(src, size, { bg, colors: 48 }));
    return { image, validation: validateSprite(image, uniqueColors(image), { fullCoverage: false, kind: "item" }) };
  }
  const clean = removeBackground(src, 70, bg);
  removeKeyPockets(clean, bg);
  if (bg === "green") removeGreenSpill(clean);
  let small: RGBA;
  if (process.env.ITEM_RAMPS === "off") {
    small = clientTones(reduceDetailed(clean, size));
    // até 128 cores: o cliente usa ~99 por item; 64 achatava os degradês
    palette = adaptivePalette(small, palette, 128);
  } else {
    // rampas de cor, como no pixel art feito à mão (rampQuantize), com contraste local (localContrast)
    // 8 tons por material + contraste local: com 5 tons e corte de brilho o refinamento achatava
    // a textura que a IA pinta (capa pontilhada, rebites, costura) em blocos de cor sólida
    // Calibrado contra 170 sprites 32×32 da wiki Rubinot (referência de qualidade do usuário):
    // contraste entre vizinhos ≈ 45, brilho quase branco em só ~2% dos pixels, p95 de luz ≈ 195,
    // luz de cima-esquerda, ~15% de pixels de anti-aliasing. A versão anterior (8 tons, contraste
    // 0.6, sem corte) dava contraste 62, 11% de branco e 54% de pixels soltos: ruído, não detalhe.
    small = denoiseFlat(rampQuantize(highlightBudget(localContrast(clientTones(reduceDetailed(clean, size), 195, 1.3), 0.45), 0.08), 6, 6), 20);
    palette = uniqueColors(small);
  }
  const grid = downscaleToPalette(small, { x: 0, y: 0, w: size, h: size }, size, size, palette, { fit: "cover", margin: 0 });
  removeOrphans(grid);
  thinOutline(grid, palette);
  if (bg === "green") greenRimToNeighbor(grid, palette);
  selOut(grid, palette);
  const image = gridToImage(grid, palette);
  return { image, validation: validateSprite(image, palette, { fullCoverage: false, kind: "item" }) };
}

/**
 * "Sel-out": no cliente, as linhas escuras DENTRO do item (entre placas, viseira, cabo) são
 * 75% da cor mais escura do material vizinho e só 25% preto puro (medido nos itens oficiais).
 * O contorno de fora continua preto. Troca o preto puro interno por ~30% da cor do vizinho.
 */
export function selOut(grid: IndexGrid, palette: RGB[]) {
  const { w, h, idx } = grid;
  const copy = new Int16Array(idx);
  const isBlack = (i: number) => i >= 0 && Math.max(...palette[i]) < 12;
  const known = new Map(palette.map((c, i) => [(c[0] << 16) | (c[1] << 8) | c[2], i]));
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!isBlack(copy[p])) continue;
      const n4 = [p - 1, p + 1, p - w, p + w];
      if (n4.some((q) => copy[q] < 0)) continue; // borda de fora: fica preta
      let best = -1, bestL = -1;
      for (const q of n4) {
        if (isBlack(copy[q])) continue;
        const L = luminance(palette[copy[q]]);
        if (L > bestL) ((bestL = L), (best = copy[q]));
      }
      if (best < 0) continue;
      const c: RGB = palette[best].map((v) => Math.round(v * 0.3)) as RGB;
      const key = (c[0] << 16) | (c[1] << 8) | c[2];
      let i = known.get(key);
      if (i === undefined) ((i = palette.length), palette.push(c), known.set(key, i));
      idx[p] = i;
    }
}

/**
 * Fundo verde: a borda do item mistura com o verde e sobra uma franja esverdeada.
 * Remove os pixels de verde dominante ligados ao fundo transparente (o verde só é usado
 * em itens vermelhos/rosa/roxos, então verde ali é sobra do fundo).
 */
/**
 * Fundo preso dentro do item (entre o braço e o corpo da armadura, dentro de uma alça): o
 * preenchimento a partir das bordas não chega lá e sobravam pontos verdes/magenta na sprite.
 * Remove manchas da cor-chave que sejam grandes e lisas (o fundo é chapado; uma gema verde tem
 * brilho e sombra, então tem variação e fica).
 */
export function removeKeyPockets(img: RGBA, bg: "magenta" | "green") {
  const { w, h, data } = img;
  const key = (p: number) => {
    const o = p * 4, r = data[o], g = data[o + 1], b = data[o + 2];
    if (!data[o + 3]) return false;
    return bg === "green" ? g > 170 && g - Math.max(r, b) > 110 : r > 170 && b > 170 && Math.min(r, b) - g > 110;
  };
  const seen = new Uint8Array(w * h);
  for (let p0 = 0; p0 < w * h; p0++) {
    if (seen[p0] || !key(p0)) continue;
    const comp: number[] = [], st = [p0];
    seen[p0] = 1;
    while (st.length) {
      const p = st.pop()!;
      comp.push(p);
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && !seen[q] && key(q)) ((seen[q] = 1), st.push(q));
    }
    if (comp.length < 400) continue;
    let s = 0, s2 = 0;
    for (const p of comp) {
      const l = 0.3 * data[p * 4] + 0.59 * data[p * 4 + 1] + 0.11 * data[p * 4 + 2];
      ((s += l), (s2 += l * l));
    }
    const sd = Math.sqrt(Math.max(0, s2 / comp.length - (s / comp.length) ** 2));
    if (sd < 14) for (const p of comp) data[p * 4 + 3] = 0;
  }
}

/**
 * Na grade final: verde forte logo dentro do contorno (2º anel) é reflexo do fundo verde que a IA
 * pintou como uma faixa na borda (escudo com arco verde embaixo). Troca pela cor do vizinho de dentro.
 */
function greenRimToNeighbor(grid: IndexGrid, palette: RGB[]) {
  const { w, h, idx } = grid;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : idx[y * w + x]);
  const green = (i: number) => i >= 0 && palette[i][1] > palette[i][0] + 40 && palette[i][1] > palette[i][2] + 40;
  const ring = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (at(x + dx, y + dy) < 0) return true;
    return false;
  };
  for (let pass = 0; pass < 2; pass++) {
    const copy = new Int16Array(idx);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!green(copy[p]) || !ring(x, y, 2)) continue;
        let best = -1;
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], [x - 1, y - 1], [x + 1, y + 1], [x - 1, y + 1], [x + 1, y - 1]]) {
          const q = at(a, b);
          if (q >= 0 && !green(q) && Math.max(...palette[q]) > 40 && !ring(a, b, 1)) { best = q; break; }
        }
        if (best >= 0) idx[p] = best;
      }
  }
}

export function removeGreenSpill(img: RGBA) {
  // Só verde forte e só perto da borda: o aço reflete um pouco do fundo verde e, com um
  // preenchimento sem limite, a remoção avançava e apagava o capacete inteiro.
  const { w, h, data } = img;
  const greenish = (p: number) => {
    const o = p * 4;
    return data[o + 3] > 0 && data[o + 1] > data[o] + 60 && data[o + 1] > data[o + 2] + 60;
  };
  // até ~16 px (meia célula da grade): pega também a sombra verde-escura que a IA desenha
  // em volta do item (arco verde embaixo do escudo); o aço não passa no critério de verde forte
  for (let pass = 0; pass < 16; pass++) {
    const kill: number[] = [];
    for (let p = 0; p < w * h; p++) {
      if (!greenish(p)) continue;
      const x = p % w, y = (p / w) | 0;
      const nearClear = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return nx < 0 || ny < 0 || nx >= w || ny >= h || data[(ny * w + nx) * 4 + 3] === 0;
      });
      if (nearClear) kill.push(p);
    }
    for (const p of kill) data[p * 4 + 3] = 0;
  }
}

/*
 * Rampas de cor (pesquisa de pixel art + medição de 200 sprites da wiki Rubinot que o usuário
 * escolheu como referência de beleza, dez/2026):
 * - cada material usa uma "rampa" curta: ~4–6 tons por matiz (Rubinot: mediana 6 em 32×32);
 * - ~40 cores por sprite (não 100+): o detalhe vem do contraste e de aglomerados pequenos
 *   (~2 px por mancha de cor, 27% de pixels soltos), não de degradê com muitas cores;
 * - brilho forte em poucos pixels (~6–12% acima de luminância 180), o resto em tons médios;
 * - ao escurecer, o matiz gira ("hue shifting"): o dourado vai de amarelo a laranja e marrom;
 *   escurecer o amarelo sem girar o matiz dá um verde-oliva sujo.
 * O pipeline antigo (paleta de até 128 cores) dava 117 cores, 25 tons por matiz, 53% de pixels
 * soltos e 21% de brilho: ruidoso e estourado. Com as rampas: 47 cores, 5,5 tons, 35%, 13%.
 */

function hslOf(r: number, g: number, b: number): [number, number, number] {
  ((r /= 255), (g /= 255), (b /= 255));
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, c = mx - mn;
  let h = 0;
  if (c) ((h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4), (h = (h * 60 + 360) % 360));
  return [h, c ? c / (1 - Math.abs(2 * l - 1)) : 0, l];
}

function hsvRgb(h: number, s: number, v: number): RGB {
  const c = v * s, hp = (((h % 360) + 360) % 360) / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = v - c;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

function hslRgb(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * Orçamento de brilho: só ~`share` dos pixels fica acima de 175 de luminância. Os tons claros
 * demais descem para a faixa média (com hue shift nos amarelos/laranjas); os mais claros de todos
 * continuam brilho. Metal cinza (pouca saturação) não desce: o reflexo do aço é branco.
 */
export function highlightBudget(img: RGBA, share = 0.12): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  const lums: number[] = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) lums.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
  if (lums.length < 20) return out;
  lums.sort((a, b) => a - b);
  const cut = lums[Math.floor(lums.length * (1 - share))], med = lums[lums.length >> 1];
  if (cut <= 175 || cut <= med + 10) return out;
  const k = (175 - med) / (cut - med);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    if (l <= med) continue;
    const nl = l <= cut ? med + (l - med) * k : 175 + (l - cut) * ((255 - 175) / Math.max(1, 255 - cut));
    const f = nl / l;
    if (f >= 1) {
      const g = Math.min(f, 255 / Math.max(1, d[i], d[i + 1], d[i + 2])); // sem estourar um canal
      ((d[i] *= g), (d[i + 1] *= g), (d[i + 2] *= g));
      continue;
    }
    // escurece multiplicando o RGB (mantém a cor; em HSL, escurecer um branco lilás "mantendo a
    // saturação" virava rosa/ciano forte nas páginas e no aço)
    const [h, s] = hslOf(d[i], d[i + 1], d[i + 2]);
    if (s < 0.15) continue; // aço/prata: mantém o reflexo
    let r = d[i] * f, g = d[i + 1] * f, b = d[i + 2] * f;
    const mx = Math.max(r, g, b), sv = mx ? (mx - Math.min(r, g, b)) / mx : 0;
    if (h >= 15 && h <= 95 && sv > 0.4) {
      // dourado: a sombra puxa para o laranja (hue shift), giro pequeno em HSV
      const nh = h - Math.min(10, (1 - f) * 40);
      [r, g, b] = hsvRgb(nh, sv, mx);
    }
    ((d[i] = r), (d[i + 1] = g), (d[i + 2] = b));
  }
  return out;
}

/**
 * Reduz as cores a rampas: agrupa os pixels por família de matiz (fatias de 24°, cinzas à parte)
 * e, em cada família, em `levels` tons (k-means na luminância); cada tom é a média real das
 * cores do grupo, então o hue shift que a IA já pintou fica. Contorno/preto (< 6% de luz) fica.
 */
export function rampQuantize(img: RGBA, levels = 5, greyLevels = 5): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  const fam: Record<string, number[]> = {};
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const [h, s, l] = hslOf(d[i], d[i + 1], d[i + 2]);
    if (l < 0.06) continue;
    // matiz + faixa de saturação: aço puxado para o oliva e o dourado vivo do lado têm o mesmo
    // matiz, mas são materiais diferentes; juntos, o aço ganhava manchas amarelas
    (fam[s < 0.14 ? "g" : `${Math.round(h / 24) % 15}${s < 0.4 ? "m" : ""}`] ??= []).push(i);
  }
  // famílias pequenas e apagadas se juntam à vizinha de matiz próximo, se houver
  const keys = Object.keys(fam).filter((k) => k !== "g").sort((a, b) => fam[b].length - fam[a].length);
  const total = Object.values(fam).reduce((a, b) => a + b.length, 0);
  for (const k of [...keys].reverse()) {
    // cor viva e pequena é destaque (gema, olho, runa): fica com a cor própria
    if (fam[k].length >= total * 0.04 || fam[k].length >= 12 || !k.endsWith("m")) continue;
    let best: string | null = null, bd = 99;
    for (const o of keys) {
      if (o === k || !fam[o] || fam[o].length < fam[k].length) continue;
      const diff = Math.abs(parseInt(o) - parseInt(k));
      const dd = Math.min(diff, 15 - diff) + (o.endsWith("m") === k.endsWith("m") ? 0 : 1);
      if (dd < bd) ((bd = dd), (best = o));
    }
    if (best && bd <= 2) (fam[best].push(...fam[k]), delete fam[k]);
  }
  const lum = (i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  const nearestC = (v: number, cs: number[]) => {
    let b = 0;
    for (let j = 1; j < cs.length; j++) if (Math.abs(v - cs[j]) < Math.abs(v - cs[b])) b = j;
    return b;
  };
  for (const [k, px] of Object.entries(fam)) {
    const n = Math.min(k === "g" ? greyLevels : levels, px.length);
    const ls = px.map(lum).sort((a, b) => a - b);
    let cs = Array.from({ length: n }, (_, j) => ls[Math.floor(((j + 0.5) / n) * ls.length)]);
    for (let it = 0; it < 8; it++) {
      const sum = cs.map(() => 0), cnt = cs.map(() => 0);
      for (const v of ls) {
        const b = nearestC(v, cs);
        ((sum[b] += v), cnt[b]++);
      }
      cs = cs.map((c, j) => (cnt[j] ? sum[j] / cnt[j] : c));
    }
    const acc = cs.map(() => [0, 0, 0, 0]);
    const asg = px.map((i) => {
      const b = nearestC(lum(i), cs);
      ((acc[b][0] += d[i]), (acc[b][1] += d[i + 1]), (acc[b][2] += d[i + 2]), acc[b][3]++);
      return b;
    });
    const tones = acc.map((a) => (a[3] ? ([a[0] / a[3], a[1] / a[3], a[2] / a[3]] as RGB) : null));
    if (k !== "g" && process.env.RAMP_SHAPE !== "off") shapeRamp(tones, acc.map((a) => a[3]), k.endsWith("m") ? 0.4 : 1);
    px.forEach((i, t) => {
      const c = tones[asg[t]]!;
      ((d[i] = c[0]), (d[i + 1] = c[1]), (d[i + 2] = c[2]));
    });
  }
  return out;
}

/**
 * Forma da rampa medida no cliente (tools/client_ref/study_color.py, docs/guia-sprites-tibia.md):
 * - a sombra é MAIS saturada que a luz em 70–83% das rampas de itens e criaturas: escurecer é
 *   aprofundar a cor, não acinzentar. Do tom mais claro para o mais escuro, a saturação nunca cai
 *   (sobe um pouco a cada passo). O brilho (tom mais claro) fica como está.
 * - o matiz gira pouco (5–7° em média): nenhum tom se afasta mais de 12° do tom principal
 *   (RAMP_SHAPE=off desliga, para comparar).
 * `maxSat` limita famílias apagadas (aço, prata), que viravam azul ao ganhar saturação.
 */
function shapeRamp(tones: (RGB | null)[], counts: number[], maxSat: number) {
  const ids = tones.map((c, j) => j).filter((j) => tones[j]);
  if (ids.length < 3) return;
  const hsvOf = (c: RGB) => {
    const mx = Math.max(...c), mn = Math.min(...c), ch = mx - mn;
    let h = 0;
    if (ch) h = mx === c[0] ? ((c[1] - c[2]) / ch) % 6 : mx === c[1] ? (c[2] - c[0]) / ch + 2 : (c[0] - c[1]) / ch + 4;
    return [(h * 60 + 360) % 360, mx ? ch / mx : 0, mx] as [number, number, number];
  };
  const lumOf = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  ids.sort((a, b) => lumOf(tones[b]!) - lumOf(tones[a]!)); // claro → escuro
  const main = ids.reduce((a, b) => (counts[b] > counts[a] ? b : a));
  const anchor = hsvOf(tones[main]!)[0];
  let prevS = hsvOf(tones[ids[0]]!)[1];
  for (let t = 0; t < ids.length; t++) {
    const j = ids[t];
    let [h, s, v] = hsvOf(tones[j]!);
    const dh = ((h - anchor + 540) % 360) - 180;
    if (Math.abs(dh) > 12) h = anchor + Math.sign(dh) * 12;
    // quase preto: a saturação não se vê e só desloca a cor; o brilho mantém a própria
    if (t > 0 && v > 25) s = Math.max(s, Math.min(maxSat, prevS + 0.03));
    prevS = Math.max(prevS, s);
    tones[j] = hsvRgb(h, Math.min(1, s), v);
  }
}

/**
 * Contraste local na grade final: cada pixel se afasta da média dos 8 vizinhos (só na luz, o matiz
 * fica). É o que o artista faz à mão: tom claro ao lado de escuro para o metal brilhar e a textura
 * aparecer. A redução 1024 → 32 tira essa variação; isto devolve.
 */
export function localContrast(img: RGBA, amount = 0.6): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const { w, h, data: d } = img;
  const L = (o: number) => 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!d[o + 3]) continue;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = (ny * w + nx) * 4;
          if (d[q + 3]) ((s += L(q)), n++);
        }
      if (n < 3) continue; // borda do item: o contorno cuida
      const l = L(o);
      if (l < 2) continue;
      // limitado para nenhum canal estourar (estourar um canal só muda a cor: branco virava ciano)
      const f = Math.min(Math.max(0, Math.min(255, l + (l - s / n) * amount)) / l, 255 / Math.max(d[o], d[o + 1], d[o + 2]));
      ((out.data[o] = d[o] * f), (out.data[o + 1] = d[o + 1] * f), (out.data[o + 2] = d[o + 2] * f));
    }
  return out;
}

/**
 * Pixel solto de pouco contraste (o tom vizinho na rampa, cercado por outra cor) vira a cor da
 * maioria dos vizinhos: é ruído da redução. Detalhe de contraste alto (rebite, brilho, gema) fica.
 */
export function denoiseFlat(img: RGBA, thr = 20): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const { w, h, data: d } = img;
  const L = (o: number) => 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2];
  const K = (o: number) => (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4;
      if (!d[o + 3]) continue;
      const nb = [o - 4, o + 4, o - w * 4, o + w * 4];
      if (nb.some((q) => !d[q + 3]) || nb.some((q) => K(q) === K(o))) continue;
      const cnt = new Map<number, number>();
      for (const q of nb) cnt.set(K(q), (cnt.get(K(q)) ?? 0) + 1);
      let bk = -1, bn = 0;
      for (const [k, c] of cnt) if (c > bn) ((bn = c), (bk = k));
      if (bn < 2) continue;
      const q = nb.find((q2) => K(q2) === bk)!;
      if (Math.abs(L(q) - L(o)) < thr) ((out.data[o] = d[q]), (out.data[o + 1] = d[q + 1]), (out.data[o + 2] = d[q + 2]));
    }
  return out;
}

export function uniqueColors(img: RGBA): RGB[] {
  const pal: RGB[] = [], seen = new Set<number>(), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    if (!seen.has(k)) (seen.add(k), pal.push([d[i], d[i + 1], d[i + 2]]));
  }
  return pal.length ? pal : [[0, 0, 0]];
}

/**
 * Refinamento de OUTFIT: sem rampas de cor. Medido em 193 outfits da wiki Rubinot (quadro de frente,
 * variante mais completa): mediana de ~450 cores por boneco, contraste entre vizinhos ~21 (degradês
 * suaves de sombra e luz, não blocos), contorno escuro em 92% da borda, mediana de luz 42 e p95 185.
 * As rampas de 6 tons dos itens deixavam a roupa chapada (pedido do usuário: mais variação de
 * pixels, sombra e luz, aspecto 3D). Aqui cada pixel mantém a cor que a IA pintou na célula.
 */
export function processOutfit(src: RGBA, size: number, bg: "magenta" | "green" = "magenta"): RGBA {
  // Padrão: conversão fiel (como nos itens): só tira o fundo e acha a grade, mantém as cores da IA.
  // A cadeia antiga (clientTones/localContrast/tintOutline) mudava tons e contraste. OUTFIT_POST=classic volta a ela.
  if (process.env.OUTFIT_POST !== "classic") return knownGridConvert(src, size, { bg, colors: 48 });
  const clean = removeBackground(src, 70, bg);
  removeKeyPockets(clean, bg);
  if (bg === "green") removeGreenSpill(clean);
  // média da área de cada célula (não o pixel de um quantil, como nos itens): dá o degradê suave do
  // Rubinot (contraste entre vizinhos ~21, 35% de pixels soltos); o quantil dava chuvisco (48, 74%)
  const small = localContrast(clientTones(areaReduce(clean, size), 195, 1.3), Number(process.env.OUTFIT_CONTRAST) || 0.15);
  const palette = uniqueColors(small);
  const grid = downscaleToPalette(small, { x: 0, y: 0, w: size, h: size }, size, size, palette, { fit: "cover", margin: 0 });
  removeOrphans(grid);
  thinOutline(grid, palette);
  if (bg === "green") greenRimToNeighbor(grid, palette);
  selOut(grid, palette);
  const img = gridToImage(grid, palette);
  // contorno tingido nos materiais claros, como nos monstros (OUTFIT_TINT=off desliga)
  return process.env.OUTFIT_TINT === "off" ? img : tintOutline(img);
}

/**
 * Contorno das CRIATURAS (medido em 150 monstros do cliente, study_color.py): 96% da borda é escura,
 * mas só ~52% é preto puro; ~24% é um tom bem escuro do material de dentro (pele, pelo, pano claro),
 * quase sempre no mesmo matiz. Nos itens o contorno é preto (65–80%), por isso isto é só de outfit.
 * O pixel preto da borda que encosta num material colorido (luz ≥ 60) vira 30% dessa cor.
 * Testado nos outfits de testes-ia: preto puro na borda cai de ~100% para ~80–85%, borda 100% escura.
 */
export function tintOutline(img: RGBA, minLum = 60, minSat = 0.2): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const { w, h, data: d } = img;
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  const edge = (x: number, y: number) => !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!op(x, y) || Math.max(d[o], d[o + 1], d[o + 2]) >= 12 || !edge(x, y)) continue;
      let best = -1, bestL = -1;
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (!op(a, b) || edge(a, b)) continue;
        const q = (b * w + a) * 4;
        const L = 0.3 * d[q] + 0.59 * d[q + 1] + 0.11 * d[q + 2];
        if (L > bestL) ((bestL = L), (best = q));
      }
      if (best < 0 || bestL < minLum) continue;
      const mx = Math.max(d[best], d[best + 1], d[best + 2]);
      if ((mx - Math.min(d[best], d[best + 1], d[best + 2])) / mx < minSat) continue;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(d[best + c] * 0.3);
    }
  return out;
}

/** Redução por média da área (só pixels opacos; célula fica vazia se menos da metade é opaca). */
function areaReduce(img: RGBA, size: number): RGBA {
  const out = createImage(size, size);
  const cw = img.w / size, ch = img.h / size;
  for (let ty = 0; ty < size; ty++)
    for (let tx = 0; tx < size; tx++) {
      let r = 0, g = 0, b = 0, n = 0, total = 0;
      for (let y = Math.floor(ty * ch); y < Math.floor((ty + 1) * ch); y++)
        for (let x = Math.floor(tx * cw); x < Math.floor((tx + 1) * cw); x++) {
          total++;
          const o = (y * img.w + x) * 4;
          if (img.data[o + 3]) ((r += img.data[o]), (g += img.data[o + 1]), (b += img.data[o + 2]), n++);
        }
      if (n * 2 >= total && n) setPx(out, tx, ty, Math.round(r / n), Math.round(g / n), Math.round(b / n), 255);
    }
  return out;
}

/**
 * Faz os 4 tiles de piso se encaixarem em qualquer combinação (o mapa mistura os tiles ao acaso).
 * O Flux não desenha textura repetível, então cada tile mostrava um corte na borda (dez/2026).
 * 1) tile 0 vira repetível consigo mesmo: nas bordas usa ele deslocado meia volta (bordas contínuas),
 *    no meio o original; 2) os outros tiles recebem essa mesma borda. A transição é pontilhada
 *    (escolhe pixel de um ou de outro), então não cria cores novas, fica pixel art.
 */
export function seamlessTiles(tiles: RGBA[], seed = 1, band: [number, number] = [3, 6]): RGBA[] {
  const n = tiles[0].w;
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const noise = Array.from({ length: n * n }, () => rnd());
  const take = (dst: RGBA, src: RGBA, sx: number, sy: number, dx: number, dy: number) => {
    const a = (sy * n + sx) * 4, b = (dy * n + dx) * 4;
    for (let c = 0; c < 4; c++) dst.data[b + c] = src.data[a + c];
  };
  // borda: d < band[0] sempre a borda comum; até band[0]+band[1] pontilhado; depois o tile
  // (textura já repetível do Flux: faixa estreita 1..4 px, senão a borda comum vira grade)
  const own = (x: number, y: number) => {
    const d = Math.min(x, n - 1 - x, y, n - 1 - y);
    return d >= band[0] + noise[y * n + x] * band[1];
  };
  const base = tiles[0], h = n >> 1;
  const shared: RGBA = { w: n, h: n, data: new Uint8ClampedArray(base.data) };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (!own(x, y)) take(shared, base, (x + h) % n, (y + h) % n, x, y);
  return tiles.map((t, i) => {
    if (i === 0) return shared;
    const out: RGBA = { w: n, h: n, data: new Uint8ClampedArray(t.data) };
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) if (!own(x, y)) take(out, shared, x, y, x, y);
    return out;
  });
}
