/**
 * Teste cego de modelos LOCAIS (sem créditos): Flux e SDXL + LoRA Tibia (Toor/OTLand), em vários
 * tamanhos de geração e força do img2img, cada saída convertida de 2 jeitos:
 *   atual  = processOnGrid (o refinamento do app hoje)
 *   grade  = knownGridConvert (grade conhecida: quantiza antes, vota por célula)
 * Grava testes-ia/matriz/: cru, sprites, prancha por assunto e resumo.json com as métricas de estilo.
 *
 *   npx tsx --env-file=.env.local scripts/model-matrix.ts            (tudo)
 *   npx tsx --env-file=.env.local scripts/model-matrix.ts F512 T640  (só algumas configs)
 */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { pickMold, moldCategory, bgForSubject } from "../lib/server/moldes";
import { moldPrompt } from "../lib/prompt";
import { getStyle, hexToRgb } from "../lib/styles";
import { processOnGrid } from "../lib/pixel/postprocess";
import { knownGridConvert } from "../lib/pixel/gridConvert";
import { checkStyle } from "../lib/pixel/styleCheck";
import { toEnglish } from "../lib/translate";
import type { RGBA } from "../lib/pixel/image";

const URL_ = (process.env.COMFY_URL || "http://127.0.0.1:8188").replace(/\/$/, "");
const OUT = join(__dirname, "..", "testes-ia", "matriz");
const style = getStyle("medieval");
const palette = style.palette.map(hexToRgb);

const SUBJECTS = [
  { id: "espada", subject: "espada de fogo", seed: 1101 },
  { id: "machado", subject: "machado de guerra de ferro", seed: 2202 },
  { id: "capacete", subject: "capacete de aço com chifres", seed: 3303 },
  { id: "escudo", subject: "escudo de madeira com borda de ferro", seed: 4404 },
];

type Cfg = {
  id: string;
  desc: string;
  model: "flux" | "sdxl";
  lora?: string;
  size: number;
  /** "mold64": molde suave 1024 (o app hoje); "mold32": molde em blocos exatos; "none": txt2img */
  ref: "mold64" | "mold32" | "none";
  denoise: number;
};
const CFGS: Cfg[] = [
  { id: "F1024", desc: "Flux, molde suave 1024, d .84 (app hoje)", model: "flux", size: 1024, ref: "mold64", denoise: 0.84 },
  { id: "F1024g", desc: "Flux, molde em blocos 32×32 → 1024, d .7", model: "flux", size: 1024, ref: "mold32", denoise: 0.7 },
  { id: "F512", desc: "Flux, molde em blocos → 512 (×16), d .7", model: "flux", size: 512, ref: "mold32", denoise: 0.7 },
  { id: "T640", desc: "SDXL + Tibia v2, txt2img 640 (receita do autor)", model: "sdxl", lora: "Tibia_v2_SDXL.safetensors", size: 640, ref: "none", denoise: 1 },
  { id: "T640m", desc: "SDXL + Tibia v2, molde em blocos → 640, d .65", model: "sdxl", lora: "Tibia_v2_SDXL.safetensors", size: 640, ref: "mold32", denoise: 0.65 },
  { id: "T1024m", desc: "SDXL + Tibia v2, molde em blocos → 1024, d .65", model: "sdxl", lora: "Tibia_v2_SDXL.safetensors", size: 1024, ref: "mold32", denoise: 0.65 },
  { id: "T64", desc: "SDXL + Tibia64, txt2img 640", model: "sdxl", lora: "tibia64V1SDXL_v1.safetensors", size: 640, ref: "none", denoise: 1 },
];

async function upload(png: Buffer): Promise<string> {
  const name = `matriz-${createHash("sha1").update(png).digest("hex").slice(0, 12)}.png`;
  const form = new FormData();
  form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), name);
  form.append("overwrite", "true");
  const r = await fetch(`${URL_}/upload/image`, { method: "POST", body: form });
  if (!r.ok) throw new Error(`upload ${r.status}`);
  return ((await r.json()) as { name: string }).name;
}

async function run(wf: object): Promise<Buffer> {
  const r = await fetch(`${URL_}/prompt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: wf }) });
  if (!r.ok) throw new Error(`ComfyUI ${r.status}: ${(await r.text()).slice(0, 400)}`);
  const { prompt_id } = (await r.json()) as { prompt_id: string };
  for (let t = 0; t < 900; t++) {
    await new Promise((res) => setTimeout(res, 1000));
    const h = (await (await fetch(`${URL_}/history/${prompt_id}`)).json()) as Record<string, any>;
    const e = h[prompt_id];
    if (!e) {
      // pedido sumiu (ComfyUI reiniciado ou fila limpa): não espera 15 min à toa
      if (t > 20 && t % 10 === 0) {
        const q = (await (await fetch(`${URL_}/queue`)).json()) as any;
        if (![...q.queue_running, ...q.queue_pending].some((x: any[]) => x[1] === prompt_id)) throw new Error("pedido sumiu da fila");
      }
      continue;
    }
    if (e.status?.status_str === "error") throw new Error(JSON.stringify(e.status.messages).slice(0, 400));
    const img = Object.values(e.outputs ?? {}).flatMap((o: any) => o.images ?? [])[0] as any;
    if (!img) continue;
    for (let i = 0; i < 5; i++) {
      const buf = Buffer.from(await (await fetch(`${URL_}/view?${new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type })}`)).arrayBuffer());
      if (buf.subarray(-12).includes("IEND")) return buf;
      await new Promise((res) => setTimeout(res, 800));
    }
  }
  throw new Error("timeout");
}

function prompts(cfg: Cfg, subject: string, bg: "magenta" | "green") {
  const en = toEnglish(subject);
  const bgText = bg === "green" ? "flat solid pure green background" : "flat solid magenta background";
  if (cfg.model === "flux") return { pos: moldPrompt(style, subject, cfg.ref === "mold64" ? 64 : 32, bg, moldCategory(subject) ?? undefined), neg: "" };
  const trigger = cfg.lora?.startsWith("Tibia_v2") ? "tibia, " : "";
  return {
    pos: `${trigger}${en}, single game item, isometric art, cartoon, pixel art, black outline, ${bgText}`,
    neg: "blurry, photo, realistic, 3d render, text, watermark, multiple items, frame, border, gradient background",
  };
}

async function generate(cfg: Cfg, subject: string, seed: number): Promise<{ raw: Buffer; bg: "magenta" | "green" }> {
  const mold = cfg.ref === "none" ? null : await pickMold(subject, seed, cfg.ref === "mold64" ? 64 : 32);
  const bg = mold?.bg ?? bgForSubject(subject);
  const p = prompts(cfg, subject, bg);
  const ckpt = cfg.model === "flux" ? "flux1-dev-fp8.safetensors" : "sd_xl_base_1.0.safetensors";
  const wf: Record<string, any> = { ckpt: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckpt } } };
  let model: unknown[] = ["ckpt", 0], clip: unknown[] = ["ckpt", 1];
  if (cfg.lora) {
    wf.lora = { class_type: "LoraLoader", inputs: { model, clip, lora_name: cfg.lora, strength_model: 1, strength_clip: 1 } };
    ((model = ["lora", 0]), (clip = ["lora", 1]));
  }
  wf.text = { class_type: "CLIPTextEncode", inputs: { clip, text: p.pos } };
  wf.neg = { class_type: "CLIPTextEncode", inputs: { clip, text: p.neg } };
  let positive: unknown[] = ["text", 0];
  if (cfg.model === "flux") ((wf.guid = { class_type: "FluxGuidance", inputs: { conditioning: ["text", 0], guidance: 3.5 } }), (positive = ["guid", 0]));
  let latent: unknown[];
  if (mold) {
    wf.ref = { class_type: "LoadImage", inputs: { image: await upload(mold.png) } };
    wf.scale = { class_type: "ImageScale", inputs: { image: ["ref", 0], upscale_method: "nearest-exact", width: cfg.size, height: cfg.size, crop: "center" } };
    wf.enc = { class_type: "VAEEncode", inputs: { pixels: ["scale", 0], vae: ["ckpt", 2] } };
    latent = ["enc", 0];
  } else {
    wf.empty = { class_type: cfg.model === "flux" ? "EmptySD3LatentImage" : "EmptyLatentImage", inputs: { width: cfg.size, height: cfg.size, batch_size: 1 } };
    latent = ["empty", 0];
  }
  wf.sampler = {
    class_type: "KSampler",
    inputs:
      cfg.model === "flux"
        ? { model, seed, steps: 24, cfg: 1, sampler_name: "euler", scheduler: "simple", positive, negative: ["neg", 0], latent_image: latent, denoise: cfg.denoise }
        : { model, seed, steps: 30, cfg: 6, sampler_name: "dpmpp_2m", scheduler: "karras", positive, negative: ["neg", 0], latent_image: latent, denoise: cfg.denoise },
  };
  wf.decode = { class_type: "VAEDecode", inputs: { samples: ["sampler", 0], vae: ["ckpt", 2] } };
  wf.save = { class_type: "SaveImage", inputs: { images: ["decode", 0], filename_prefix: "matriz" } };
  return { raw: await run(wf), bg };
}

const big = async (img: RGBA, side = 128) => sharp(await encodePng(img)).resize(side, side, { kernel: "nearest" }).png().toBuffer();

async function main() {
  mkdirSync(join(OUT, "raw"), { recursive: true });
  const only = process.argv.slice(2);
  const cfgs = CFGS.filter((c) => !only.length || only.includes(c.id));
  const resumoPath = join(OUT, "resumo.json");
  const resumo: Record<string, any> = existsSync(resumoPath) ? JSON.parse(readFileSync(resumoPath, "utf8")) : {};
  for (const s of SUBJECTS) {
    for (const cfg of cfgs) {
      const t0 = Date.now();
      const rawPath = join(OUT, "raw", `${s.id}-${cfg.id}.png`);
      let raw!: Buffer, bg!: "magenta" | "green";
      const bgOf = bgForSubject;
      if (existsSync(rawPath)) ((raw = readFileSync(rawPath)), (bg = bgOf(s.subject)));
      else {
        let err = "";
        for (let a = 0; a < 2 && !existsSync(rawPath); a++)
          try {
            ({ raw, bg } = await generate(cfg, s.subject, s.seed));
            writeFileSync(rawPath, raw);
          } catch (e) {
            err = (e as Error).message.slice(0, 160);
          }
        if (!existsSync(rawPath)) {
          console.log(`✗ ${s.id} ${cfg.id}: ${err}`);
          continue;
        }
        raw = readFileSync(rawPath);
        bg = bgOf(s.subject);
      }
      const src = await decode(raw, cfg.size);
      // txt2img do SDXL: o fundo pode não sair magenta; a conversão de grade aceita sem chave
      const atual = processOnGrid(await decode(raw, 1024), palette.slice(), 32, bg).image;
      const grade = knownGridConvert(src, 32, { bg, colors: 32 });
      writeFileSync(join(OUT, `${s.id}-${cfg.id}-atual.png`), await encodePng(atual));
      writeFileSync(join(OUT, `${s.id}-${cfg.id}-grade.png`), await encodePng(grade));
      const m = { atual: checkStyle(atual, "item"), grade: checkStyle(grade, "item"), segundos: Math.round((Date.now() - t0) / 1000) };
      resumo[`${s.id}/${cfg.id}`] = m;
      writeFileSync(resumoPath, JSON.stringify(resumo, null, 1));
      console.log(`✓ ${s.id.padEnd(9)} ${cfg.id.padEnd(7)} ${m.segundos}s  atual ${m.atual.warnings.length} avisos  grade ${m.grade.warnings.length} avisos`);
    }
  }
  // prancha: linhas = configs, colunas = assunto × (cru | atual | grade)
  const cell = 136, cols = SUBJECTS.length * 3;
  const tiles: sharp.OverlayOptions[] = [];
  CFGS.forEach((cfg, r) =>
    SUBJECTS.forEach((s, c) => {
      const base = join(OUT, `${s.id}-${cfg.id}`);
      const files = [join(OUT, "raw", `${s.id}-${cfg.id}.png`), `${base}-atual.png`, `${base}-grade.png`];
      files.forEach((f, k) => existsSync(f) && tiles.push({ input: f, left: 150 + (c * 3 + k) * cell, top: 30 + r * cell, raw: undefined } as any));
    }),
  );
  const resized = await Promise.all(
    tiles.map(async (t: any) => ({ ...t, input: await sharp(t.input).resize(128, 128, { kernel: t.input.includes("raw") ? "lanczos3" : "nearest" }).png().toBuffer() })),
  );
  const labels = Buffer.from(
    `<svg width="${150 + cols * cell}" height="${30 + CFGS.length * cell}" xmlns="http://www.w3.org/2000/svg"><style>text{font:13px sans-serif;fill:#fff}</style>` +
      CFGS.map((c, r) => `<text x="6" y="${30 + r * cell + 64}">${c.id}</text>`).join("") +
      SUBJECTS.map((s, c) => `<text x="${150 + c * 3 * cell}" y="20">${s.id}: cru | atual | grade</text>`).join("") +
      `</svg>`,
  );
  await sharp({ create: { width: 150 + cols * cell, height: 30 + CFGS.length * cell, channels: 4, background: { r: 74, g: 107, b: 58, alpha: 1 } } })
    .composite([{ input: labels, left: 0, top: 0 }, ...resized])
    .png()
    .toFile(join(OUT, "prancha.png"));
  console.log(`\nResultados em ${OUT}`);
}
main();
