/**
 * Roda os casos de teste pelo gerador do app (fornecedor do .env.local, ex.: IMAGE_PROVIDER=comfy)
 * e grava em testes-ia/local/:
 * - a imagem crua da IA (raw/);
 * - as sprites finais;
 * - uma prancha ampliada por caso.
 *
 *   npm run test:local            (todos os casos)
 *   npm run test:local -- 05 07   (só alguns)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { generate } from "../lib/server/generate";
import { cases } from "./test-cases";

const OUT = join(__dirname, "..", "testes-ia", "local");

async function main() {
  process.env.DEBUG_RAW_DIR = join(OUT, "raw");
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  for (const [name, type, styleId, subject] of cases) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    const t0 = Date.now();
    try {
      const res = await generate({ type, styleId, subject, options: Number(process.env.TEST_OPTIONS) || 1 });
      const sprites = res.sets.flatMap((s) => s.sprites);
      const bufs = sprites.map((s) => Buffer.from(s.png.slice(s.png.indexOf(",") + 1), "base64"));
      bufs.forEach((b, i) => writeFileSync(join(OUT, `${name}-${i + 1}.png`), b));
      // prancha: cada sprite ampliada para caber em 128 px, sobre grama
      const cell = 136;
      const cols = Math.min(sprites.length > 8 ? 6 : 4, sprites.length);
      const rows = Math.ceil(sprites.length / cols);
      const tiles = await Promise.all(
        sprites.map((s, i) => {
          // tira de andar: só o 1º quadro; sprites maiores que a célula (outfit 2×) são reduzidos
          const fw = s.frames ? s.width / s.frames : s.width;
          const img = s.frames ? sharp(bufs[i]).extract({ left: 0, top: 0, width: fw, height: s.height }) : sharp(bufs[i]);
          const side = Math.max(fw, s.height);
          const t = side > 128 ? 128 : side * Math.floor(128 / side);
          return img.resize(Math.round((fw * t) / side), Math.round((s.height * t) / side), { kernel: "nearest" }).png().toBuffer();
        }),
      );
      await sharp({ create: { width: cols * cell + 8, height: rows * cell + 8, channels: 4, background: { r: 74, g: 107, b: 58, alpha: 1 } } })
        .composite(tiles.map((t, i) => ({ input: t, left: 8 + (i % cols) * cell, top: 8 + Math.floor(i / cols) * cell })))
        .png()
        .toFile(join(OUT, `${name}-prancha.png`));
      const bad = sprites.filter((s) => !s.validation.ok);
      // checagem de estilo (docs/guia-sprites-tibia.md): métricas e avisos por sprite
      for (const s of sprites) if (s.validation.style) console.log(`   ${s.key.padEnd(18)} ${JSON.stringify(s.validation.style.metrics)}${s.validation.style.warnings.length ? "\n     ⚠ " + s.validation.style.warnings.join("\n     ⚠ ") : ""}`);
      console.log(`✓ ${name} (${((Date.now() - t0) / 1000).toFixed(0)} s, ${sprites.length} sprites${bad.length ? `, ${bad.length} com aviso` : ""})`);
    } catch (e) {
      console.log(`✗ ${name}: ${(e as Error).message}`);
    }
  }
  console.log(`\nResultados em ${OUT}`);
}
main();
