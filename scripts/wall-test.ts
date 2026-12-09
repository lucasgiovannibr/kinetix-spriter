/** Teste da parede com tema (dez/2026): guarda a pintura crua da IA e a peça H convertida. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { scaleNearest } from "../lib/pixel/image";
import { composeWallsFromPainted, processPaintedWall, renderWallGuide } from "../lib/pixel/walls";
import { wallPaintPrompt } from "../lib/prompt";
import { stripTheme, wallDecorFor } from "../lib/pixel/wallDecor";
import { toEnglish } from "../lib/translate";
import { getStyle, hexToRgb } from "../lib/styles";
import { encodePng, decode } from "../lib/server/codec";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", "parede-natal");
const subject = process.argv[2] ?? "parede de pedra com elementos de natal";
const tag = process.argv[3] ?? "a";
(async () => {
  const provider = getProvider(), style = getStyle("medieval");
  const { guide, depth } = renderWallGuide();
  const prompt = wallPaintPrompt(style, subject);
  const raw = await provider.paintGuide!({ prompt, guide: await encodePng(scaleNearest(guide, 16)), depth: await encodePng(scaleNearest(depth, 16)), seed: 4242, subject: wallDecorFor(toEnglish(subject)) ? stripTheme(toEnglish(subject)) : toEnglish(subject) });
  writeFileSync(join(OUT, `${tag}-cru.png`), raw);
  const { image, palette } = processPaintedWall(await decode(raw, 1024), style.palette.map(hexToRgb));
  const pieces = composeWallsFromPainted(image, palette, wallDecorFor(toEnglish(subject)));
  // as peças lado a lado, ampliadas 4×
  const keys = Object.keys(pieces), C = 64 * 4, parts: sharp.OverlayOptions[] = [];
  for (let i = 0; i < keys.length; i++) parts.push({ input: await sharp(await encodePng(pieces[keys[i]])).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: (i % 8) * C, top: Math.floor(i / 8) * C });
  await sharp({ create: { width: 8 * C, height: Math.ceil(keys.length / 8) * C, channels: 4, background: "#4b6b3a" } }).composite(parts).png().toFile(join(OUT, `${tag}-pecas.png`));
  console.log(prompt.length, Object.keys(pieces).length);
})().catch((e) => { console.error(e); process.exit(1); });
