/**
 * Teste do prompt híbrido "rich" (dez/2026): prancha 2×2 vs 1 item por geração, nos pedidos que o
 * usuário achou excelentes (armaduras) e em armas. Rodar com ITEM_FREE_LOOK=rich.
 *   ITEM_FREE_LOOK=rich npx tsx --env-file=.env.local scripts/rich-test.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decode, encodePng } from "../lib/server/codec";
import { freeSheetOptions } from "../lib/server/freeSheet";
import { nativeConvert } from "../lib/server/fit";
import { bgForSubject, moldCategory, pickMold, shapeTest } from "../lib/server/moldes";
import { freePrompt, wantsEffect, WEAPON } from "../lib/prompt";
import { toEnglish } from "../lib/translate";
import { getStyle } from "../lib/styles";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "flux-matriz", "9-rico");
const SUBJECTS = [
  { id: "mistica", subject: "armadura mistica", style: "celestial", seed: 7101 },
  { id: "ossos", subject: "armadura de ossos com ombreiras de placa com caveira", style: "medieval", seed: 7202 },
  { id: "fogo", subject: "uma sword com chamas de fogo com detalhes ornamentais", style: "demoniaco", seed: 1101 },
  { id: "escudo", subject: "escudo de ferro com leão dourado", style: "medieval", seed: 4404 },
];

(async () => {
  const provider = getProvider();
  const C = 192, parts: sharp.OverlayOptions[] = [];
  for (let r = 0; r < SUBJECTS.length; r++) {
    const s = SUBJECTS[r], style = getStyle(s.style), effect = wantsEffect(s.subject);
    const headWeapon = WEAPON.test(toEnglish(s.subject));
    const sheet = await freeSheetOptions(provider, style, s.subject, s.seed, 4, [], effect, headWeapon, async (n, raw) => writeFileSync(join(OUT, n), raw));
    const imgs = sheet.map((o) => o.big);
    for (let i = 0; i < 2; i++) {
      const guide = await pickMold(s.subject, s.seed + 50 + i, 64, { shape: shapeTest(s.subject), greyMetal: true });
      const bg = guide?.bg ?? bgForSubject(s.subject);
      const raw = await provider.generate({
        prompt: freePrompt(style, s.subject, bg, moldCategory(s.subject)),
        ...(guide ? { reference: guide.png, denoise: 0.95 } : {}),
        hint: { type: "item", pieceKey: "item/1", subject: s.subject, palette: [], seed: s.seed + i * 101 },
      });
      writeFileSync(join(OUT, `${s.id}-unico${i + 1}-cru.png`), raw);
      imgs.push(nativeConvert(await decode(raw, 1024), bg, 64, effect));
    }
    for (let c = 0; c < imgs.length; c++) {
      const png = await encodePng(imgs[c]);
      writeFileSync(join(OUT, `${s.id}-${c < 4 ? "prancha" + (c + 1) : "unico" + (c - 3)}-64.png`), png);
      parts.push({ input: await sharp(png).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: c * C + (c >= 4 ? 24 : 0), top: r * C });
    }
    console.log(s.id, "ok");
  }
  await sharp({ create: { width: 6 * C + 24, height: SUBJECTS.length * C, channels: 4, background: "#3c3c42" } }).composite(parts).png().toFile(join(OUT, "prancha.png"));
  console.log("fim");
})().catch((e) => { console.error(e); process.exit(1); });
