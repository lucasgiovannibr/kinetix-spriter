/**
 * Calibração da perspectiva do outfit (09/12): o Citizen do cliente é o gabarito. Cada abordagem tenta
 * gerar o PRÓPRIO Citizen; o resultado passa pela conversão do app (grade 64) e é medido contra o real:
 *  - iou:   sobreposição do contorno (1 = idêntico)
 *  - incl:  erro da inclinação cabeça→pés (px de deslocamento por px de altura; real ≈ 0,6)
 *  - cab:   distância (px) entre o centro da cabeça gerada e a real, relativo aos pés
 * Nota = iou − incl − cab/20 (maior é melhor). Imagens em testes-ia/calibra/.
 *
 *   npx tsx --env-file=.env.local scripts/calibra-outfit.ts [variante...]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import sharp from "sharp";
import { createImage, setPx, type RGBA } from "../lib/pixel/image";
import { processOutfit } from "../lib/pixel/postprocess";
import { decode, encodePng } from "../lib/server/codec";
import { generateOutfit, OUTFIT_DIRS, outfitPrompt, outfitSheet, outfitTheme, outfitWindow, pickOutfitMold } from "../lib/server/outfit";
import { crop } from "../lib/pixel/image";
import { moldFace, stampFace, stampLimbs } from "../lib/pixel/faceStamp";
import { cleanOutfit } from "../lib/pixel/cleanup";
import { tintForSubject, tintImage } from "../lib/pixel/reference";
import { toEnglish } from "../lib/translate";
import { getProvider } from "../lib/server/providers";
import { getStyle } from "../lib/styles";

const OUT = join(__dirname, "..", "testes-ia", "calibra");
mkdirSync(OUT, { recursive: true });
const URL_ = process.env.COMFY_URL || "http://127.0.0.1:8188";
// o Citizen como o molde o pinta (esquema de cores neutro do moldes_outfit.py)
const CITIZEN =
  "a medieval townsman citizen wearing a wide round dark blue hat with a long red feather, red shirt with a brown leather vest, long dark blue coat and trousers, brown boots";
let SEED = Number(process.env.CAL_SEED) || 4242;
const SEEDS = (process.env.CAL_SEEDS ?? String(SEED)).split(",").map(Number);
// CAL_DIRS=S: só a frente (iterar o design rápido antes das outras vistas)
const DIRS: string[] = process.env.CAL_DIRS ? process.env.CAL_DIRS.split(",") : [...OUTFIT_DIRS];
const FRONT = DIRS.length === 1;
// CAL_SUBJECT: transformar o molde do Citizen em outro personagem (o gabarito de contorno continua o Citizen)
const SUBJECT = process.env.CAL_SUBJECT || CITIZEN;
const TAG = (process.env.CAL_TAG ? process.env.CAL_TAG + "-" : "") + (process.env.CAL_SUBJECT ? SUBJECT.replace(/\W+/g, "-").slice(0, 30) : "citizen");
const DESC = outfitTheme(SUBJECT)?.desc ?? toEnglish(SUBJECT);
const isSkin = (r: number, g: number, b: number) => r > 150 && r > g && g > b && r - b > 40 && r - b < 130 && g > 100;
/** Molde com a cor pedida (como o app faz antes do img2img). */
function tinted(real: Dirs): Dirs {
  const t = outfitTheme(SUBJECT)?.tint ?? tintForSubject(SUBJECT);
  if (!t || !process.env.CAL_SUBJECT) return real;
  const out: Dirs = {};
  for (const d of DIRS) out[d] = tintImage(real[d], { ...t, keepGrey: false }, isSkin);
  return out;
}

type Dirs = Record<string, RGBA>;

// ---------- métrica ----------
function stats(img: RGBA) {
  const rows: { y: number; cx: number }[] = [];
  let x0 = 99, y0 = 99, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) {
    let s = 0, n = 0;
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3] >= 128) ((s += x), n++, (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
    if (n) rows.push({ y, cx: s / n });
  }
  if (rows.length < 6) return null;
  const pts = rows.slice(2, -2).map((r) => ({ h: y1 - r.y, cx: r.cx }));
  const mh = pts.reduce((a, p) => a + p.h, 0) / pts.length, mc = pts.reduce((a, p) => a + p.cx, 0) / pts.length;
  const slope = -pts.reduce((a, p) => a + (p.h - mh) * (p.cx - mc), 0) / pts.reduce((a, p) => a + (p.h - mh) ** 2, 0);
  // cabeça = 25% de cima; centro relativo ao canto de baixo-direita do boneco
  const top = rows.filter((r) => r.y < y0 + (y1 - y0) * 0.25);
  const hx = top.reduce((a, r) => a + r.cx, 0) / top.length - x1, hy = top.reduce((a, r) => a + r.y, 0) / top.length - y1;
  return { slope, hx, hy };
}
function score(gen: Dirs, real: Dirs) {
  let iou = 0, incl = 0, cab = 0;
  for (const d of DIRS) {
    let i = 0, u = 0;
    for (let p = 3; p < real[d].data.length; p += 4) {
      const a = gen[d].data[p] >= 128, b = real[d].data[p] >= 128;
      if (a && b) i++;
      if (a || b) u++;
    }
    iou += i / Math.max(1, u);
    const g = stats(gen[d]), r = stats(real[d]);
    if (g && r) ((incl += Math.abs(g.slope - r.slope)), (cab += Math.hypot(g.hx - r.hx, g.hy - r.hy)));
    else ((incl += 1), (cab += 20));
  }
  const n = DIRS.length;
  const res = { iou: iou / n, incl: incl / n, cab: cab / n };
  return { ...res, nota: res.iou - res.incl - res.cab / 20 };
}

// ---------- ComfyUI direto (SDXL + LoRA do Tibia) ----------
async function upload(png: Buffer) {
  const form = new FormData();
  form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), `calibra-${createHash("sha1").update(png).digest("hex").slice(0, 12)}.png`);
  form.append("overwrite", "true");
  const j = (await (await fetch(`${URL_}/upload/image`, { method: "POST", body: form })).json()) as { name: string };
  return j.name;
}
async function run(wf: object): Promise<Buffer> {
  const { prompt_id } = (await (await fetch(`${URL_}/prompt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: wf }) })).json()) as { prompt_id: string };
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    const h = (await (await fetch(`${URL_}/history/${prompt_id}`)).json()) as any;
    const e = h[prompt_id];
    if (!e) continue;
    if (e.status?.status_str === "error") throw new Error(JSON.stringify(e.status.messages).slice(0, 400));
    const img = Object.values(e.outputs ?? {}).flatMap((o: any) => o.images ?? [])[0] as any;
    if (!img) continue;
    return Buffer.from(await (await fetch(`${URL_}/view?${new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type })}`)).arrayBuffer());
  }
}
// receita do autor do Tibia_v2 (github.com/dennisvink/tibia-comfyui-workflows, tibia-gfx-img2img.json):
// entrada 640 px, 15 passos, cfg 6,5, dpmpp_2m karras, denoise 0,87, "tibia, X, isometric art, cartoon"
type Recipe = { size: number; steps: number; cfg: number; author?: boolean };
async function sdxlLora(ref: Buffer, lora: string, denoise: number, seed: number, r: Recipe = { size: 1024, steps: 30, cfg: 6 }) {
  if (r.size !== 1024) ref = await sharp(ref).resize(r.size, r.size, { kernel: "nearest" }).png().toBuffer();
  return run({
    ckpt: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "sd_xl_base_1.0.safetensors" } },
    lora: { class_type: "LoraLoader", inputs: { model: ["ckpt", 0], clip: ["ckpt", 1], lora_name: lora, strength_model: 1, strength_clip: 1 } },
    pos: { class_type: "CLIPTextEncode", inputs: { clip: ["lora", 1], text: r.author ? `tibia, ${DESC}, isometric art, cartoon` : `tibia, outfit, ${DESC}, isometric art, cartoon, black outline, flat magenta background` } },
    neg: { class_type: "CLIPTextEncode", inputs: { clip: ["lora", 1], text: r.author ? "blurry" : "blurry, photo, realistic, 3d render, text, watermark, multiple characters, frame, floor, scenery" } },
    img: { class_type: "LoadImage", inputs: { image: await upload(ref) } },
    enc: { class_type: "VAEEncode", inputs: { pixels: ["img", 0], vae: ["ckpt", 2] } },
    sampler: { class_type: "KSampler", inputs: { model: ["lora", 0], seed, steps: r.steps, cfg: r.cfg, sampler_name: "dpmpp_2m", scheduler: "karras", positive: ["pos", 0], negative: ["neg", 0], latent_image: ["enc", 0], denoise } },
    dec: { class_type: "VAEDecode", inputs: { samples: ["sampler", 0], vae: ["ckpt", 2] } },
    save: { class_type: "SaveImage", inputs: { images: ["dec", 0], filename_prefix: "calibra" } },
  });
}

// ---------- Qwen-Image-Edit 2511 (edição por instrução: o molde é o gabarito, como no AI Sprite Studio) ----------
const QWEN_PROMPT = (desc: string) =>
  process.env.CAL_QPROMPT?.replace("{desc}", desc) ??
  `Redraw this pixel art character as ${desc}. Keep exactly the same pose, body tilt, camera angle, size and position on the canvas; ` +
    `only change the clothes, hair and colors. Same retro pixel art game sprite style: crisp pixels, dark outline, few flat colors with simple shading. ` +
    `Keep the flat magenta background.`;
async function qwenEdit(ref: Buffer, desc: string, seed: number, steps = Number(process.env.CAL_QSTEPS) || 8) {
  const lightning = steps <= 8;
  return run({
    unet: { class_type: "UNETLoader", inputs: { unet_name: process.env.CAL_QMODEL || "qwen_image_edit_2511_fp8_comfy.safetensors", weight_dtype: "default" } },
    lora: { class_type: "LoraLoaderModelOnly", inputs: { model: ["unet", 0], lora_name: "Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors", strength_model: lightning ? 1 : 0 } },
    shift: { class_type: "ModelSamplingAuraFlow", inputs: { model: ["lora", 0], shift: 3 } },
    norm: { class_type: "CFGNorm", inputs: { model: ["shift", 0], strength: 1 } },
    clip: { class_type: "CLIPLoader", inputs: { clip_name: "qwen_2.5_vl_7b_fp8_scaled.safetensors", type: "qwen_image" } },
    vae: { class_type: "VAELoader", inputs: { vae_name: "qwen_image_vae.safetensors" } },
    img: { class_type: "LoadImage", inputs: { image: await upload(ref) } },
    pos: { class_type: "TextEncodeQwenImageEditPlus", inputs: { clip: ["clip", 0], vae: ["vae", 0], image1: ["img", 0], prompt: QWEN_PROMPT(desc) } },
    neg: { class_type: "TextEncodeQwenImageEditPlus", inputs: { clip: ["clip", 0], vae: ["vae", 0], image1: ["img", 0], prompt: "" } },
    enc: { class_type: "VAEEncode", inputs: { pixels: ["img", 0], vae: ["vae", 0] } },
    ks: { class_type: "KSampler", inputs: { model: ["norm", 0], seed, steps, cfg: lightning ? 1 : 4, sampler_name: "euler", scheduler: "simple", positive: ["pos", 0], negative: ["neg", 0], latent_image: ["enc", 0], denoise: Number(process.env.CAL_QDENOISE) || 1 } },
    dec: { class_type: "VAEDecode", inputs: { samples: ["ks", 0], vae: ["vae", 0] } },
    save: { class_type: "SaveImage", inputs: { images: ["dec", 0], filename_prefix: "calibra-qwen" } },
  });
}
const qwen = (id: string, label: string): Variant => ({
  id, label,
  run: async (real) => {
    const win = outfitWindow(real);
    const out: Dirs = {};
    for (const d of DIRS) {
      const raw = await qwenEdit(await outfitSheet(real, "magenta", win, false, d), DESC, SEED);
      writeFileSync(join(OUT, `raw-${TAG}-${id}-${d}-${SEED}.png`), raw);
      const part = processOutfit(await decode(raw, 1024), win.side, "magenta");
      const art = createImage(64, 64);
      for (let y = 0; y < win.side; y++)
        for (let x = 0; x < win.side; x++) {
          const o = (y * win.side + x) * 4;
          if (part.data[o + 3]) setPx(art, win.sx + x, win.sy + y, part.data[o], part.data[o + 1], part.data[o + 2], 255);
        }
      out[d] = art;
    }
    return out;
  },
});

// ---------- variantes ----------
type Variant = { id: string; label: string; run: (real: Dirs) => Promise<Dirs> };
const flux = (id: string, label: string, env: Record<string, string>): Variant => ({
  id, label,
  run: async () => {
    const keep = { ...process.env };
    Object.assign(process.env, { OUTFIT_BASE: "classic", OUTFIT_MOLD: "Citizen", OUTFIT_STYLE: "pixel", OUTFIT_FRONT: "off" }, env);
    try {
      const style = getStyle("fantasia");
      const r = await generateOutfit({ provider: getProvider(), style, subject: SUBJECT, palette: [], paletteHex: style.palette, seed: SEED, scale: 1 });
      return r.dirs;
    } finally {
      process.env = keep;
    }
  },
});
const sdxl = (id: string, label: string, lora: string, denoise: number, recipe?: Recipe): Variant => ({
  id, label,
  run: async (real) => {
    const win = outfitWindow(real);
    const out: Dirs = {};
    for (const d of DIRS) {
      const raw = await sdxlLora(await outfitSheet(tinted(real), "magenta", win, false, d), lora, denoise, SEED, recipe);
      // o LoRA ignora o magenta: fundo vira qualquer cor; recoloca o magenta fora do contorno do molde dilatado
      const part = processOutfit(await keyOutside(floodKey(await decode(raw, 1024)), real[d], win), win.side, "magenta");
      const art = createImage(64, 64);
      for (let y = 0; y < win.side; y++)
        for (let x = 0; x < win.side; x++) {
          const o = (y * win.side + x) * 4;
          if (part.data[o + 3]) setPx(art, win.sx + x, win.sy + y, part.data[o], part.data[o + 1], part.data[o + 2], 255);
        }
      out[d] = art;
    }
    return out;
  },
});
/**
 * Híbrido: o SDXL + LoRA do Tibia desenha cada direção na perspectiva certa; depois o Flux refina as 4 numa
 * folha 2×2 com denoise baixo (limpa o desenho e iguala o traje entre as vistas sem "deitar" o boneco).
 */
const hybrid = (id: string, label: string, loraDenoise: number, fluxDenoise: number): Variant => ({
  id, label,
  run: async (real) => {
    const first = await sdxl("tmp", "", "Tibia_v2_SDXL.safetensors", loraDenoise).run(real);
    const win = outfitWindow(real);
    const style = getStyle("fantasia");
    const raw = await getProvider().generate({
      prompt: outfitPrompt(style, SUBJECT, "magenta", false, false, false) +
        " Keep the exact pose, tilt and silhouette of each figure; only clean up the drawing and make the four views wear exactly the same costume.",
      reference: await outfitSheet(first, "magenta", win, false, FRONT ? DIRS[0] : undefined),
      denoise: fluxDenoise,
      hint: { type: "item", pieceKey: "outfit", subject: SUBJECT, palette: [], seed: SEED },
    });
    const big = await decode(raw, 1024);
    const CELLS: Record<string, [number, number]> = { S: [0, 0], L: [1, 0], O: [0, 1], N: [1, 1] };
    const out: Dirs = {};
    for (const d of DIRS) {
      const [cx, cy] = CELLS[d];
      const part = processOutfit(FRONT ? big : crop(big, cx * 512, cy * 512, 512, 512), win.side, "magenta");
      const art = createImage(64, 64);
      for (let y = 0; y < win.side; y++)
        for (let x = 0; x < win.side; x++) {
          const o = (y * win.side + x) * 4;
          if (part.data[o + 3]) setPx(art, win.sx + x, win.sy + y, part.data[o], part.data[o + 1], part.data[o + 2], 255);
        }
      out[d] = art;
    }
    return out;
  },
});

/**
 * Fundo liso que o LoRA pinta (cinza no Tibia_v2, preto no tibia64; ignora o magenta pedido): preenche a
 * partir das bordas tudo que tem a cor do fundo (±tol) e troca por magenta. O autor usa rembg no lugar.
 */
function floodKey(img: RGBA, tol = Number(process.env.CAL_TOL) || 42): RGBA {
  const { w, h } = img, d = img.data, out: RGBA = { w, h, data: new Uint8ClampedArray(d) };
  // cor do fundo: mediana da borda
  const border: number[][] = [];
  for (let x = 0; x < w; x += 4) border.push([x, 0], [x, h - 1]);
  for (let y = 0; y < h; y += 4) border.push([0, y], [w - 1, y]);
  const ch = (c: number) => border.map(([x, y]) => d[(y * w + x) * 4 + c]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [ch(0), ch(1), ch(2)];
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const like = (i: number) => Math.abs(d[i * 4] - bg[0]) + Math.abs(d[i * 4 + 1] - bg[1]) + Math.abs(d[i * 4 + 2] - bg[2]) < tol * 1.5;
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || !like(i)) continue;
    seen[i] = 1;
    out.data[i * 4] = 255; out.data[i * 4 + 1] = 0; out.data[i * 4 + 2] = 255; out.data[i * 4 + 3] = 255;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  return out;
}

/** Fundo fora do boneco (contorno do molde + 2 px) vira magenta puro: o LoRA não respeita fundo pedido. */
async function keyOutside(img: RGBA, mold: RGBA, win: { sx: number; sy: number; side: number }) {
  const sc = img.w / win.side, out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const near = (mx: number, my: number) => {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const x = mx + i, y = my + j;
      if (x >= 0 && y >= 0 && x < 64 && y < 64 && mold.data[(y * 64 + x) * 4 + 3] >= 128) return true;
    }
    return false;
  };
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (!near(win.sx + Math.floor(x / sc), win.sy + Math.floor(y / sc))) setPx(out, x, y, 255, 0, 255, 255);
  return out;
}

const VARIANTS: Variant[] = [
  qwen("q-edit", "Qwen-Image-Edit 2511 · molde como gabarito"),
  hybrid("h-70-35", "Híbrido · LoRA 0,70 → Flux 0,35", 0.7, 0.35),
  hybrid("h-70-50", "Híbrido · LoRA 0,70 → Flux 0,50", 0.7, 0.5),
  sdxl("s-v2-60", "SDXL + Tibia_v2 · 0,60", "Tibia_v2_SDXL.safetensors", 0.6),
  sdxl("s-64-80", "SDXL + tibia64 · 0,80", "tibia64V1SDXL_v1.safetensors", 0.8),
  sdxl("s-64a-80", "SDXL + tibia64 · 640 px, 15 passos · 0,80", "tibia64V1SDXL_v1.safetensors", 0.8, { size: 640, steps: 15, cfg: 6.5, author: true }),
  sdxl("s-autor-87", "SDXL + Tibia_v2 · receita do autor · 0,87", "Tibia_v2_SDXL.safetensors", 0.87, { size: 640, steps: 15, cfg: 6.5, author: true }),
  sdxl("s-autor-80", "SDXL + Tibia_v2 · receita do autor · 0,80", "Tibia_v2_SDXL.safetensors", 0.8, { size: 640, steps: 15, cfg: 6.5, author: true }),
  sdxl("s-autor-95", "SDXL + Tibia_v2 · receita do autor · 0,95", "Tibia_v2_SDXL.safetensors", 0.95, { size: 640, steps: 15, cfg: 6.5, author: true }),
  sdxl("s-autor-70", "SDXL + Tibia_v2 · receita do autor · 0,70", "Tibia_v2_SDXL.safetensors", 0.7, { size: 640, steps: 15, cfg: 6.5, author: true }),
  flux("f-incl-50", "Flux · molde inclinado · 0,50", { OUTFIT_UPRIGHT: "off", OUTFIT_DENOISE: "0.5" }),
  flux("f-incl-65", "Flux · molde inclinado · 0,65", { OUTFIT_UPRIGHT: "off", OUTFIT_DENOISE: "0.65" }),
  flux("f-incl-80", "Flux · molde inclinado · 0,80", { OUTFIT_UPRIGHT: "off", OUTFIT_DENOISE: "0.8" }),
  flux("f-empe-65", "Flux · em pé + encaixe · 0,65", { OUTFIT_UPRIGHT: "on", OUTFIT_DENOISE: "0.65" }),
  flux("f-empe-80", "Flux · em pé + encaixe · 0,80", { OUTFIT_UPRIGHT: "on", OUTFIT_DENOISE: "0.8" }),
  flux("f-frente-65", "Flux · em pé + frente primeiro · 0,65", { OUTFIT_UPRIGHT: "on", OUTFIT_DENOISE: "0.65", OUTFIT_FRONT: "on" }),
  sdxl("s-v2-50", "SDXL + Tibia_v2 · 0,50", "Tibia_v2_SDXL.safetensors", 0.5),
  sdxl("s-v2-70", "SDXL + Tibia_v2 · 0,70", "Tibia_v2_SDXL.safetensors", 0.7),
  sdxl("s-64-50", "SDXL + tibia64 · 0,50", "tibia64V1SDXL_v1.safetensors", 0.5),
  sdxl("s-64-70", "SDXL + tibia64 · 0,70", "tibia64V1SDXL_v1.safetensors", 0.7),
];

const CELL = FRONT ? 384 : 192;
const strip = async (dirs: Dirs) =>
  sharp({ create: { width: Math.max(768, DIRS.length * CELL), height: CELL, channels: 4, background: "#2a2a2a" } })
    .composite(await Promise.all(DIRS.map(async (d, i) => ({ input: await sharp(await encodePng(dirs[d])).resize(CELL, CELL, { kernel: "nearest" }).png().toBuffer(), left: i * CELL, top: 0 }))))
    .png().toBuffer();

(async () => {
  process.env.OUTFIT_BASE = "classic";
  process.env.OUTFIT_MOLD = "Citizen";
  const real = (await pickOutfitMold("citizen", 0))!.dirs;
  const pick = process.argv.slice(2);
  const list = pick.length ? VARIANTS.filter((v) => pick.includes(v.id)) : VARIANTS;
  const rows: { label: string; png: Buffer; s: ReturnType<typeof score> }[] = [{ label: "GABARITO · Citizen do cliente", png: await strip(real), s: score(real, real) }];
  const W = Math.max(768, SEEDS.length * DIRS.length * CELL);
  const post = (dirs: Dirs) => {
    if (process.env.CAL_CLEAN === "on") cleanOutfit(DIRS.map((d) => dirs[d]));
    // rosto: CAL_FACE=force cola o rosto do molde mesmo quando a IA não pintou pele
    if (process.env.CAL_FACE !== "off")
      for (const d of DIRS) {
        const ok = stampFace(dirs[d], real[d], 1);
        if (!ok && process.env.CAL_FACE === "force") {
          const mf = moldFace(real[d]);
          if (mf?.eyes.length)
            for (const [x, y] of [...mf.face, ...mf.eyes]) {
              const o = (y * 64 + x) * 4;
              if (dirs[d].data[o + 3]) for (let c = 0; c < 4; c++) dirs[d].data[o + c] = real[d].data[o + c];
            }
        }
        stampLimbs(dirs[d], real[d], 1);
      }
  };
  for (const v of list) {
    const t = Date.now();
    const cells: Buffer[] = [];
    const notas: ReturnType<typeof score>[] = [];
    for (const sd of SEEDS) {
      SEED = sd;
      try {
        const dirs = await v.run(real);
        if (!v.id.startsWith("f-")) post(dirs);
        notas.push(score(dirs, real));
        cells.push(await strip(dirs));
      } catch (e) {
        console.log(`${v.id} semente ${sd} FALHOU: ${(e as Error).message}`);
      }
    }
    if (!cells.length) continue;
    const avg = (k: keyof ReturnType<typeof score>) => notas.reduce((a, n) => a + n[k], 0) / notas.length;
    const s = { iou: avg("iou"), incl: avg("incl"), cab: avg("cab"), nota: avg("nota") };
    const cw = DIRS.length * CELL;
    const png = await sharp({ create: { width: W, height: CELL, channels: 4, background: "#2a2a2a" } })
      .composite(await Promise.all(cells.map(async (c, i) => ({ input: await sharp(c).extract({ left: 0, top: 0, width: cw, height: CELL }).png().toBuffer(), left: i * cw, top: 0 }))))
      .png().toBuffer();
    writeFileSync(join(OUT, `${TAG}-${v.id}.png`), png);
    rows.push({ label: v.label, png, s });
    console.log(`${v.id.padEnd(12)} nota ${s.nota.toFixed(2)}  iou ${s.iou.toFixed(2)}  incl ${s.incl.toFixed(2)}  cab ${s.cab.toFixed(1)}  (${((Date.now() - t) / 1000) | 0}s)`);
  }
  const H = CELL + 30;
  const parts: sharp.OverlayOptions[] = [];
  rows.forEach((r, i) => {
    const txt = `${r.label} — nota ${r.s.nota.toFixed(2)} · contorno ${r.s.iou.toFixed(2)} · inclinação ${r.s.incl.toFixed(2)} · cabeça ${r.s.cab.toFixed(1)} px`;
    parts.push({ input: Buffer.from(`<svg width="${W}" height="26"><text x="6" y="18" fill="#eee" font-size="14" font-family="sans-serif">${txt.replace(/&/g, "&amp;")}</text></svg>`), left: 0, top: i * H });
    parts.push({ input: r.png, left: 0, top: i * H + 28 });
  });
  await sharp({ create: { width: W, height: rows.length * H, channels: 4, background: "#1e1e1e" } }).composite(parts).png().toFile(join(OUT, `calibra-${TAG}-${pick.join("+") || "todas"}.png`));
})().catch((e) => { console.error(e); process.exit(1); });
