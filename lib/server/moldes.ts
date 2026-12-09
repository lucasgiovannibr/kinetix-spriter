import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createImage, scaleNearest, setPx, type RGBA } from "../pixel/image";
import { greyMetalMain, NEAR_MAGENTA, tintForSubject, tintImage } from "../pixel/reference";
import sharp from "sharp";
import { decode, encodePng } from "./codec";

/**
 * Moldes: sprites oficiais 32×32 por categoria (python tools/client_ref/moldes.py).
 * Uso só local, a pedido do usuário: a IA repinta o molde com o tema pedido e o item novo
 * herda pose, tamanho, contorno e nível de detalhe do cliente. Desligue com ITEM_MOLDES=off.
 */
const DIR = join(process.cwd(), "referencias-cliente", "moldes");

// a ordem importa: "crossbow" antes de "bow", "legs" antes de "armor"…
const CATEGORIES: [RegExp, string][] = [
  [/\b(crossbows?|arbalests?|bestas?)\b/i, "crossbow"],
  [/\b(?:long|short|hunting|war|composite)?bows?\b|\barcos?\b/i, "bow"],
  [/\b(arrows?|bolts?|flechas?|virotes?)\b/i, "arrow"],
  [/\b(quiver|aljava)\b/i, "quiver"],
  [/\b(boots?|botas?|sabatons?|shoes?|sapatos?|footwraps?|galoshes|soles)\b/i, "boots"],
  [/\b(legs|pants|trousers|cal[cç]as?|leggings|greaves)\b/i, "legs"],
  [/\b(helmet|helm|elmo|capacete|hat|chap[eé]u|hood|capuz|mask|m[aá]scara|visor|crown|coroa)\b/i, "helmet"],
  [/\b(shield|escudo|buckler)\b/i, "shield"],
  [/\b(spellbook|book|livro|tome|tomo|grim[oó]rio)\b/i, "book"],
  [/\b(armor|armour|armadura|chestplate|plate|robe|t[uú]nica|mail|cota|cloak|manto|garb|vest)\b/i, "armor"],
  // "punho" fica de fora: em português também é o cabo da espada ("espada com punho dourado")
  [/\b(katar|claws?|garras?|fists?|knuckles?|soqueiras?)\b/i, "fist"],
  [/\b(rod|sceptre|scepter|cetro)\b/i, "rod"],
  [/\b(wand|varinha|channeler)\b/i, "wand"],
  [/\b(axe|hatchet|chopper|machado)\b/i, "axe"],
  [/\b(club|mace|hammer|flail|morning ?star|cudgel|crusher|clava|ma[cç]a|martelo)\b/i, "club"],
  [/\b(?:long|short|broad|great|bastard)?(sword|blade|claymore|sabre|saber|katana|slayer|espada)\b/i, "sword"],
];

export function moldCategory(subject: string): string | null {
  for (const [re, cat] of CATEGORIES) if (re.test(subject)) return cat;
  return null;
}

/**
 * Molde pronto para o img2img: tingido com a cor pedida, fundo magenta, ampliado para 1024.
 * res 32: ampliado em blocos (a IA pinta na grade 32×32 do molde);
 * res 64: ampliado suave, sem blocos, para a IA pintar numa grade mais fina (64×64)
 * e ter espaço para brilho, reflexo e degradê; a redução (reduceDetailed) traz para 32.
 */
export type MoldBg = "magenta" | "green";

/** Fundo verde quando a cor pedida puxa para o magenta (vermelho, rosa, roxo): senão a remoção do fundo apagava junto. */
/**
 * Itens: fundo SEMPRE magenta sólido (pedido do usuário, dez/2026). O verde para itens vermelhos
 * existia porque a remoção antiga apagava o que puxasse para a matiz da chave; a remoção medida
 * (fit.ts → measureBackground) só tira a cor exata do fundo, então vermelho/rosa ficam.
 * ITEM_BG=auto volta à escolha antiga (bgForSubject).
 */
export function itemBg(subject: string): MoldBg {
  return process.env.ITEM_BG === "auto" ? bgForSubject(subject) : "magenta";
}

const GREENISH = /(verde|green|natal|christmas|esmeralda|emerald|veneno|poison|azevinho|holly)/i;

export function bgForSubject(subject: string): MoldBg {
  // verde no item (Natal, veneno, esmeralda): o fundo verde apagaria o azevinho junto
  if (GREENISH.test(subject)) return "magenta";
  const tint = tintForSubject(subject);
  return (tint && (tint.hue <= 30 || tint.hue >= 260)) || NEAR_MAGENTA.test(subject) ? "green" : "magenta";
}

/**
 * Silhueta do molde, para o modo livre escolher um guia com o formato pedido ("triangular" não
 * pode sortear o escudo redondo: com denoise 0,95 o guia ainda manda no contorno).
 * fill: área / retângulo (círculo ≈ 0,79, quadrado ≈ 1, triângulo ≈ 0,5);
 * taper: largura a 80% da altura / largura a 20% (afunila para baixo < 1).
 */
export function silhouetteOf(img: RGBA) {
  const { w, h, data } = img;
  const rows: [number, number][] = [];
  let area = 0, x0 = w, x1 = -1;
  for (let y = 0; y < h; y++) {
    let a = w, b = -1;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= 128) ((a = Math.min(a, x)), (b = Math.max(b, x)), area++);
    if (b >= 0) (rows.push([a, b]), (x0 = Math.min(x0, a)), (x1 = Math.max(x1, b)));
  }
  if (!rows.length) return { fill: 0, taper: 1, aspect: 1 };
  const bw = x1 - x0 + 1, bh = rows.length;
  const width = (t: number) => { const r = rows[Math.min(bh - 1, Math.floor(t * bh))]; return r[1] - r[0] + 1; };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { fill: r2(area / (bw * bh)), taper: r2(width(0.8) / Math.max(1, width(0.2))), aspect: r2(bw / bh) };
}

type Silhouette = ReturnType<typeof silhouetteOf>;
type ShapeTest = (s: Silhouette, file: string) => boolean;
// formato pedido no texto → teste na silhueta (ou no nome) do molde, por categoria.
// Limites medidos nos moldes (silhouetteOf): ver testes-ia/ROTEIRO.md.
const SHAPES: Record<string, [RegExp, ShapeTest][]> = {
  shield: [
    [/\b(triangular|triangle|heater|kite|pontud[oa])\b/i, (s) => s.taper < 0.63],
    [/\b(redond[oa]s?|circular|round|c[ií]rculo|circle)\b/i, (s) => s.fill > 0.7 && s.fill < 0.86 && s.taper > 0.75 && Math.abs(s.aspect - 1) < 0.2],
    [/\b(quadrad[oa]s?|retangular|square|rectangular|tower)\b/i, (s) => s.fill > 0.86],
    [/\b(oval)\b/i, (s) => s.fill > 0.68 && s.fill < 0.86 && Math.abs(s.aspect - 1) >= 0.15],
  ],
  helmet: [
    // chifres e asas são partes, não silhueta: vão pelo nome do molde (Horned, Viking, Winged)
    [/\b(chifres?|horns?|horned|viking)\b/i, (_, f) => /horned|viking/i.test(f)],
    [/\b(asas?|alad[oa]|wings?|winged)\b/i, (_, f) => /winged/i.test(f)],
    // topo fino (elmo cônico, anão, coroa): largura em cima bem menor que embaixo
    [/\b(pontud[oa]|c[oô]nic[oa]|triangular|pointed|conical|spiked)\b/i, (s) => s.taper > 1.5],
    [/\b(alt[oa]|tall|comprid[oa])\b/i, (s) => s.aspect < 0.75],
    [/\b(redond[oa]|round|domed?|abaulad[oa])\b/i, (s) => s.taper >= 0.85 && s.taper <= 1.3 && s.aspect >= 0.75],
    [/\b(larg[oa]|wide)\b/i, (s) => s.aspect > 1.15],
  ],
  armor: [
    // ombros largos, cintura fina (placa, demoníaca, dourada)
    [/\b(triangular|ombros? larg[oa]s?|ombreiras? grandes?|broad[- ]shouldered|v[- ]shaped)\b/i, (s) => s.taper < 0.63],
    [/\b(larg[oa]|wide|bulky|robust[oa])\b/i, (s) => s.aspect > 1.08],
    [/\b(long[oa]|comprid[oa]|longa|robe|t[uú]nica)\b/i, (s) => s.taper > 1.1],
  ],
  book: [
    [/\b(quadrad[oa]|retangular|fechad[oa]|square|closed)\b/i, (s) => s.fill > 0.75],
  ],
};

/** Teste de formato pedido no texto para a categoria, ou null se o texto não pede formato. */
export function shapeTest(subject: string): ShapeTest | null {
  const cat = moldCategory(subject);
  for (const [re, test] of (cat && SHAPES[cat]) || []) if (re.test(subject)) return test;
  return null;
}

export async function pickMold(subject: string, seed: number, res: 32 | 64 | 128 = 32, opts?: { shape?: ShapeTest | null; greyMetal?: boolean }): Promise<{ name: string; png: Buffer; bg: MoldBg } | null> {
  if (process.env.ITEM_MOLDES === "off") return null;
  const cat = moldCategory(subject);
  if (!cat || !existsSync(join(DIR, cat))) return null;
  let files = readdirSync(join(DIR, cat)).filter((f) => f.endsWith(".png")).sort();
  // só moldes com a silhueta pedida (modo livre); nenhum serve → sem molde (txt2img puro)
  if (opts?.shape) {
    const ok: string[] = [];
    for (const f of files) if (opts.shape(silhouetteOf(await decode(readFileSync(join(DIR, cat, f)), 32)), f)) ok.push(f);
    files = ok;
  }
  if (!files.length) return null;
  // sementes vizinhas (as 4 opções) caem em pontos espalhados da lista, não em moldes vizinhos
  const stride = Math.max(1, Math.floor(files.length / 4));
  const file = files[(Math.abs(seed) * stride + Math.floor(Math.abs(seed) / 4)) % files.length];
  let img: RGBA = await decode(readFileSync(join(DIR, cat, file)), 32);
  const tint = tintForSubject(subject);
  if (tint) img = tintImage(img, tint);
  // modo livre, item de metal cinza: o guia sai quase sem cor. Com denoise 0,95 o Flux herdava a
  // madeira marrom do molde ("escudo de aço" saía de madeira); o dourado/detalhe vem do texto.
  if (opts?.greyMetal && greyMetalMain(subject)) {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      for (let c = 0; c < 3; c++) d[i + c] = Math.round(l + (d[i + c] - l) * 0.15);
    }
  }
  // Vermelho, rosa e roxo puxam para o magenta: a IA pintava a pluma vermelha em rosa e a remoção
  // do fundo magenta apagava junto (capacete "de aço com pluma vermelha" perdeu o topo). Nesses
  // casos o fundo vira verde puro.
  const bgName = itemBg(subject);
  const [br, bgc, bb] = bgName === "green" ? [0, 255, 0] : [255, 0, 255];
  const bg = createImage(32, 32);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      // sprites do cliente ficam apoiadas embaixo-direita do tile
      const sx = x - (32 - img.w), sy = y - (32 - img.h);
      const o = (sy * img.w + sx) * 4;
      if (sx >= 0 && sy >= 0 && img.data[o + 3]) setPx(bg, x, y, img.data[o], img.data[o + 1], img.data[o + 2], 255);
      else setPx(bg, x, y, br, bgc, bb, 255);
    }
  const name = `${cat}/${file.replace(/\.png$/, "")}`;
  if (res !== 32) return { name, bg: bgName, png: await sharp(await encodePng(bg)).resize(1024, 1024, { kernel: "cubic" }).png().toBuffer() };
  return { name, bg: bgName, png: await encodePng(scaleNearest(bg, 32)) };
}

/**
 * Guia "em branco" para item sem molde (baú, poção, comida…): tela da cor-chave sólida com uma mancha
 * cinza desfocada no centro. Sem guia (txt2img puro) o Flux ignorava o "#FF00FF" e pintava fundo
 * vinho com sombra no chão, e a remoção do fundo comia pedaços do item (teste baú de natal, dez/2026).
 * A tela lisa sozinha deixava o item minúsculo; a mancha cinza dá o tamanho (~80% do quadro).
 * quad: 2 → 4 manchas, uma por quadrante (prancha 2×2).
 */
export async function blankGuide(bg: MoldBg, quad = 1): Promise<{ name: string; png: Buffer; bg: MoldBg }> {
  const key = bg === "green" ? "#00ff00" : "#ff00ff";
  const cell = 1024 / quad;
  let blobs = "";
  for (let y = 0; y < quad; y++)
    for (let x = 0; x < quad; x++)
      blobs += `<ellipse cx="${x * cell + cell / 2}" cy="${y * cell + cell * 0.52}" rx="${cell * 0.39}" ry="${cell * 0.35}" fill="#808080"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${key}"/>${blobs}</svg>`;
  const png = await sharp(Buffer.from(svg)).blur(40 / quad).png().toBuffer();
  return { name: "blank", png, bg };
}
