/** Teste da remoção de fundo medida (dez/2026): nova em itens vermelhos e verdes, fundo magenta. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { nativeConvert } from "../lib/server/fit";
import { blankGuide, itemBg, moldCategory, pickMold, shapeTest } from "../lib/server/moldes";
import { freePrompt, wantsEffect } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "fundo-medido");
mkdirSync(OUT, { recursive: true });
const SUBJECTS = ["baú de natal", "baú de natal com laço vermelho", "poção de vida vermelha", "anel de ouro com esmeralda verde", "capacete de aço com pluma vermelha", "escudo de natal"];
(async () => {
  const provider = getProvider(), style = getStyle("medieval"), C = 192, parts: sharp.OverlayOptions[] = [];
  for (let r = 0; r < SUBJECTS.length; r++) {
    const subject = SUBJECTS[r], bg = itemBg(subject), effect = wantsEffect(subject);
    const guide = (await pickMold(subject, 300 + r, 64, { shape: shapeTest(subject), greyMetal: true })) ?? (await blankGuide(bg));
    const raw = await provider.generate({
      prompt: freePrompt(style, subject, guide.bg, moldCategory(subject)),
      reference: guide.png, denoise: 0.95,
      hint: { type: "item", pieceKey: "item/1", subject, palette: [], seed: 5300 + r * 31 },
    });
    writeFileSync(join(OUT, `${r}-cru.png`), raw);
    const src = await decode(raw, 1024);
    const imgs = [await sharp(raw).resize(C, C).png().toBuffer()];
    for (const conv of [nativeConvert]) imgs.push(await sharp(await encodePng(conv(src, guide.bg, 64, effect))).resize(C, C, { kernel: "nearest" }).png().toBuffer());
    imgs.forEach((input, c) => parts.push({ input, left: c * (C + 16), top: r * (C + 16) }));
    console.log(r, subject, guide.name);
  }
  await sharp({ create: { width: 3 * (C + 16), height: SUBJECTS.length * (C + 16), channels: 4, background: "#4b6b3a" } }).composite(parts).png().toFile(join(OUT, "comparar.png"));
})().catch((e) => { console.error(e); process.exit(1); });
