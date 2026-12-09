/** Teste dos outfits de personagem conhecido (Papai Noel etc.): folha crua + 4 direções ampliadas. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { encodePng } from "../lib/server/codec";
import { generateOutfit, OUTFIT_DIRS } from "../lib/server/outfit";
import { getStyle } from "../lib/styles";
import { getProvider } from "../lib/server/providers";

const OUT = join(__dirname, "..", "testes-ia", process.env.TEST_OUT ?? "outfit-tema");
const subject = process.argv[2] ?? "Santa Claus";
const seed = Number(process.argv[3] ?? 777);
(async () => {
  const style = getStyle("medieval");
  const res = await generateOutfit({ provider: getProvider(), style, subject, palette: [], paletteHex: style.palette, seed });
  const tag = `${subject.replace(/\W+/g, "-")}-${res.mold}-${seed}${process.env.OUTFIT_UPRIGHT === "on" ? "" : "-inclinado"}${process.env.OUTFIT_STYLE === "pixel" ? "-pixel" : ""}${process.env.OUTFIT_FRONT === "on" ? "-frente" : ""}`;
  writeFileSync(join(OUT, `${tag}-cru.png`), await sharp(res.raw).resize(512).png().toBuffer());
  const tiles = await Promise.all(OUTFIT_DIRS.map(async (d, i) => ({
    input: await sharp(await encodePng(res.dirs[d])).resize(256, 256, { kernel: "nearest" }).png().toBuffer(), left: i * 256, top: 0,
  })));
  await sharp({ create: { width: 1024, height: 256, channels: 4, background: "#2a2a2a" } }).composite(tiles).png().toFile(join(OUT, `${tag}.png`));
  console.log(tag);
})().catch((e) => { console.error(e); process.exit(1); });
