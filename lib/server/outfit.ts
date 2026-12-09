import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { createImage, crop, setPx, type RGB, type RGBA } from "../pixel/image";
import { processOnGrid, processOutfit } from "../pixel/postprocess";
import { greyMetalMain, tintForSubject, tintImage, type Tint } from "../pixel/reference";
import { toEnglish } from "../translate";
import { paletteMood, type StylePreset } from "../styles";
import { decode, encodePng } from "./codec";
import { bgForSubject, type MoldBg } from "./moldes";
import type { ImageProvider } from "./providers/types";
import { transferWalk } from "./outfitWalk";
import { moldFace, stampFace, stampLimbs } from "../pixel/faceStamp";

/**
 * Outfit parado nas 4 direções (N, L, S, O), 64×64, já pintado (sem máscara de cor).
 *
 * Moldes: outfits de jogador do cliente local (python tools/client_ref/moldes_outfit.py), completos e
 * pintados com cores neutras. Uso só local: a IA repinta o molde com o tema pedido.
 *
 * As 4 direções vão numa folha 2×2 e a IA repinta tudo de uma vez: gerando cada direção separada,
 * a roupa, as cores e os detalhes mudavam de uma vista para outra.
 */
const MOLDS = join(process.cwd(), "referencias-cliente", "moldes");
/**
 * OUTFIT_BASE=neutral: manequim (só o corpo do outfit, sem addons, todo cinza; moldes_outfit.py --neutro).
 * A IA veste o que o texto pedir sem herdar chapéu, arma ou armadura do molde (o coelho da Páscoa saía
 * com o chapéu de chifres do Jester, o faraó com a armadura do Yalaharian).
 */
const neutralBase = () => process.env.OUTFIT_BASE === "neutral" && existsSync(join(MOLDS, "outfit_neutro"));
const CLEAN_BODIES = ["Citizen", "Hunter", "Knight", "Mage", "Noblewoman"];
const moldDir = () => join(MOLDS, neutralBase() ? "outfit_neutro" : "outfit");
export const OUTFIT_DIRS = ["N", "L", "S", "O"] as const;
// posição de cada direção na folha 2×2: frente (S) em cima-esquerda, onde a IA mais capricha
const CELL: Record<(typeof OUTFIT_DIRS)[number], [number, number]> = { S: [0, 0], L: [1, 0], O: [0, 1], N: [1, 1] };

// palavras do pedido → moldes de corpo parecido (sem palavra: sorteio entre todos)
const KINDS: [RegExp, string[]][] = [
  [/\b(mag[oa]|feiticeir[oa]|sorcerer|mage|wizard|bruxo|bruxa|warlock|necromante|necromancer)\b/i, ["Mage", "Wizard", "Summoner", "Elementalist"]],
  [/\b(druid[ae]?|xam[aã]|shaman)\b/i, ["Druid", "Shaman", "Mage"]],
  [/\b(cavaleiro|knight|guerreir[oa]|warrior|paladino|paladin|templ[aá]rio|gladiador)\b/i, ["Knight", "Warrior", "Warmaster", "Demon_Hunter"]],
  // (Demon_Hunter saiu: o capacete fechado virava cabeça de alienígena verde)
  [/\b(ca[cç]ador|hunter|arqueir[oa]|archer|ranger)\b/i, ["Hunter", "Wayfarer"]],
  [/\b(b[aá]rbaro|barbarian|viking|n[oó]rdico)\b/i, ["Barbarian", "Norsewoman", "Warrior"]],
  [/\b(assassin[oa]?|ninja|ladr[aã]o|thief|rogue)\b/i, ["Assassin", "Brotherhood", "Nightmare"]],
  [/\b(pirata|pirate)\b/i, ["Pirate"]],
  [/\b(nobre|noble|rei|king|rainha|queen|pr[ií]ncipe)\b/i, ["Noblewoman", "Newly_Wed", "Yalaharian"]],
];

/**
 * Personagens conhecidos (sem palavra de cor nem de classe no pedido): molde de silhueta parecida,
 * cor forçada no molde e descrição visual completa para a IA. Sem isso "Santa Claus" sorteava um
 * molde qualquer (caçador de capuz roxo), não tingia nada e a IA só repintava o molde com as cores dele.
 * keepGrey: o branco do molde (cabelo do Druid = barba) fica branco em vez de ganhar a cor.
 */
// bg: fundo-chave; roupa vermelha no fundo magenta perdia a calça no recorte (cor perto do fundo)
// denoise 0,82 (testes-ia/outfit-tema/comparar-moldes-901.png): com 0,65 o molde ainda mandava
// (sem barba, roupa do molde); o Citizen dá o Papai Noel com gorro, barba e debrum nas 4 direções
type OutfitTheme = { molds: string[]; tint: Tint; desc: string; bg: MoldBg; denoise?: number };
const THEME_DENOISE = 0.82;
const THEMES: [RegExp, OutfitTheme][] = [
  [
    /\b(mam[aã]e\s+noel|mrs\.?\s+claus|m[aã]e\s+noel)\b/i,
    {
      molds: ["Noblewoman", "Citizen"],
      tint: { hue: 0, sat: 0.75, keepGrey: true },
      bg: "green",
      desc: "Mrs. Claus, kind old lady with white hair in a bun, small round glasses, long red dress with thick white fur trim on the collar, cuffs and hem, white apron, red bonnet with white fur trim",
    },
  ],
  [
    /\b(pap[aá]i\s+noel|santa(\s+claus)?|father\s+christmas|noel)\b/i,
    {
      molds: ["Citizen", "Beggar"],
      tint: { hue: 0, sat: 0.8, keepGrey: true },
      bg: "green",
      desc: "Santa Claus, jolly plump old man with a big round belly, long fluffy pure white beard and white mustache covering the chin, rosy cheeks, bright red Santa hat with thick white fur trim and a white pom-pom hanging to the side, bright red coat with thick white fur trim on the collar, cuffs and down the front, wide black leather belt with a large gold buckle, red trousers, black boots",
    },
  ],
  [
    /\b(duende(\s+de\s+natal)?|christmas\s+elf|elf[oa]?\s+de\s+natal|santa'?s?\s+elf)\b/i,
    {
      molds: ["Jester", "Wayfarer"],
      tint: { hue: 120, sat: 0.6, keepHues: [0] },
      bg: "magenta",
      desc: "Christmas elf helper, small cheerful figure with pointy ears, green pointed hat with a red band and a bell on the tip, green tunic with red trim and red collar, red and white striped stockings, curled-toe green shoes with bells",
    },
  ],
  // Halloween e Páscoa
  [
    w("bruxa|witch|bruxa de halloween"),
    {
      molds: ["Mage", "Wizard"],
      tint: { hue: 275, sat: 0.45, light: 0.6 },
      bg: "green",
      desc: "Halloween witch, wild long black hair, pale skin, tall black pointed witch hat with a wide brim and a purple band, long black dress with a tattered hem, dark purple shawl, orange and purple striped stockings, black pointed boots",
    },
  ],
  [
    w("coelho da p[aá]scoa|easter bunny"),
    {
      molds: ["Jester", "Citizen"],
      tint: { hue: 320, sat: 0.35, keepGrey: true },
      bg: "green",
      desc: "Easter bunny costume, person in a fluffy white rabbit suit with two tall white bunny ears with pink inside, round white fluffy tail, pastel pink vest with a big yellow bow tie, white furry paws, carrying a small basket of colorful painted eggs",
    },
  ],
  [
    w("espantalho( de ab[oó]bora)?|scarecrow|jack o'? ?lantern|cabe[cç]a de ab[oó]bora|pumpkin head"),
    {
      molds: ["Beggar", "Wayfarer"],
      tint: { hue: 28, sat: 0.7, light: 0.85 },
      bg: "green",
      desc: "Halloween pumpkin-headed scarecrow, carved orange jack-o'-lantern head with glowing yellow triangle eyes and jagged grin, battered brown pointed hat, patched brown coat with straw sticking out of the cuffs and collar, rope belt, ragged dark trousers",
    },
  ],
  // mortos-vivos
  [
    w("esqueleto|skeleton"),
    {
      molds: ["Afflicted", "Beggar"],
      tint: { hue: 40, sat: 0.12, light: 1.25 },
      bg: "magenta",
      desc: "walking skeleton, off-white bones with dark gaps between ribs, bare skull with black empty eye sockets and teeth, no skin, no flesh, tattered dark grey loincloth and rusty iron shoulder plate",
    },
  ],
  [
    w("m[uú]mia|mummy"),
    {
      molds: ["Afflicted", "Beggar"],
      tint: { hue: 40, sat: 0.3, light: 1.15 },
      bg: "magenta",
      desc: "ancient mummy, whole body wrapped in dirty beige linen bandages with loose strips hanging, dark gaps between the wraps, one glowing eye visible between the head bandages, gold scarab amulet on the chest",
    },
  ],
  [
    w("vampir[oa]|vampire|dr[aá]cula|nosferatu"),
    {
      molds: ["Citizen", "Noblewoman"],
      tint: { hue: 0, sat: 0.6, light: 0.55, keepGrey: true },
      bg: "green",
      desc: "gothic vampire noble, very pale grey-white skin, slicked-back black hair, red eyes, long black cape with a tall stiff collar and blood-red lining, black waistcoat over a white shirt with ruffled cravat, red brooch, black trousers and boots",
    },
  ],
  [
    w("ceifador|ceifeiro|grim reaper|reaper|morte encapuzada"),
    {
      molds: ["Brotherhood", "Assassin"],
      tint: { hue: 260, sat: 0.08, light: 0.45 },
      bg: "magenta",
      desc: "grim reaper, tall figure in a long ragged pitch-black hooded robe, face hidden in the deep hood with only a pale skull and two faint glowing eyes, bony white skeletal hands, frayed robe hem, dark grey rope belt",
    },
  ],
  // ofícios e culturas
  [
    w("monge|monk|frade|friar"),
    {
      molds: ["Beggar", "Citizen"],
      tint: { hue: 25, sat: 0.5, light: 0.7 },
      bg: "magenta",
      desc: "medieval monk, shaved head with a tonsure ring of brown hair, long plain brown wool habit with wide sleeves and a hood down on the back, thick white rope belt with knots, wooden prayer beads, sandals",
    },
  ],
  [
    w("samurai|samurái"),
    {
      molds: ["Oriental", "Warrior"],
      tint: { hue: 0, sat: 0.7, light: 0.8 },
      bg: "green",
      desc: "feudal samurai warrior, dark red lacquered lamellar armor laced with gold cords, broad layered shoulder guards, black kabuto helmet with golden crescent crest, black hair in a topknot, dark grey hakama trousers, katana with a black sheath at the waist",
    },
  ],
  [
    w("fara[oó]|pharaoh|rainha eg[ií]pcia|egyptian queen"),
    {
      molds: ["Yalaharian", "Noblewoman"],
      tint: { hue: 45, sat: 0.75 },
      bg: "magenta",
      desc: "Egyptian pharaoh, tan skin, black kohl-lined eyes, striped gold and royal blue nemes headdress with a cobra on the forehead, wide gold and lapis-blue collar necklace, white linen kilt, gold arm bands and belt, sandals",
    },
  ],
  [
    w("bobo da corte|jester|bufão|bufao|arlequim|harlequin"),
    {
      molds: ["Jester"],
      tint: { hue: 0, sat: 0.7, keepHues: [45] },
      bg: "green",
      desc: "royal court jester, three-pointed fool's cap in red and yellow with gold bells on the tips, harlequin diamond pattern tunic in red and yellow, frilly white collar, red and yellow split tights, pointed curled shoes with bells",
    },
  ],
];

/** Palavra inteira com acento (o \b do JS não reconhece "faraó"/"múmia" como palavra). */
function w(p: string) {
  return new RegExp(`(?:^|[^\\p{L}])(?:${p})(?=$|[^\\p{L}])`, "iu");
}

export function outfitTheme(subject: string): OutfitTheme | null {
  return THEMES.find(([re]) => re.test(subject))?.[1] ?? null;
}

export const WALK_FRAMES = 8;

export async function pickOutfitMold(
  subject: string,
  seed: number,
): Promise<{ name: string; dirs: Record<string, RGBA>; walk: Record<string, RGBA[]> | null } | null> {
  const DIR = moldDir();
  if (!existsSync(DIR)) return null;
  const all = readdirSync(DIR).filter((d) => existsSync(join(DIR, d, "S.png"))).sort();
  if (!all.length) return null;
  const kind = outfitTheme(subject)?.molds ?? KINDS.find(([re]) => re.test(subject))?.[1];
  // manequim sem tema/classe: só corpos limpos (outras bases ainda trazem arma ou chapéu na camada base)
  const pool = kind ? kind.filter((n) => all.includes(n)) : neutralBase() ? CLEAN_BODIES.filter((n) => all.includes(n)) : all;
  const list = pool.length ? pool : all;
  // OUTFIT_MOLD=Nome força um molde (testes)
  const forced = process.env.OUTFIT_MOLD;
  const name = forced && all.includes(forced) ? forced : list[Math.abs(seed) % list.length];
  const dirs: Record<string, RGBA> = {};
  for (const d of OUTFIT_DIRS) dirs[d] = await decode(readFileSync(join(DIR, name, `${d}.png`)), 64);
  // quadros de andar (moldes_outfit.py, grupo 1 do cliente); moldes antigos sem a pasta: só parado
  let walk: Record<string, RGBA[]> | null = null;
  if (existsSync(join(DIR, name, "walk", "S_0.png"))) {
    walk = {};
    for (const d of OUTFIT_DIRS) {
      walk[d] = [];
      for (let f = 0; f < WALK_FRAMES; f++) walk[d].push(await decode(readFileSync(join(DIR, name, "walk", `${d}_${f}.png`)), 64));
    }
  }
  return { name, dirs, walk };
}

/** Janela quadrada (dentro do 64×64) que cobre o boneco nas 4 direções, com 1 px de folga. */
export function outfitWindow(...sets: Record<string, RGBA>[]) {
  let x0 = 64, y0 = 64, x1 = -1, y1 = -1;
  for (const dirs of sets) for (const d of OUTFIT_DIRS) {
    const img = dirs[d];
    for (let y = 0; y < img.h; y++)
      for (let x = 0; x < img.w; x++)
        if (img.data[(y * img.w + x) * 4 + 3] >= 128) ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
  }
  const side = Math.min(64, Math.max(x1 - x0, y1 - y0) + 3);
  // apoiada embaixo-direita como o boneco; recua se passar da borda
  const sx = Math.max(0, Math.min(64 - side, x1 + 2 - side)), sy = Math.max(0, Math.min(64 - side, y1 + 2 - side));
  return { sx, sy, side };
}

/**
 * Projeção oblíqua do cliente: a altura vira deslocamento para cima e para a ESQUERDA (~0,65 px por px,
 * mediana dos 28 moldes nas 4 direções; docs/anatomia-outfit.md §0). A IA não entende isso: via o boneco
 * na diagonal e pintava alguém deitado/rastejando (orelhas de lado, pernas no chão). Então o molde vai
 * para a IA desinclinado (em pé) e o resultado volta inclinado, em alta resolução.
 * Só cisalhar deixava o boneco comprido e "caindo" (perspectiva-comparacao.png): por isso o pedido de
 * proporção de miniatura e o encaixe na caixa do molde (fitCell). Padrão desde 09/12
 * Experimental (OUTFIT_UPRIGHT=on): no pedido sem tema (pescador) saiu um borrão; ver scripts/calibra-outfit.ts.
 * OUTFIT_UPRIGHT=off volta ao molde inclinado; OUTFIT_SHEAR muda a inclinação.
 */
const SHEAR = () => Number(process.env.OUTFIT_SHEAR) || 0.65;
export const uprightOn = () => process.env.OUTFIT_UPRIGHT === "on";

/**
 * Linha-pivô do cisalhamento: meio do boneco (entre cabeça e pés). Girando nos pés, a cabeça saía pela
 * borda direita do quadro de 64; no meio, cada ponta anda só metade.
 */
export function feetRow(img: RGBA) {
  let top = -1, bottom = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3] >= 128) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }
  return top < 0 ? img.h - 1 : Math.round((top + bottom) / 2);
}

/** dir=+1 desinclina (cada linha vai para a direita conforme a altura acima dos pés); -1 inclina de volta. */
export function shearMold(img: RGBA, feet: number, dir: 1 | -1, k = SHEAR()): RGBA {
  const out = createImage(img.w, img.h);
  for (let y = 0; y < img.h; y++) {
    const dx = dir * Math.round(k * (feet - y));
    for (let x = 0; x < img.w; x++) {
      const o = (y * img.w + x) * 4, nx = x + dx;
      if (img.data[o + 3] && nx >= 0 && nx < img.w) setPx(out, nx, y, img.data[o], img.data[o + 1], img.data[o + 2], img.data[o + 3]);
    }
  }
  return out;
}

const isKey = (r: number, g: number, b: number, bg: MoldBg) =>
  bg === "green" ? g > 160 && r < 140 && b < 140 && g - Math.max(r, b) > 60 : r > 160 && b > 130 && g < 140 && Math.min(r, b) - g > 60;

/** Caixa do boneco: linhas/colunas com pelo menos `min` pixels fora do fundo (ignora respingos soltos da IA). */
function figureBox(img: RGBA, bg: MoldBg, min: number) {
  const cols = new Array(img.w).fill(0), rows = new Array(img.h).fill(0);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const o = (y * img.w + x) * 4;
      if (img.data[o + 3] >= 128 && !isKey(img.data[o], img.data[o + 1], img.data[o + 2], bg)) (cols[x]++, rows[y]++);
    }
  const first = (a: number[]) => a.findIndex((v) => v >= min), last = (a: number[]) => a.length - 1 - [...a].reverse().findIndex((v) => v >= min);
  const x0 = first(cols), y0 = first(rows);
  return x0 < 0 || y0 < 0 ? null : { x0, y0, x1: last(cols), y1: last(rows) };
}

/**
 * Encaixa o boneco que a IA pintou em pé na caixa do molde em pé (mesma largura, altura e posição).
 * A IA desenhava um homem de proporção realista ~30% mais alto que o molde; reinclinado, ficava
 * comprido e "caindo". Na caixa do molde fica com a altura do cliente (câmera alta, corpo compacto).
 */
function fitCell(cell: RGBA, mold: RGBA, win: { sx: number; sy: number; side: number }, bg: MoldBg): RGBA {
  const sc = cell.w / win.side;
  const src = figureBox(cell, bg, 4);
  const tgt = figureBox(mold, bg, 1);
  if (!src || !tgt) return cell;
  // caixa do molde em coordenadas da célula
  const T = { x0: (tgt.x0 - win.sx) * sc, y0: (tgt.y0 - win.sy) * sc, x1: (tgt.x1 + 1 - win.sx) * sc, y1: (tgt.y1 + 1 - win.sy) * sc };
  const [br, bgc, bb] = bg === "green" ? [0, 255, 0] : [255, 0, 255];
  const out = createImage(cell.w, cell.h);
  const fx = (src.x1 + 1 - src.x0) / (T.x1 - T.x0), fy = (src.y1 + 1 - src.y0) / (T.y1 - T.y0);
  for (let y = 0; y < cell.h; y++)
    for (let x = 0; x < cell.w; x++) {
      const inside = x >= T.x0 && x < T.x1 && y >= T.y0 && y < T.y1;
      const sx = Math.floor(src.x0 + (x - T.x0) * fx), sy = Math.floor(src.y0 + (y - T.y0) * fy);
      if (inside && sx >= 0 && sy >= 0 && sx < cell.w && sy < cell.h) {
        const o = (sy * cell.w + sx) * 4;
        setPx(out, x, y, cell.data[o], cell.data[o + 1], cell.data[o + 2], 255);
      } else setPx(out, x, y, br, bgc, bb, 255);
    }
  return out;
}

/** Inclina de volta uma célula da IA (512 px), na escala dela: deslocamento contínuo, sem degrau por linha do molde. */
function reshearCell(cell: RGBA, win: { sy: number; side: number }, feet: number, bg: MoldBg, k = SHEAR()): RGBA {
  const sc = cell.w / win.side;
  const [br, bgc, bb] = bg === "green" ? [0, 255, 0] : [255, 0, 255];
  const out = createImage(cell.w, cell.h);
  for (let y = 0; y < cell.h; y++) {
    const dx = Math.round(k * (feet - (win.sy + (y + 0.5) / sc)) * sc);
    for (let x = 0; x < cell.w; x++) {
      const sx = x + dx; // o pixel em x veio de x + dx na célula em pé
      const o = (y * cell.w + sx) * 4;
      if (sx >= 0 && sx < cell.w) setPx(out, x, y, cell.data[o], cell.data[o + 1], cell.data[o + 2], 255);
      else setPx(out, x, y, br, bgc, bb, 255);
    }
  }
  return out;
}

/**
 * Folha 1024×1024 com as 4 direções sobre o fundo-chave. Cada célula mostra só a janela do boneco
 * (não o 64×64 inteiro, que é quase todo vazio): o boneco ocupa a célula e a IA tem mais pixels
 * para pintar rosto, fivela e dobra de roupa.
 */
export async function outfitSheet(dirs: Record<string, RGBA>, bg: MoldBg, win: { sx: number; sy: number; side: number }, smooth = false, only?: string): Promise<Buffer> {
  const [br, bgc, bb] = bg === "green" ? [0, 255, 0] : [255, 0, 255];
  // only: uma direção ocupando a imagem inteira (frente primeiro, OUTFIT_FRONT)
  const n = win.side * (only ? 1 : 2);
  const sheet = createImage(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) setPx(sheet, x, y, br, bgc, bb, 255);
  for (const d of OUTFIT_DIRS) {
    if (only && d !== only) continue;
    const img = dirs[d];
    const [cx, cy] = only ? [0, 0] : CELL[d];
    for (let y = 0; y < win.side; y++)
      for (let x = 0; x < win.side; x++) {
        const o = ((win.sy + y) * img.w + win.sx + x) * 4;
        if (img.data[o + 3] >= 128) setPx(sheet, cx * win.side + x, cy * win.side + y, img.data[o], img.data[o + 1], img.data[o + 2], 255);
      }
  }
  // Ampliação em blocos nítidos: os outfits do cliente já têm 4–6 tons de sombra por parte. Com a
  // ampliação suave (cúbica) esses tons viravam manchas lisas e a IA devolvia a roupa chapada.
  // OUTFIT_KERNEL=cubic volta ao antigo.
  const kernel = process.env.OUTFIT_KERNEL === "cubic" || smooth ? "cubic" : "nearest";
  const big = sharp(await encodePng(sheet)).resize(1024, 1024, { kernel });
  // modo pintura: sem a escada dos blocos, a IA não copia a grade grossa do molde
  return (smooth ? big.blur(Number(process.env.OUTFIT_BLUR) || 4) : big).png().toBuffer();
}

/**
 * Mapa de força do img2img (Differential Diffusion) no enquadramento da folha 2×2: branco = a IA repinta
 * livre; as mãos do molde (manchas de pele abaixo da cabeça, com 1 px de folga) ficam escuras, e a IA
 * mexe pouco nelas. Sem isso a IA cobria as mãos com a roupa ou as transformava em luva/borrão.
 * OUTFIT_HAND_KEEP: força nas mãos (0 = mantém o molde, 1 = livre; padrão 0,35).
 */
async function outfitKeep(dirs: Record<string, RGBA>, win: { sx: number; sy: number; side: number }): Promise<Buffer | undefined> {
  const keep = Math.round(255 * (Number(process.env.OUTFIT_HAND_KEEP ?? 0.35)));
  const n = win.side * 2;
  const m = createImage(n, n);
  for (let i = 0; i < m.data.length; i += 4) m.data[i] = m.data[i + 1] = m.data[i + 2] = m.data[i + 3] = 255;
  let any = false;
  for (const d of OUTFIT_DIRS) {
    const [cx, cy] = CELL[d];
    for (const limb of moldFace(dirs[d])?.limbs ?? [])
      for (const [x, y] of limb)
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const lx = x + i - win.sx, ly = y + j - win.sy;
            if (lx < 0 || ly < 0 || lx >= win.side || ly >= win.side) continue;
            any = true;
            setPx(m, cx * win.side + lx, cy * win.side + ly, keep, keep, keep, 255);
          }
  }
  if (!any) return undefined;
  return sharp(await encodePng(m)).resize(1024, 1024, { kernel: "nearest" }).blur(5).png().toBuffer();
}

/** Profundidade falsa para o ControlNet: silhueta do boneco borrada (centro do corpo mais perto). */
async function silhouetteDepth(sheet: Buffer, bg: MoldBg): Promise<Buffer> {
  const img = await decode(sheet, 1024);
  const d = createImage(img.w, img.h);
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]];
    const key = bg === "green" ? g > 180 && r < 120 && b < 120 : r > 180 && b > 150 && g < 120;
    const v = key ? 0 : 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  return sharp(await encodePng(d)).blur(18).png().toBuffer();
}

/** Pedido em inglês; personagem conhecido ganha a descrição completa (roupa, barba, cores). */
function describe(subject: string) {
  const theme = outfitTheme(subject);
  return theme ? theme.desc : toEnglish(subject);
}

/** Frente primeiro (OUTFIT_FRONT=on): um personagem só, de frente, na imagem inteira. */
export function outfitFrontPrompt(style: StylePreset, subject: string, bg: MoldBg, paint: boolean) {
  return [
    "Fantasy RPG game character, ONE single full-body figure facing the viewer (front view), standing upright on its feet,",
    "high three-quarter camera like old-school online RPGs, never lying down or tilted.",
    "Tiny game miniature proportions: big head (about a third of the body height), short stocky torso, short legs, compact chunky silhouette filling the same area as the input figure.",
    `Repaint the input image as: ${describe(subject)}.`,
    outfitTheme(subject) ? "Use the costume colors exactly as described, bright and saturated; they take priority over the art style palette. Ignore the colors of the input image." : "",
    paint
      ? "Highly detailed hand-painted miniature with strong volume: highlights on the top-left, deep shadows on the bottom-right, crisp specular highlights on metal and gems, thin dark outline. Sharp, not blurry."
      : "High-detail pixel art with small fine pixels, many shading tones per material, highlights on the top-left, deep shadows on the bottom-right, thin dark outline.",
    `Art style: ${style.prompt}.`,
    bg === "green" ? "Flat solid pure green (#00FF00) background." : "Flat solid magenta (#FF00FF) background.",
    "No text, no frame, no ground shadow, only one character.",
  ].filter(Boolean).join(" ");
}

export function outfitPrompt(style: StylePreset, subject: string, bg: MoldBg, painterly = false, repaint = false, upright = false) {
  // as cores do personagem mandam: o estilo (ex.: "earthy muted colors") apagava o vermelho do Papai Noel
  const themed = outfitTheme(subject)
    ? "Use the costume colors exactly as described, bright and saturated; they take priority over the art style palette. Ignore the colors of the input image."
    : "";
  if (repaint)
    return [
      "Fantasy RPG character sheet: the SAME character shown 4 times in a 2x2 grid, one view per cell",
      "(top-left: front view facing the viewer; top-right: side view facing right; bottom-left: side view facing left;",
      "bottom-right: back view seen from behind, showing the back of the head and the back of the clothes, NO face),",
      upright
        ? "Each character stands upright on its feet, full body, seen from a high three-quarter camera like old-school online RPGs; never lying down, never crawling, never tilted. Tiny game miniature proportions: big head (about a third of the body height), short stocky torso, short legs, compact chunky silhouette that fills the same area as the input figure."
        : "classic top-down 3/4 perspective of old-school online RPGs, the figure leaning the same way as in the input.",
      `Repaint the input image as: ${describe(subject)}.`,
      "Keep exactly the same pose, body proportions, size and position of the character in each cell.",
      // as mãos somem quando a IA estica a manga/capa por cima (docs/anatomia-outfit.md §7)
      GLOVES.test(subject) || METAL.test(subject)
        ? "Both hands stay visible at the ends of the arms, exactly where the input shows them, never hidden by sleeves or cape."
        : "Both hands stay visible as small bare skin-colored hands at the ends of the sleeves, exactly where the input shows them, never hidden by sleeves or cape.",
      METAL.test(subject)
        ? "The armor is made of separate polished metal plates (pauldrons, breastplate, gauntlets, greaves) with sharp bright reflections, dark gaps between plates and engraved trim, clearly metal, not cloth."
        : "",
      "Highly detailed hand-painted miniature, like a pre-rendered 3D game sprite: strong volume, every cloth fold, armor plate,",
      "strand of hair and belt buckle modeled with smooth gradients from bright highlights on the top-left to deep shadows on the",
      "bottom-right, rich color variation inside each material, crisp specular highlights on metal and gems, metal looks hard and",
      "reflective, cloth looks soft, leather looks matte, thin dark outline around the figure. Sharp, clean, not blurry.",
      `Art style: ${style.prompt}.`,
      themed,
      bg === "green" ? "Flat solid pure green (#00FF00) background in every cell." : "Flat solid magenta (#FF00FF) background in every cell.",
      "No text, no grid lines, no frame, no ground shadow.",
    ].filter(Boolean).join(" ");
  if (painterly)
    return [
      "Fantasy RPG character sprite sheet: the SAME character shown 4 times in a 2x2 grid, one view per cell",
      "(top-left: front view facing the viewer; top-right: side view walking to the right; bottom-left: side view walking to the left;",
      "bottom-right: back view seen from behind, showing the back of the head and the back of the clothes, NO face),",
      "top-down 3/4 perspective of classic online RPGs, each figure filling its cell.",
      `The character: ${describe(subject)}.`,
      "All four views wear identical clothes, armor, colors and equipment; the head, hair and face are consistent.",
      "Detailed painterly miniature rendering with strong volume and a 3D look: every cloth fold, armor plate and strand of hair",
      "modeled with soft gradients from bright highlights on the top-left to deep shadows on the bottom-right, rich color variation,",
      "subtle fabric and leather texture, small bright specular highlights on metal and gems, dark outline around each figure.",
      bg === "green" ? "Flat solid pure green (#00FF00) background in every cell." : "Flat solid magenta (#FF00FF) background in every cell.",
      "No text, no grid lines, no frame, no ground shadow.",
    ].join(" ");
  return [
    "Pixel art RPG character sprite sheet: the SAME character shown 4 times in a 2x2 grid, one view per cell",
    "(top-left: front view facing the viewer; top-right: side view walking to the right; bottom-left: side view walking to the left;",
    "bottom-right: back view seen from behind, showing the back of the head and the back of the clothes, NO face),",
    upright
      ? "Each character stands upright on its feet, full body, high three-quarter camera like old-school online RPGs, never lying down or tilted; tiny game miniature proportions (big head, short stocky body); high-detail pixel art with small fine pixels, thin dark outline."
      : "classic top-down 3/4 perspective of old-school online RPGs, high-detail pixel art with small fine pixels, thin dark outline.",
    `Repaint the input image as: ${describe(subject)}.`,
    "Keep exactly the same pose, body proportions, size and position of the character in each cell.",
    "All four views wear identical clothes, armor, colors and equipment; the head, hair and face are consistent.",
    "Strong volume and 3D look: every cloth fold, armor plate and strand of hair is shaded with many tones, soft gradients from",
    "bright highlights on the top-left to deep shadows on the bottom-right, no flat single-color areas, subtle texture on fabric",
    `and leather, small bright specular highlights on metal and gems, dark inner lines between parts, ${paletteMood(style)}.`,
    `Art style: ${style.prompt}.`,
    themed,
    bg === "green" ? "Flat solid pure green (#00FF00) background in every cell." : "Flat solid magenta (#FF00FF) background in every cell.",
    "No text, no grid lines, no frame, no ground shadow.",
  ].filter(Boolean).join(" ");
}

// pele (rosto, mãos) fica fora do tingimento: matiz laranja-claro, pouco saturada, clara
function isSkin(r: number, g: number, b: number) {
  return r > 150 && r > g && g > b && r - b > 40 && r - b < 130 && g > 100;
}

/** dirs: parado por direção (64·scale). walk: tira de 8 quadros de andar por direção (8·64·scale × 64·scale). */
const METAL = /\b(armadura|placas?|metal|a[cç]o|ferro|ouro|dourad[oa]s?|prata|pratead[oa]s?|bronze|cobre|plate|armor|steel|iron|gold(en)?|silver)\b/i;

const GLOVES = /\b(luvas?|manoplas?|gloves?|gauntlets?)\b/i;

function desaturate(img: RGBA, keep = 0.12): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3] || isSkin(d[i], d[i + 1], d[i + 2])) continue;
    const y = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    for (let c = 0; c < 3; c++) d[i + c] = y + (d[i + c] - y) * keep;
  }
  return out;
}

function metalLook(img: RGBA): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3] || isSkin(d[i], d[i + 1], d[i + 2])) continue;
    const l = (Math.max(d[i], d[i + 1], d[i + 2]) + Math.min(d[i], d[i + 1], d[i + 2])) / 510;
    if (l < 0.08) continue; // contorno fica
    const nl = Math.min(0.97, Math.pow(Math.max(0, (l - 0.5) * 1.4 + 0.58), 0.85));
    const k = nl / l;
    for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * k);
  }
  return out;
}

export type OutfitResult = { mold: string; bg: MoldBg; raw: Buffer; dirs: Record<string, RGBA>; walk: Record<string, RGBA> | null };

function upscale(src: RGBA, scale: number, into?: RGBA, ox = 0) {
  const out = into ?? createImage(src.w * scale, src.h * scale);
  for (let y = 0; y < src.h * scale; y++)
    for (let x = 0; x < src.w * scale; x++) {
      const o = (((y / scale) | 0) * src.w + ((x / scale) | 0)) * 4;
      if (src.data[o + 3]) setPx(out, ox + x, y, src.data[o], src.data[o + 1], src.data[o + 2], 255);
    }
  return out;
}

export async function generateOutfit(opts: {
  provider: ImageProvider;
  style: StylePreset;
  subject: string;
  palette: RGB[];
  paletteHex: string[];
  seed: number;
  scale?: number;
}): Promise<OutfitResult> {
  const mold = await pickOutfitMold(opts.subject, opts.seed);
  if (!mold) throw new Error("Sem moldes de outfit: rode python tools/client_ref/moldes_outfit.py");
  // molde como veio do cliente (antes de tingir): dele sai o rosto do carimbo (lib/pixel/faceStamp.ts)
  const original = { ...mold.dirs };
  // cor pedida no molde antes do img2img (como nos itens): sem isso a IA seguia as cores do molde
  // ("manto vermelho" saiu verde-oliva)
  const theme = outfitTheme(opts.subject);
  const bg = theme?.bg ?? bgForSubject(opts.subject);
  const tint = theme?.tint ?? tintForSubject(opts.subject);
  if (tint)
    for (const d of OUTFIT_DIRS) {
      mold.dirs[d] = tintImage(mold.dirs[d], { ...tint, keepGrey: false }, isSkin);
      // o andar recebe o mesmo tingimento, senão o casamento de cores com o parado falha
      if (mold.walk) mold.walk[d] = mold.walk[d].map((f) => tintImage(f, { ...tint, keepGrey: false }, isSkin));
    }
  // Metal pedido: o molde é escuro e o tingimento mantém a luz dele, então "dourada" virava cáqui
  // e a IA pintava pano. Clareia e dá contraste (brilho de metal) antes de mandar.
  // Aço/prata sem cor pedida para o corpo: o molde ficava com as cores dele e a armadura saía preta
  // ou colorida. Tira a cor (fica cinza) antes de clarear, como no guia dos itens.
  const grey = !tint && greyMetalMain(opts.subject);
  const look = (img: RGBA) => metalLook(grey ? desaturate(img) : img);
  if (METAL.test(opts.subject))
    for (const d of OUTFIT_DIRS) {
      mold.dirs[d] = look(mold.dirs[d]);
      if (mold.walk) mold.walk[d] = mold.walk[d].map(look);
    }
  // em pé para a IA (ver shearMold); a janela cobre o boneco em pé e o inclinado, para nada sair da célula
  const upright = uprightOn();
  const feet: Record<string, number> = {};
  for (const d of OUTFIT_DIRS) feet[d] = feetRow(original[d]);
  const toAI: Record<string, RGBA> = {}, keepSrc: Record<string, RGBA> = {};
  for (const d of OUTFIT_DIRS) {
    toAI[d] = upright ? shearMold(mold.dirs[d], feet[d], 1) : mold.dirs[d];
    keepSrc[d] = upright ? shearMold(original[d], feet[d], 1) : original[d];
  }
  const win = upright ? outfitWindow(toAI, mold.dirs) : outfitWindow(mold.dirs);
  // Pixel art é o padrão desde 09/12: com o boneco em pé + frente primeiro, a entrada em blocos deu sprites
  // nítidos e coerentes nas 4 direções (comparacao-geral.png); o modo pintura (molde borrado, 08/12)
  // saía borrado no ComfyUI. OUTFIT_STYLE=paint volta à pintura.
  const paint = process.env.OUTFIT_STYLE !== "pixel";
  const sheet = await outfitSheet(toAI, bg, win, paint);
  // Padrão: img2img sobre o molde. Alternativa OUTFIT_MODE=guide: ControlNet (contorno + volume do
  // molde) com o Flux pintando quase do zero.
  // (testado em 08/12: com ControlNet o Flux pintou borrões sem detalhe; fica opcional, OUTFIT_MODE=guide)
  const guided = opts.provider.paintGuide && process.env.OUTFIT_MODE === "guide";
  // Frente primeiro (OUTFIT_FRONT=on): a frente sai sozinha na imagem inteira (todo o detalhe num boneco);
  // depois a folha 2×2 é gerada com essa frente travada no canto, e a IA veste o mesmo personagem nas
  // outras 3 direções. A frente do sprite final vem da imagem inteira.
  const frontFirst = !guided && process.env.OUTFIT_FRONT === "on";
  const denoise = Number(process.env.OUTFIT_DENOISE) || (theme ? theme.denoise ?? THEME_DENOISE : 0.65);
  // a trava das mãos segura a mão do molde no lugar; com o boneco em pé a IA muda a proporção e a mão
  // caía em cima do rosto (manchas). No modo em pé ela fica desligada.
  const handKeep = process.env.OUTFIT_HAND_KEEP === "off" || upright ? undefined : await outfitKeep(keepSrc, win);
  let frontBig: RGBA | null = null;
  let anchored: { sheet: Buffer; keep: Buffer } | null = null;
  if (frontFirst) {
    const frontRaw = await opts.provider.generate({
      prompt: outfitFrontPrompt(opts.style, opts.subject, bg, paint),
      reference: await outfitSheet(toAI, bg, win, paint, "S"),
      denoise,
      hint: { type: "item", pieceKey: "outfit/front", subject: opts.subject, palette: opts.paletteHex, seed: opts.seed },
    });
    frontBig = await decode(frontRaw, 1024);
    const [cx, cy] = CELL.S;
    const anchoredSheet = await sharp(sheet)
      .composite([{ input: await sharp(frontRaw).resize(512, 512).png().toBuffer(), left: cx * 512, top: cy * 512 }])
      .png().toBuffer();
    // célula da frente preta (mantém), o resto branco (repinta)
    const mask = createImage(1024, 1024);
    for (let y = 0; y < 1024; y++)
      for (let x = 0; x < 1024; x++) {
        const inFront = x >= cx * 512 && x < cx * 512 + 512 && y >= cy * 512 && y < cy * 512 + 512;
        const v = inFront ? 0 : 255;
        setPx(mask, x, y, v, v, v, 255);
      }
    anchored = { sheet: anchoredSheet, keep: await sharp(await encodePng(mask)).blur(3).png().toBuffer() };
  }
  const raw = guided
    ? await opts.provider.paintGuide!({
        prompt: outfitPrompt(opts.style, opts.subject, bg, true),
        guide: sheet,
        depth: await silhouetteDepth(sheet, bg),
        seed: opts.seed,
        model: "main",
        denoise: Number(process.env.OUTFIT_DENOISE) || 0.9,
      })
    : await opts.provider.generate({
        prompt: outfitPrompt(opts.style, opts.subject, bg, false, paint, upright) +
          (anchored ? " The top-left front view is already finished: keep it exactly, and paint the other three views as the very same character with identical clothes, colors, hair and equipment." : ""),
        reference: anchored?.sheet ?? sheet,
        denoise,
        keep: anchored?.keep ?? handKeep,
        hint: { type: "item", pieceKey: "outfit", subject: opts.subject, palette: opts.paletteHex, seed: opts.seed },
      });
  const big = await decode(raw, 1024);
  const dirs: Record<string, RGBA> = {};
  let walk: Record<string, RGBA> | null = null;
  // Pintado na grade da arte (64×64, boneco ~40 px como no cliente) e entregue ampliado por vizinho
  // mais próximo: os outfits do Rubinot são exatamente isso, arte de 64 mostrada em 2× num quadro 128
  // (diferença de luz dentro de cada bloco 2×2 ≈ 13, entre blocos ≈ 30; contorno de 2 px = 1 da arte).
  // OUTFIT_SCALE=1 entrega o 64×64 do cliente.
  const scale = opts.scale ?? (Number(process.env.OUTFIT_SCALE) || 2);
  // Grade 128 (2 pixels por pixel do molde) em vez de 64 ampliado: o Rubinot tem detalhe dentro de
  // cada bloco 2×2 (diferença ≈13), o 64 ampliado não tem nenhum. OUTFIT_GRID=64 volta ao antigo.
  const k = process.env.OUTFIT_GRID !== "64" && scale % 2 === 0 ? 2 : 1;
  for (const d of OUTFIT_DIRS) {
    const [cx, cy] = CELL[d];
    const n = win.side * k;
    const cell = frontBig && d === "S" ? frontBig : crop(big, cx * 512, cy * 512, 512, 512);
    // OUTFIT_FIT=off: sem o encaixe na caixa do molde
    const tilted = upright ? reshearCell(process.env.OUTFIT_FIT === "off" ? cell : fitCell(cell, toAI[d], win, bg), win, feet[d], bg) : cell;
    const part = process.env.OUTFIT_RAMPS === "on"
      ? processOnGrid(tilted, opts.palette, n, bg).image
      : processOutfit(tilted, n, bg);
    // arte na grade do cliente (64·k), no mesmo enquadramento do molde
    const art = createImage(64 * k, 64 * k);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const o = (y * n + x) * 4;
        if (part.data[o + 3]) setPx(art, win.sx * k + x, win.sy * k + y, part.data[o], part.data[o + 1], part.data[o + 2], 255);
      }
    // rosto do Tibia (olho de 1 px, 2 olhos a 4 px de frente, nenhum de costas) com a pele da IA.
    // OUTFIT_FACE=off deixa o rosto como a IA pintou.
    if (process.env.OUTFIT_FACE !== "off") stampFace(art, original[d], k);
    // mãos com a forma do molde e pele "sobrando" (arma que virou dedo/espeto). OUTFIT_LIMBS=off desliga.
    if (process.env.OUTFIT_LIMBS !== "off") stampLimbs(art, original[d], k);
    dirs[d] = upscale(art, scale / k);
    if (mold.walk) {
      // tira de andar no formato do Rubinot: 8 quadros lado a lado, cada um 64·scale
      walk ??= {};
      const strip = createImage(WALK_FRAMES * 64 * scale, 64 * scale);
      mold.walk[d].forEach((f, i) => upscale(transferWalk(mold.dirs[d], art, f), scale / k, strip, i * 64 * scale));
      walk[d] = strip;
    }
  }
  return { mold: mold.name, bg, raw, dirs, walk };
}
