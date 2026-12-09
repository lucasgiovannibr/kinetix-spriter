/**
 * Modo livre pelo LoRA Tibia (sem molde): pedidos com forma/efeito que o molde ignora.
 * Grava testes-ia/lora-livre/: cru, sprite e prancha (cru | sprite, 2 sementes por pedido).
 *
 *   npx tsx --env-file=.env.local scripts/lora-free-test.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { comfyProvider } from "../lib/server/providers/comfy";
import { decode, encodePng } from "../lib/server/codec";
import { fitBlackBg } from "../lib/server/fit";
import { processOnGrid } from "../lib/pixel/postprocess";
import { getStyle, hexToRgb } from "../lib/styles";

const OUT = join(__dirname, "..", "testes-ia", "lora-livre");
const SUBJECTS = [
  "espada de fogo",
  "capacete de aço com chifres",
  "machado de lâmina dupla curva",
  "escudo triangular de ouro",
  "cajado com uma caveira no topo",
  "armadura de ossos de dragão",
];
const SEEDS = [11, 222];

async function main() {
  mkdirSync(OUT, { recursive: true });
  const provider = comfyProvider();
  if (!provider.tibiaSprite) throw new Error("LoRA Tibia desligado (COMFY_TIBIA_LORA)");
  const palette = getStyle("medieval").palette.map(hexToRgb);
  const tiles: { raw: Buffer; sprite: Buffer }[] = [];
  for (const subject of SUBJECTS)
    for (const seed of SEEDS) {
      const t0 = Date.now();
      const raw = await provider.tibiaSprite({ subject, seed });
      const fitted = await fitBlackBg(await decode(raw, 1024));
      const { image, validation } = processOnGrid(fitted, palette.slice(), 32, "magenta");
      const sprite = await encodePng(image);
      const name = `${subject.replace(/\s+/g, "_")}-${seed}`;
      writeFileSync(join(OUT, `${name}-cru.png`), raw);
      writeFileSync(join(OUT, `${name}.png`), sprite);
      tiles.push({ raw, sprite });
      console.log(`✓ ${name} ${((Date.now() - t0) / 1000).toFixed(0)}s ${validation.style?.warnings.length ?? 0} avisos de estilo`);
    }
  const cell = 136, cols = SEEDS.length * 2;
  const comp = await Promise.all(
    tiles.flatMap((t, i) => [
      sharp(t.raw).resize(128, 128).png().toBuffer().then((input) => ({ input, left: 8 + ((i % SEEDS.length) * 2) * cell, top: 8 + Math.floor(i / SEEDS.length) * cell })),
      sharp(t.sprite).resize(128, 128, { kernel: "nearest" }).png().toBuffer().then((input) => ({ input, left: 8 + ((i % SEEDS.length) * 2 + 1) * cell, top: 8 + Math.floor(i / SEEDS.length) * cell })),
    ]),
  );
  await sharp({ create: { width: cols * cell + 8, height: SUBJECTS.length * cell + 8, channels: 4, background: { r: 74, g: 107, b: 58, alpha: 1 } } })
    .composite(comp)
    .png()
    .toFile(join(OUT, "prancha.png"));
  console.log(`Resultados em ${OUT}`);
}
main();
