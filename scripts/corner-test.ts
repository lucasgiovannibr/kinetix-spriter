/** Canto (┘) e V com uma frente desenhada de listras, para ver a emenda. Uso: tsx scripts/corner-test.ts <saida.png> */
import sharp from "sharp";
import { composeWallsFromPainted, paintHFromFace } from "../lib/pixel/walls";
import { createImage, setPx, type RGB } from "../lib/pixel/image";
import { encodePng } from "../lib/server/codec";
(async () => {
  const face = createImage(32, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const plank = Math.floor(y / 4) % 2, edge = y % 4 === 0;
    const c: RGB = edge ? [150, 110, 40] : plank ? [250, 214, 90] : [236, 196, 70];
    const flower = (x * 7 + y * 3) % 23 === 0;
    setPx(face, x, y, flower ? 230 : c[0], flower ? 120 : c[1], flower ? 150 : c[2], 255);
  }
  const pal: RGB[] = [[150, 110, 40], [250, 214, 90], [236, 196, 70], [230, 120, 150]];
  const pieces = composeWallsFromPainted(paintHFromFace(face, pal), pal);
  const C = 256, parts: sharp.OverlayOptions[] = [];
  ["corner", "v", "h", "pillar"].forEach(() => 0);
  const keys = ["corner", "v", "h", "pillar"];
  for (let k = 0; k < keys.length; k++) parts.push({ input: await sharp(await encodePng(pieces[keys[k]])).resize(C, C, { kernel: "nearest" }).png().toBuffer(), left: k * C, top: 0 });
  await sharp({ create: { width: keys.length * C, height: C, channels: 4, background: "#4b6b3a" } }).composite(parts).png().toFile(process.argv[2]);
})();
