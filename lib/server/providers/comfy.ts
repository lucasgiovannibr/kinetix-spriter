import { createHash } from "node:crypto";
import sharp from "sharp";
import { createImage, crop, setPx, type RGBA } from "../../pixel/image";
import { removeBackground } from "../../pixel/postprocess";
import { itemView, WEAPON } from "../../prompt";
import { toEnglish } from "../../translate";
import { decode, encodePng } from "../codec";
import type { ImageProvider } from "./types";

/**
 * ComfyUI rodando no próprio PC (grátis, sem créditos): http://127.0.0.1:8188
 * Serve SDXL ou Flux; a família é detectada pelo nome do checkpoint ("flux" no nome).
 *
 * Modelos (nomes trocáveis por .env.local):
 * - COMFY_CKPT        sd_xl_base_1.0.safetensors | flux1-dev-fp8.safetensors   (models/checkpoints)
 * - COMFY_LORA        pixel-art-xl.safetensors no SDXL; vazio no Flux            (models/loras)
 * - COMFY_CONTROLNET  Union SDXL promax | flux-controlnet-union-pro-2           (models/controlnet)
 *
 * generate   → texto para imagem (ou imagem para imagem quando há referência);
 * paintGuide → repinta o molde com ControlNet canny + depth, como o caminho da fal.
 */

type Node = { class_type: string; inputs: Record<string, unknown> };
type Workflow = Record<string, Node>;

const NEGATIVE =
  "blurry, anti-aliasing, smooth gradient, photo, photorealistic, 3d render, text, watermark, signature, frame, border";

/**
 * O SDXL lê bem só o começo do prompt (~77 tokens): os prompts longos do app (feitos para o Flux)
 * deixavam o assunto no fim e ele desenhava folhas de ícones, arbustos, tijolos.
 * Aqui cada tipo ganha um prompt curto com o assunto na frente e um negativo próprio.
 */
function shortPrompt(type: string, subject: string, pieceKey: string, upright = false): { pos: string; neg: string } {
  if (type === "ground")
    return {
      pos: `${subject}, seamless tileable ground texture, top-down view, flat, uniform, game tile`,
      neg: "objects, plants, bushes, trees, bricks, stones, wall, tiles grid, border, frame, vignette, perspective, horizon",
    };
  if (type === "wall" && pieceKey !== "paint")
    return {
      pos: `${subject}, seamless wall texture, front view, flat, uniform, large elements`,
      neg: "door, window, objects, plants, border, perspective",
    };
  if (type === "wall")
    return {
      pos: `${subject}, one straight wall segment, every face covered with large hand drawn elements, each shaded, game asset`,
      neg: "outline, scenery, objects, plants, people, characters, figures, faces, icons, symbols, decorations, ornaments, smooth plain surface, shadow, gradient",
    };
  const stack = /^stack\//.test(pieceKey) ? ", a small pile" : "";
  // No cliente toda arma fica na diagonal. O SDXL ignora "diagonal", mas desenha bem em pé:
  // pedimos em pé e o código gira 45° depois (uprightWeapon / generate).
  const diag = upright ? ", standing upright, vertical, tip pointing straight up, handle at the bottom" : "";
  const view = type === "item" ? itemView(subject) : null;
  return {
    pos: `${subject}${stack}${diag}${view ? `, ${view}` : ""}, one single game item icon, centered, filling the frame, isolated on plain white background, dark outline, deep dark shadows, bright highlights from top left`,
    neg: "sprite sheet, multiple objects, many items, grid, collection, icons set, inventory, scenery, character, person, knight, body, mannequin, hand, frame, card, ornamental border, vines",
  };
}

const isWeapon = (type: string, subject: string) => type === "item" && WEAPON.test(subject);
// Arcos e bestas têm regra própria (medida nos arcos/bestas do cliente):
// arco: corda reta na diagonal "/" e a madeira curva para cima-esquerda;
// besta: braços do arco em cima-esquerda, coronha para baixo-direita (a extremidade larga vai para cima).
const CROSSBOW = /\b(crossbows?|arbalests?|bestas?)\b/i;
const BOW = /\b(?:long|short|hunting|war|composite)?bows?\b|\barcos?\b/i;

/**
 * Para onde a ponta aponta, em graus de tela (0 = direita, −90 = cima):
 * rods e cetros em pé; katares/garras/punhos com a lâmina para baixo-esquerda; o resto cima-esquerda.
 */
function weaponAngle(subject: string): number {
  if (/\b(rod|sceptre|scepter|cetro)\b/i.test(subject)) return -90;
  if (/\b(katar|claws?|garras?|fists?|punhos?|knuckles?)\b/i.test(subject)) return 135;
  return -135;
}

// Armas de "cabeça" pesada (machado, martelo, cajado…): a ponta larga vai para cima.
// Lâminas e hastes (espada, adaga, lança…): a ponta estreita vai para cima.
const HEAVY_HEAD = /\b(axe|hatchet|hammer|mace|club|flail|morning ?star|staff|wand|rod|scythe|halberd|machado|martelo|clava|ma[cç]a|cajado|varinha|foice)\b/i;

const opaqueAt = (img: RGBA, x: number, y: number) => img.data[(y * img.w + x) * 4 + 3] > 0;

/** Se o que sobrou é um "cartão" retangular (a IA às vezes desenha o item sobre uma ficha), tira o cartão também. */
function peelCard(img: RGBA): RGBA {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (opaqueAt(img, x, y)) ((n++), (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
  if (x1 < 0 || n < 0.8 * (x1 - x0 + 1) * (y1 - y0 + 1)) return img;
  const inner = crop(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  const peeled = removeBackground(inner);
  const out = createImage(img.w, img.h);
  for (let y = 0; y < inner.h; y++)
    for (let x = 0; x < inner.w; x++) {
      const i = (y * inner.w + x) * 4;
      if (peeled.data[i + 3]) setPx(out, x0 + x, y0 + y, peeled.data[i], peeled.data[i + 1], peeled.data[i + 2], 255);
    }
  return out;
}

/** Fica só com a maior peça conectada: o SDXL às vezes desenha duas espadas, ou o arco com flechas ao lado. */
function largestPart(img: RGBA): RGBA {
  const { w, h } = img;
  const label = new Int32Array(w * h).fill(-1);
  let best = -1, bestN = 0, id = 0;
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (label[s] >= 0 || !img.data[s * 4 + 3]) continue;
    let n = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (label[q] < 0 && img.data[q * 4 + 3]) ((label[q] = id), stack.push(q));
        }
    }
    if (n > bestN) ((bestN = n), (best = id));
    id++;
  }
  if (id <= 1) return img;
  const out = createImage(w, h);
  for (let p = 0; p < w * h; p++)
    if (label[p] === best) setPx(out, p % w, (p / w) | 0, img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2], 255);
  return out;
}

/**
 * Deixa a arma na pose do cliente (medida em referencias-cliente/wiki-itens/armas-oficiais.png):
 * ponta/cabeça em cima-esquerda e cabo embaixo-direita; rods em pé; katares e garras com a lâmina
 * para baixo-esquerda (ver weaponAngle).
 * 1. tira o fundo antes (senão o fundo gira junto e vira um losango);
 *    e fica só com a maior peça (descarta flechas soltas, uma segunda espada…);
 * 2. mede o eixo comprido do objeto (análise de componentes principais);
 * 3. decide qual extremidade vai para cima: a mais larga nas armas de cabeça pesada,
 *    a mais metálica nas lâminas e hastes (a ponta);
 * 4. gira até a ponta ficar no ângulo do tipo de arma.
 */
export async function tiltWeapon(png: Buffer, subject: string): Promise<Buffer> {
  const img = largestPart(peelCard(removeBackground(await decode(png, 1024))));
  const pts: [number, number][] = [];
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (opaqueAt(img, x, y)) pts.push([x, y]);
  if (pts.length < 50) return png;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let cxx = 0, cyy = 0, cxy = 0;
  for (const [x, y] of pts) ((cxx += (x - mx) ** 2), (cyy += (y - my) ** 2), (cxy += (x - mx) * (y - my)));
  // quase redondo: sem eixo claro, não gira
  if (Math.sqrt((cxx - cyy) ** 2 + 4 * cxy ** 2) < 0.35 * (cxx + cyy)) return encodePng(img);
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let ux = Math.cos(theta), uy = Math.sin(theta);
  // largura de cada extremidade (último quarto do comprimento)
  const t = pts.map(([x, y]) => (x - mx) * ux + (y - my) * uy);
  let tmin = Infinity, tmax = -Infinity;
  for (const v of t) ((tmin = Math.min(tmin, v)), (tmax = Math.max(tmax, v)));
  const q = (tmax - tmin) * 0.25;
  const width = (sel: (v: number) => boolean) => {
    let lo = Infinity, hi = -Infinity;
    pts.forEach(([x, y], i) => {
      if (!sel(t[i])) return;
      const p = -(x - mx) * uy + (y - my) * ux;
      ((lo = Math.min(lo, p)), (hi = Math.max(hi, p)));
    });
    return hi - lo;
  };
  // fração de pixels "metálicos" (cinza, nem preto nem branco) numa extremidade
  const metal = (sel: (v: number) => boolean) => {
    let m = 0, n = 0;
    pts.forEach(([x, y], i) => {
      if (!sel(t[i])) return;
      const o = (y * img.w + x) * 4;
      const r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
      const mx2 = Math.max(r, g, b), mn = Math.min(r, g, b);
      n++;
      if (mx2 > 70 && mx2 < 235 && mx2 - mn < 0.2 * mx2) m++;
    });
    return n ? m / n : 0;
  };
  const atU = (v: number) => v > tmax - q;
  const atOther = (v: number) => v < tmin + q;
  const rotate = async (deg: number) =>
    Math.abs(deg) < 4
      ? encodePng(img)
      : sharp(await encodePng(img)).rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  if (BOW.test(subject) && !CROSSBOW.test(subject)) {
    // arco: o eixo comprido é a corda. As pontas do arco ficam sobre a corda; no meio, o lado
    // que vai mais longe da corda é a curva da madeira. Gira até a curva apontar para cima-esquerda.
    const perp = (i: number) => -(pts[i][0] - mx) * uy + (pts[i][1] - my) * ux;
    let cs = 0, cn = 0, lo = Infinity, hi = -Infinity;
    pts.forEach((_, i) => {
      const p = perp(i);
      if (atU(t[i]) || atOther(t[i])) ((cs += p), cn++);
      else if (Math.abs(t[i] - (tmax + tmin) / 2) < q) ((lo = Math.min(lo, p)), (hi = Math.max(hi, p)));
    });
    const chord = cn ? cs / cn : 0;
    const s = hi - chord > chord - lo ? 1 : -1; // curva no lado +n ou −n, n = (−uy, ux)
    const bulge = (Math.atan2(s * ux, -s * uy) * 180) / Math.PI;
    return rotate(((-135 - bulge + 540) % 360) - 180);
  }
  // cabeça pesada (e besta: os braços do arco): a extremidade mais larga é a de cima;
  // lâmina/haste: a mais metálica (a ponta)
  const heavy = HEAVY_HEAD.test(subject) || CROSSBOW.test(subject);
  const tipAtU = heavy ? width(atU) > width(atOther) : metal(atU) >= metal(atOther);
  if (!tipAtU) ((ux = -ux), (uy = -uy)); // u aponta para a ponta
  return rotate((weaponAngle(subject) - (Math.atan2(uy, ux) * 180) / Math.PI + 540) % 360 - 180);
}

/** LoRA Tibia (SDXL) na pasta de LoRAs do ComfyUI; COMFY_TIBIA_LORA= (vazio) desliga. */
const TIBIA_LORA = process.env.COMFY_TIBIA_LORA ?? "Tibia_v2_SDXL.safetensors";

export function comfyProvider(): ImageProvider {
  const url = (process.env.COMFY_URL || "http://127.0.0.1:8188").replace(/\/$/, "");
  // Flux: prompt longo em linguagem natural (o do app), cfg 1 + FluxGuidance, latente de 16 canais.
  // SDXL: prompt curto (shortPrompt), negativo e LoRA de pixel art.
  type Family = { ckpt: string; flux: boolean; lora: string; controlnet: string; steps: number };
  const family = (ckpt: string, env: boolean): Family => {
    const flux = /flux/i.test(ckpt);
    // COMFY_LORA vale só para o modelo principal; vazio desliga o LoRA
    const envLora = env ? process.env.COMFY_LORA : undefined;
    const lora = flux ? envLora || "" : (envLora ?? "pixel-art-xl.safetensors");
    return {
      ckpt,
      flux,
      lora: lora || "",
      controlnet: (env && process.env.COMFY_CONTROLNET) || (flux ? "flux-controlnet-union-pro-2.safetensors" : "controlnet-union-sdxl-promax.safetensors"),
      steps: Number((env && process.env.COMFY_STEPS) || (flux ? 24 : 30)),
    };
  };
  const main = family(process.env.COMFY_CKPT || "sd_xl_base_1.0.safetensors", true);
  // O molde das paredes fica no SDXL: nos testes o Flux + Union Pro 2.0 devolvia o molde quase
  // sem pintar (ou com textura miúda), enquanto o SDXL desenhava pedras e tábuas grandes.
  const wallCkpt = process.env.COMFY_WALL_CKPT || (main.flux ? "sd_xl_base_1.0.safetensors" : main.ckpt);
  const wall = wallCkpt === main.ckpt ? main : family(wallCkpt, false);

  async function upload(png: Buffer, name: string): Promise<string> {
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), name);
    form.append("overwrite", "true");
    const res = await fetch(`${url}/upload/image`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`ComfyUI upload ${res.status}: ${await res.text()}`);
    const j = (await res.json()) as { name: string; subfolder?: string };
    return j.subfolder ? `${j.subfolder}/${j.name}` : j.name;
  }

  async function run(wf: Workflow): Promise<Buffer> {
    let res: Response;
    try {
      res = await fetch(`${url}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: wf }),
      });
    } catch {
      throw new Error(`ComfyUI não respondeu em ${url}. Ele está aberto?`);
    }
    if (!res.ok) throw new Error(`ComfyUI ${res.status}: ${(await res.text()).slice(0, 500)}`);
    const { prompt_id } = (await res.json()) as { prompt_id: string };
    const deadline = Date.now() + 10 * 60_000; // a 1ª vez carrega os modelos e demora
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const h = (await (await fetch(`${url}/history/${prompt_id}`)).json()) as Record<string, {
        status?: { status_str?: string; messages?: unknown[] };
        outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }>;
      }>;
      const entry = h[prompt_id];
      if (!entry) continue;
      if (entry.status?.status_str === "error") throw new Error(`ComfyUI falhou: ${JSON.stringify(entry.status.messages).slice(0, 500)}`);
      const img = Object.values(entry.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
      if (!img) continue;
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type });
      // PNG cortado na transferência virava sprite com a metade de baixo preta (o decodificador
      // completa o que falta com preto): só aceita o arquivo inteiro, que termina no bloco IEND
      for (let tries = 0; tries < 5; tries++) {
        const buf = Buffer.from(await (await fetch(`${url}/view?${q}`)).arrayBuffer());
        if (buf.length > 12 && buf.subarray(-12).includes("IEND")) return buf;
        await new Promise((r) => setTimeout(r, 800));
      }
      throw new Error("ComfyUI devolveu a imagem incompleta (PNG cortado).");
    }
    throw new Error("ComfyUI demorou mais de 10 minutos.");
  }

  /** Nós comuns: modelo (+ LoRA), textos, e o sampler sobre um latente. */
  function base(prompt: { pos: string; neg: string }, seed: number, fam: Family) {
    const { ckpt, flux, lora, steps } = fam;
    const wf: Workflow = {
      ckpt: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckpt } },
    };
    let model: unknown[] = ["ckpt", 0];
    let clip: unknown[] = ["ckpt", 1];
    // COMFY_UNET: outro modelo Flux só com os pesos (ex. flux1-krea-dev_fp8_scaled, em
    // models/diffusion_models); textos e VAE continuam vindo do checkpoint (mesma família)
    if (flux && fam === main && process.env.COMFY_UNET) {
      wf.unet = { class_type: "UNETLoader", inputs: { unet_name: process.env.COMFY_UNET, weight_dtype: "default" } };
      model = ["unet", 0];
    }
    if (lora) {
      const strength = Number(process.env.COMFY_LORA_STRENGTH) || 1;
      wf.lora = { class_type: "LoraLoader", inputs: { model, clip, lora_name: lora, strength_model: strength, strength_clip: strength } };
      model = ["lora", 0];
      clip = ["lora", 1];
    }
    if (flux) {
      // COMFY_PROMPT_PREFIX: palavra-gatilho do LoRA (ex. "GRPZA, game asset, pixel art,")
      const prefix = fam === main && process.env.COMFY_PROMPT_PREFIX ? `${process.env.COMFY_PROMPT_PREFIX} ` : "";
      wf.text = { class_type: "CLIPTextEncode", inputs: { clip, text: prefix + prompt.pos } };
      wf.pos = { class_type: "FluxGuidance", inputs: { conditioning: ["text", 0], guidance: 3.5 } };
      wf.neg = { class_type: "CLIPTextEncode", inputs: { clip, text: "" } }; // ignorado com cfg 1
    } else {
      wf.pos = { class_type: "CLIPTextEncode", inputs: { clip, text: `pixel art, ${prompt.pos}` } };
      wf.neg = { class_type: "CLIPTextEncode", inputs: { clip, text: `${prompt.neg}, ${NEGATIVE}` } };
    }
    const sample = (latent: unknown[], positive: unknown[], negative: unknown[], denoise: number) => {
      wf.sampler = {
        class_type: "KSampler",
        inputs: flux
          ? { model, seed, steps, cfg: 1, sampler_name: "euler", scheduler: "simple", positive, negative, latent_image: latent, denoise }
          : { model, seed, steps, cfg: 6, sampler_name: "dpmpp_2m", scheduler: "karras", positive, negative, latent_image: latent, denoise },
      };
      wf.decode = { class_type: "VAEDecode", inputs: { samples: ["sampler", 0], vae: ["ckpt", 2] } };
      wf.save = { class_type: "SaveImage", inputs: { images: ["decode", 0], filename_prefix: "sprite-studio" } };
    };
    const empty = () => ({
      class_type: flux ? "EmptySD3LatentImage" : "EmptyLatentImage",
      inputs: { width: 1024, height: 1024, batch_size: 1 },
    });
    return { wf, sample, empty };
  }

  const seedOf = (s?: number) => (s ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;

  return {
    name: `comfy:${(main.flux && process.env.COMFY_UNET) || main.ckpt}${main.lora ? `+${main.lora}` : ""}`,
    async generate({ prompt, reference, hint, denoise, keep }) {
      // com referência (variação de uma base já inclinada) não gira de novo
      const tilt = !reference && isWeapon(hint.type, hint.subject);
      const p = main.flux ? { pos: prompt, neg: "" } : shortPrompt(hint.type, hint.subject, hint.pieceKey, tilt);
      const { wf, sample, empty } = base(p, seedOf(hint.seed), main);
      if (reference) {
        wf.ref = { class_type: "LoadImage", inputs: { image: await upload(reference, `sprite-studio-ref-${createHash("sha1").update(reference).digest("hex").slice(0, 12)}.png`) } };
        wf.scale = { class_type: "ImageScale", inputs: { image: ["ref", 0], upscale_method: "nearest-exact", width: 1024, height: 1024, crop: "center" } };
        wf.enc = { class_type: "VAEEncode", inputs: { pixels: ["scale", 0], vae: ["ckpt", 2] } };
        sample(["enc", 0], ["pos", 0], ["neg", 0], denoise ?? (Number(process.env.COMFY_REF_DENOISE) || 0.6));
        if (keep) {
          // Differential Diffusion: cada pixel muda na proporção do mapa (escuro = fica como a referência)
          wf.keepImg = { class_type: "LoadImage", inputs: { image: await upload(keep, `sprite-studio-keep-${createHash("sha1").update(keep).digest("hex").slice(0, 12)}.png`) } };
          wf.keepScale = { class_type: "ImageScale", inputs: { image: ["keepImg", 0], upscale_method: "bilinear", width: 1024, height: 1024, crop: "center" } };
          wf.keepMask = { class_type: "ImageToMask", inputs: { image: ["keepScale", 0], channel: "red" } };
          wf.noised = { class_type: "SetLatentNoiseMask", inputs: { samples: ["enc", 0], mask: ["keepMask", 0] } };
          wf.diff = { class_type: "DifferentialDiffusion", inputs: { model: wf.sampler.inputs.model } };
          wf.sampler.inputs.model = ["diff", 0];
          wf.sampler.inputs.latent_image = ["noised", 0];
        }
      } else {
        wf.empty = empty();
        sample(["empty", 0], ["pos", 0], ["neg", 0], 1);
      }
      const png = await run(wf);
      return tilt ? tiltWeapon(png, hint.subject) : png;
    },
    // Receita do autor do LoRA (Toor, OTLand): 640×640, gatilho "tibia", reduzir para 32 depois.
    // Fundo preto: o LoRA ignora o magenta pedido (sai preto) e o magenta do prompt vazava no item.
    ...(TIBIA_LORA
      ? {
          async tibiaSprite({ subject, seed }: { subject: string; seed: number }) {
            const ckpt = process.env.COMFY_TIBIA_CKPT || "sd_xl_base_1.0.safetensors";
            const size = Number(process.env.COMFY_TIBIA_SIZE) || 640;
            const wf: Workflow = {
              ckpt: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckpt } },
              lora: { class_type: "LoraLoader", inputs: { model: ["ckpt", 0], clip: ["ckpt", 1], lora_name: TIBIA_LORA, strength_model: 1, strength_clip: 1 } },
              pos: { class_type: "CLIPTextEncode", inputs: { clip: ["lora", 1], text: `tibia, ${toEnglish(subject)}, one single game item, isometric art, cartoon, black outline, plain black background` } },
              neg: { class_type: "CLIPTextEncode", inputs: { clip: ["lora", 1], text: "blurry, photo, realistic, 3d render, text, watermark, multiple items, sprite sheet, frame, border, floor, scenery, character, hand" } },
              empty: { class_type: "EmptyLatentImage", inputs: { width: size, height: size, batch_size: 1 } },
              sampler: { class_type: "KSampler", inputs: { model: ["lora", 0], seed: seedOf(seed), steps: 30, cfg: 6, sampler_name: "dpmpp_2m", scheduler: "karras", positive: ["pos", 0], negative: ["neg", 0], latent_image: ["empty", 0], denoise: 1 } },
              decode: { class_type: "VAEDecode", inputs: { samples: ["sampler", 0], vae: ["ckpt", 2] } },
              save: { class_type: "SaveImage", inputs: { images: ["decode", 0], filename_prefix: "sprite-studio-tibia" } },
            };
            return run(wf);
          },
        }
      : {}),
    async paintGuide({ prompt, guide, depth, seed, subject, model, denoise }) {
      const fam = model === "main" ? main : wall;
      const { flux, controlnet } = fam;
      const p = subject && !flux ? shortPrompt("wall", subject, "paint") : { pos: prompt, neg: "" };
      const { wf, sample } = base(p, seedOf(seed), fam);
      wf.guide = { class_type: "LoadImage", inputs: { image: await upload(guide, `sprite-studio-guide-${createHash("sha1").update(guide).digest("hex").slice(0, 12)}.png`) } };
      wf.depth = { class_type: "LoadImage", inputs: { image: await upload(depth, `sprite-studio-depth-${createHash("sha1").update(depth).digest("hex").slice(0, 12)}.png`) } };
      wf.canny = { class_type: "Canny", inputs: { image: ["guide", 0], low_threshold: 0.1, high_threshold: 0.3 } };
      wf.cn = { class_type: "ControlNetLoader", inputs: { control_net_name: controlnet } };
      // SDXL Union escolhe o modo por nó; o Union Pro 2.0 do Flux não tem modo e precisa do VAE
      const cnFor = (mode: string) => {
        if (flux) return ["cn", 0];
        wf[`cn_${mode}`] = { class_type: "SetUnionControlNetType", inputs: { control_net: ["cn", 0], type: mode } };
        return [`cn_${mode}`, 0];
      };
      const vae = flux ? { vae: ["ckpt", 2] } : {};
      wf.apply1 = {
        class_type: "ControlNetApplyAdvanced",
        inputs: { positive: ["pos", 0], negative: ["neg", 0], control_net: cnFor("canny/lineart/anime_lineart/mlsd"), image: ["canny", 0], strength: flux ? 0.7 : 0.8, start_percent: 0, end_percent: 0.8, ...vae },
      };
      wf.apply2 = {
        class_type: "ControlNetApplyAdvanced",
        inputs: { positive: ["apply1", 0], negative: ["apply1", 1], control_net: cnFor("depth"), image: ["depth", 0], strength: 0.5, start_percent: 0, end_percent: 0.8, ...vae },
      };
      wf.enc = { class_type: "VAEEncode", inputs: { pixels: ["guide", 0], vae: ["ckpt", 2] } };
      sample(["enc", 0], ["apply2", 0], ["apply2", 1], denoise ?? Number(process.env.COMFY_GUIDE_DENOISE || 0.9));
      return run(wf);
    },
  };
}
