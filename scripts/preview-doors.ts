/** Prancha ampliada das 16 portas (textura mock) para conferir os detalhes. */
import { join } from "node:path";
import sharp from "sharp";
import { composeWalls, DOOR_KEYS } from "../lib/pixel/walls";
import { processTexture } from "../lib/pixel/postprocess";
import { getStyle, hexToRgb } from "../lib/styles";
import { decode, encodePng } from "../lib/server/codec";
import { mockProvider } from "../lib/server/providers/mock";

async function main() {
  const styleId = process.argv[2] ?? "medieval";
  const style = getStyle(styleId);
  const raw = await mockProvider().generate({ prompt: "", hint: { type: "wall", pieceKey: "wall/h", subject: "stone wall", palette: style.palette, seed: 7 } });
  const tex = processTexture(await decode(raw, 512), style.palette.map(hexToRgb), 64);
  const pieces = composeWalls(tex.image, tex.palette);
  const S = 4, cell = 64 * S + 8;
  const tiles = await Promise.all(DOOR_KEYS.map(async (k) => sharp(await encodePng(pieces[k])).resize(64 * S, 64 * S, { kernel: "nearest" }).png().toBuffer()));
  const file = join(__dirname, "out", `doors-${styleId}.png`);
  await sharp({ create: { width: cell * 8, height: cell * 2, channels: 4, background: { r: 74, g: 107, b: 58, alpha: 1 } } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % 8) * cell, top: Math.floor(i / 8) * cell })))
    .png().toFile(file);
  console.log(DOOR_KEYS.join(" "), "\nok", file);
}
main();
