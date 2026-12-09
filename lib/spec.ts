/**
 * Especificação por tipo de sprite, com os números MEDIDOS no cliente 15.40.
 *
 * Fonte: docs/estudo-completo-sprites.md e referencias-cliente/estudo-anatomia.json
 * (tools/client_ref/study_anatomy.py). As faixas são p10–p90: 80% das sprites oficiais cabem nelas.
 * É a fonte única de tamanho: o gerador tira daqui quanto do tile o objeto ocupa (`itemFill`)
 * e o QA (lib/pixel/shapeCheck.ts) compara a sprite pronta com as mesmas faixas.
 */

export interface Range { min: number; max: number }

export type OutlineRule = "black" | "tinted" | "none";

export interface SpriteSpec {
  id: string;
  label: string;
  /** Quadro na grade da arte (outfits são entregues ampliados; o QA mede na grade). */
  canvas: [number, number];
  /** Caixa ocupada (pixels opacos), p10–p90. */
  width: Range;
  height: Range;
  /** Mediana da caixa ocupada: é o tamanho que o gerador mira. */
  median: [number, number];
  /** Linha mais baixa com pixel opaco (onde o objeto "pisa"), p10–p90. */
  baseY?: Range;
  /** Mediana da linha da base: onde o gerador apoia o objeto. */
  baseMedian?: number;
  /** Coluna mais à direita com pixel opaco, p10–p90 (criaturas ancoram embaixo-direita). */
  rightX?: Range;
  /** Cores distintas por quadro, p10–p90. */
  colors?: Range;
  /** % dos pixels opacos fora do tile de baixo-direita (só quadros 64×64), p10–p90. */
  outsideTile?: Range;
  outline: OutlineRule;
  /** Direções desenhadas: 1, 4 (N, L, S, O) ou 8 (mísseis). */
  directions: 1 | 4 | 8;
  /** Fases paradas / andando (criaturas) ou de animação (efeitos). */
  idlePhases?: number[];
  walkPhases?: number[];
  /** Duração típica de cada fase, em ms. */
  phaseMs?: number;
  notes?: string;
}

const r = (min: number, max: number): Range => ({ min, max });

/** Itens 32×32 por categoria do market (estudo-anatomia.json → itens). */
export const ITEM_SPECS: Record<string, SpriteSpec> = {
  armaduras: item("armaduras", "Armadura", r(24, 32), r(28, 32), [31, 31], base(29, 31, 31), r(19, 541)),
  calcas: item("calcas", "Calça", r(22, 29), r(25, 32), [26, 31], base(28, 31, 31), r(17, 411)),
  escudos: item("escudos", "Escudo", r(22, 32), r(26, 32), [28, 31], base(28, 31, 31), r(16, 517)),
  capacetes: item("capacetes", "Capacete", r(20, 32), r(20, 32), [27, 27], base(24, 31, 29), r(14, 320)),
  botas: item("botas", "Bota", r(25, 32), r(20, 32), [29, 28], base(26, 31, 30), r(14, 271)),
  espadas: item("espadas", "Espada", r(26, 32), r(28, 32), [32, 32], base(28, 31, 31), r(15, 197), "Na diagonal: ponta em cima-esquerda, cabo embaixo-direita."),
  machados: item("machados", "Machado", r(24, 32), r(28, 32), [32, 31], base(28, 31, 31), r(15, 208), "Na diagonal: cabeça em cima-esquerda."),
  clavas: item("clavas", "Clava", r(21, 32), r(28, 32), [31, 32], base(28, 31, 31), r(14, 227), "Na diagonal: cabeça em cima-esquerda."),
  distancia: item("distancia", "Arma de distância", r(21, 32), r(22, 32), [32, 32], base(26, 31, 31), r(14, 159)),
  varinhas: item("varinhas", "Varinha / rod", r(9, 32), r(28, 32), [30, 32], base(28, 31, 31), r(15, 129), "Quase em pé."),
  municao: item("municao", "Munição", r(7, 17), r(16, 31), [10, 26], base(23, 31, 28), r(10, 56), "Fina, vertical ou diagonal."),
  runas: item("runas", "Runa", r(13, 22), r(18, 25), [18, 22], base(25, 27, 25), r(208, 319)),
  aneis: item("aneis", "Anel", r(10, 28), r(10, 29), [18, 17], base(20, 30, 23), r(12, 94)),
  amuletos: item("amuletos", "Amuleto", r(19, 31), r(22, 32), [25, 27], base(26, 31, 29), r(11, 137)),
  pocoes: item("pocoes", "Poção", r(19, 31), r(17, 30), [28, 25], base(25, 30, 29), r(21, 275)),
  ferramentas: item("ferramentas", "Ferramenta", r(14, 32), r(15, 31), [24, 23], base(22, 30, 27), r(10, 210)),
  comida: item("comida", "Comida", r(12, 29), r(11, 30), [22, 22], base(21, 30, 27), r(10, 255)),
  valiosos: item("valiosos", "Valioso", r(12, 32), r(12, 32), [26, 27], base(21, 31, 29), r(8, 286)),
  containers: item("containers", "Recipiente", r(20, 30), r(20, 31), [28, 27], base(26, 31, 29), r(17, 508)),
  "produtos-criaturas": item("produtos-criaturas", "Produto de criatura", r(15, 30), r(16, 31), [24, 24], base(23, 31, 27), r(7, 139)),
  decoracao: item("decoracao", "Decoração", r(18, 32), r(17, 32), [27, 25], base(24, 31, 28), r(10, 403)),
};

/**
 * `colors` fica registrado mas não vira aviso: nos itens oficiais a contagem vai de ~10 a ~500 na mesma
 * categoria (com o p10–p90 como regra, 1 em cada 5 sprites oficiais seria reprovada).
 */
function item(id: string, label: string, width: Range, height: Range, median: [number, number], baseY: Range & { median: number }, _colors: Range, notes?: string): SpriteSpec {
  const { median: baseMedian, ...range } = baseY;
  return { id: `item/${id}`, label, canvas: [32, 32], width, height, median, baseY: range, baseMedian, outline: "black", directions: 1, notes };
}

/** Linha da base: p10, p90 e a mediana (onde o gerador apoia o item). */
function base(min: number, max: number, median: number) {
  return { min, max, median };
}

/**
 * Categoria do item pela descrição (pt ou en). A ordem importa: "plate legs" é calça antes de armadura,
 * "fishing rod" é ferramenta antes de varinha, "escudo com uma gema" é escudo antes de gema.
 */
const ITEM_RULES: [string, RegExp][] = [
  // `\w*` aceita nomes compostos do Tibia (Soulsoles, Hornbow, Battleaxe); "greaves" no Tibia são calças
  ["calcas", /\b\w*(legs|pants|trousers|cal[cç]as?|leggings|greaves)\b/i],
  ["botas", /\b\w*(boots?|botas?|sabatons?|shoes?|sapatos?|footwraps?|galoshes|soles|walkers|treaders)\b/i],
  ["capacetes", /\b\w*(helmet|helm|capacete|hat|chap[eé]u|hood|capuz|mask|m[aá]scara|visor|crown|coroa)\b/i],
  ["escudos", /\b(shield|escudo|buckler|spellbook|book|livro|tome|tomo|grim[oó]rio)\b/i],
  ["armaduras", /\b(armor|armour|armadura|chestplate|plate|robe|t[uú]nica|mail|cota|cloak|manto|garb|vest|quiver|aljava)\b/i],
  ["ferramentas", /\b(fishing rod|vara de pesca|pick|pickaxe|picareta|shovel|p[aá]|rope|corda|machete|tool|ferramenta|saw|serrote)\b/i],
  ["municao", /\b(arrows?|bolts?|flechas?|virotes?|ammo|muni[cç][aã]o)\b/i],
  ["distancia", /\b((?!elbow)\w*bows?|arbalest|arco|besta|spears?|lan[cç]as?|javelin|dardo|throwing)\b/i],
  ["varinhas", /\b(wand|rod|varinha|staff|cajado)\b/i],
  ["espadas", /\b\w*(sword|blade|claymore|katar|sabre|saber|dagger|knife|katana|espada|adaga|faca|rapier)\b/i],
  ["machados", /\b\w*(axe|hatchet|halberd|chopper|machado|scythe|foice)\b/i],
  ["clavas", /\b(club|mace|hammer|flail|morning ?star|cudgel|sceptre|scepter|cetro|clava|ma[cç]a|martelo)\b/i],
  ["runas", /\b(rune|runa)\b/i],
  ["aneis", /\b(ring|anel)\b/i],
  ["amuletos", /\b(amulet|amuleto|necklace|colar|pendant|pingente)\b/i],
  ["pocoes", /\b(potion|po[cç][aã]o|flask|frasco|vial|bottle|garrafa)\b/i],
  ["comida", /\b(apple|ma[cç][aã]|bread|p[aã]o|meat|carne|fish|peixe|egg|ovo|cheese|queijo|mushroom|cogumelo|fruit|fruta|food|comida|ham|presunto|cake|bolo)\b/i],
  ["valiosos", /\b(coin|moeda|gem|gema|pearl|p[eé]rola|ruby|rubi|sapphire|safira|emerald|esmeralda|diamond|diamante|gold|ouro|nugget|pepita|key|chave)\b/i],
  ["containers", /\b(backpack|mochila|bag|bolsa|sack|saco|box|caixa|basket|cesto)\b/i],
  ["produtos-criaturas", /\b(fang|presa|hide|couro|leather|feather|pena|horn|chifre|tooth|dente|scale|escama|claw|garra|wing|asa|tail|cauda|bone|osso|skull|cr[aâ]nio)\b/i],
];

/**
 * O \b do JavaScript só conhece letras ASCII: "maçã vermelha" não casava com /ma[cç][aã]\b/.
 * Tirar os acentos também não serve ("maçã" e "maça", a arma, viram ambas "maca"). Então a
 * fronteira de palavra vira "não é letra nem dígito" em Unicode.
 */
const EDGE_BEFORE = "(?<![\\p{L}\\p{N}_])", EDGE_AFTER = "(?![\\p{L}\\p{N}_])";
const RULES_UNICODE: [string, RegExp][] = ITEM_RULES.map(([cat, re]) => {
  let first = true;
  const src = re.source.replace(/\\b/g, () => (first ? ((first = false), EDGE_BEFORE) : EDGE_AFTER));
  return [cat, new RegExp(src, "iu")];
});

export function itemCategory(subject: string): string {
  for (const [cat, re] of RULES_UNICODE) if (re.test(subject)) return cat;
  return "decoracao";
}

export function itemSpec(subject: string): SpriteSpec {
  return ITEM_SPECS[itemCategory(subject)];
}

/**
 * Quanto do tile o item ocupa (0–1): a mediana medida na categoria. A IA desenha tudo do mesmo
 * tamanho (no lote 1, "25 moedas" encheu o quadro), então o tamanho vem da medida, não do prompt.
 */
export function itemFill(subject: string): number {
  const [w, h] = itemSpec(subject).median;
  return Math.min(1, Math.round((Math.max(w, h) / 32) * 100) / 100);
}

/**
 * Onde encaixar o item no tile: `cells` = lado maior (em pixels da grade 32) e `base` = linha onde ele
 * pisa. Itens que enchem o tile (≥ 30) ficam apoiados embaixo-direita; os menores ficam centrados na
 * horizontal, na altura medida (um anel pisa na linha 23, não no chão do tile).
 */
export interface Placement { cells: number; base: number; centered: boolean }

export function itemPlacement(subject: string): Placement {
  const spec = itemSpec(subject);
  const cells = Math.min(31, Math.max(...spec.median));
  return { cells, base: Math.min(31, spec.baseMedian ?? 31), centered: cells < 30 };
}

/** Criaturas, efeitos e outras peças (estudo-anatomia.json). */
export const SPECS: Record<string, SpriteSpec> = {
  outfit: {
    id: "outfit", label: "Outfit de jogador", canvas: [64, 64],
    width: r(31, 44), height: r(31, 44), median: [35, 35], baseY: r(58, 63), rightX: r(58, 63), outsideTile: r(0, 35),
    outline: "black", directions: 4, idlePhases: [1, 8], walkPhases: [8], phaseMs: 300,
    notes: "Cabeça em y≈29–41, x≈37; corpo em y≈36–55, x≈47. Andar balança 2 px. Lado O redesenhado, não espelho do L.",
  },
  "monster/32": {
    id: "monster/32", label: "Monstro pequeno", canvas: [32, 32],
    width: r(14, 32), height: r(20, 32), median: [30, 29], baseY: r(25, 31), rightX: r(22, 31),
    outline: "black", directions: 4, idlePhases: [1], walkPhases: [8, 2],
  },
  "monster/64": {
    id: "monster/64", label: "Monstro médio/grande", canvas: [64, 64],
    width: r(31, 62), height: r(32, 61), median: [48, 48], baseY: r(58, 63), rightX: r(59, 63),
    outline: "black", directions: 4, idlePhases: [1, 8], walkPhases: [8, 2],
  },
  mount: {
    id: "mount", label: "Montaria", canvas: [64, 64],
    width: r(33, 57), height: r(33, 57), median: [46, 46], baseY: r(60, 63),
    outline: "black", directions: 4, idlePhases: [1], walkPhases: [8],
    notes: "O jogador montado é desenhado 16–20 px mais alto.",
  },
  corpse: {
    id: "corpse", label: "Cadáver", canvas: [64, 64],
    width: r(26, 59), height: r(24, 51), median: [35, 34],
    outline: "black", directions: 1,
  },
  effect: {
    id: "effect", label: "Efeito mágico", canvas: [64, 64],
    width: r(19, 48), height: r(19, 50), median: [30, 30], colors: r(4, 110),
    outline: "none", directions: 1, idlePhases: [8, 11, 12, 7, 6, 14, 16], phaseMs: 100,
    notes: "Mediana de 9 cores por quadro. Sem transparência parcial.",
  },
  missile: {
    id: "missile", label: "Míssil", canvas: [32, 32],
    width: r(9, 31), height: r(9, 31), median: [23, 23], colors: r(8, 178),
    outline: "none", directions: 8, idlePhases: [1],
    notes: "Um desenho por direção (padrão 3×3 com o centro vazio).",
  },
  ground: {
    id: "ground", label: "Piso", canvas: [32, 32],
    width: r(32, 32), height: r(32, 32), median: [32, 32], outline: "none", directions: 1,
  },
  wall: {
    id: "wall", label: "Parede", canvas: [64, 64],
    width: r(8, 64), height: r(8, 64), median: [64, 40], outline: "tinted", directions: 1,
    notes: "H 64×40, V 40×64, canto 64×64, poste 40×40.",
  },
};

/** Spec pelo id gravado na sprite (`Sprite.specId`). */
export function specById(id: string | undefined): SpriteSpec | undefined {
  if (!id) return undefined;
  if (id.startsWith("item/")) return ITEM_SPECS[id.slice(5)];
  return SPECS[id];
}
