/**
 * Teste cego de variantes do Flux no modo livre (dez/2026): mesmo pedido, mesma semente e mesmo guia,
 * mudando só o modelo/LoRA. Cada configuração roda num processo próprio, com as variáveis do
 * provedor ComfyUI (COMFY_UNET, COMFY_LORA, COMFY_LORA_STRENGTH, COMFY_PROMPT_PREFIX):
 *
 *   npx tsx --env-file=.env.local scripts/flux-matrix.ts <nome-da-config>
 *
 * Grava testes-ia/flux-matriz/<config>/<assunto>-cru.png e -64.png (conversão nativa do app).
 * Depois: npx tsx scripts/flux-matrix.ts --prancha  (monta a prancha com todas as configs)
 */
import { mkdirSync, writeFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { bgForSubject, moldCategory, pickMold, shapeTest } from "../lib/server/moldes";
import { freePrompt, wantsEffect } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { nativeConvert } from "../lib/server/fit";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "flux-matriz");
const SUBJECTS = [
  { id: "fogo", subject: "uma sword com chamas de fogo com detalhes ornamentais", style: "demoniaco", seed: 1101 },
  { id: "raio", subject: "espada de raio", style: "demoniaco", seed: 2202 },
  { id: "aco", subject: "espada de aço", style: "medieval", seed: 3303 },
  { id: "escudo", subject: "escudo de ferro com leão dourado", style: "medieval", seed: 4404 },
  { id: "machado", subject: "machado de guerra anão com runas", style: "anao", seed: 5505 },
];

async function run(cfg: string) {
  const provider = getProvider();
  const dir = join(OUT, cfg);
  mkdirSync(dir, { recursive: true });
  console.log(cfg, provider.name);
  for (const s of SUBJECTS) {
    const t = Date.now();
    const guide = await pickMold(s.subject, s.seed + 50, 64, { shape: shapeTest(s.subject), greyMetal: true });
    const bg = guide?.bg ?? bgForSubject(s.subject);
    const raw = await provider.generate({
      prompt: freePrompt(getStyle(s.style), s.subject, bg, moldCategory(s.subject)),
      ...(guide ? { reference: guide.png, denoise: 0.95 } : {}),
      hint: { type: "item", pieceKey: "item/1", subject: s.subject, palette: [], seed: s.seed },
    });
    writeFileSync(join(dir, `${s.id}-cru.png`), raw);
    const img = nativeConvert(await decode(raw, 1024), bg, 64, wantsEffect(s.subject));
    writeFileSync(join(dir, `${s.id}-64.png`), await encodePng(img));
    console.log(` ${s.id} ${((Date.now() - t) / 1000).toFixed(0)}s`);
  }
}

/** Prancha: uma linha por config (cru e 64 ampliado, alternados), uma coluna por assunto. */
async function board() {
  const cfgs = readdirSync(OUT).filter((d) => existsSync(join(OUT, d, `${SUBJECTS[0].id}-cru.png`))).sort();
  const C = 200, label = 24;
  const W = SUBJECTS.length * C * 2, H = cfgs.length * (C + label);
  const parts: sharp.OverlayOptions[] = [];
  for (let r = 0; r < cfgs.length; r++) {
    const y = r * (C + label);
    parts.push({ input: Buffer.from(`<svg width="${W}" height="${label}"><text x="6" y="17" font-size="16" font-family="sans-serif" fill="#fff">${cfgs[r]}</text></svg>`), left: 0, top: y });
    for (let c = 0; c < SUBJECTS.length; c++) {
      const base = join(OUT, cfgs[r], SUBJECTS[c].id);
      if (!existsSync(`${base}-64.png`)) continue;
      parts.push({ input: await sharp(readFileSync(`${base}-cru.png`)).resize(C, C).png().toBuffer(), left: c * 2 * C, top: y + label });
      parts.push({ input: await sharp(readFileSync(`${base}-64.png`)).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: c * 2 * C + C, top: y + label });
    }
  }
  await sharp({ create: { width: W, height: H, channels: 4, background: "#28282f" } }).composite(parts).png().toFile(join(OUT, "prancha.png"));
  console.log(join(OUT, "prancha.png"));
}

const arg = process.argv[2];
(arg === "--prancha" ? board() : run(arg || "flux-dev")).catch((e) => { console.error(e); process.exit(1); });
