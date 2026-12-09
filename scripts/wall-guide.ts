/**
 * Gera o molde da parede para pintar com IA fora do app (ex.: no site da fal.ai):
 *
 *   npm run wall:guide
 *
 * Grava em testes-ia/:
 * - molde-parede.png               1024×1024: imagem inicial (image_url) e controle "canny";
 * - molde-parede-profundidade.png  1024×1024: controle "depth".
 * O resultado da IA vai para testes-ia/entrada como <nº>-wallpaint-<estilo>.png e passa por
 * npm run process:raw, que deriva as 24 peças.
 *
 * Também faz um teste de ida e volta (sem IA): H pintada pela textura mock → ampliada e borrada
 * como uma IA entregaria → processPaintedWall → 24 peças, em scripts/out/wall-roundtrip.png.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { createImage, getPx, scaleNearest, setPx, type RGBA } from "../lib/pixel/image";
import { processTexture, TEXTURE_OPTS } from "../lib/pixel/postprocess";
import { composeWallsFromPainted, paintHFromTexture, processPaintedWall, renderWallGuide } from "../lib/pixel/walls";
import { wallPaintPrompt } from "../lib/prompt";
import { getStyle, hexToRgb } from "../lib/styles";
import { decode, encodePng } from "../lib/server/codec";
import { mockProvider } from "../lib/server/providers/mock";

const ROOT = join(__dirname, "..");

async function main() {
  const { guide, depth } = renderWallGuide();
  const dir = join(ROOT, "testes-ia");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "molde-parede.png"), await encodePng(scaleNearest(guide, 16)));
  writeFileSync(join(dir, "molde-parede-profundidade.png"), await encodePng(scaleNearest(depth, 16)));
  const style = getStyle(process.argv[2] || "medieval");
  console.log(`Moldes em testes-ia/. Prompt sugerido:\n\n${wallPaintPrompt(style, process.argv[3] || "grey castle stone blocks")}\n`);

  // ida e volta sem IA
  const palette = style.palette.map(hexToRgb);
  const raw = await mockProvider().generate({ prompt: "", hint: { type: "wall", pieceKey: "wall/h", subject: "stone wall", palette: style.palette, seed: 7 } });
  const tex = processTexture(await decode(raw, 512), palette, 64, TEXTURE_OPTS.wall);
  const h = paintHFromTexture(tex.image, tex.palette);
  const fake = createImage(64, 64);
  const g = renderWallGuide().guide;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const p = getPx(h, x, y);
    const c = p[3] ? p : getPx(g, x, y);
    setPx(fake, x, y, c[0], c[1], c[2], 255);
  }
  const aiLike = await sharp(await encodePng(scaleNearest(fake, 16))).blur(3).png().toBuffer();
  const back = processPaintedWall(await decode(aiLike, 1024), palette);
  const pieces = composeWallsFromPainted(back.image, back.palette);
  const keys = Object.keys(pieces);
  const sheet = createImage(8 * 66, Math.ceil(keys.length / 8) * 66);
  for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) setPx(sheet, x, y, 74, 107, 58, 255);
  keys.forEach((k, i) => {
    const img: RGBA = pieces[k];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const p = getPx(img, x, y);
      if (p[3]) setPx(sheet, (i % 8) * 66 + x, Math.floor(i / 8) * 66 + y, p[0], p[1], p[2], 255);
    }
  });
  const out = join(__dirname, "out");
  mkdirSync(out, { recursive: true });
  await sharp(await encodePng(sheet)).resize(sheet.w * 2, sheet.h * 2, { kernel: "nearest" }).toFile(join(out, "wall-roundtrip.png"));
  console.log("Ida e volta em scripts/out/wall-roundtrip.png");
}
main();
