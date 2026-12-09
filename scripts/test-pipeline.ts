/**
 * Teste rápido do pipeline com o provedor mock: gera um set de cada tipo,
 * confere as regras e salva os PNGs em scripts/out para inspeção visual.
 *   npm run test:pipeline
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generate } from "../lib/server/generate";
import type { GenerateRequest } from "../lib/types";

process.env.IMAGE_PROVIDER = "mock";

const cases: GenerateRequest[] = [
  { type: "item", styleId: "medieval", subject: "espada de ferro", options: 2 },
  { type: "item", styleId: "demoniaco", subject: "poção de vida", options: 1 },
  { type: "stackable", styleId: "medieval", subject: "moedas de ouro" },
  { type: "ground", styleId: "medieval", subject: "grama" },
  { type: "wall", styleId: "medieval", subject: "pedra" },
];

const outDir = join(__dirname, "out");
mkdirSync(outDir, { recursive: true });

async function main() {
let failed = 0;
for (const c of cases) {
  const t0 = Date.now();
  const res = await generate(c);
  const sprites = res.sets.flatMap((s) => s.sprites);
  const bad = sprites.filter((s) => !s.validation.ok);
  console.log(`${c.type.padEnd(10)} ${c.subject.padEnd(16)} ${sprites.length} sprites, ${bad.length} com problema (${Date.now() - t0} ms)`);
  for (const s of bad) console.log(`   ✗ ${s.key}: ${s.validation.issues.join(" ")}`);
  failed += bad.length;
  for (const s of sprites) {
    const name = `${c.type}-${s.key.replace(/\//g, "_")}-${s.id.slice(0, 4)}.png`;
    writeFileSync(join(outDir, name), Buffer.from(s.png.split(",")[1], "base64"));
  }
}
console.log(failed ? `\n${failed} sprites reprovadas.` : "\nTodas as sprites passaram na validação.");
process.exit(failed ? 1 : 0);
}

main();
