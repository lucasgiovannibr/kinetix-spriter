/** Prévia das paredes geradas (textura mock) montadas num mapa, para comparar com o cliente. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { composeWalls } from "../lib/pixel/walls";
import { processTexture } from "../lib/pixel/postprocess";
import { createImage, setPx, getPx, type RGBA } from "../lib/pixel/image";
import { getStyle, hexToRgb } from "../lib/styles";
import { decode, encodePng } from "../lib/server/codec";
import { mockProvider } from "../lib/server/providers/mock";

async function main() {
  const style = getStyle("medieval");
  const palette = style.palette.map(hexToRgb);
  const raw = await mockProvider().generate({ prompt: "", hint: { type: "wall", pieceKey: "wall/h", subject: "stone wall", palette: style.palette, seed: 7 } });
  const tex = processTexture(await decode(raw, 512), palette, 64);
  const pieces = composeWalls(tex.image, tex.palette);
  const W = 17, H = 12;
  const map = createImage(W * 32, H * 32);
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) setPx(map, x, y, 74 + ((x ^ y) & 4), 107, 58, 255);
  const cells: Record<string, string> = {};
  // sala: canto NO = poste, topo = H, esquerda = V, canto SE = corner
  const walls = new Set<string>();
  for (let x = 1; x <= 5; x++) { walls.add(`${x},1`); walls.add(`${x},5`); }
  for (let y = 1; y <= 5; y++) { walls.add(`1,${y}`); walls.add(`5,${y}`); }
  
  for (const k of walls) {
    const [x, y] = k.split(",").map(Number);
    const w = walls.has(`${x - 1},${y}`), n = walls.has(`${x},${y - 1}`);
    cells[k] = w && n ? "corner" : w ? "h" : n ? "v" : "pillar";
  }
  cells["3,1"] = "window_h"; cells["1,3"] = "window_v"; cells["5,3"] = "arch_v";
  cells["3,5"] = "door_default_closed_h"; cells["1,4"] = "door_locked_open_v"; cells["4,1"] = "door_experience_closed_h"; cells["5,2"] = "door_house_closed_v";
  const order = Object.keys(cells).sort((a, b) => { const [ax, ay] = a.split(",").map(Number); const [bx, by] = b.split(",").map(Number); return ay - by || ax - bx; });
  const blit = (img: RGBA, x: number, y: number) => {
    const ox = x * 32 + 32 - img.w, oy = y * 32 + 32 - img.h;
    for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) {
      const p = getPx(img, i, j); if (p[3] && ox + i >= 0 && oy + j >= 0) setPx(map, ox + i, oy + j, p[0], p[1], p[2], 255);
    }
  };
  for (const k of order) { const [x, y] = k.split(",").map(Number); blit(pieces[cells[k]], x, y); }
  // fileira com as 8 peças soltas
  Object.keys(pieces).forEach((k, i) => blit(pieces[k], 1 + (i % 8) * 2, 7 + Math.floor(i / 8) * 2));
  console.log(Object.keys(pieces).join(" "));
  const out = join(__dirname, "out"); 
  await sharp(await encodePng(map)).resize(map.w * 3, map.h * 3, { kernel: "nearest" }).toFile(join(out, "walls-map.png"));
  console.log("ok", join(out, "walls-map.png"));
}
main();
