import type { RGBA } from "./image";
import { measureVolume, type VolumeMetrics } from "./volumeCheck";

/**
 * Checagem de ESTILO (não de formato): compara a sprite pronta com o que foi medido no cliente
 * 15.40 (referencias-cliente/estudo.json e estudo-cor.json; resumo em docs/guia-sprites-tibia.md).
 * Gera avisos, não erros: a sprite continua válida, mas o app mostra onde ela foge do "jeito Tibia".
 */
export type StyleKind = "item" | "outfit" | "wall" | "ground" | "border";

/** Cor/estilo (medido aqui) + volume e limpeza (lib/pixel/volumeCheck.ts). */
export interface StyleMetrics extends VolumeMetrics {
  /** % dos pixels da borda que são escuros (luminância < 80). */
  outlineDark: number;
  /** % dos pixels da borda em preto puro (canal máximo < 12). */
  outlinePureBlack: number;
  /** Luz de dentro do lado cima-esquerda menos a do lado baixo-direita (> 0 = luz de NO). */
  lightNW: number;
  /** Tons distintos por material (média dos 3 maiores grupos de matiz). */
  tonesPerMaterial: number;
  /** % das rampas em que a sombra é mais saturada que a luz. */
  shadowSaturated: number;
  /** Desvio médio de matiz entre a sombra e a luz de cada rampa, em graus. */
  hueShift: number;
}

export interface StyleReport {
  metrics: StyleMetrics;
  warnings: string[];
}

interface Range { min?: number; max?: number }
/** Faixas medidas no cliente, com folga. */
const TARGETS: Record<StyleKind, Partial<Record<keyof StyleMetrics, Range>>> = {
  // volume/limpeza: p95 dos itens e outfits do cliente (scripts/volume-calibrate.ts), para só pegar o que
  // foge do Tibia de verdade. Com p10/p90, metade das sprites reais levava aviso.
  // orphanPct não entra em item: no cliente ele vai de 14% a 98%, a textura do Tibia é fina de propósito.
  // midtonePct, glintY e glintContrast variam demais com o material: ficam só como medida, sem aviso.
  item: {
    outlineDark: { min: 90 }, outlinePureBlack: { min: 50 }, lightNW: { min: 0 }, tonesPerMaterial: { min: 4, max: 10 }, shadowSaturated: { min: 50 }, hueShift: { max: 15 },
    realColors: { max: 51 }, nearDupRatio: { max: 25 }, glintSize: { max: 3 },
  },
  outfit: {
    outlineDark: { min: 85 }, outlinePureBlack: { min: 30, max: 90 }, lightNW: { min: 0 }, tonesPerMaterial: { min: 5 }, shadowSaturated: { min: 50 }, hueShift: { max: 15 },
    realColors: { max: 33 }, nearDupRatio: { max: 13 }, orphanPct: { max: 63 }, glintSize: { max: 7 },
  },
  wall: { outlinePureBlack: { max: 20 }, tonesPerMaterial: { min: 4 }, hueShift: { max: 15 } },
  // piso: grama/areia misturam vários matizes de propósito; o hue-shift do piso não foi medido
  ground: { tonesPerMaterial: { min: 3, max: 8 } },
  // borda: pedaço pequeno do piso; poucos pixels deixam tons e matiz sem sentido estatístico
  border: {},
};

const LABEL: Record<keyof StyleMetrics, [string, string]> = {
  outlineDark: ["Contorno pouco escuro", "Contorno escuro demais"],
  outlinePureBlack: ["Pouco contorno preto puro", "Contorno preto demais (no Tibia este tipo usa tom escuro do material)"],
  lightNW: ["Luz não vem de cima-esquerda", ""],
  tonesPerMaterial: ["Poucos tons por material (sprite chapada)", "Tons demais por material (degradê, não pixel art)"],
  shadowSaturated: ["Sombras acinzentadas: no Tibia a sombra é mais saturada que a luz", ""],
  hueShift: ["", "Hue-shift exagerado: no Tibia a sombra muda pouco de matiz (5–7°)"],
  orphanPct: ["", "Pixels soltos demais: a cor está espalhada como ruído, não em blocos"],
  realColors: ["", "Cores demais para o tamanho: junte os tons em rampas"],
  nearDupRatio: ["", "Muitos tons quase iguais espalhados (resto de redução de imagem grande)"],
  topLight: ["", ""],
  contourShadeSE: ["", ""],
  midtonePct: ["Pouco tom médio: claro e escuro estourados, o volume fica duro", ""],
  glintY: ["", "Brilho na metade de baixo: com luz de cima o reflexo fica em cima"],
  glintSize: ["", "Brilho em mancha grande: o reflexo de metal/gema é 1–2 px"],
  glintContrast: ["Brilho sem contraste: o pixel mais claro não encosta em nenhum escuro", ""],
};

/** Sem volume = topo não é mais claro que a base E não há sombra colada no contorno baixo-direita.
 *  Os limites são frouxos de propósito: a cor do material (elmo escuro, livro claro) também mexe na luminância. */
const FLAT = { topLight: -20, contourShadeSE: 15 };

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  let h = 0;
  if (c) h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [((h * 60) + 360) % 360, mx ? c / mx : 0, mx / 255];
}
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const hueDiff = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180);

export function measureStyle(img: RGBA): StyleMetrics {
  const { w, h, data: d } = img;
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  const L = (x: number, y: number) => { const o = (y * w + x) * 4; return lum(d[o], d[o + 1], d[o + 2]); };
  let edges = 0, dark = 0, black = 0;
  const nwIn: number[] = [], seIn: number[] = [];
  const inner: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!op(x, y)) continue;
      const o = (y * w + x) * 4;
      const edge = !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1);
      if (!edge) { inner.push(o); continue; }
      edges++;
      if (lum(d[o], d[o + 1], d[o + 2]) < 80) dark++;
      if (Math.max(d[o], d[o + 1], d[o + 2]) < 12) black++;
      if ((!op(x - 1, y) || !op(x, y - 1)) && op(x + 1, y + 1)) nwIn.push(L(x + 1, y + 1));
      if ((!op(x + 1, y) || !op(x, y + 1)) && op(x - 1, y - 1)) seIn.push(L(x - 1, y - 1));
    }
  const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  // rampas: cores internas agrupadas por matiz (fatias de 30°), cinzas à parte
  const count = new Map<number, number>();
  for (const o of inner) {
    const k = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const groups = new Map<string, { l: number; h: number; s: number; n: number }[]>();
  for (const [k, n] of count) {
    const r = k >> 16, g = (k >> 8) & 255, b = k & 255;
    const [hh, ss, vv] = hsv(r, g, b);
    // como em study_color.py: quase preto não tem matiz legível; cinza é material à parte
    if (vv < 0.12) continue;
    const key = ss < 0.2 ? "g" : String(Math.floor(hh / 30));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ l: lum(r, g, b), h: hh, s: ss, n });
  }
  const big = [...groups.values()].sort((a, b) => b.length - a.length).slice(0, 3);
  const tones = big.length ? avg(big.map((g) => new Set(g.map((c) => Math.round(c.l / 16))).size)) : 0;
  let ramps = 0, satOk = 0;
  const shifts: number[] = [];
  for (const [key, g] of groups) {
    if (key === "g" || g.length < 4 || g.reduce((s, c) => s + c.n, 0) < 12) continue;
    g.sort((a, b) => a.l - b.l);
    const k = Math.max(1, g.length >> 2);
    const darks = g.slice(0, k), lights = g.slice(-k);
    ramps++;
    if (avg(darks.map((c) => c.s)) > avg(lights.map((c) => c.s)) + 0.03) satOk++;
    shifts.push(hueDiff(avg(darks.map((c) => c.h)), avg(lights.map((c) => c.h))));
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    outlineDark: r1((100 * dark) / Math.max(1, edges)),
    outlinePureBlack: r1((100 * black) / Math.max(1, edges)),
    lightNW: r1(nwIn.length && seIn.length ? avg(nwIn) - avg(seIn) : 0),
    tonesPerMaterial: r1(tones),
    shadowSaturated: ramps ? Math.round((100 * satOk) / ramps) : 100,
    hueShift: r1(avg(shifts)),
    ...measureVolume(img),
  };
}

/** `scale`: a sprite foi entregue ampliada (outfit 2×); mede na grade da arte. */
function sample(img: RGBA, k: number): RGBA {
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set(img.data.subarray(((y * k) * img.w + x * k) * 4, ((y * k) * img.w + x * k) * 4 + 4), (y * w + x) * 4);
  return { w, h, data };
}

export function checkStyle(img: RGBA, kind: StyleKind, scale = 1): StyleReport {
  const metrics = measureStyle(scale > 1 ? sample(img, scale) : img);
  const warnings: string[] = [];
  for (const [k, range] of Object.entries(TARGETS[kind]) as [keyof StyleMetrics, Range][]) {
    const v = metrics[k];
    if (range.min !== undefined && v < range.min && LABEL[k][0]) warnings.push(`${LABEL[k][0]} (${v}, esperado ≥ ${range.min}).`);
    if (range.max !== undefined && v > range.max && LABEL[k][1]) warnings.push(`${LABEL[k][1]} (${v}, esperado ≤ ${range.max}).`);
  }
  if ((kind === "item" || kind === "outfit") && metrics.topLight < FLAT.topLight && metrics.contourShadeSE > FLAT.contourShadeSE)
    warnings.push(`Sem volume: a base está mais clara que o topo (${metrics.topLight}) e não há sombra colada no contorno baixo-direita (${metrics.contourShadeSE}).`);
  return { metrics, warnings };
}
