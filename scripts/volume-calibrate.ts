/**
 * Calibra a checagem de volume (lib/pixel/volumeCheck.ts): mede sprites de referência e imprime
 * os percentis de cada métrica. As faixas de lib/pixel/styleCheck.ts saem daqui.
 *
 *   npx tsx scripts/volume-calibrate.ts                 # itens e outfits do cliente (referencias-cliente/moldes)
 *   npx tsx scripts/volume-calibrate.ts <pasta> [nome]  # qualquer pasta de PNGs (ex.: exemplos do MagicPixel)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { decode } from "../lib/server/codec";
import { measureVolume, type VolumeMetrics } from "../lib/pixel/volumeCheck";

const MOLDES = join(__dirname, "..", "referencias-cliente", "moldes");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : f.toLowerCase().endsWith(".png") ? [p] : [];
  });
}

async function report(name: string, files: string[]) {
  const all: VolumeMetrics[] = [];
  for (const f of files) all.push(measureVolume(await decode(readFileSync(f), 4096)));
  const keys = Object.keys(all[0]) as (keyof VolumeMetrics)[];
  const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
  console.log(`\n${name}: ${all.length} sprites`);
  console.log("métrica".padEnd(16), "p10".padStart(7), "p25".padStart(7), "mediana".padStart(8), "p75".padStart(7), "p90".padStart(7));
  for (const k of keys) {
    const v = all.map((m) => m[k]);
    console.log(k.padEnd(16), ...[0.1, 0.25, 0.5, 0.75, 0.9].map((p, i) => String(pct(v, p)).padStart(i === 2 ? 8 : 7)));
  }
}

async function main() {
  if (process.argv[2]) return report(process.argv[3] ?? process.argv[2], walk(process.argv[2]));
  const files = walk(MOLDES);
  const isOutfit = (f: string) => /[\\/]outfit[\\/]/.test(f);
  await report("ITENS do cliente", files.filter((f) => !isOutfit(f)));
  await report("OUTFITS do cliente (só as 4 direções paradas)", files.filter((f) => isOutfit(f) && !/[\\/]walk[\\/]/.test(f)));
}
main();
