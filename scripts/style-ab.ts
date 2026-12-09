/**
 * Mede o estilo das sprites que o pipeline produz a partir das imagens cruas salvas da IA
 * (testes-ia/local/raw), sem chamar a IA. Serve para comparar antes/depois de mudar o pipeline.
 *
 *   npx tsx scripts/style-ab.ts [pasta-de-saída]
 *
 * Imprime as métricas de docs/guia-sprites-tibia.md (seção 8) e, se a pasta for dada, grava as
 * sprites ampliadas 4× lá.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { processOnGrid } from "../lib/pixel/postprocess";
import { checkStyle, type StyleMetrics } from "../lib/pixel/styleCheck";
import { decode, encodePng } from "../lib/server/codec";
import { STYLES, hexToRgb } from "../lib/styles";

const RAW = join(__dirname, "..", "testes-ia", "local", "raw");
const out = process.argv[2];

async function main() {
  if (out) mkdirSync(out, { recursive: true });
  const palette = STYLES[0].palette.map(hexToRgb);
  const files = readdirSync(RAW).filter((f) => f.startsWith("item-mold-") && f.endsWith(".png"));
  const all: StyleMetrics[] = [];
  let warned = 0;
  for (const f of files) {
    const img = await decode(readFileSync(join(RAW, f)), 1024);
    // fundo: cor do canto
    const [r, g, b] = img.data;
    const bg = g > 200 && r < 80 && b < 80 ? "green" : "magenta";
    const { image } = processOnGrid(img, palette, 32, bg);
    const rep = checkStyle(image, "item");
    all.push(rep.metrics);
    if (rep.warnings.length) warned++;
    console.log(f.replace(/^item-mold-|-\d+\.png$/g, "").padEnd(42), JSON.stringify(rep.metrics), rep.warnings.length ? "⚠ " + rep.warnings.join(" | ") : "");
    if (out) {
      const png = await sharp(await encodePng(image)).resize(128, 128, { kernel: "nearest" }).png().toBuffer();
      writeFileSync(join(out, f), png);
    }
  }
  const keys = Object.keys(all[0]) as (keyof StyleMetrics)[];
  const mean = Object.fromEntries(keys.map((k) => [k, Math.round((all.reduce((s, m) => s + m[k], 0) / all.length) * 10) / 10]));
  console.log(`\nMÉDIA de ${all.length} sprites (${warned} com aviso):`, JSON.stringify(mean));
}
main();
