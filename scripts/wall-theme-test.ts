/** Teste das paredes temáticas imaginadas pelo Flux (dez/2026): 3 versões, peças H, V, canto e janela. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { composeWallsFromPainted, paintHFromFace } from "../lib/pixel/walls";
import { processTexture } from "../lib/pixel/postprocess";
import { getStyle, hexToRgb } from "../lib/styles";
import { toEnglish } from "../lib/translate";
import { wallConcepts, wallFacePrompt } from "../lib/wallThemes";
import { decode, encodePng } from "../lib/server/codec";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "parede-natal");
const subject = process.argv[2] ?? "parede de natal";
const tag = process.argv[3] ?? "v";
const seed = Number(process.argv[4] ?? 11);
(async () => {
  const provider = getProvider(), style = getStyle("medieval");
  const concepts = wallConcepts(toEnglish(subject), seed, 3);
  const C = 192, parts: sharp.OverlayOptions[] = [];
  for (let i = 0; i < concepts.length; i++) {
    const raw = await provider.generate({ prompt: wallFacePrompt(style, concepts[i]), hint: { type: "wall", pieceKey: "face", subject: concepts[i], palette: style.palette, seed: seed + i * 101 } });
    writeFileSync(join(OUT, `${tag}${i}-cru.png`), raw);
    const face = processTexture(await decode(raw, 1024), style.palette.map(hexToRgb), 32, { zoom: 1.18 });
    const pieces = composeWallsFromPainted(paintHFromFace(face.image, face.palette), face.palette);
    const keys = ["h", "v", "corner", "window_h"];
    for (let k = 0; k < keys.length; k++) parts.push({ input: await sharp(await encodePng(pieces[keys[k]])).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: k * C, top: i * C });
    console.log(i, concepts[i]);
  }
  await sharp({ create: { width: 4 * C, height: 3 * C, channels: 4, background: "#4b6b3a" } }).composite(parts).png().toFile(join(OUT, `${tag}-versoes.png`));
})().catch((e) => { console.error(e); process.exit(1); });
