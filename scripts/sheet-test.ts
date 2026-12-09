/**
 * Teste da prancha 2×2 (dez/2026): uma geração Flux 1024 com 4 variações do mesmo item (512 px cada),
 * como as "várias tomadas" do MagicPixel. Guia = 4 moldes (sementes vizinhas) reduzidos, um por quadrante.
 * Cada quadrante passa pela conversão nativa do app (64 e 32).
 *   npx tsx --env-file=.env.local scripts/sheet-test.ts
 * Grava testes-ia/flux-matriz/8-prancha-2x2/<id>-cru.png, <id>-q<1..4>-64.png e prancha.png.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { bgForSubject, moldCategory, pickMold, shapeTest } from "../lib/server/moldes";
import { freePrompt, wantsEffect } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { nativeConvert } from "../lib/server/fit";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "flux-matriz", "8-prancha-2x2");
const SUBJECTS = [
  { id: "fogo", subject: "uma sword com chamas de fogo com detalhes ornamentais", style: "demoniaco", seed: 1101 },
  { id: "raio", subject: "espada de raio", style: "demoniaco", seed: 2202 },
  { id: "aco", subject: "espada de aço", style: "medieval", seed: 3303 },
  { id: "escudo", subject: "escudo de ferro com leão dourado", style: "medieval", seed: 4404 },
  { id: "machado", subject: "machado de guerra anão com runas", style: "anao", seed: 5505 },
];

/** Prompt de item único → prompt de prancha com 4 variações. */
function sheetPrompt(single: string): string {
  const body = single.replace(
    /One single (.+?), centered, about three quarters of the frame, with empty margin around it,/,
    "A 2x2 sheet of four different design variations of $1, one in each quadrant, each centered in its quadrant with empty margin around it, all four in the same art style, colors and lighting, each with",
  );
  return body.replace("Clean stylized fantasy RPG inventory icon, hand-painted game art.", "Clean stylized fantasy RPG inventory icons, hand-painted game art, item sheet.");
}

async function tiledGuide(subject: string, seed: number): Promise<{ png: Buffer; bg: "magenta" | "green" } | null> {
  const molds = [];
  for (let i = 0; i < 4; i++) {
    const m = await pickMold(subject, seed + 50 + i, 64, { shape: shapeTest(subject), greyMetal: true });
    if (m) molds.push(m);
  }
  if (!molds.length) return null;
  const bgRgb = molds[0].bg === "green" ? { r: 0, g: 255, b: 0 } : { r: 255, g: 0, b: 255 };
  const parts: sharp.OverlayOptions[] = [];
  for (let q = 0; q < 4; q++) {
    const m = molds[q % molds.length];
    const tile = await sharp(m.png).resize(420, 420, { kernel: "nearest" }).png().toBuffer();
    parts.push({ input: tile, left: (q % 2) * 512 + 46, top: Math.floor(q / 2) * 512 + 46 });
  }
  const png = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: bgRgb } }).composite(parts).png().toBuffer();
  return { png, bg: molds[0].bg as "magenta" | "green" };
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const provider = getProvider();
  const board: sharp.OverlayOptions[] = [];
  const C = 160;
  for (let r = 0; r < SUBJECTS.length; r++) {
    const s = SUBJECTS[r];
    const t = Date.now();
    const guide = await tiledGuide(s.subject, s.seed);
    const bg = guide?.bg ?? bgForSubject(s.subject);
    const prompt = sheetPrompt(freePrompt(getStyle(s.style), s.subject, bg, moldCategory(s.subject)));
    if (r === 0) console.log(prompt);
    const raw = await provider.generate({
      prompt,
      ...(guide ? { reference: guide.png, denoise: 0.95 } : {}),
      hint: { type: "item", pieceKey: "item/1", subject: s.subject, palette: [], seed: s.seed },
    });
    writeFileSync(join(OUT, `${s.id}-cru.png`), raw);
    if (guide) writeFileSync(join(OUT, `${s.id}-guia.png`), guide.png);
    board.push({ input: await sharp(raw).resize(C, C).png().toBuffer(), left: 0, top: r * C });
    for (let q = 0; q < 4; q++) {
      const quad = await sharp(raw).extract({ left: (q % 2) * 512, top: Math.floor(q / 2) * 512, width: 512, height: 512 }).png().toBuffer();
      const img = nativeConvert(await decode(quad, 512), bg, 64, wantsEffect(s.subject));
      const png = await encodePng(img);
      writeFileSync(join(OUT, `${s.id}-q${q + 1}-64.png`), png);
      board.push({ input: await sharp(png).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: (q + 1) * C, top: r * C });
    }
    console.log(` ${s.id} ${((Date.now() - t) / 1000).toFixed(0)}s`);
  }
  await sharp({ create: { width: 5 * C, height: SUBJECTS.length * C, channels: 4, background: "#3c3c42" } }).composite(board).png().toFile(join(OUT, "prancha.png"));
  console.log(join(OUT, "prancha.png"));
})().catch((e) => { console.error(e); process.exit(1); });
