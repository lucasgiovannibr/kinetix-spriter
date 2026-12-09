import { randomUUID } from "node:crypto";
import { generateBorders } from "../pixel/borders";
import { crop, hashString, scaleNearest, type RGB, type RGBA } from "../pixel/image";
import { processObject, processOnGrid, processTexture, TEXTURE_OPTS, uniqueColors, validateSprite, seamlessTiles } from "../pixel/postprocess";
import { checkStyle } from "../pixel/styleCheck";
import { checkShape } from "../pixel/shapeCheck";
import { SPECS, itemPlacement, itemSpec, type SpriteSpec } from "../spec";
import { composeDecorOverlay, composeWallsFromPainted, fullWallPalette, paintHFromFace, pickDoorStyle, pickWindowStyle, paintHFromTexture, processPaintedWall, renderWallGuide } from "../pixel/walls";
import { buildPrompt, freePrompt, moldPrompt, wallPaintPrompt, wantsEffect, WEAPON } from "../prompt";
import { toEnglish } from "../translate";
import { seamlessGround } from "./seamless";
import { groundConcepts, groundFacePrompt, hasGroundConcepts, hasWallConcepts, wallConcepts, wallFacePrompt } from "../wallThemes";
import { decorateGround, groundBase, LIGHT_FPS, LIGHT_FRAMES, lightsDecorFor, overlayDecorFor, stripTheme, wallDecorFor } from "../pixel/wallDecor";


/** Guirlanda sobreposta (H, V, canto) e, no Natal, o pisca-pisca apagado + aceso (4 quadros a 6 fps). */
async function overlaySprites(setId: string, subject: string, wallPal: RGB[]): Promise<Sprite[]> {
  const out: Sprite[] = [];
  const req = { subject };
    // tema: a guirlanda sozinha (H, V, canto) com fundo transparente, para pôr sobre qualquer parede
    const overlayDecor = overlayDecorFor(toEnglish(req.subject));
    if (overlayDecor) {
      const ov = composeDecorOverlay(overlayDecor);
      const names: Record<string, string> = { h: "Enfeite H (sobreposto)", v: "Enfeite V (sobreposto)", corner: "Enfeite canto (sobreposto)" };
      for (const k of ["h", "v", "corner"]) {
        out.push({
          id: randomUUID(),
          setId,
          key: `overlay/${k}`,
          label: names[k],
          category: "wall",
          width: ov[k].w,
          height: ov[k].h,
          png: toDataUrl(await encodePng(ov[k])),
          validation: validateSprite(ov[k], wallPal, { fullCoverage: false, kind: "wall" }),
        });
      }
      // pisca-pisca (só Natal): apagado + tira de 4 quadros acesos a 6 fps, mesmo canvas da guirlanda
      if (lightsDecorFor(toEnglish(req.subject), 0)) {
        const off = composeDecorOverlay(lightsDecorFor(toEnglish(req.subject), 0)!);
        const on = Array.from({ length: LIGHT_FRAMES }, (_, f) => composeDecorOverlay(lightsDecorFor(toEnglish(req.subject), f + 1)!));
        const axis: Record<string, string> = { h: "H", v: "V", corner: "canto" };
        for (const k of ["h", "v", "corner"]) {
          const strip = hStrip(on.map((o) => o[k]));
          out.push(
            {
              id: randomUUID(), setId, key: `overlay/${k}_lights_off`, label: `Pisca-pisca ${axis[k]} (apagado)`,
              category: "wall", width: off[k].w, height: off[k].h, png: toDataUrl(await encodePng(off[k])),
              validation: validateSprite(off[k], wallPal, { fullCoverage: false, kind: "wall" }),
            },
            {
              id: randomUUID(), setId, key: `overlay/${k}_lights_on`, label: `Pisca-pisca ${axis[k]} (aceso)`,
              category: "wall", width: strip.w, height: strip.h, frames: LIGHT_FRAMES, fps: LIGHT_FPS,
              png: toDataUrl(await encodePng(strip)),
              validation: validateSprite(on[0][k], wallPal, { fullCoverage: false, kind: "wall" }),
            },
          );
        }
      }
    }
  return out;
}

/** Conjunto de piso a partir de uma textura 64×64: 4 tiles 32×32 + 12 bordas. */
async function groundSet(ctx: Ctx, providerName: string, texture: RGBA, palette: RGB[], seed: number, edgeBand?: [number, number]): Promise<SpriteSet> {
  const set = newSet(ctx, providerName);
  const template = ctx.template;
  const cut = [crop(texture, 0, 0, 32, 32), crop(texture, 32, 0, 32, 32), crop(texture, 0, 32, 32, 32), crop(texture, 32, 32, 32, 32)];
  const tiles = seamlessTiles(cut, seed, edgeBand);
  for (let i = 0; i < 4; i++)
    set.sprites.push({
      id: randomUUID(), setId: set.id, key: `ground/${i}`, label: template.pieces[i].label, category: "ground", width: 32, height: 32,
      png: toDataUrl(await encodePng(tiles[i])), specId: SPECS.ground.id,
      validation: validateSprite(tiles[i], palette, { fullCoverage: true, kind: "ground", spec: SPECS.ground }),
    });
  const borders = generateBorders(tiles[0], palette, seed);
  for (const key of BORDER_KEYS)
    set.sprites.push({
      id: randomUUID(), setId: set.id, key: `border/${key}`, label: BORDER_LABELS[key], category: "border", width: 32, height: 32,
      png: toDataUrl(await encodePng(borders[key])),
      validation: validateSprite(borders[key], palette, { fullCoverage: false, kind: "border" }),
    });
  return set;
}

/** Junta quadros do mesmo tamanho lado a lado (tira de animação). */
function hStrip(frames: RGBA[]): RGBA {
  const w = frames[0].w, h = frames[0].h, out: RGBA = { w: w * frames.length, h, data: new Uint8ClampedArray(w * frames.length * h * 4) };
  frames.forEach((f, i) => {
    for (let y = 0; y < h; y++) out.data.set(f.data.subarray(y * w * 4, (y + 1) * w * 4), (y * out.w + i * w) * 4);
  });
  return out;
}

/** Material da parede para a IA: em inglês, sem o tema quando ele vira decoração desenhada. */
function wallSubject(subject: string) {
  const en = toEnglish(subject);
  return wallDecorFor(en) ? stripTheme(en) : en;
}
import { blankGuide, itemBg, moldCategory, pickMold, shapeTest, type MoldBg } from "./moldes";
import { groundUnder, BLADE, bladeTipBelow, cleanFreeSprite, fitBlackBg, flipVertical, headAtBottomRight, nativeConvert } from "./fit";
import { freeSheetOptions } from "./freeSheet";
import { tiltWeapon } from "./providers/comfy";
import { generateOutfit, WALK_FRAMES } from "./outfit";
import { getStyle, hexToRgb, resolveStyle } from "../styles";
import { BORDER_KEYS, TEMPLATES, itemFill, type SetTemplate, type TemplatePiece } from "../templates";
import type { GenerateRequest, GenerateResponse, Sprite, SpriteSet } from "../types";
import { decode, encodePng, fromDataUrl, toDataUrl } from "./codec";
import { getProvider } from "./providers";
import type { ImageProvider } from "./providers/types";

const BORDER_LABELS: Record<string, string> = {
  edge_n: "Borda N", edge_e: "Borda L", edge_s: "Borda S", edge_w: "Borda O",
  outer_ne: "Canto ext. NE", outer_nw: "Canto ext. NO", outer_se: "Canto ext. SE", outer_sw: "Canto ext. SO",
  inner_ne: "Canto int. NE", inner_nw: "Canto int. NO", inner_se: "Canto int. SE", inner_sw: "Canto int. SO",
};

/** Executa tarefas com limite de concorrência (para não estourar o rate limit da API). */
async function pool<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

interface Ctx {
  req: GenerateRequest;
  template: SetTemplate;
  provider: ImageProvider;
  palette: RGB[];
  paletteHex: string[];
  styleId: string;
  reference?: Buffer;
}

async function renderPiece(ctx: Ctx, piece: TemplatePiece, seed: number, base?: Buffer) {
  const style = getStyle(ctx.styleId);
  const prompt = buildPrompt({
    template: ctx.template,
    piece,
    style,
    subject: ctx.req.subject,
    hasReference: !!ctx.reference,
    referenceMode: ctx.req.referenceMode,
    isVariationOfBase: !!base,
  });
  const raw = await ctx.provider.generate({
    prompt,
    reference: base ?? ctx.reference,
    hint: { type: ctx.template.type, pieceKey: piece.key, subject: ctx.req.subject, palette: ctx.paletteHex, seed },
  });
  await saveDebugRaw(`${ctx.template.type}-${piece.key.replace(/\//g, "_")}-${seed}.png`, raw);
  return raw;
}

// palavras de formato que os moldes oficiais não têm: tudo no modo livre
const SHAPE_WORDS = /\b(triangular|redond[oa]|circular|quadrad[oa]|oval|curv[oa]|torto|torta|duplo|dupla|serrilhad[oa]|espiral|estrela|cora[cç][aã]o|crescente|lua|asas?|chifres?|fogo|chamas?|flamejante|caveiras?|cr[aâ]nio|espinhos?|ossos?|round|square|curved|double|twin|serrated|spiral|star|heart|crescent|winged|horned|kite|heater|fire|flaming|skull|spiked|bones?)\b/i;
function isFreeOption(subject: string, i: number, n: number) {
  if (process.env.ITEM_FREE === "off") return false;
  // Padrão (dez/2026): todas as opções no Flux livre. O usuário comparou e preferiu o Flux à repintura
  // de molde. ITEM_FREE=half volta ao antigo: com palavra de formato ou efeito, tudo livre; sem ela,
  // as primeiras opções com molde e as últimas livres (4 = 2+2).
  if (process.env.ITEM_FREE !== "half") return true;
  // efeito (raio, veneno, sombra…): o molde ignora; "espada de raio" saiu de moldes sem raio
  if (SHAPE_WORDS.test(subject) || shapeTest(subject) || wantsEffect(subject)) return true;
  return n > 1 && i >= Math.ceil(n / 2);
}

/** Item pelo LoRA Tibia: fundo preto fora, arma em pé vira diagonal (como no cliente), encaixe no tile. */
async function loraItem(provider: ImageProvider, subject: string, seed: number): Promise<RGBA> {
  const raw = await provider.tibiaSprite!({ subject, seed });
  await saveDebugRaw(`item-lora-${seed}.png`, raw);
  const place = itemPlacement(subject);
  let fitted = await fitBlackBg(await decode(raw, 1024), 34, place);
  // o LoRA já desenha arma na diagonal; gira só se veio em pé (tiltWeapon guarda só a maior peça e
  // perderia a caveira de um cajado, separada do cabo pelo contorno)
  if (WEAPON.test(toEnglish(subject)) && upright(fitted)) fitted = await fitBlackBg(await decode(await tiltWeapon(await encodePng(fitted), subject), 1024), 0, place); // 0: o fundo já saiu, não come o contorno
  return fitted;
}

/** Silhueta bem mais alta que larga (arma em pé). */
function upright(img: RGBA) {
  let x0 = img.w, x1 = -1, y0 = img.h, y1 = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3]) ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
  return x1 >= 0 && (y1 - y0 + 1) > 1.8 * (x1 - x0 + 1);
}

/** Depuração: salva a imagem crua da IA antes do pós-processamento. */
async function saveDebugRaw(name: string, raw: Buffer) {
  if (!process.env.DEBUG_RAW_DIR) return;
  const { writeFileSync, mkdirSync } = await import("node:fs");
  mkdirSync(process.env.DEBUG_RAW_DIR, { recursive: true });
  writeFileSync(`${process.env.DEBUG_RAW_DIR}/${name}`, raw);
}

/** Grava a spec na sprite e soma a checagem de forma (lib/pixel/shapeCheck.ts) à validação. */
function withShape(sprite: Sprite, image: RGBA, spec: SpriteSpec, scale = 1): Sprite {
  const shape = checkShape(image, spec, scale);
  return { ...sprite, specId: spec.id, validation: { ...sprite.validation, ...(shape ? { shape } : {}) } };
}

async function objectSprite(ctx: Ctx, setId: string, piece: TemplatePiece, raw: Buffer, spec?: SpriteSpec): Promise<Sprite> {
  const src = await decode(raw);
  const { image, validation } = processObject(src, ctx.palette, {
    width: ctx.template.width,
    height: ctx.template.height,
    outline: ctx.template.outline,
    fill: piece.fill,
    deepShadows: ctx.template.type === "item",
  });
  const sprite: Sprite = {
    id: randomUUID(),
    setId,
    key: piece.key,
    label: piece.label,
    category: ctx.template.category,
    width: image.w,
    height: image.h,
    png: toDataUrl(await encodePng(image)),
    validation,
  };
  return spec ? withShape(sprite, image, spec) : sprite;
}

function newSet(ctx: Ctx, provider: string): SpriteSet {
  return {
    id: randomUUID(),
    type: ctx.template.type,
    styleId: ctx.styleId,
    subject: ctx.req.subject,
    provider,
    createdAt: Date.now(),
    sprites: [],
  };
}

export async function generate(req: GenerateRequest): Promise<GenerateResponse> {
  const template = TEMPLATES[req.type];
  if (!template) throw new Error(`Tipo desconhecido: ${req.type}`);
  if (!req.subject?.trim()) throw new Error("Descreva o que você quer gerar.");

  // Automático: o tema sai da descrição ("Santa Claus" → Natal); o set guarda o tema resolvido
  const style = resolveStyle(req.styleId, req.subject);
  const provider = getProvider();
  const ctx: Ctx = {
    req,
    template,
    provider,
    palette: style.palette.map(hexToRgb),
    paletteHex: style.palette,
    styleId: style.id,
    reference: req.reference ? fromDataUrl(req.reference) : undefined,
  };
  const baseSeed = hashString(`${req.subject}|${style.id}|${req.type}`) + Math.floor(Math.random() * 1000);
  const warnings: string[] = [];

  // Outfit: as 4 direções saem juntas de uma folha 2×2 (lib/server/outfit.ts).
  if (req.type === "outfit") {
    const set = newSet(ctx, provider.name);
    const res = await generateOutfit({ provider, style, subject: req.subject, palette: ctx.palette, paletteHex: ctx.paletteHex, seed: baseSeed });
    await saveDebugRaw(`outfit-${res.mold}-${baseSeed}.png`, res.raw);
    for (const piece of template.pieces) {
      const k = piece.key.split("/")[1];
      const walk = k.startsWith("walk_");
      const image = walk ? res.walk?.[k.slice(5)] : res.dirs[k];
      if (!image) continue; // molde sem quadros de andar
      set.sprites.push({
        ...(walk ? { frames: WALK_FRAMES } : {}),
        id: randomUUID(), setId: set.id, key: piece.key, label: piece.label, category: template.category,
        width: image.w, height: image.h, png: toDataUrl(await encodePng(image)),
        // a arte é 64×64 entregue ampliada; a tira de andar não é checada (8 quadros lado a lado)
        specId: SPECS.outfit.id,
        validation: walk
          ? { ok: true, issues: [] }
          : { ok: true, issues: [], style: checkStyle(image, "outfit", image.w / 64), shape: checkShape(image, SPECS.outfit, image.w / 64) },
      });
    }
    return { sets: [set], warnings };
  }

  // Item: N opções independentes, o usuário escolhe.
  if (req.type === "item") {
    const n = Math.max(1, Math.min(4, req.options ?? 4));
    const set = newSet(ctx, provider.name);
    const spec = itemSpec(req.subject);
    // Prancha 2×2 (opcional, ITEM_FREE_SHEET=on): todas as opções livres numa geração só
    // (lib/server/freeSheet.ts). 4× mais rápido, mas cada item tem 512 px e sai mais simples (teste
    // 9-rico: armaduras pobres); por isso o padrão continua uma geração 1024 por opção.
    const allFree = !ctx.reference && Array.from({ length: n }).every((_, i) => isFreeOption(req.subject, i, n));
    if (allFree && (req.fast || process.env.ITEM_FREE_SHEET === "on") && process.env.ITEM_FREE_MODEL !== "lora") {
      const headWeapon = WEAPON.test(toEnglish(req.subject)) && !/\b(bows?|crossbows?|arcos?|bestas?)\b/i.test(req.subject);
      const opts = await freeSheetOptions(provider, style, req.subject, baseSeed, n, ctx.paletteHex, wantsEffect(req.subject), headWeapon, saveDebugRaw, req.look);
      const toSprite = async (image: RGBA, key: string, label: string) =>
        withShape({
          id: randomUUID(), setId: set.id, key, label, category: template.category, width: image.w, height: image.h,
          png: toDataUrl(await encodePng(image)),
          validation: validateSprite(image, uniqueColors(image), { fullCoverage: false, kind: "item" }),
        }, image, spec, image.w / 32);
      for (let i = 0; i < opts.length; i++) {
        const label = `Opção ${i + 1} (livre · Flux)`;
        set.sprites.push(await toSprite(opts[i].big, `item/${i + 1}/64`, `${label} 64×64`), await toSprite(opts[i].small, `item/${i + 1}`, `${label} 32×32`));
      }
      if (opts.length < n) warnings.push(`A prancha rendeu só ${opts.length} de ${n} opções.`);
      return { sets: [set], warnings };
    }
    const sprites = await pool(Array.from({ length: n }), 4, async (_, i) => {
      const piece = { ...template.pieces[0], key: `item/${i + 1}`, label: `Opção ${i + 1}`, fill: itemFill(req.subject) };
      const seed = baseSeed + i * 101;
      // Com molde oficial da categoria (e sem referência do usuário): a IA repinta o molde.
      // grade 64: a IA tem espaço para brilho e reflexo; a redução traz para 32 (ITEM_MOLD_RES=32 volta ao antigo)
      const res = ({ "32": 32, "128": 128 } as const)[process.env.ITEM_MOLD_RES ?? ""] ?? 64;
      // Modo livre (sem molde): o formato vem só do texto. Metade das opções por padrão, para
      // pedidos de formato que nenhum molde oficial cobre; todas, se o texto pede um formato.
      const free = !ctx.reference && isFreeOption(req.subject, i, n);
      if (free) {
        // Com molde da categoria: ele entra só como guia de composição (denoise quase 1). No txt2img
        // puro o Flux desenhava armas com proporção "realista" (cabo longo, cabeça pequena) que somem
        // em 32 px; o molde passa a pose diagonal e a proporção do cliente, e a forma vem do texto.
        // ITEM_FREE_DENOISE=1 volta ao txt2img puro.
        const fd = Number(process.env.ITEM_FREE_DENOISE) || 0.95;
        // formato pedido (escudo triangular, elmo com chifres, armadura larga…): só guias com essa
        // silhueta; nenhum serve → txt2img puro
        const shape = shapeTest(req.subject);
        const headWeapon = WEAPON.test(toEnglish(req.subject)) && !/\b(bows?|crossbows?|arcos?|bestas?)\b/i.test(req.subject);
        let fitted: RGBA | null = null, bg: MoldBg = itemBg(req.subject), byLora = false;
        // LoRA Tibia (SDXL): desligado por padrão desde dez/2026. Acertava a forma mas desenhava liso
        // (espada "com chamas" virava lâmina laranja, raio sem raio, arma invertida); o usuário
        // comparou com o Flux e preferiu o Flux em todas as opções. ITEM_FREE_MODEL=lora religa
        // (todas as opções livres no LoRA). Roupa (armadura, calça, bota) nunca vai ao LoRA.
        const wearable = ["armor", "legs", "boots"].includes(moldCategory(req.subject) ?? "");
        const effect = wantsEffect(req.subject);
        const useLora = process.env.ITEM_FREE_MODEL === "lora";
        if (provider.tibiaSprite && !wearable && useLora) {
          try {
            fitted = await loraItem(provider, req.subject, seed);
            bg = "magenta"; // fundo já transparente
            byLora = true;
          } catch (e) {
            warnings.push(`LoRA Tibia falhou (${(e as Error).message.slice(0, 80)}); usando o Flux.`);
          }
        }
        const label = `${piece.label} (livre · ${byLora ? "LoRA" : "Flux"})`;
        const toSprite = async (image: RGBA, key: string, lab: string) => {
          const validation = validateSprite(image, uniqueColors(image), { fullCoverage: false, kind: "item" });
          return withShape({
            id: randomUUID(), setId: set.id, key, label: lab,
            category: template.category, width: image.w, height: image.h, png: toDataUrl(await encodePng(image)), validation,
          }, image, spec, image.w / 32);
        };
        if (fitted) {
          // LoRA: já sai recortado do fundo preto, só na grade 32
          const conv = processOnGrid(fitted, ctx.palette, 32, bg);
          return [await toSprite(cleanFreeSprite(conv.image, bg), piece.key, label)];
        }
        // Flux: conversão nativa, sem recorte nem reescala (lib/server/fit.ts → nativeConvert),
        // entregue em 64×64 (fiel à imagem da IA) e em 32×32 (tamanho do tile).
        // arma invertida (machado/martelo com cabeça embaixo-direita; espada com a ponta abaixo do cabo)
        // ou em pé: refaz até 2 vezes com outra semente e outro guia; se a última ainda vier invertida,
        // espelha na vertical (a ponta volta para cima)
        const blade = BLADE.test(toEnglish(req.subject));
        const inverted = (b: RGBA) => headAtBottomRight(b) || (blade && bladeTipBelow(b));
        let big: RGBA | null = null, small: RGBA | null = null;
        for (let attempt = 0; attempt < 3 && !big; attempt++) {
          const guide = fd < 1 ? (await pickMold(req.subject, baseSeed + 50 + i + attempt * 7, res, { shape, greyMetal: true })) ?? (await blankGuide(itemBg(req.subject))) : null;
          bg = guide?.bg ?? itemBg(req.subject);
          const raw = await provider.generate({
            prompt: freePrompt(style, req.subject, bg, moldCategory(req.subject), req.look),
            ...(guide ? { reference: guide.png, denoise: fd } : {}),
            hint: { type: "item", pieceKey: piece.key, subject: req.subject, palette: ctx.paletteHex, seed: seed + attempt * 7 },
          });
          await saveDebugRaw(`item-free-${seed}-${attempt}.png`, raw);
          const src = await decode(raw, 1024);
          const b = nativeConvert(src, bg, 64, effect);
          // em pé também refaz: no cliente toda arma é diagonal (a opção 3 do teste saiu vertical)
          if (attempt < 2 && headWeapon && (inverted(b) || upright(b))) continue;
          // item que não é arma com chão desenhado embaixo (poça na poção, base de neve no baú): refaz
          if (attempt < 2 && !headWeapon && groundUnder(b)) continue;
          big = b;
          small = nativeConvert(src, bg, 32, effect);
          if (headWeapon && inverted(b)) ((big = flipVertical(big)), (small = flipVertical(small!)));
        }
        return [await toSprite(big!, `${piece.key}/64`, `${label} 64×64`), await toSprite(small!, piece.key, `${label} 32×32`)];
      }
      const mold = ctx.reference ? null : await pickMold(req.subject, baseSeed + i, res);
      if (mold) {
        const raw = await provider.generate({
          prompt: moldPrompt(style, req.subject, res, mold.bg, mold.name.split("/")[0]),
          reference: mold.png,
          denoise: Number(process.env.ITEM_MOLD_DENOISE) || 0.84,
          hint: { type: "item", pieceKey: piece.key, subject: req.subject, palette: ctx.paletteHex, seed },
        });
        await saveDebugRaw(`item-mold-${mold.name.replace(/\//g, "_")}-${seed}.png`, raw);
        const { image, validation } = processOnGrid(await decode(raw, 1024), ctx.palette, 32, mold.bg);
        return [withShape({
          id: randomUUID(), setId: set.id, key: piece.key, label: `${piece.label} (molde: ${mold.name.split("/")[1].replace(/_/g, " ")})`,
          category: template.category, width: image.w, height: image.h, png: toDataUrl(await encodePng(image)), validation,
        }, image, spec)];
      }
      const raw = await renderPiece(ctx, piece, seed);
      return [await objectSprite(ctx, set.id, piece, raw, spec)];
    });
    set.sprites = sprites.flat();
    return { sets: [set], warnings };
  }

  // Piso: uma textura 64×64 vira 4 variações 32×32 (padrão 2×2) + 12 bordas derivadas.
  // Piso com tema (Natal, Halloween, Páscoa): o Flux imagina o chão, 3 versões com ideias diferentes.
  if (req.type === "ground" && hasGroundConcepts(toEnglish(req.subject)) && process.env.GROUND_THEME_MODE !== "decor") {
    const style = getStyle(ctx.styleId);
    const concepts = groundConcepts(toEnglish(req.subject), baseSeed, Number(process.env.GROUND_THEME_N) || 3);
    const sets: SpriteSet[] = [];
    for (let i = 0; i < concepts.length; i++) {
      try {
        const input = {
          prompt: groundFacePrompt(style, concepts[i]),
          hint: { type: "ground" as const, pieceKey: "ground/0", subject: concepts[i], palette: ctx.paletteHex, seed: baseSeed + i * 101 },
        };
        // o Flux deixa a imagem repetível (emendas repintadas); sem zoom (quebraria o período) e com
        // nivelamento de luz que também repete; a borda comum entre tiles fica estreita (1..4 px)
        const raw = await seamlessGround(provider, input);
        await saveDebugRaw(`ground-theme-${baseSeed}-${i}.png`, raw);
        const { image: texture, palette } = processTexture(await decode(raw, 512), ctx.palette, 64, { smooth: false, flatten: true, wrap: true });
        sets.push(await groundSet(ctx, provider.name, texture, palette, baseSeed + i, [1, 3]));
      } catch (e) {
        warnings.push(`Versão ${i + 1}: ${(e as Error).message}`);
      }
    }
    if (sets.length) return { sets, warnings };
  }

  if (req.type === "ground") {
    const set = newSet(ctx, provider.name);
    // tema (Natal, Halloween, Páscoa): a IA pinta só o chão; os enfeites pequenos vêm depois (wallDecor)
    const en = toEnglish(req.subject), base = groundBase(en);
    const gctx = base ? { ...ctx, req: { ...ctx.req, subject: base } } : ctx;
    const raw = await renderPiece(gctx, template.pieces[0], baseSeed);
    const { image: texture, palette } = processTexture(await decode(raw, 512), ctx.palette, 64, TEXTURE_OPTS.ground);
    const plain = [crop(texture, 0, 0, 32, 32), crop(texture, 32, 0, 32, 32), crop(texture, 0, 32, 32, 32), crop(texture, 32, 32, 32, 32)];
    const tiles = plain.map((t, i) => decorateGround(t, en, baseSeed + i * 31));
    for (let i = 0; i < 4; i++) {
      set.sprites.push({
        id: randomUUID(),
        setId: set.id,
        key: `ground/${i}`,
        label: template.pieces[i].label,
        category: "ground",
        width: 32,
        height: 32,
        png: toDataUrl(await encodePng(tiles[i])),
        specId: SPECS.ground.id,
        validation: validateSprite(tiles[i], palette, { fullCoverage: true, kind: "ground", spec: SPECS.ground }),
      });
    }
    const borders = generateBorders(plain[0], palette, baseSeed);
    for (const key of BORDER_KEYS) {
      set.sprites.push({
        id: randomUUID(),
        setId: set.id,
        key: `border/${key}`,
        label: BORDER_LABELS[key],
        category: "border",
        width: 32,
        height: 32,
        png: toDataUrl(await encodePng(borders[key])),
        validation: validateSprite(borders[key], palette, { fullCoverage: false, kind: "border" }),
      });
    }
    return { sets: [set], warnings };
  }

  // Paredes: a IA pinta UMA peça H sobre o molde (ou, sem ControlNet, uma textura é aplicada na H);
  // as 24 peças são derivadas dessa H com geometria fixa, então sempre se encaixam.
  // Parede com tema (Natal, Halloween, Páscoa): o Flux imagina a frente da parede, 3 versões com
  // ideias diferentes (madeira colorida, guirlanda, rosto do Papai Noel…), e cada uma vira as 24 peças.
  if (req.type === "wall" && hasWallConcepts(toEnglish(req.subject)) && process.env.WALL_THEME_MODE !== "decor") {
    const style = getStyle(ctx.styleId);
    const concepts = wallConcepts(toEnglish(req.subject), baseSeed, Number(process.env.WALL_THEME_N) || 3);
    const sets: SpriteSet[] = [];
    for (let i = 0; i < concepts.length; i++) {
      const set = newSet(ctx, provider.name);
      try {
        const raw = await provider.generate({
          prompt: wallFacePrompt(style, concepts[i]),
          hint: { type: "wall", pieceKey: "face", subject: concepts[i], palette: ctx.paletteHex, seed: baseSeed + i * 101 },
        });
        await saveDebugRaw(`wall-face-${baseSeed}-${i}.png`, raw);
        // zoom 1.18: o Flux costuma pôr uma moldura (neve, borda clara) na beira da imagem; corta essa margem
        const face = processTexture(await decode(raw, 1024), ctx.palette, 32, { zoom: 1.18 });
        // cada versão com uma porta diferente (estilo + enfeite do tema)
        const pieces = composeWallsFromPainted(paintHFromFace(face.image, face.palette), face.palette, undefined, pickDoorStyle(baseSeed + i, toEnglish(req.subject)), pickWindowStyle(baseSeed + i, toEnglish(req.subject)));
        const wallPal = fullWallPalette(face.palette);
        for (const p of template.pieces) {
          const img = pieces[p.key.split("/")[1]];
          set.sprites.push({
            id: randomUUID(), setId: set.id, key: p.key, label: p.label, category: "wall", width: img.w, height: img.h,
            png: toDataUrl(await encodePng(img)),
            validation: validateSprite(img, wallPal, { fullCoverage: false, kind: "wall" }),
          });
        }
        // a guirlanda sobreposta e o pisca-pisca vão junto da 1ª versão
        if (i === 0) set.sprites.unshift(...(await overlaySprites(set.id, req.subject, wallPal)));
        sets.push(set);
      } catch (e) {
        warnings.push(`Versão ${i + 1}: ${(e as Error).message}`);
      }
    }
    if (sets.length) return { sets, warnings };
  }

  if (req.type === "wall") {
    const set = newSet(ctx, provider.name);
    let painted: RGBA;
    let palette: RGB[];
    if (provider.paintGuide && process.env.WALL_MODE !== "texture") {
      const { guide, depth } = renderWallGuide();
      const raw = await provider.paintGuide({
        prompt: wallPaintPrompt(getStyle(ctx.styleId), req.subject),
        guide: await encodePng(scaleNearest(guide, 16)),
        depth: await encodePng(scaleNearest(depth, 16)),
        seed: baseSeed,
        // o SDXL monta o próprio prompt curto a partir disto: vai em inglês e, com tema decorado,
        // só o material (com "elementos de natal" ele enchia a parede de bonequinhos)
        subject: wallSubject(req.subject),
      });
      await saveDebugRaw(`wall-paint-${baseSeed}.png`, raw);
      ({ image: painted, palette } = processPaintedWall(await decode(raw, 1024), ctx.palette));
    } else {
      const raw = await renderPiece(ctx, template.pieces[0], baseSeed);
      const tex = processTexture(await decode(raw, 512), ctx.palette, 64, TEXTURE_OPTS.wall);
      palette = tex.palette;
      painted = paintHFromTexture(tex.image, palette);
    }
    // tema (Natal, Halloween, Páscoa): decoração desenhada por cima, igual nas 24 peças
    const pieces = composeWallsFromPainted(painted, palette, wallDecorFor(toEnglish(req.subject)), pickDoorStyle(baseSeed, toEnglish(req.subject)), pickWindowStyle(baseSeed, toEnglish(req.subject)));
    const wallPal = fullWallPalette(palette);
    set.sprites.push(...(await overlaySprites(set.id, req.subject, wallPal)));
    for (const p of template.pieces) {
      const img = pieces[p.key.split("/")[1]];
      set.sprites.push({
        id: randomUUID(),
        setId: set.id,
        key: p.key,
        label: p.label,
        category: "wall",
        width: img.w,
        height: img.h,
        png: toDataUrl(await encodePng(img)),
        validation: validateSprite(img, wallPal, { fullCoverage: false, kind: "wall" }),
      });
    }
    return { sets: [set], warnings };
  }

  // Empilháveis: a primeira peça é a base,
  // as demais são geradas a partir dela para manter material e cores.
  const set = newSet(ctx, provider.name);
  const [first, ...rest] = template.pieces;
  const baseRaw = await renderPiece(ctx, first, baseSeed);
  const sprites: Sprite[] = [await objectSprite(ctx, set.id, first, baseRaw)];
  const others = await pool(rest, 3, async (piece, i) => {
    try {
      const raw = await renderPiece(ctx, piece, baseSeed, baseRaw);
      return await objectSprite(ctx, set.id, piece, raw);
    } catch (e) {
      warnings.push(`${piece.label}: ${(e as Error).message}`);
      return null;
    }
  });
  for (const s of others) if (s) sprites.push(s);
  set.sprites = sprites;
  return { sets: [set], warnings };
}
