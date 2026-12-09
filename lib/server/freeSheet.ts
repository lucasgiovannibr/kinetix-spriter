/**
 * Modo livre em prancha 2×2 (dez/2026): uma geração Flux 1024 traz 4 variações do mesmo item, 512 px
 * cada (8 px de origem por pixel do sprite em 64). Como no MagicPixel, as opções saem juntas, no mesmo
 * estilo, e no tempo de uma só. Guia = 4 moldes da categoria reduzidos, um por quadrante (dá a pose
 * diagonal e a margem). Ligado só com ITEM_FREE_SHEET=on (mais rápido, menos detalhe).
 *
 * Cada quadrante passa pela mesma conversão nativa (64 e 32). Quadrante ruim — item encostando na borda
 * (invadiu o vizinho ou foi cortado) ou arma invertida/em pé — vai para o fim da fila; se sobrarem menos
 * opções boas que o pedido, uma segunda prancha (outra semente) completa.
 */
import sharp from "sharp";
import type { RGBA } from "../pixel/image";
import { freePrompt, freeSheetPrompt, type FreeLook } from "../prompt";
import type { StylePreset as Style } from "../styles";
import { isBright } from "../pixel/gridConvert";
import { decode } from "./codec";
import { groundUnder, BLADE, bladeTipBelow, headAtBottomRight, nativeConvert } from "./fit";
import { toEnglish } from "../translate";
import { blankGuide, itemBg, moldCategory, pickMold, shapeTest, type MoldBg } from "./moldes";
import type { ImageProvider } from "./providers/types";

export interface SheetOption { big: RGBA; small: RGBA; ok: boolean }

const Q = 512, TILE = 420;

async function tiledGuide(subject: string, seed: number): Promise<{ png: Buffer; bg: MoldBg } | null> {
  const shape = shapeTest(subject);
  const molds = [];
  for (let i = 0; i < 4; i++) {
    const m = await pickMold(subject, seed + i, 64, { shape, greyMetal: true });
    if (m) molds.push(m);
  }
  // sem molde: tela da cor-chave com 4 manchas cinza (o Flux respeita o fundo sólido)
  if (!molds.length) return blankGuide(itemBg(subject), 2);
  const bg = molds[0].bg;
  const parts: sharp.OverlayOptions[] = [];
  for (let q = 0; q < 4; q++) {
    // o guia precisa estar no mesmo fundo; molde de outro fundo é trocado pelo primeiro
    const m = molds[q % molds.length].bg === bg ? molds[q % molds.length] : molds[0];
    const tile = await sharp(m.png).resize(TILE, TILE, { kernel: "nearest" }).png().toBuffer();
    parts.push({ input: tile, left: (q % 2) * Q + (Q - TILE) / 2, top: Math.floor(q / 2) * Q + (Q - TILE) / 2 });
  }
  const background = bg === "green" ? { r: 0, g: 255, b: 0 } : { r: 255, g: 0, b: 255 };
  const png = await sharp({ create: { width: 1024, height: 1024, channels: 3, background } }).composite(parts).png().toBuffer();
  return { png, bg };
}

/** Pixels opacos no anel externo de 1 célula: item cortado na borda do quadrante. */
function touchesEdge(img: RGBA): boolean {
  let n = 0;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if ((x === 0 || y === 0 || x === img.w - 1 || y === img.h - 1) && img.data[(y * img.w + x) * 4 + 3]) n++;
  return n > img.w / 8;
}

function upright(img: RGBA) {
  let x0 = img.w, x1 = -1, y0 = img.h, y1 = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3]) ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
  return x1 >= 0 && (y1 - y0 + 1) > 1.8 * (x1 - x0 + 1);
}

/**
 * Chão/pedras sob a arma (o Flux às vezes põe mesmo com "no ground" no prompt): nas linhas de baixo
 * (20% da altura) alguma linha ocupa mais de 55% da largura. Cabo de arma é estreito embaixo.
 */
function hasGround(img: RGBA): boolean {
  let x0 = img.w, x1 = -1, y0 = img.h, y1 = -1;
  const rows: number[] = new Array(img.h).fill(0);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3]) {
        rows[y]++;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  if (x1 < 0) return false;
  const bw = x1 - x0 + 1, from = y1 - Math.floor((y1 - y0 + 1) * 0.2);
  for (let y = from; y <= y1; y++) if (rows[y] > 0.55 * bw) return true;
  return false;
}

/**
 * Sem objeto: só efeito solto (raio sem espada, 76% de pixels claros no teste; espadas boas ≤ 43%)
 * ou fragmento pequeno demais (< 300 pixels de 64×64).
 */
function noObject(img: RGBA): boolean {
  let n = 0, bright = 0;
  for (let p = 0; p < img.w * img.h; p++)
    if (img.data[p * 4 + 3]) {
      n++;
      if (isBright([img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]])) bright++;
    }
  return n < 300 * (img.w / 64) ** 2 || bright > 0.6 * n;
}

/** Uma prancha → 4 opções (boas primeiro). */
async function oneSheet(
  provider: ImageProvider, style: Style, subject: string, seed: number, paletteHex: string[],
  effect: boolean, headWeapon: boolean, debug: (name: string, raw: Buffer) => Promise<void>, look?: FreeLook,
): Promise<SheetOption[]> {
  const guide = await tiledGuide(subject, seed + 50);
  const bg = guide?.bg ?? itemBg(subject);
  const raw = await provider.generate({
    // a prancha só sabe reescrever os prompts "rich" e "icon" (pixel/render viram "rich")
    prompt: freeSheetPrompt(freePrompt(style, subject, bg, moldCategory(subject), look === "icon" ? "icon" : "rich")),
    ...(guide ? { reference: guide.png, denoise: Number(process.env.ITEM_FREE_DENOISE) || 0.95 } : {}),
    hint: { type: "item", pieceKey: "item/1", subject, palette: paletteHex, seed },
  });
  await debug(`item-sheet-${seed}.png`, raw);
  const out: SheetOption[] = [];
  for (let q = 0; q < 4; q++) {
    const quad = await sharp(raw)
      .resize(1024, 1024, { fit: "fill" })
      .extract({ left: (q % 2) * Q, top: Math.floor(q / 2) * Q, width: Q, height: Q })
      .png().toBuffer();
    const src = await decode(quad, Q);
    const big = nativeConvert(src, bg, 64, effect);
    const empty = !big.data.some((v, i) => i % 4 === 3 && v > 0);
    if (empty) continue;
    const bad = touchesEdge(big) || noObject(big) || (!headWeapon && groundUnder(big)) || (headWeapon && (headAtBottomRight(big) || (BLADE.test(toEnglish(subject)) && bladeTipBelow(big)) || upright(big) || hasGround(big)));
    out.push({ big, small: nativeConvert(src, bg, 32, effect), ok: !bad });
  }
  return out;
}

export async function freeSheetOptions(
  provider: ImageProvider, style: Style, subject: string, seed: number, n: number, paletteHex: string[],
  effect: boolean, headWeapon: boolean, debug: (name: string, raw: Buffer) => Promise<void>, look?: FreeLook,
): Promise<SheetOption[]> {
  let all = await oneSheet(provider, style, subject, seed, paletteHex, effect, headWeapon, debug, look);
  if (all.filter((o) => o.ok).length < n)
    all = all.concat(await oneSheet(provider, style, subject, seed + 7919, paletteHex, effect, headWeapon, debug, look));
  // boas primeiro, na ordem em que saíram; as ruins só completam se faltar
  return [...all.filter((o) => o.ok), ...all.filter((o) => !o.ok)].slice(0, n);
}
