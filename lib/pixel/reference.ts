import type { RGBA } from "./image";

/**
 * Tinge a sprite-molde com a cor pedida no texto ("icy blue crossbow" → azul|azuis|gelo|cristal|safira), antes do img2img:
 * a IA segue muito as cores do molde, então sem isso o item novo saía com as cores do original.
 * Mantém a luz/sombra de cada pixel (só troca matiz e saturação); cinzas e pretos ficam como estão.
 */
const COLORS: [RegExp, number, number, number?][] = [
  // [palavra, matiz, saturação, luz (opcional: marrom escurece o molde, senão couro claro saía creme)]
  // [palavra, matiz em graus, saturação]
  [/\b(red|crimson|blood|ruby|fire|flame|infernal|demonic|vermelh[oa]s?|rubi)\b/i, 0, 0.75],
  [/\b(orange|amber|laranjas?)\b/i, 28, 0.8],
  [/\b(brown|marrom|marrons|castanh[oa]s?)\b/i, 25, 0.5, 0.7],
  [/\b(gold|golden|yellow|dourad[oa]s?|amarel[oa]s?|ouro)\b/i, 45, 0.75],
  [/\b(green|emerald|jade|poison|orc(ish)?|verdes?|esmeralda)\b/i, 110, 0.55],
  [/\b(teal|turquoise)\b/i, 175, 0.55],
  [/\b(blue|ice|icy|frost|frozen|sapphire|crystal|azul|azuis|gelo|cristal|safira)\b/i, 205, 0.6],
  [/\b(purple|violet|amethyst|void|arcane|roxos?|roxas?|violeta|arcan[oa]s?)\b/i, 275, 0.55],
  [/\b(pink|rosas?)\b/i, 320, 0.55],
];

// metal cinza citado no pedido: o cinza do molde fica cinza (só as partes coloridas mudam de cor)
const GREY_METAL = /\b(steel|iron|silver|platinum|mithril|a[cç]o|ferro|prata|pratead[oa]s?|platina)\b/i;

const BROWN_MATERIAL = /\b(wood|wooden|oak|leather|madeira|carvalho|couro)\b/i;

// cores que a IA pinta puxando para o magenta (pluma vermelha virava rosa e sumia com o fundo)
export const NEAR_MAGENTA = /(red|crimson|blood|ruby|fire|flame|pink|purple|violet|amethyst|vermelh|rubi|rosa|roxo|roxa|violeta|sangue|fogo)/i;

export type Tint = { hue: number; sat: number; light?: number; keepGrey?: boolean; keepHues?: number[] };

export function tintForSubject(subject: string): Tint | null {
  // a cor citada primeiro manda ("golden legs with red gems" → dourado, não vermelho)
  let best: { hue: number; sat: number; light?: number; at: number } | null = null;
  for (const [re, hue, sat, light] of COLORS) {
    const m = re.exec(subject);
    if (m && (!best || m.index < best.at)) best = { hue, sat, light, at: m.index };
  }
  if (!best) return null;
  // material principal é metal cinza (citado antes da cor: "capacete de aço com pluma vermelha"):
  // o molde fica como está e a cor vem só do texto. Tingir pintava o dourado do molde de vermelho/rosa.
  // cores citadas depois da principal ("livro roxo com detalhes dourados"): as partes do molde
  // nessa cor ficam como estão; tingir tudo de roxo apagava o dourado
  const keepHues: number[] = [];
  for (const [re, hue] of COLORS) {
    const m = re.exec(subject);
    if (m && m.index > best.at && hue !== best.hue) keepHues.push(hue);
  }
  // cor logo depois do material descreve o próprio material ("madeira verde", "aço azul"): vale a cor
  const before = (m: RegExpExecArray | null) => !!m && m.index < best!.at && best!.at - (m.index + m[0].length) > 1;
  const metal = GREY_METAL.exec(subject);
  if (before(metal)) return null;
  // idem para madeira/couro: "escudo de madeira com borda dourada" é marrom com borda dourada
  // (tingir de dourado deixava o escudo inteiro laranja)
  const brown = BROWN_MATERIAL.exec(subject);
  // o dourado citado NÃO fica preservado aqui: vários moldes de escudo têm o corpo todo dourado e a
  // madeira voltava a sair laranja
  if (before(brown)) return { hue: 25, sat: 0.5, light: 0.7, keepHues: keepHues.filter((h) => h !== best!.hue) };
  return { hue: best.hue, sat: best.sat, light: best.light, keepGrey: !!metal, keepHues };
}

function hueOf(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (!c) return 0;
  const h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return (h * 60 + 360) % 360;
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/**
 * Gira as cores do molde para a cor pedida SEM achatar: cada pixel mantém a diferença de matiz
 * que tinha em relação à cor principal do molde. No cliente o dourado tem sombra puxando para
 * laranja/marrom e brilho puxando para amarelo-claro; pintar tudo com um matiz só (como era antes)
 * apagava essas variações e deixava o item "chapado".
 */
export function tintImage(img: RGBA, t: Tint, skip?: (r: number, g: number, b: number) => boolean): RGBA {
  const out: RGBA = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
  const d = out.data;
  const info = (i: number) => {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    const s0 = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
    return { h: hueOf(r, g, b), s0, l };
  };
  // cor principal do molde (média circular dos matizes coloridos) e saturação média
  let sx = 0, sy = 0, ss = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3] || skip?.(d[i], d[i + 1], d[i + 2])) continue;
    const { h, s0, l } = info(i);
    if (s0 < 0.12 || l < 0.08 || l > 0.95) continue;
    ((sx += Math.cos((h * Math.PI) / 180) * s0), (sy += Math.sin((h * Math.PI) / 180) * s0), (ss += s0), n++);
  }
  const dom = n ? ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360 : t.hue;
  const satK = n ? t.sat / (ss / n) : 1;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3] || skip?.(d[i], d[i + 1], d[i + 2])) continue;
    const { h, s0, l } = info(i);
    if (l < 0.08) continue; // contorno e sombra quase preta ficam
    if (s0 > 0.3 && t.keepHues?.some((k) => Math.abs(((h - k + 540) % 360) - 180) < 18)) continue;
    if (s0 < 0.12) {
      if (t.keepGrey) continue;
      // metal cinza ganha só um pouco da cor pedida
      [d[i], d[i + 1], d[i + 2]] = hsl(t.hue, t.sat * 0.35, l);
      continue;
    }
    // diferença de matiz em relação à cor principal, limitada a ±25° (sombra quente, brilho claro…)
    const diff = Math.max(-25, Math.min(25, ((h - dom + 540) % 360) - 180));
    [d[i], d[i + 1], d[i + 2]] = hsl(t.hue + diff, Math.min(1, s0 * satK), Math.min(0.97, l * (t.light ?? 1)));
  }
  return out;
}

/** Material principal é metal cinza ("escudo de aço com borda dourada"; não "madeira com borda de ferro"). */
export function greyMetalMain(subject: string): boolean {
  const metal = GREY_METAL.exec(subject);
  if (!metal) return false;
  const brown = BROWN_MATERIAL.exec(subject);
  return !brown || metal.index < brown.index;
}
