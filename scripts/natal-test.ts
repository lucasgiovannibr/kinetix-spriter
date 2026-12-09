/** Teste do fundo sólido (dez/2026): o Flux pintava fundo vinho com sombra; parte de uma tela magenta. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { nativeConvert } from "../lib/server/fit";
import { moldCategory } from "../lib/server/moldes";
import { freePrompt, wantsEffect } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "natal");
const subject = process.argv[2] ?? "baú de natal";
async function canvas(blob: boolean) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#ff00ff"/>${blob ? '<ellipse cx="512" cy="530" rx="400" ry="360" fill="#808080"/>' : ""}</svg>`;
  return sharp(Buffer.from(svg)).blur(blob ? 40 : 0.3).png().toBuffer();
}
(async () => {
  const provider = getProvider(), style = getStyle("medieval"), bg = "magenta" as const;
  for (const [name, blob, dn] of [["plano95", false, 0.95], ["mancha95", true, 0.95], ["plano98", false, 0.98]] as const) {
    const raw = await provider.generate({
      prompt: freePrompt(style, subject, bg, moldCategory(subject)),
      reference: await canvas(blob), denoise: dn,
      hint: { type: "item", pieceKey: "item/1", subject, palette: [], seed: 9100 },
    });
    writeFileSync(join(OUT, `${name}-cru.png`), await sharp(raw).resize(384).png().toBuffer());
    const b = nativeConvert(await decode(raw, 1024), bg, 64, wantsEffect(subject));
    writeFileSync(join(OUT, `${name}-64.png`), await sharp(await encodePng(b)).resize(256, 256, { kernel: "nearest" }).png().toBuffer());
    console.log(name);
  }
})().catch((e) => { console.error(e); process.exit(1); });
