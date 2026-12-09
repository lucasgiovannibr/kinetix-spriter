/** Teste da poção de veneno (dez/2026): quantas o detector de chão (groundUnder) manda refazer. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { groundUnder, measureBackground, nativeConvert } from "../lib/server/fit";
import { blankGuide, itemBg, moldCategory } from "../lib/server/moldes";
import { freePrompt, wantsEffect } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "veneno");
const subject = process.argv[2] ?? "poção de veneno verde";
(async () => {
  const provider = getProvider(), style = getStyle("medieval"), bg = itemBg(subject), C = 256, parts: sharp.OverlayOptions[] = [];
  for (let i = 0; i < Number(process.env.N ?? 4); i++) {
    const raw = await provider.generate({
      prompt: freePrompt(style, subject, bg, moldCategory(subject)),
      reference: (await blankGuide(bg)).png, denoise: 0.95,
      hint: { type: "item", pieceKey: "item/1", subject, palette: [], seed: 7700 + i * 53 },
    });
    writeFileSync(join(OUT, `t${i}-cru.png`), raw);
    const b = nativeConvert(await decode(raw, 1024), bg, 64, wantsEffect(subject));
    console.log(i, "chão:", groundUnder(b), JSON.stringify(measureBackground(await decode(raw, 1024), bg)));
    parts.push({ input: await sharp(raw).resize(C, C).png().toBuffer(), left: i * (C + 12), top: 0 });
    parts.push({ input: await sharp(await encodePng(b)).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: i * (C + 12), top: C + 12 });
  }
  await sharp({ create: { width: 4 * (C + 12), height: 2 * C + 12, channels: 4, background: "#5d5a55" } }).composite(parts).png().toFile(join(OUT, "teste.png"));
})().catch((e) => { console.error(e); process.exit(1); });
