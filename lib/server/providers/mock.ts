import { createImage, hash2, luminance, scaleNearest, setPx, type RGB, type RGBA } from "../../pixel/image";
import { hexToRgb } from "../../styles";
import { encodePng } from "../codec";
import type { ImageProvider } from "./types";

/**
 * Provedor de teste: desenha sprites procedurais com a paleta do estilo,
 * amplia 8× sobre fundo magenta (como uma IA entregaria) e deixa o pipeline real trabalhar.
 * Serve para testar o fluxo inteiro sem gastar créditos de API.
 */

type Ramp = RGB[];

function hsl([r, g, b]: RGB) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function buildRamps(palette: RGB[]) {
  const neutral: RGB[] = [];
  const buckets = new Map<number, RGB[]>();
  for (const c of palette) {
    const { h, s } = hsl(c);
    if (s < 0.2) neutral.push(c);
    else {
      const k = Math.round(h / 30) % 12;
      buckets.set(k, [...(buckets.get(k) ?? []), c]);
    }
  }
  const sort = (r: RGB[]) => r.sort((a, b) => luminance(a) - luminance(b));
  const hued = [...buckets.entries()]
    .filter(([, r]) => r.length >= 2)
    .map(([k, r]) => ({ hue: k * 30, ramp: sort(r) }));
  return { neutral: sort(neutral.length >= 2 ? neutral : [...palette]), hued };
}

const KEYWORDS: [RegExp, number | "neutral"][] = [
  [/gram|grass|folh|leaf|verde|green|musgo|moss/i, 100],
  [/terra|dirt|madeir|wood|marrom|brown|lama|mud/i, 30],
  [/areia|sand|our|gold|moed|coin|amarel/i, 45],
  [/pedr|stone|ferr|iron|metal|roch|rock|prata|silver|espad|sword|marm/i, "neutral"],
  [/água|agua|water|gel|ice|azul|blue|mana/i, 210],
  [/lava|fog|fire|sangu|blood|vermelh|red|vida|health/i, 5],
  [/roxo|purple|veneno|poison|toxic/i, 280],
];

function pickRamp(ramps: ReturnType<typeof buildRamps>, subject: string, seed: number): Ramp {
  for (const [re, target] of KEYWORDS) {
    if (!re.test(subject)) continue;
    if (target === "neutral") return ramps.neutral;
    let best: Ramp | null = null;
    let bestD = Infinity;
    for (const { hue, ramp } of ramps.hued) {
      const d = Math.min(Math.abs(hue - target), 360 - Math.abs(hue - target));
      if (d < bestD) ((bestD = d), (best = ramp));
    }
    if (best && bestD <= 60) return best;
  }
  if (!ramps.hued.length) return ramps.neutral;
  return ramps.hued[seed % ramps.hued.length].ramp;
}

const shade = (ramp: Ramp, t: number) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(t * (ramp.length - 1))))];

/** Luz de cima-esquerda: mais claro no topo-esquerdo da forma. */
function lit(x: number, y: number, x0: number, y0: number, w: number, h: number) {
  return 0.85 - (((x - x0) / w) * 0.5 + ((y - y0) / h) * 0.5) * 0.7;
}

function fillShape(img: RGBA, ramp: Ramp, box: [number, number, number, number], inside: (x: number, y: number) => boolean) {
  const [x0, y0, w, h] = box;
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) if (inside(x, y)) setPx(img, x, y, ...shade(ramp, lit(x, y, x0, y0, w, h)));
}

// ---------- itens ----------
function drawItem(img: RGBA, subject: string, ramps: ReturnType<typeof buildRamps>, seed: number) {
  const main = pickRamp(ramps, subject, seed);
  const wood = pickRamp(ramps, "madeira", seed);
  const metal = ramps.neutral;
  if (/espad|sword|faca|knife|adaga|dagger|lâmina|blade/i.test(subject)) {
    for (let i = 0; i < 15; i++) {
      setPx(img, 10 + i, 21 - i, ...shade(metal, 0.95));
      setPx(img, 11 + i, 21 - i, ...shade(metal, 0.6));
      setPx(img, 11 + i, 22 - i, ...shade(metal, 0.35));
    }
    for (let i = -3; i <= 3; i++) setPx(img, 10 + i, 22 + i, ...shade(main.length > 2 ? main : metal, 0.6));
    for (let i = 0; i < 5; i++) setPx(img, 8 - i, 24 + i, ...shade(wood, 0.5 - i * 0.05));
    return;
  }
  if (/po[cç][aã]o|potion|frasc|flask|elixir/i.test(subject)) {
    fillShape(img, main, [9, 13, 14, 14], (x, y) => (x - 15.5) ** 2 + (y - 19.5) ** 2 < 46);
    fillShape(img, metal, [14, 7, 4, 7], () => true);
    fillShape(img, wood, [13, 5, 6, 3], () => true);
    setPx(img, 12, 16, ...shade(metal, 1));
    setPx(img, 12, 17, ...shade(metal, 1));
    return;
  }
  if (/escud|shield/i.test(subject)) {
    fillShape(img, metal, [7, 5, 18, 22], (x, y) => Math.abs(x - 15.5) < 9 - Math.max(0, y - 18) * 0.9);
    fillShape(img, main, [9, 7, 14, 18], (x, y) => Math.abs(x - 15.5) < 7 - Math.max(0, y - 18) * 0.9);
    fillShape(img, metal, [14, 11, 4, 8], () => true);
    return;
  }
  // genérico: gema lapidada
  fillShape(img, main, [8, 8, 16, 18], (x, y) => Math.abs(x - 15.5) + Math.abs(y - 16.5) * 0.9 < 8.5);
  for (let i = 0; i < 4; i++) setPx(img, 12 + i, 12 + i, ...shade(main, 1));
}

// ---------- empilháveis ----------
function drawStack(img: RGBA, subject: string, count: number, ramps: ReturnType<typeof buildRamps>, seed: number) {
  const coin = /moed|coin|gold|our|prat|silver|platin/i.test(subject);
  const ramp = pickRamp(ramps, coin ? "ouro " + subject : subject, seed);
  const units = Math.min(count, 22);
  const spots: [number, number][] = [];
  // empilha em fileiras de baixo para cima, como um montinho
  const rows = [7, 6, 5, 4];
  let placed = 0;
  for (let r = 0; r < rows.length && placed < units; r++) {
    const n = Math.min(rows[r], units - placed);
    const y = 24 - r * 3;
    const span = n * 4;
    for (let i = 0; i < n; i++) {
      const jitter = Math.round(hash2(i, r, seed) * 2 - 1);
      spots.push([16 - span / 2 + i * 4 + r + jitter, y + jitter]);
    }
    placed += n;
  }
  if (units === 1) spots.splice(0, spots.length, [14, 20]);
  for (const [cx, cy] of spots) {
    if (coin) {
      fillShape(img, ramp, [cx, cy, 6, 4], (x, y) => ((x - cx - 2.5) / 3) ** 2 + ((y - cy - 1.5) / 2) ** 2 <= 1);
      setPx(img, cx + 1, cy + 1, ...shade(ramp, 1));
    } else {
      fillShape(img, ramp, [cx, cy - 1, 5, 5], (x, y) => Math.abs(x - cx - 2) + Math.abs(y - cy - 1) <= 2);
    }
  }
}

// ---------- piso ----------
function drawGround(subject: string, ramps: ReturnType<typeof buildRamps>, seed: number): RGBA {
  const S = 64;
  const img = createImage(S, S);
  const ramp = pickRamp(ramps, subject, seed);
  const noise = (x: number, y: number, cell: number, s: number) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = (x % cell) / cell, fy = (y % cell) / cell;
    const n = S / cell;
    const v = (i: number, j: number) => hash2(((i % n) + n) % n, ((j % n) + n) % n, s);
    const a = v(gx, gy), b = v(gx + 1, gy), c = v(gx, gy + 1), d = v(gx + 1, gy + 1);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let t = noise(x, y, 16, seed) * 0.55 + noise(x, y, 8, seed + 1) * 0.3 + noise(x, y, 4, seed + 2) * 0.15;
      const speck = hash2(x, y, seed + 9);
      if (speck > 0.96) t += 0.35;
      else if (speck < 0.04) t -= 0.35;
      setPx(img, x, y, ...shade(ramp, 0.15 + t * 0.7));
    }
  }
  return img;
}

// ---------- paredes ----------
/** Textura de alvenaria 64×64 que emenda nas bordas (tijolos 16×8 com junta). */
function drawWallTexture(subject: string, ramps: ReturnType<typeof buildRamps>, seed: number): RGBA {
  const S = 64;
  const img = createImage(S, S);
  const ramp = /madeir|wood/i.test(subject) ? pickRamp(ramps, "madeira", seed) : pickRamp(ramps, subject || "pedra", seed);
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / 8);
    for (let x = 0; x < S; x++) {
      const bx = (x + (row % 2) * 8) % S;
      const brick = Math.floor(bx / 16);
      const mortar = y % 8 === 7 || bx % 16 === 15;
      const tone = 0.45 + hash2(brick, row, seed) * 0.25 + (y % 8 === 0 ? 0.12 : 0) - (bx % 16 === 14 ? 0.1 : 0);
      setPx(img, x, y, ...shade(ramp, mortar ? 0.15 : tone + (hash2(x, y, seed + 3) > 0.92 ? -0.12 : 0)));
    }
  }
  return img;
}

export function mockProvider(): ImageProvider {
  return {
    name: "mock",
    async generate({ hint }) {
      const palette = hint.palette.map(hexToRgb);
      const ramps = buildRamps(palette);
      if (hint.type === "wall") {
        return encodePng(scaleNearest(drawWallTexture(hint.subject, ramps, hint.seed), 4));
      }
      if (hint.type === "ground") {
        return encodePng(scaleNearest(drawGround(hint.subject, ramps, hint.seed), 4));
      }
      const img = createImage(32, 32);
      if (hint.type === "item") drawItem(img, hint.subject, ramps, hint.seed);
      else if (hint.type === "stackable") drawStack(img, hint.subject, Number(hint.pieceKey.split("/")[1]) || 1, ramps, hint.seed);
      // fundo magenta, como pedimos para a IA real
      for (let i = 0; i < img.data.length; i += 4) {
        if (img.data[i + 3] === 0) img.data.set([255, 0, 255, 255], i);
      }
      return encodePng(scaleNearest(img, 8));
    },
  };
}
