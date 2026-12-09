import { colorDist2, createImage, getPx, luminance, setPx, type RGB, type RGBA } from "./image";
import { adaptivePalette, downscaleToPalette, gridToImage, TEXTURE_COLORS } from "./postprocess";

/**
 * Monta as peças de parede a partir de UMA peça H pintada (pela IA sobre o molde, ou pela textura),
 * com a projeção oblíqua do Tibia:
 * um ponto 3D (x, y, z) do tile aparece na tela em (x − z, y − z). A altura sobe na diagonal
 * para cima-esquerda; aparecem o topo, a face sul e a face leste.
 *
 * Cada peça é uma lista de caixas 3D. A sprite tem 64×64 (2×2 tiles) e a base do tile
 * fica no quadrante de baixo-direita, como os objetos altos do Tibia.
 * A IA só pinta; a geometria é fixa, então as peças sempre se encaixam.
 */

const T = 32; // lado do tile
const H = 32; // altura da parede
const W = 8; // espessura (medida nas paredes do cliente: 8 px)
const SIZE = T + H; // 64

/** Pinta uma face com material próprio (ex.: porta). u = posição ao longo da face, v = altura. */
type Paint = (face: "s" | "e" | "t", u: number, v: number) => RGB;
/** ax = de qual placa a caixa faz parte: "v" é a H transposta, e é assim que o material é amostrado. */
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; ax?: "h" | "v"; pane?: boolean; paint?: Paint; front?: boolean };

// Medido no cliente: a placa fica na borda SUL (H) / LESTE (V) do tile; o encontro das duas
// é o quadrado 8×8 de baixo-direita. Assim a horizontal ocupa 64×40 e a vertical 40×64 na sprite.
const hSlab = (x0 = 0, x1 = T, z0 = 0, z1 = H): Box => ({ x0, x1, y0: T - W, y1: T, z0, z1 });
const vSlab = (y0 = 0, y1 = T, z0 = 0, z1 = H): Box => ({ x0: T - W, x1: T, y0, y1, z0, z1, ax: "v" });

/** Parede com abertura: divide a placa em caixas em volta do vão (o vão mostra o que está atrás). */
function withOpening(axis: "h" | "v", a0: number, a1: number, z0: number, z1: number, pane: boolean): Box[] {
  const slab = axis === "h" ? hSlab : vSlab;
  const boxes = [slab(0, a0), slab(a1, T), slab(a0, a1, z1, H)];
  if (z0 > 0) boxes.push(slab(a0, a1, 0, z0));
  if (pane) {
    // vidro/sombra recuado no meio da espessura
    const mid = T - Math.ceil(W / 2);
    boxes.push(
      axis === "h"
        ? { x0: a0, x1: a1, y0: mid, y1: mid + 1, z0, z1, pane: true }
        : { x0: mid, x1: mid + 1, y0: a0, y1: a1, z0, z1, pane: true },
    );
  }
  return boxes;
}

// ---------------- portas ----------------
// Como no cliente (ver docs/regras-tibia.md): vão com verga em cima; fechada = painel de madeira
// recuado no meio da espessura; aberta = painel girado 90°, encostado no batente, entrando no cômodo.
export const DOOR_KINDS = ["default", "locked", "experience", "house"] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];
const DOOR_A0 = 8;
const DOOR_A1 = 24; // vão de 16 px
const DOOR_TOP = 27; // altura do vão
const PANEL = 2; // espessura do painel

interface DoorColors { wood: RGB[]; iron: RGB; ironLight: RGB; gold: RGB; goldDark: RGB; plate: RGB; dark: RGB }

/**
 * Estilo da porta (dez/2026: "as portas podem ser diferentes, ter elementos"). Cada versão de parede
 * sorteia um desenho e, com tema, um enfeite no meio da porta fechada. As marcas de cada tipo
 * (fechadura, barras de nível, plaquinha da casa) continuam por cima.
 */
export const DOOR_PATTERNS = ["planks", "panels", "brace", "studded", "window", "painted"] as const;
export type DoorStyle = { pattern: (typeof DOOR_PATTERNS)[number]; paint?: RGB; ornament?: "wreath" | "pumpkin" | "egg" };
const PAINTS: RGB[] = [[150, 34, 38], [40, 104, 60], [44, 74, 130], [120, 120, 126], [196, 170, 120]];
const ORN = {
  pine: [[24, 70, 36], [40, 110, 50], [74, 150, 64]] as RGB[],
  red: [214, 34, 44] as RGB, redLight: [255, 120, 110] as RGB,
  orange: [226, 116, 24] as RGB, orangeDark: [160, 70, 14] as RGB, glow: [255, 220, 90] as RGB, stem: [60, 110, 40] as RGB,
  pastel: [[246, 160, 192], [150, 222, 182], [250, 226, 120]] as RGB[],
};
/** Tons do estilo (sem passar pela paleta da parede: senão a porta pintada virava marrom). */
export const DOOR_STYLE_COLORS: RGB[] = [
  ...PAINTS.flatMap((p) => shadeRamp(p)), ...ORN.pine, ORN.red, ORN.redLight, ORN.orange, ORN.orangeDark, ORN.glow, ORN.stem, ...ORN.pastel,
];
function shadeRamp(c: RGB): RGB[] {
  return [0.45, 0.68, 0.86, 1, 1.18].map((k) => c.map((x) => Math.max(0, Math.min(255, Math.round(x * k)))) as RGB);
}

/** Estilo da porta para uma semente; o tema (texto em inglês) escolhe o enfeite. */
export function pickDoorStyle(seed: number, en = ""): DoorStyle {
  const pattern = DOOR_PATTERNS[((seed % DOOR_PATTERNS.length) + DOOR_PATTERNS.length) % DOOR_PATTERNS.length];
  const ornament = /\b(christmas|xmas)\b/i.test(en) ? "wreath" : /\bhalloween\b/i.test(en) ? "pumpkin" : /\beaster\b/i.test(en) ? "egg" : undefined;
  const paint = pattern === "painted" || (ornament && seed % 2 === 0) ? PAINTS[Math.abs(seed * 7) % PAINTS.length] : undefined;
  return { pattern, paint, ornament };
}

/** Enfeite no meio da porta fechada (u = 0 na borda esquerda, v = altura). */
function ornamentAt(o: DoorStyle["ornament"], u: number, v: number, width: number): RGB | null {
  const cu = (width - 1) / 2, cv = 15, du = u - cu, dv = v - cv, r = Math.hypot(du, dv);
  if (o === "wreath") {
    if (v >= cv + 3 && v <= cv + 4 && Math.abs(du) <= 2) return Math.abs(du) <= 0.5 ? [140, 16, 28] : ORN.red; // laço
    if (r >= 2.2 && r <= 4.3) {
      if ((Math.round(u * 3 + v * 5) % 7) === 0) return ORN.red; // frutinhas
      return dv > 1 ? ORN.pine[2] : dv < -1 ? ORN.pine[0] : ORN.pine[1];
    }
    return null;
  }
  if (o === "pumpkin") {
    if (v === cv + 3 && Math.abs(du) <= 0.5) return ORN.stem;
    if (Math.abs(du) <= 3.5 && dv >= -2 && dv <= 2 && Math.abs(du) + Math.max(0, Math.abs(dv) - 1) <= 3.6) {
      if (dv === 0 && Math.abs(du) <= 0.5) return ORN.glow;
      if (dv === 1 && Math.abs(Math.abs(du) - 1.5) <= 0.5) return ORN.glow; // olhos
      return Math.abs(du) > 2.5 ? ORN.orangeDark : ORN.orange;
    }
    return null;
  }
  if (o === "egg") {
    if ((du * du) / 6 + (dv * dv) / 12 <= 1) return ORN.pastel[Math.abs(Math.round(dv)) % 3];
    return null;
  }
  return null;
}

/** Desenho do painel: o estilo (tábuas, almofadas, travessa em Z, cravos, janelinha, pintada) e a marca de cada tipo. */
function doorPaint(kind: DoorKind, c: DoorColors, width: number, open: boolean, style: DoorStyle = { pattern: "planks" }): Paint {
  return (face, u, v) => {
    const ramp = style.paint ? shadeRamp(style.paint) : c.wood;
    if (face === "t") return ramp[ramp.length - 1];
    u = Math.floor(u);
    v = Math.floor(v);
    // borda do painel
    if (u === 0 || u === width - 1 || v === DOOR_TOP - 1) return ramp[0];
    const front = !open || face === "s" || face === "e";
    if (front && !open && style.ornament && kind !== "experience") {
      const o = ornamentAt(style.ornament, u, v, width);
      if (o) return o;
    }
    const pat = style.pattern;
    // cintas de ferro (tábuas, cravos, janela); a travessa em Z tem cintas de madeira
    if (pat === "planks" || pat === "studded" || pat === "window") {
      if (v === 5 || v === 19) return c.iron;
      if (v === 6 || v === 20) return c.ironLight;
    }
    if (pat === "brace") {
      if (v === 4 || v === 20) return ramp[1];
      if (v === 5 || v === 21) return ramp[4];
      const diag = Math.round(5 + ((u - 1) * 15) / (width - 2));
      if (v === diag || v === diag + 1) return v === diag ? ramp[1] : ramp[4];
    }
    if (pat === "window" && v >= 21 && v <= 24 && u >= 4 && u <= width - 5) {
      return u % 3 === 1 ? c.iron : c.dark; // janelinha com grade
    }
    if (front) {
      const mid = Math.floor(width / 2);
      if (kind === "locked" && v >= 10 && v <= 14 && u >= mid + 1 && u <= mid + 4) {
        // placa de fechadura com buraco da chave
        if (u === mid + 2 && (v === 11 || v === 12)) return c.dark;
        return v === 14 || u === mid + 4 ? c.iron : c.plate;
      }
      if (kind === "experience" && v >= 3 && v <= 21 && (u === 3 || u === width - 4 || u === mid)) {
        // barras douradas da porta de nível
        return v % 6 === 0 ? c.goldDark : c.gold;
      }
      if (kind === "house" && v >= 21 && v <= 23 && u >= 3 && u <= width - 4) {
        // plaquinha com o número da casa
        return v === 21 ? c.ironLight : u % 3 === 0 ? c.dark : c.plate;
      }
    }
    if (pat === "panels") {
      // duas almofadas recuadas: moldura clara em cima/esquerda, escura embaixo/direita
      const inA = v >= 3 && v <= 11, inB = v >= 14 && v <= 23, inU = u >= 3 && u <= width - 4;
      if (inU && (inA || inB)) {
        const top = v === (inA ? 11 : 23), bot = v === (inA ? 3 : 14);
        if (u === 3 || top) return ramp[4];
        if (u === width - 4 || bot) return ramp[0];
        return ramp[2];
      }
      if (front && u === width - 3 && v === 12) return c.gold; // maçaneta
      return ramp[3];
    }
    if (pat === "studded" && (u % 4 === 2) && (v % 4 === 2) && v > 7 && v < 18) return c.ironLight;
    if (pat === "painted") {
      if (u % 5 === 0) return ramp[1];
      return ramp[(u * 3 + v) % 7 === 0 ? 2 : 3];
    }
    // tábuas: frestas a cada 4 px, veio claro/escuro
    if (u % 4 === 0) return ramp[0];
    const shade = ((u * 7 + Math.floor(v / 3) * 3) % 5) < 2 ? 1 : 2;
    return ramp[Math.min(ramp.length - 1, shade + (u % 4 === 1 ? 1 : 0))];
  };
}

// ---------------- janelas ----------------
// Dez/2026: "pode ser só o buraco, ou janelas com estilos diferentes, cortina, elementos ao redor".
// Cada versão sorteia um estilo; com tema, um enfeite no vão (vela acesa, abóbora) e neve no peitoril.
export const WINDOW_PATTERNS = ["hole", "glass", "curtains", "shutters", "bars", "stained", "lit"] as const;
export type WindowStyle = { pattern: (typeof WINDOW_PATTERNS)[number]; curtain?: RGB; theme?: "christmas" | "halloween" | "easter" };
// vão maior que o da janela simples (10×12) para caber cortina, cruz e enfeite
const WIN_A0 = 9, WIN_A1 = 23, WIN_Z0 = 10, WIN_Z1 = 25;
const WC = {
  frame: [[62, 40, 24], [96, 64, 38], [140, 98, 60]] as RGB[],
  glass: [[30, 44, 78], [46, 70, 116], [70, 104, 156], [160, 196, 232]] as RGB[],
  warm: [[150, 96, 30], [214, 160, 60], [250, 214, 120]] as RGB[],
  curtains: [[150, 30, 40], [44, 96, 60], [70, 60, 140], [196, 160, 80]] as RGB[],
  stained: [[200, 40, 50], [40, 120, 200], [240, 190, 50], [50, 150, 80]] as RGB[],
  lead: [24, 22, 26] as RGB,
  iron: [70, 70, 76] as RGB, ironLight: [130, 130, 138] as RGB,
  snow: [244, 248, 255] as RGB, snowShade: [196, 214, 238] as RGB,
  candle: [236, 230, 210] as RGB, flame: [255, 210, 80] as RGB, flameCore: [255, 250, 200] as RGB,
  pumpkin: [226, 116, 24] as RGB, pumpkinDark: [160, 70, 14] as RGB,
  flower: [246, 160, 192] as RGB, leaf: [74, 150, 64] as RGB,
};
export const WINDOW_STYLE_COLORS: RGB[] = [
  ...WC.frame, ...WC.glass, ...WC.warm, ...WC.curtains.flatMap((c) => shadeRamp(c)), ...WC.stained, WC.lead, WC.iron, WC.ironLight,
  WC.snow, WC.snowShade, WC.candle, WC.flame, WC.flameCore, WC.pumpkin, WC.pumpkinDark, WC.flower, WC.leaf,
];

export function pickWindowStyle(seed: number, en = ""): WindowStyle {
  const n = WINDOW_PATTERNS.length;
  const pattern = WINDOW_PATTERNS[(((seed * 5 + 3) % n) + n) % n];
  const theme = /\b(christmas|xmas)\b/i.test(en) ? "christmas" : /\bhalloween\b/i.test(en) ? "halloween" : /\beaster\b/i.test(en) ? "easter" : undefined;
  return { pattern, curtain: WC.curtains[Math.abs(seed * 3) % WC.curtains.length], theme };
}

/** O que se vê no vão (no plano do vidro): u = 0..9 ao longo, v = 0..11 de baixo para cima. */
function windowPane(st: WindowStyle, pane: RGB): Paint {
  const w = WIN_A1 - WIN_A0, h = WIN_Z1 - WIN_Z0;
  return (face, uu, vv) => {
    if (face === "t") return WC.frame[0];
    const u = Math.floor(uu) - WIN_A0, v = Math.floor(vv) - WIN_Z0;
    const pat = st.pattern;
    // enfeite do tema, por cima de tudo (fica atrás do vidro, no parapeito de dentro)
    const cu = u - (w - 1) / 2;
    if (st.theme === "christmas" && pat !== "bars") {
      if (Math.abs(cu) <= 0.5 && v >= 1 && v <= 4) return WC.candle;
      if (Math.abs(cu) <= 0.5 && v === 5) return WC.flame;
      if (Math.abs(cu) <= 0.5 && v === 6) return WC.flameCore;
      if (Math.abs(cu) <= 1.5 && v >= 4 && v <= 7 && pat !== "stained") return WC.warm[1]; // brilho em volta
    }
    if (st.theme === "halloween" && pat !== "stained") {
      if (Math.abs(cu) <= 2.5 && v >= 1 && v <= 4 && Math.abs(cu) + Math.max(0, Math.abs(v - 2.5) - 1) <= 2.8)
        return v === 3 && Math.abs(Math.abs(cu) - 1) <= 0.5 ? WC.flame : Math.abs(cu) > 1.5 ? WC.pumpkinDark : WC.pumpkin;
    }
    if (st.theme === "easter" && v <= 2 && u >= 2 && u <= w - 3) return (u + v) % 3 === 0 ? WC.flower : WC.leaf;
    if (pat === "hole") return pane;
    // moldura e cruz
    if (u === 0 || u === w - 1 || v === 0 || v === h - 1) return WC.frame[0];
    if (pat === "stained") {
      if ((u + v) % 3 === 0 || (u - v + 30) % 3 === 0) return WC.lead;
      return WC.stained[(Math.floor((u + 1) / 3) + Math.floor(v / 3)) % WC.stained.length];
    }
    if (pat === "bars") {
      if (u % 3 === 1 || v === Math.floor(h / 2)) return u % 3 === 1 && v % 4 === 3 ? WC.ironLight : WC.iron;
      return pane;
    }
    const lit = pat === "lit";
    if (u === Math.floor(w / 2) || v === Math.floor(h / 2)) return WC.frame[1];
    if (pat === "curtains" && st.curtain) {
      const ramp = shadeRamp(st.curtain);
      if (v >= h - 3) return ramp[v === h - 2 ? 4 : 3]; // bandô em cima
      const side = u <= 2 ? u : u >= w - 3 ? w - 1 - u : -1;
      if (side >= 0 && side <= 1 + (v > 5 ? 1 : 0)) return ramp[(side + v) % 2 === 0 ? 1 : 3]; // pregas
    }
    const g = lit ? WC.warm : WC.glass;
    if ((u - v + 40) % 6 === 0 && v > 2) return lit ? WC.warm[2] : WC.glass[3]; // reflexo
    return g[v < 3 ? 0 : v < 8 ? 1 : 2];
  };
}

/** Peitoril (para fora da face, 1 px) e, nas venezianas, as folhas abertas dos dois lados. */
function windowBoxes(axis: "h" | "v", st: WindowStyle, pane: RGB): Box[] {
  const boxes = withOpening(axis, WIN_A0, WIN_A1, WIN_Z0, WIN_Z1, false);
  const mid = T - Math.ceil(W / 2);
  const glass: Paint = windowPane(st, pane);
  boxes.push(axis === "h"
    ? { x0: WIN_A0, x1: WIN_A1, y0: mid, y1: mid + 1, z0: WIN_Z0, z1: WIN_Z1, paint: glass }
    : { x0: mid, x1: mid + 1, y0: WIN_A0, y1: WIN_A1, z0: WIN_Z0, z1: WIN_Z1, paint: glass });
  if (st.pattern === "hole") return boxes;
  const snow = st.theme === "christmas";
  const sill: Paint = (f, u) => (f === "t" ? (snow ? (Math.floor(u) % 3 === 0 ? WC.snowShade : WC.snow) : WC.frame[2]) : WC.frame[snow ? 1 : 0]);
  boxes.push(axis === "h"
    ? { x0: WIN_A0 - 1, x1: WIN_A1 + 1, y0: T - 2, y1: T + 1, z0: WIN_Z0 - 1, z1: WIN_Z0, paint: sill }
    : { x0: T - 2, x1: T + 1, y0: WIN_A0 - 1, y1: WIN_A1 + 1, z0: WIN_Z0 - 1, z1: WIN_Z0, paint: sill });
  if (st.pattern === "shutters") {
    // venezianas abertas, encostadas na parede dos dois lados: ripas horizontais
    const sh: Paint = (f, _u, v) => (f === "t" ? WC.frame[2] : Math.floor(v) % 2 === 0 ? WC.frame[1] : WC.frame[0]);
    const wdt = 4;
    for (const [a0, a1] of [[WIN_A0 - 1 - wdt, WIN_A0 - 1], [WIN_A1 + 1, WIN_A1 + 1 + wdt]])
      boxes.push(axis === "h"
        ? { x0: a0, x1: a1, y0: T, y1: T + 1, z0: WIN_Z0, z1: WIN_Z1, paint: sh }
        : { x0: T, x1: T + 1, y0: a0, y1: a1, z0: WIN_Z0, z1: WIN_Z1, paint: sh });
  }
  return boxes;
}

function doorBoxes(axis: "h" | "v", kind: DoorKind, open: boolean, c: DoorColors, style?: DoorStyle): Box[] {
  const boxes = withOpening(axis, DOOR_A0, DOOR_A1, 0, DOOR_TOP, false);
  // painel quase rente à face (1 px de recuo), como as portas do cliente
  const mid = T - 1;
  const len = DOOR_A1 - DOOR_A0;
  if (!open) {
    const paint = doorPaint(kind, c, len, false, style);
    const p: Paint = (f, u, v) => paint(f, u - DOOR_A0, v);
    boxes.push(
      axis === "h"
        ? { x0: DOOR_A0, x1: DOOR_A1, y0: mid - PANEL, y1: mid, z0: 0, z1: DOOR_TOP, paint: p }
        : { x0: mid - PANEL, x1: mid, y0: DOOR_A0, y1: DOOR_A1, z0: 0, z1: DOOR_TOP, paint: p },
    );
  } else {
    // dobradiça no lado oeste/norte do vão; o painel entra no cômodo (para o norte/oeste).
    // Sem prioridade de desenho: a profundidade decide, então a verga e o batente ficam NA FRENTE do
    // painel (antes "front" punha a porta aberta por cima da parede, dez/2026).
    const paint = doorPaint(kind, c, len, true, style);
    const p: Paint = (f, u, v) => paint(f, u - (mid - len), v);
    // o painel entra no cômodo só até onde a parede ainda o cobre: mais para trás ele aparecia
    // como um toco acima do topo da parede (a ponta mais ao norte fica mais alta na tela)
    const inRoom = Math.max(mid - len, T - W - (H - DOOR_TOP));
    boxes.push(
      axis === "h"
        ? { x0: DOOR_A0, x1: DOOR_A0 + PANEL, y0: inRoom, y1: mid, z0: 0, z1: DOOR_TOP, paint: p }
        : { x0: inRoom, x1: mid, y0: DOOR_A0, y1: DOOR_A0 + PANEL, z0: 0, z1: DOOR_TOP, paint: p },
    );
  }
  return boxes;
}

/** Escolhe tons de madeira, ferro e ouro na paleta (ou usa um padrão se o estilo não tiver). */
function doorColors(palette: RGB[]): DoorColors {
  const hsl = ([r, g, b]: RGB) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    const s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
    let h = 0;
    if (mx !== mn) h = mx === r ? ((g - b) / (mx - mn)) * 60 : mx === g ? ((b - r) / (mx - mn) + 2) * 60 : ((r - g) / (mx - mn) + 4) * 60;
    return { h: (h + 360) % 360, s, l };
  };
  const byLum = (a: RGB, b: RGB) => luminance(a) - luminance(b);
  let wood = palette.filter((c) => { const { h, s, l } = hsl(c); return h >= 12 && h <= 36 && s > 0.2 && l > 30 && l < 160; }).sort(byLum);
  if (wood.length < 4) wood = [[58, 36, 22], [92, 58, 34], [127, 85, 50], [163, 116, 69], [200, 154, 98]];
  // reduz para 5 tons espalhados do escuro ao claro
  const pick = (n: number) => Array.from({ length: n }, (_, i) => wood[Math.round((i * (wood.length - 1)) / (n - 1))]);
  const greys = palette.filter((c) => hsl(c).s < 0.15).sort(byLum);
  const golds = palette.filter((c) => { const { h, s, l } = hsl(c); return h >= 38 && h <= 60 && s > 0.45 && l > 110; }).sort(byLum);
  const g = (t: number, fb: RGB): RGB => (greys.length ? greys[Math.round(t * (greys.length - 1))] : fb);
  return {
    wood: pick(5),
    iron: g(0.25, [60, 60, 64]),
    ironLight: g(0.6, [130, 130, 136]),
    plate: g(0.8, [180, 180, 186]),
    dark: g(0, [20, 18, 16]),
    gold: golds.length ? golds[golds.length - 1] : [232, 199, 90],
    goldDark: golds.length ? golds[0] : [160, 120, 40],
  };
}

export const WALL_SHAPES: Record<string, Box[]> = {
  // O pilar é o próprio poste do encontro da H (mesmo material).
  pillar: [{ x0: T - W, x1: T, y0: T - W, y1: T, z0: 0, z1: H }],
  h: [hSlab()],
  v: [vSlab()],
  // "Canto" do Tibia = peça que liga com OESTE + NORTE (┘), o quadrado do encontro é compartilhado.
  corner: [hSlab(0, T - W), vSlab()],
  window_h: withOpening("h", 11, 21, 12, 24, true),
  window_v: withOpening("v", 11, 21, 12, 24, true),
  arch_h: withOpening("h", 9, 23, 0, 24, false),
  arch_v: withOpening("v", 9, 23, 0, 24, false),
};

// ---------------- pintura ----------------
// Estudo do cliente (docs/estudo-visual.md): faces H e V com o MESMO brilho, topo do mesmo
// material (sem clarear), quase sem contorno externo. O volume vem do sombreamento de cada
// pedra/tábua, que é trabalho de quem pinta (a IA), não da orientação da face.

type Face = "s" | "e" | "t";
/** Cor de um ponto 3D visível da caixa b, antes de reduzir à paleta. */
type Material = (face: Face, b: Box, x: number, y: number, z: number) => RGB;
/**
 * Decoração do tema (guirlanda de Natal, bandeirinhas…), desenhada pixel a pixel por cima do material
 * já no tamanho final. u = posição ao longo da parede no mundo (x na H, y na V), v = altura, top =
 * altura do topo da caixa. A cor sai sem passar pela paleta do material (senão o vermelho virava marrom).
 * A IA pintando a decoração dava confete: dezenas de bonequinhos que viravam 2–3 pixels cada (dez/2026).
 */
export type WallDecor = (face: Face, u: number, v: number, top: number, side: number) => RGB | null;

/** Projeção do Tibia: (x, y, z) → (x − z, y − z), com a base do tile no quadrante de baixo-direita. */
const toScreen = (x: number, y: number, z: number) => [x - z + H, y - z + H] as const;
/** Escurecimento das faces de corte (batentes de janela, arco e porta), que ficam na sombra. */
const JAMB = 0.8;

function makeNearest(palette: RGB[]) {
  const cache = new Map<number, RGB>();
  return (r: number, g: number, b: number): RGB => {
    r = Math.max(0, Math.min(255, r)) | 0;
    g = Math.max(0, Math.min(255, g)) | 0;
    b = Math.max(0, Math.min(255, b)) | 0;
    const key = (r << 16) | (g << 8) | b;
    const hit = cache.get(key);
    if (hit) return hit;
    let best = palette[0];
    let bestD = Infinity;
    for (const p of palette) {
      const d = colorDist2(r, g, b, p[0], p[1], p[2]);
      if (d < bestD) ((bestD = d), (best = p));
    }
    cache.set(key, best);
    return best;
  };
}

/**
 * Desenha as faces visíveis de cada caixa com z-buffer (mais ao sul/leste/alto = mais à frente).
 * palette = null deixa as cores como vêm (usado no molde para a IA).
 */
function rasterize(boxes: Box[], mat: Material, palette: RGB[] | null, paneColor: RGB, decor?: WallDecor) {
  const nearest = palette ? makeNearest(palette) : null;
  const img = createImage(SIZE, SIZE);
  const depth = new Float32Array(SIZE * SIZE).fill(-Infinity);
  const plot = (sx: number, sy: number, d: number, c: RGB, raw = false) => {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    if (sx < 0 || sy < 0 || sx >= SIZE || sy >= SIZE) return;
    const i = sy * SIZE + sx;
    if (d < depth[i]) return;
    depth[i] = d;
    const q = nearest && !raw ? nearest(c[0], c[1], c[2]) : c;
    setPx(img, sx, sy, q[0], q[1], q[2], 255);
  };
  for (const b of boxes) {
    // Porta aberta é desenhada por cima de tudo (flag "top" no cliente).
    const bonus = b.front ? 1000 : 0;
    const color = (f: Face, x: number, y: number, z: number, u: number, v: number): RGB =>
      b.pane ? paneColor : b.paint ? b.paint(f, u, v) : mat(f, b, x, y, z);
    // decoração só no material da parede (não na porta, no vidro nem no painel aberto)
    const deco = (f: Face, x: number, y: number, z: number): RGB | null => {
      if (!decor || b.pane || b.paint || b.front) return null;
      const along = b.ax === "v" ? y : x;
      return f === "t" ? decor("t", along, b.ax === "v" ? x : y, b.z1, 0) : decor(f, f === "s" ? x : y, z, b.z1, (f === "e") === (b.ax !== "v") ? 1 : 0); // face sul anda em x, face leste em y; side 1 = ponta da placa
    };
    const put = (sx: number, sy: number, d: number, f: Face, x: number, y: number, z: number, u: number, v: number, dz = z) => {
      const dc = deco(f, x, y, dz);
      if (dc) plot(sx, sy, d, dc, true);
      else plot(sx, sy, d, color(f, x, y, z, u, v));
    };
    // Face sul (y = y1 − 1)
    for (let z = b.z0; z < b.z1; z++)
      for (let x = b.x0; x < b.x1; x++) {
        const [sx, sy] = toScreen(x, b.y1 - 1, z);
        put(sx, sy, x + b.y1 + z + bonus, "s", x, b.y1 - 1, z, x, z);
      }
    // Face leste (plano x = x1): alturas (z0, z1], para emendar com o topo sem deixar fresta.
    for (let z = b.z0 + 1; z <= b.z1; z++)
      for (let y = b.y0; y < b.y1; y++) {
        const [sx, sy] = toScreen(b.x1, y, z);
        put(sx, sy, b.x1 + y + z - 1.5 + bonus, "e", b.x1 - 1, y, z, y, z - 1, z - 1);
      }
    // Topo (z = z1)
    for (let y = b.y0; y < b.y1; y++)
      for (let x = b.x0; x < b.x1; x++) {
        const [sx, sy] = toScreen(x, y, b.z1);
        put(sx, sy, x + y + b.z1 + 0.5 + bonus, "t", x, y, b.z1, x, y);
      }
  }
  return { img, depth };
}

/**
 * "Pintor" sem IA: aplica a textura na peça H. Faces e topo com o mesmo brilho;
 * o poste do encontro (últimos 8 px) usa outra região da textura, mais escura,
 * separado por um sulco, para ler como uma peça própria.
 */
function textureMaterial(texture: RGBA): Material {
  const tex = (u: number, v: number, k: number): RGB => {
    const [r, g, b] = getPx(texture, ((Math.floor(u) % texture.w) + texture.w) % texture.w, ((Math.floor(v) % texture.h) + texture.h) % texture.h);
    return [r * k, g * k, b * k];
  };
  return (face, _b, x, y, z) => {
    const post = x >= T - W;
    const ox = post ? 19 : 0;
    const k = !post ? 1 : face === "s" && x === T - W ? 0.6 : 0.84;
    if (face === "s") return tex(x + ox, H - 1 - z, k);
    if (face === "e") return tex(y + 13 + ox, H - 1 - z, k);
    return tex(x + 7 + ox, y + 40, k);
  };
}

/**
 * Material amostrado de UMA peça H já pintada (pela IA ou pela textura).
 * Cada ponto 3D de qualquer peça é levado ao ponto equivalente da H:
 * - placa H: face sul, face leste (ponta) e topo vêm direto da H;
 * - placa V: é a H transposta (x ↔ y), então a face leste da V = face sul da H;
 * - faces de corte (batentes) usam a ponta da H, escurecida.
 */
function paintedMaterial(painted: RGBA): Material {
  const at = (sx: number, sy: number): RGB => {
    const [r, g, b] = getPx(painted, Math.max(0, Math.min(SIZE - 1, sx)), Math.max(0, Math.min(SIZE - 1, sy)));
    return [r, g, b];
  };
  const south = (u: number, z: number) => at(...toScreen(u, T - 1, z));
  // a ponta leste em z = 0 cai fora da sprite (borda do tile): usa a linha de cima
  const east = (u: number, z: number) => {
    const [sx, sy] = toScreen(T - 1, u, Math.max(1, z));
    return at(sx + 1, sy);
  };
  const top = (u: number, w: number) => at(...toScreen(u, w, H));
  const jamb = (c: RGB, cut: boolean): RGB => (cut ? [c[0] * JAMB, c[1] * JAMB, c[2] * JAMB] : c);
  return (face, b, x, y, z) => {
    if ((b.ax ?? "h") === "h") {
      if (face === "s") return south(x, z);
      if (face === "e") return jamb(east(y, z), b.x1 < T);
      return top(x, y);
    }
    if (face === "e") return south(y, z);
    // a ponta sul da V (8 px) fica alinhada com a frente da H, onde na H fica o poste: continua a
    // frente da H (x 24..31). Antes usava a face leste da H — uma coluna só repetida, que no canto
    // virava uma faixa vertical sem acabamento (dez/2026). No vão (porta/janela) segue o batente.
    if (face === "s") return b.y1 < T ? jamb(east(x, z), true) : south(x, z);
    return top(y, x);
  };
}

const darkestOf = (palette: RGB[]) => palette.reduce((a, b) => (luminance(b) < luminance(a) ? b : a));

/** Paleta da textura + tons escurecidos para os batentes. */
export function wallPalette(palette: RGB[]): RGB[] {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const seen = new Set<number>();
  return [...palette, ...palette.map(([r, g, b]) => [c(r * JAMB), c(g * JAMB), c(b * JAMB)] as RGB)].filter(([r, g, b]) => {
    const k = (r << 16) | (g << 8) | b;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** Chaves das 16 portas: door_<tipo>_<closed|open>_<h|v>. */
export const DOOR_KEYS = DOOR_KINDS.flatMap((k) => (["closed", "open"] as const).flatMap((st) => (["h", "v"] as const).map((ax) => `door_${k}_${st}_${ax}`)));

/** Paleta final das paredes: textura + sombras + cores das portas. Use a mesma para validar. */
export function fullWallPalette(palette: RGB[]): RGB[] {
  const c = doorColors(palette);
  return wallPalette([...palette, ...c.wood, c.iron, c.ironLight, c.plate, c.dark, c.gold, c.goldDark, ...DOOR_STYLE_COLORS, ...WINDOW_STYLE_COLORS]);
}

/** Peça H pintada a partir de uma textura (caminho sem IA de pintura / mock). */
export function paintHFromTexture(texture: RGBA, palette: RGB[]): RGBA {
  const pal = wallPalette(palette);
  return rasterize(WALL_SHAPES.h, textureMaterial(texture), pal, darkestOf(pal)).img;
}

/** Todas as 24 peças derivadas de uma H pintada: as peças sempre combinam entre si. */
export function composeWallsFromPainted(painted: RGBA, palette: RGB[], decor?: WallDecor, door?: DoorStyle, win?: WindowStyle): Record<string, RGBA> {
  const pal = fullWallPalette(palette);
  const pane = darkestOf(pal);
  const mat = paintedMaterial(painted);
  const colors = doorColors(palette);
  const out: Record<string, RGBA> = {};
  for (const [key, boxes] of Object.entries(WALL_SHAPES)) {
    const shape = win && (key === "window_h" || key === "window_v") ? windowBoxes(key === "window_h" ? "h" : "v", win, pane) : boxes;
    out[key] = rasterize(shape, mat, pal, pane, decor).img;
  }
  for (const key of DOOR_KEYS) {
    const [, kind, state, axis] = key.split("_") as [string, DoorKind, "closed" | "open", "h" | "v"];
    out[key] = rasterize(doorBoxes(axis, kind, state === "open", colors, door), mat, pal, pane, decor).img;
  }
  return out;
}

/**
 * Só a decoração (guirlanda) com fundo transparente, nas formas H, V e canto: no Tibia a guirlanda
 * é um item posto sobre a parede, não a parede. Desenha as caixas com uma cor-marcador e apaga o
 * marcador; a profundidade continua certa (a decoração escondida atrás da parede não aparece).
 */
export function composeDecorOverlay(decor: WallDecor): Record<string, RGBA> {
  const MARK: RGB = [1, 2, 3];
  const out: Record<string, RGBA> = {};
  for (const key of ["h", "v", "corner"]) {
    const img = rasterize(WALL_SHAPES[key], () => MARK, null, MARK, decor).img;
    for (let i = 0; i < img.data.length; i += 4)
      if (img.data[i] === 1 && img.data[i + 1] === 2 && img.data[i + 2] === 3) img.data[i + 3] = 0;
    out[key] = img;
  }
  return out;
}

/**
 * Peça H a partir da FRENTE da parede desenhada pelo Flux (32×32, vista de frente): a face sul é o
 * desenho inteiro (decoração no meio fica no meio da parede), a ponta leste usa a coluna da direita
 * um pouco mais escura e o topo usa as linhas de baixo (material, sem enfeite). Ver lib/wallThemes.ts.
 */
export function paintHFromFace(face: RGBA, palette: RGB[]): RGBA {
  const at = (x: number, y: number): RGB => {
    const [r, g, b] = getPx(face, Math.max(0, Math.min(face.w - 1, Math.floor((x * face.w) / T))), Math.max(0, Math.min(face.h - 1, Math.floor((y * face.h) / H))));
    return [r, g, b];
  };
  const mat: Material = (f, _b, x, y, z) => {
    if (f === "s") return at(x, H - 1 - z);
    // ponta leste: as últimas colunas do desenho (y 24..31 ↔ x 24..31), um pouco mais escuras; uma coluna
    // só repetida virava faixa listrada na ponta e no canto
    if (f === "e") { const c = at(y, H - 1 - z); return [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82]; }
    // topo: material do canto de baixo-esquerda do desenho (a decoração fica no meio, longe dele)
    return at(((x % W) + W) % W, H - W + (y - (T - W)));
  };
  const pal = fullWallPalette(palette);
  return rasterize(WALL_SHAPES.h, mat, pal, darkestOf(pal)).img;
}

export function composeWalls(texture: RGBA, palette: RGB[]): Record<string, RGBA> {
  return composeWallsFromPainted(paintHFromTexture(texture, palette), palette);
}

// ---------------- molde para a IA ----------------

/** Tons do molde: diferenças leves só para o ControlNet achar as arestas; o poste mais escuro. */
const GUIDE = {
  bg: [236, 236, 236] as RGB,
  s: [150, 146, 140] as RGB,
  e: [128, 124, 118] as RGB,
  t: [172, 168, 162] as RGB,
  post: [112, 104, 96] as RGB,
};

/**
 * Molde da peça H (64×64): silhueta exata com tons chapados (imagem inicial + canny),
 * mapa de profundidade (mais perto = mais claro) e a máscara usada para recortar o resultado.
 */
export function renderWallGuide(): { guide: RGBA; depth: RGBA; mask: Uint8Array } {
  const mat: Material = (face, _b, x) => (x >= T - W && face !== "e" ? GUIDE.post : GUIDE[face]);
  const { img, depth } = rasterize(WALL_SHAPES.h, mat, null, GUIDE.post);
  const mask = new Uint8Array(SIZE * SIZE);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < SIZE * SIZE; i++)
    if (img.data[i * 4 + 3]) ((mask[i] = 1), (lo = Math.min(lo, depth[i])), (hi = Math.max(hi, depth[i])));
  const guide = createImage(SIZE, SIZE);
  const dmap = createImage(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const c = mask[i] ? (getPx(img, x, y).slice(0, 3) as RGB) : GUIDE.bg;
      setPx(guide, x, y, c[0], c[1], c[2], 255);
      const d = mask[i] ? Math.round(70 + (185 * (depth[i] - lo)) / Math.max(1, hi - lo)) : 0;
      setPx(dmap, x, y, d, d, d, 255);
    }
  return { guide, depth: dmap, mask };
}

/**
 * Volta a pintura da IA (feita sobre o molde ampliado) para 64×64:
 * paleta tirada só de dentro da silhueta, redução por voto e silhueta forçada pela máscara.
 */
export function processPaintedWall(src: RGBA, base: RGB[]): { image: RGBA; palette: RGB[] } {
  const { mask } = renderWallGuide();
  const side = Math.min(src.w, src.h);
  const region = { x: Math.floor((src.w - side) / 2), y: Math.floor((src.h - side) / 2), w: side, h: side };
  const f = side / SIZE;
  const inside = createImage(side, side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      if (!mask[Math.floor(y / f) * SIZE + Math.floor(x / f)]) continue;
      const [r, g, b] = getPx(src, region.x + x, region.y + y);
      setPx(inside, x, y, r, g, b, 255);
    }
  const palette = adaptivePalette(inside, base, TEXTURE_COLORS);
  const opaque: RGBA = { w: src.w, h: src.h, data: new Uint8ClampedArray(src.data) };
  for (let i = 3; i < opaque.data.length; i += 4) opaque.data[i] = 255;
  const grid = downscaleToPalette(opaque, region, SIZE, SIZE, palette, { fit: "cover", margin: 0 });
  for (let i = 0; i < mask.length; i++) if (!mask[i]) grid.idx[i] = -1;
  return { image: gridToImage(grid, palette), palette };
}

export const WALL_SPRITE_SIZE = SIZE;
