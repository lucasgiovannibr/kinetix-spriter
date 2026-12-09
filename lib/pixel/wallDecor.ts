import type { RGB } from "./image";
import type { WallDecor } from "./walls";

/**
 * Decoração de tema nas paredes, desenhada pixel a pixel já no tamanho do Tibia (dez/2026).
 * A IA pintando "parede com elementos de Natal" enchia as pedras de bonequinhos que, reduzidos,
 * viravam confete. Aqui a IA pinta só o material e a decoração vem por cima, igual em todas as
 * 24 peças. O padrão repete a cada 16/32 px (o tile tem 32), então emenda entre peças vizinhas.
 * Coordenadas: u = posição ao longo da parede, v = altura (0 embaixo, 31 no topo), top = topo da caixa.
 */

const WALL_TOP = 32;
const hash = (u: number, v: number) => ((((u + 101) * 73856093) ^ ((v + 7) * 19349663)) >>> 0) % 100;

const SNOW: RGB = [246, 249, 255];
const SNOW_SHADE: RGB = [196, 214, 238];
const PINE: RGB[] = [[22, 64, 34], [34, 96, 44], [64, 140, 58]]; // escuro, médio, claro
const BERRY: RGB = [214, 30, 40];
const BAUBLES: [RGB, RGB, RGB][] = [
  [[208, 34, 42], [255, 140, 120], [118, 14, 26]], // vermelha: cor, brilho, sombra
  [[232, 176, 48], [255, 236, 150], [150, 92, 20]], // dourada
];
const BOW: RGB = [222, 36, 46];
const BOW_DARK: RGB = [140, 16, 28];

// Laço no ponto de amarração (a cada 16 px), 7 px de largura; linhas de cima (v = 30) para baixo.
const BOW_ROWS = [".RR.RR.", "RrRKRrR", ".RRKRR.", "..RKR..", ".R...R.", "R.....R"];
const BOW_KEY: Record<string, RGB> = { R: BOW, r: [255, 120, 110], K: BOW_DARK };

/**
 * Guirlanda cheia (dez/2026, a partir do estudo do pack da WsT, docs/estudo-pack-natal-wst.md):
 * 7 px de espessura, borda irregular (pontas de pinheiro saindo), caimento entre os laços,
 * frutinhas, bolas penduradas no ponto mais baixo. snow = neve no topo e na beirada (só na parede gravada).
 */
/**
 * Pisca-pisca (estudo WsT): lâmpadas de 1 px no meio da guirlanda, 6 por tile, com 1 px de brilho
 * em cima. light = -1 sem lâmpadas, 0 apagadas, 1–4 = quadro aceso (4 quadros a 6 fps): a cor de
 * cada lâmpada gira entre os quadros e uma ou outra fica fraca, para piscar.
 */
const BULBS: RGB[] = [[255, 64, 56], [255, 206, 60], [80, 190, 255], [110, 240, 110]];
const BULB_OFF: RGB = [74, 62, 58];
const BULB_P = [5, 8, 11];
const tint = (c: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(k >= 0 ? c[i] + (255 - c[i]) * k : c[i] * (1 + k))) as RGB;
function bulb(u: number, v: number, c: number, light: number): RGB | null {
  if (light < 0) return null;
  const p = ((u % 16) + 16) % 16, j = BULB_P.indexOf(p);
  if (j < 0) return null;
  const k = Math.floor(u / 16) * 3 + j;
  if (light === 0) return v === c ? BULB_OFF : null;
  const f = light - 1;
  let col = BULBS[(((k + f) % 4) + 4) % 4];
  if ((((k * 7 + f * 3) % 5) + 5) % 5 === 0) col = tint(col, -0.45); // fraca neste quadro
  if (v === c) return col;
  if (v === c + 1) return tint(col, 0.55); // brilho em cima
  return null;
}

function christmas(face: "s" | "e" | "t", u: number, v: number, top: number, snow: boolean, light = -1): RGB | null {
  if (top < WALL_TOP) return null;
  if (face === "t") {
    if (!snow) return null;
    // neve no topo: camada na metade da frente e montinhos soltos atrás
    const front = ((v % 32) + 32) % 32;
    if (front >= 28 || (front >= 26 && hash(u, v) < 55) || hash(u, v) < 12) return hash(u, v + 1) < 20 ? SNOW_SHADE : SNOW;
    return null;
  }
  const p = ((u % 16) + 16) % 16;
  if (snow && v === 31) return SNOW;
  // laço por cima de tudo
  const dx = p <= 7 ? p : p - 16;
  if (Math.abs(dx) <= 3) {
    const r = 30 - v;
    if (r >= 0 && r < BOW_ROWS.length) {
      const ch = BOW_ROWS[r][dx + 3];
      if (ch !== ".") return BOW_KEY[ch];
    }
  }
  // corpo da guirlanda: centro cai até 3 px no meio do vão
  const c = 27 - Math.round(3 * Math.sin((Math.PI * p) / 16));
  const d = v - c;
  const lb = bulb(u, v, c, light);
  if (lb) return lb;
  if (Math.abs(d) <= 3 && (Math.abs(d) < 3 || hash(u, v) < 55)) {
    const h = hash(u, v);
    if (Math.abs(d) <= 1 && h < 8) return BERRY;
    if (Math.abs(d) <= 1 && h < 11) return [255, 120, 110]; // brilho da frutinha
    if (d === -3 || (d === -2 && h < 40)) return PINE[0]; // sombra embaixo
    if (d >= 2 || (d === 1 && h < 35)) return PINE[2]; // luz em cima
    return h < 25 ? PINE[0] : PINE[1];
  }
  // bola pendurada no ponto mais baixo (p = 8), alternando vermelha e dourada
  const bottom = c - 3;
  if (p >= 7 && p <= 9 && v < bottom && v >= bottom - 4) {
    const [col, hi, lo] = BAUBLES[Math.floor((((u % 32) + 32) % 32) / 16)];
    const r = bottom - 1 - v; // 0 = gancho
    if (r === 0) return p === 8 ? [200, 170, 80] : null;
    if (r === 1) return p === 8 ? col : null;
    if (r === 2) return p === 7 ? hi : p === 8 ? col : lo;
    if (r === 3) return p === 8 ? lo : col;
  }
  return null;
}

/**
 * Halloween: bandeirinhas laranja e roxas, abóbora acesa (jack-o'-lantern) a cada 16 px e folhas secas
 * no topo. A 1ª versão (só bandeirinhas laranja/roxo/preto) sumia na pedra escura (dez/2026).
 */
const PUMPKIN_ROWS = ["...g...", ".oOOOo.", "oOyOyOo", "oOOOOOo", "oyyyyyo", ".ooooo."];
const HW: Record<string, RGB> = { g: [52, 112, 36], o: [184, 80, 12], O: [240, 132, 30], y: [255, 226, 90] };
const FLAGS: RGB[] = [[240, 120, 24], [136, 56, 184]];
function halloween(face: "s" | "e" | "t", u: number, v: number, top: number): RGB | null {
  if (top < WALL_TOP) return null;
  if (face === "t") {
    const h = hash(u, v);
    return h < 7 ? [226, 120, 30] : h < 11 ? [150, 60, 20] : null;
  }
  if (v === 30) return [40, 30, 36]; // cordão
  const q = ((u % 8) + 8) % 8, k = 29 - v;
  if (k >= 0 && k <= 4 && Math.abs(q - 3.5) <= 3.5 - k * 0.8) {
    const c = FLAGS[Math.floor((((u % 16) + 16) % 16) / 8)];
    return k === 0 ? [Math.min(255, c[0] + 30), Math.min(255, c[1] + 30), Math.min(255, c[2] + 30)] : c;
  }
  const p = ((u % 16) + 16) % 16, r = 23 - v, c = p - 5;
  if (r >= 0 && r < PUMPKIN_ROWS.length && c >= 0 && c < 7) {
    const ch = PUMPKIN_ROWS[r][c];
    if (ch !== ".") return HW[ch];
  }
  return null;
}

/** Bandeirinhas triangulares penduradas num cordão (Páscoa). */
function bunting(colors: RGB[], cord: RGB) {
  return (face: "s" | "e" | "t", u: number, v: number, top: number): RGB | null => {
    if (top < WALL_TOP || face === "t") return null;
    if (v === 29) return cord;
    const p = ((u % 8) + 8) % 8, k = 28 - v; // k = linha da bandeira (0 em cima)
    if (k < 0 || k > 3) return null;
    if (Math.abs(p - 3.5) > 2.5 - k * 0.75) return null;
    const c = colors[Math.floor((((u % 32) + 32) % 32) / 8) % colors.length];
    return k === 0 && p === 2 ? [Math.min(255, c[0] + 40), Math.min(255, c[1] + 40), Math.min(255, c[2] + 40)] : c;
  };
}

const THEMES: [RegExp, WallDecor][] = [
  [/\b(christmas|xmas|natal(ino|ina)?)\b/i, (f, u, v, top) => christmas(f, u, v, top, true)],
  [/\b(halloween)\b/i, (f, u, v, top) => halloween(f, u, v, top)],
  [/\b(easter|p[aá]scoa)\b/i, bunting([[246, 160, 192], [250, 226, 120], [150, 222, 182], [140, 192, 242]], [120, 100, 90])],
];

/** Decoração do tema pedido no texto, ou nada. */
export function wallDecorFor(subject: string): WallDecor | undefined {
  return THEMES.find(([re]) => re.test(subject))?.[1];
}

/** Tira o tema do texto: a IA pinta só o material ("parede de pedra com elementos de natal" → pedra). */
export function stripTheme(en: string): string {
  const t = en
    .replace(/\b(with|and)?\s*(christmas|xmas|halloween|easter)\s*(elements?|decorations?|decor|themed?|style|ornaments?)?/gi, " ")
    .replace(/\b(elements?|decorations?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^\s*(of|with|and)\s+|\s+(of|with|and)\s*$/gi, "")
    .trim();
  return /^(walls?)?$/i.test(t) ? "wall of grey stone bricks" : t;
}

// ---------------- pisos ----------------
// Mesmo problema das paredes (dez/2026): "piso de natal" virou neve com um ramo de azevinho enorme num
// canto, repetido igual em todo tile. A IA pinta só a base (neve, terra, grama) e os enfeites pequenos
// entram aqui, em posições diferentes em cada variação e longe das bordas (não cortam na emenda).

type Stamp = (string | null)[][]; // linhas de cores; null = transparente
const stamp = (rows: string[], key: Record<string, RGB>): (RGB | null)[][] =>
  rows.map((r) => [...r].map((c) => key[c] ?? null));

const HOLLY = stamp(
  [".gG.Gg.", "gGGrGGg", ".g.rr..", "...r..."].map((r) => r),
  { g: [30, 92, 40], G: [62, 146, 58], r: [214, 30, 40] },
);
const BERRIES = stamp(["rR", ".r"], { r: [196, 26, 36], R: [255, 120, 110] });
const GOLD = stamp([".y.", "yYy", ".y."], { y: [232, 176, 48], Y: [255, 240, 170] });
const PUMPKIN = stamp([".s.", "oOo", "ooo"], { s: [60, 110, 40], o: [214, 104, 20], O: [250, 160, 60] });
const LEAF = stamp(["o.", "Oo"], { o: [176, 82, 24], O: [226, 134, 40] });
const EGG = (c: RGB): (RGB | null)[][] => stamp([".a.", "aAa", "aaa"], { a: c, A: [255, 255, 255] });
const FLOWER = stamp([".p.", "pyp", ".p."], { p: [246, 170, 200], y: [250, 226, 120] });

const GROUND_THEMES: { re: RegExp; base: string; stamps: (RGB | null)[][][]; weights: number[] }[] = [
  { re: /\b(christmas|xmas|natal(ino|ina)?)\b/i, base: "lumpy packed snow ground, many small snow clumps and little drifts each lit from the top-left with a pale blue-grey shadow on the lower right, clearly textured, not flat white, cool light blue and white tones", stamps: [HOLLY, BERRIES, GOLD], weights: [1, 2, 1] },
  { re: /\b(halloween)\b/i, base: "dark brown earth ground with dry dirt", stamps: [PUMPKIN, LEAF, LEAF], weights: [1, 2, 2] },
  { re: /\b(easter|p[aá]scoa)\b/i, base: "fresh short green grass ground", stamps: [EGG([246, 160, 192]), EGG([140, 192, 242]), EGG([250, 226, 120]), FLOWER], weights: [1, 1, 1, 2] },
];

const groundTheme = (subject: string) => GROUND_THEMES.find((t) => t.re.test(subject));

/** Base do piso para a IA: com tema decorado, só o chão (neve, terra, grama). */
export function groundBase(en: string): string | null {
  return groundTheme(en)?.base ?? null;
}

/** Espalha 1–3 enfeites pequenos no tile 32×32 (diferentes por variação), a ≥3 px da borda. */
export function decorateGround(tile: { w: number; h: number; data: Uint8ClampedArray }, en: string, seed: number) {
  const t = groundTheme(en);
  if (!t) return tile;
  const out = { w: tile.w, h: tile.h, data: new Uint8ClampedArray(tile.data) };
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const total = t.weights.reduce((a, b) => a + b, 0);
  const n = 1 + Math.floor(rnd() * 3);
  const placed: [number, number][] = [];
  for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
    let r = rnd() * total, i = 0;
    while (r >= t.weights[i]) r -= t.weights[i++];
    const st = t.stamps[i], h = st.length, w = st[0].length;
    const x = 3 + Math.floor(rnd() * (tile.w - 6 - w)), y = 3 + Math.floor(rnd() * (tile.h - 6 - h));
    if (placed.some(([px, py]) => Math.abs(px - x) < 9 && Math.abs(py - y) < 9)) continue;
    placed.push([x, y]);
    k++;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const c = st[dy][dx];
        if (!c) continue;
        const o = ((y + dy) * tile.w + x + dx) * 4;
        out.data[o] = c[0]; out.data[o + 1] = c[1]; out.data[o + 2] = c[2]; out.data[o + 3] = 255;
      }
  }
  return out;
}

/** Só a guirlanda, sem neve: para a peça sobreposta (vai em cima de qualquer parede). */
export function overlayDecorFor(subject: string): WallDecor | undefined {
  if (/\b(christmas|xmas|natal(ino|ina)?)\b/i.test(subject)) return (f, u, v, top) => christmas(f, u, v, top, false);
  const d = wallDecorFor(subject);
  return d ? (f, u, v, top, side) => (f === "t" ? null : d(f, u, v, top, side)) : undefined;
}

/** Guirlanda com pisca-pisca: light 0 = apagada, 1–4 = quadros acesos. Só no Natal. */
export function lightsDecorFor(subject: string, light: number): WallDecor | undefined {
  return /\b(christmas|xmas|natal(ino|ina)?)\b/i.test(subject) ? (f, u, v, top) => christmas(f, u, v, top, false, light) : undefined;
}
export const LIGHT_FRAMES = 4;
export const LIGHT_FPS = 6;
