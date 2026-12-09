/**
 * QA de forma (lib/pixel/shapeCheck.ts) em lote, sem chamar a IA.
 *
 *   npx tsx scripts/shape-check.ts <pasta>   sprites prontas; subpastas item_<categoria>/ ou outfit/
 *   npx tsx scripts/shape-check.ts --raw     imagens cruas da IA em testes-ia/local/raw (item-mold-*),
 *                                            passadas pelo pipeline e checadas pela categoria do nome
 *
 * Use a primeira forma com sprites do cliente para calibrar: elas devem passar quase todas.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { processOnGrid } from "../lib/pixel/postprocess";
import { checkShape } from "../lib/pixel/shapeCheck";
import { decode } from "../lib/server/codec";
import { ITEM_SPECS, SPECS, itemSpec, type SpriteSpec } from "../lib/spec";
import { STYLES, hexToRgb } from "../lib/styles";
import type { RGBA } from "../lib/pixel/image";

const tally = new Map<string, { n: number; ok: number; msgs: Map<string, number> }>();

function record(group: string, img: RGBA, spec: SpriteSpec, scale = 1, name = "") {
  const rep = checkShape(img, spec, scale);
  if (!rep) return;
  const t = tally.get(group) ?? { n: 0, ok: 0, msgs: new Map() };
  t.n++;
  if (!rep.warnings.length) t.ok++;
  for (const w of rep.warnings) {
    const k = w.replace(/\(.*?\)/g, "").trim(); // agrupa sem os números
    t.msgs.set(k, (t.msgs.get(k) ?? 0) + 1);
  }
  tally.set(group, t);
  if (name && rep.warnings.length) console.log(`  ${name}: ${rep.warnings.join(" | ")}`);
}

function specForDir(dir: string): SpriteSpec | undefined {
  if (dir === "outfit") return SPECS.outfit;
  if (dir.startsWith("item_")) return ITEM_SPECS[dir.slice(5)];
  return SPECS[dir];
}

async function finished(root: string) {
  for (const dir of readdirSync(root)) {
    const path = join(root, dir);
    if (!statSync(path).isDirectory()) continue;
    const spec = specForDir(dir);
    if (!spec) {
      console.log(`(sem spec para ${dir}, pulando)`);
      continue;
    }
    for (const f of readdirSync(path).filter((f) => f.endsWith(".png"))) {
      const img = await decode(readFileSync(join(path, f)), 4096);
      record(dir, img, spec, img.w / spec.canvas[0]);
    }
  }
}

async function raw() {
  const RAW = join(__dirname, "..", "testes-ia", "local", "raw");
  const palette = STYLES[0].palette.map(hexToRgb);
  for (const f of readdirSync(RAW).filter((f) => f.startsWith("item-mold-") && f.endsWith(".png"))) {
    const subject = basename(f, ".png").replace(/^item-mold-[a-z]+_/, "").replace(/-\d+$/, "").replace(/_/g, " ");
    const spec = itemSpec(subject);
    const { image } = processOnGrid(await decode(readFileSync(join(RAW, f)), 1024), palette, 32, "magenta");
    record(spec.id, image, spec, 1, subject);
  }
}

async function main() {
  const arg = process.argv[2];
  if (!arg) throw new Error("Uso: npx tsx scripts/shape-check.ts <pasta> | --raw");
  await (arg === "--raw" ? raw() : finished(arg));
  let n = 0, ok = 0;
  console.log("\ngrupo                     aprovadas");
  for (const [g, t] of [...tally].sort()) {
    n += t.n;
    ok += t.ok;
    const top = [...t.msgs].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([m, c]) => `${c}× ${m}`).join("; ");
    console.log(`${g.padEnd(26)}${`${t.ok}/${t.n}`.padEnd(8)} ${top}`);
  }
  console.log(`\nTotal: ${ok}/${n} sem aviso (${Math.round((100 * ok) / Math.max(1, n))}%).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
