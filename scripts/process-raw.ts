/**
 * Processa imagens geradas FORA do app (ex.: no site da fal.ai) com o mesmo pipeline do app.
 *
 *   npm run process:raw            (lê testes-ia/entrada, grava em testes-ia/resultado)
 *
 * Nome do arquivo = <número>-<tipo>-<estilo>.png|jpg|webp, onde tipo é:
 *   item | ground | wall | wallpaint | stack1 | stack25
 * Ex.: 01-item-medieval.png, 05-ground-medieval.jpg
 * - wall: textura de alvenaria, aplicada na peça H;
 * - wallpaint: molde da parede (npm run wall:guide) repintado pela IA.
 *
 * Para cada imagem gera a sprite final e uma prancha "antes x depois" ampliada.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { generateBorders } from "../lib/pixel/borders";
import { crop, type RGBA } from "../lib/pixel/image";
import { processObject, processTexture, TEXTURE_OPTS, validateSprite } from "../lib/pixel/postprocess";
import { getStyle, hexToRgb } from "../lib/styles";
import { TEMPLATES, itemFill } from "../lib/templates";
import { cases } from "./test-cases";
import { cases as lote1 } from "./test-cases-lote1";
import { composeWallsFromPainted, paintHFromTexture, processPaintedWall } from "../lib/pixel/walls";
import { decode, encodePng } from "../lib/server/codec";

const ROOT = join(__dirname, "..");
const IN = join(ROOT, "testes-ia", "entrada");
const OUT = join(ROOT, "testes-ia", "resultado");

async function big(img: RGBA, scale: number) {
  return sharp(await encodePng(img)).resize(img.w * scale, img.h * scale, { kernel: "nearest" }).png().toBuffer();
}

async function sheet(rawBuf: Buffer, sprites: RGBA[], file: string) {
  const raw = await sharp(rawBuf).resize(256, 256, { fit: "contain", background: "#202228" }).png().toBuffer();
  // 32 px → ×4, 64 px → ×2: toda célula cabe em 128 px
  const tiles = await Promise.all(sprites.map((s) => big(s, Math.max(1, Math.floor(128 / Math.max(s.w, s.h))))));
  const cols = Math.min(tiles.length > 8 ? 6 : 4, tiles.length);
  const rows = Math.ceil(tiles.length / cols);
  const W = 256 + 24 + cols * 136;
  const H = Math.max(256, rows * 136) + 16;
  await sharp({ create: { width: W, height: H, channels: 4, background: { r: 74, g: 107, b: 58, alpha: 1 } } })
    .composite([
      { input: raw, left: 8, top: 8 },
      ...tiles.map((t, i) => ({ input: t, left: 256 + 24 + (i % cols) * 136, top: 8 + Math.floor(i / cols) * 136 })),
    ])
    .png()
    .toFile(join(OUT, file));
}

async function main() {
  if (!existsSync(IN)) {
    mkdirSync(IN, { recursive: true });
    console.log(`Pasta criada: ${IN}\nColoque as imagens lá e rode de novo.`);
    return;
  }
  mkdirSync(OUT, { recursive: true });
  const files = readdirSync(IN).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort();
  if (!files.length) return console.log(`Nenhuma imagem em ${IN}`);

  for (const f of files) {
    const m = f.match(/^(\d+)-(item|ground|wallpaint|wall|wall_h|wall_v|stack\d+)-([a-z]+)\./i);
    if (!m) {
      console.log(`✗ ${f}: nome fora do padrão <número>-<tipo>-<estilo>.png`);
      continue;
    }
    const [, num, type, styleId] = m;
    const style = getStyle(styleId);
    const palette = style.palette.map(hexToRgb);
    const rawBuf = readFileSync(join(IN, f));
    const base = f.replace(/\.[^.]+$/, "");
    const results: RGBA[] = [];
    const notes: string[] = [];

    if (type === "ground") {
      const { image: tex, palette: texPal } = processTexture(await decode(rawBuf, 512), palette, 64, TEXTURE_OPTS.ground);
      const tiles = [crop(tex, 0, 0, 32, 32), crop(tex, 32, 0, 32, 32), crop(tex, 0, 32, 32, 32), crop(tex, 32, 32, 32, 32)];
      const borders = generateBorders(tiles[0], texPal, Number(num));
      results.push(...tiles, borders.edge_n, borders.outer_ne, borders.inner_ne);
      // Costura: o piso repetido 3x3 mostra se a textura emenda sem linha visível.
      const seam: RGBA = { w: 96, h: 96, data: new Uint8ClampedArray(96 * 96 * 4) };
      for (let y = 0; y < 96; y++)
        for (let x = 0; x < 96; x++) {
          const t = tiles[((y >> 5) % 2) * 2 + ((x >> 5) % 2)];
          const i = ((y % 32) * 32 + (x % 32)) * 4;
          seam.data.set(t.data.subarray(i, i + 4), (y * 96 + x) * 4);
        }
      writeFileSync(join(OUT, `${base}-costura.png`), await big(seam, 3));
      for (const t of tiles) {
        const v = validateSprite(t, texPal, { fullCoverage: true });
        if (!v.ok) notes.push(...v.issues);
      }
    } else if (type === "wallpaint") {
      const { image: painted, palette: pal } = processPaintedWall(await decode(rawBuf, 1024), palette);
      results.push(...Object.values(composeWallsFromPainted(painted, pal)));
    } else if (type.startsWith("wall")) {
      const { image: tex, palette: texPal } = processTexture(await decode(rawBuf, 512), palette, 64, TEXTURE_OPTS.wall);
      results.push(...Object.values(composeWallsFromPainted(paintHFromTexture(tex, texPal), texPal)));
    } else {
      const count = Number(type.replace("stack", "")) || 0;
      const subject = [...lote1, ...cases].find((c) => c[0] === base)?.[3] ?? "";
      const fill = count ? TEMPLATES.stackable.pieces.find((p) => p.key === `stack/${count}`)?.fill : itemFill(subject);
      const { image, validation } = processObject(await decode(rawBuf), palette, { width: 32, height: 32, outline: true, fill });
      results.push(image);
      if (!validation.ok) notes.push(...validation.issues);
    }

    for (let i = 0; i < results.length; i++) writeFileSync(join(OUT, `${base}-sprite${i + 1}.png`), await encodePng(results[i]));
    await sheet(rawBuf, results, `${base}-prancha.png`);
    console.log(`${notes.length ? "⚠" : "✓"} ${f}${notes.length ? ": " + notes.join(" ") : ""}`);
  }
  console.log(`\nResultados em ${OUT}`);
}

main();
