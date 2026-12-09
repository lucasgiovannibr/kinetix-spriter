/** Piso repetível no Flux: salva os passos e um mosaico com os 4 tiles misturados ao acaso.
 *  Uso: tsx --env-file=.env.local scripts/ground-seamless-test.ts "<ideia>" <tag> <seed> */
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
import { comfyProvider } from "../lib/server/providers/comfy";
import { seamlessGround } from "../lib/server/seamless";
import { groundFacePrompt } from "../lib/wallThemes";
import { getStyle, hexToRgb } from "../lib/styles";
import { processTexture, seamlessTiles } from "../lib/pixel/postprocess";
import { decode, encodePng } from "../lib/server/codec";
import { crop } from "../lib/pixel/image";
(async () => {
  const [idea, tag, seedS] = process.argv.slice(2), seed = Number(seedS) || 1, dir = "testes-ia/piso-emenda";
  mkdirSync(dir, { recursive: true });
  const style = getStyle("medieval");
  const raw = await seamlessGround(comfyProvider(), { prompt: groundFacePrompt(style, idea), hint: { type: "ground", pieceKey: "ground/0", subject: idea, palette: style.palette, seed } });
  writeFileSync(`${dir}/${tag}-final.png`, raw);
  const { image: t } = processTexture(await decode(raw, 512), style.palette.map(hexToRgb), 64, { smooth: false, flatten: true, wrap: true });
  const tiles = seamlessTiles([crop(t,0,0,32,32), crop(t,32,0,32,32), crop(t,0,32,32,32), crop(t,32,32,32,32)], seed, [1, 3]);
  const C = 64, N = 8, parts: sharp.OverlayOptions[] = [];
  let r = seed;
  for (let k = 0; k < N * N; k++) { r = (r * 1103515245 + 12345) >>> 0; parts.push({ input: await sharp(await encodePng(tiles[(r >>> 16) % 4])).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: (k % N) * C, top: Math.floor(k / N) * C }); }
  await sharp({ create: { width: N * C, height: N * C, channels: 4, background: "#000" } }).composite(parts).png().toFile(`${dir}/${tag}-mosaico.png`);
})();
