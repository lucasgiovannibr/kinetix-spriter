export interface StylePreset {
  id: string;
  name: string;
  /** Clima de cor, sem materiais: usado em texturas (pisos, paredes). */
  mood: string;
  /** Texto que entra no prompt da IA. */
  prompt: string;
  /** Paleta em hex, do mais escuro ao mais claro dentro de cada rampa. */
  palette: string[];
  /** Palavras da descrição que escolhem este tema no modo Automático. */
  keywords?: RegExp;
  /** Tema de data comemorativa (aparece num grupo à parte na tela). */
  seasonal?: boolean;
}

/** Palavra inteira com acento (o  do JS não reconhece "páscoa"/"anão" como palavra). */
function w(p: string) {
  return new RegExp(`(?:^|[^\p{L}])(?:${p})(?=$|[^\p{L}])`, "iu");
}

/**
 * Presets iniciais. Cada paleta tem rampas de 4–5 tons (sombra → luz),
 * que é como sprites no estilo do Tibia costumam ser pintadas.
 */
export const STYLES: StylePreset[] = [
  // datas comemorativas primeiro: "neve de natal" é Natal, não Gelo
  {
    id: "natal",
    name: "Natal",
    seasonal: true,
    keywords: w("natal|natalin[oa]|christmas|xmas|papai noel|mam[aã]e noel|santa claus|santa|noel|renas?|reindeer|azevinho|holly|guirlanda|wreath|presentes?|gifts?|duende|elf de natal|bengala doce|candy cane|biscoito de gengibre|gingerbread|meia de natal|stocking"),
    mood: "festive deep red, evergreen green, snowy white and warm gold",
    prompt: "festive Christmas, deep red and evergreen green, white snow and white fur trim, shiny gold ornaments, warm candle light",
    palette: [
      "#140c0c", "#3a1012", "#6a1418", "#9a1e1e", "#cc3a2e", "#f06a4a",
      "#0e2014", "#1a3a22", "#265a32", "#3a8046", "#62aa5e",
      "#8a96a4", "#c4ccd6", "#e8eef4", "#ffffff",
      "#6a4c12", "#a87c1c", "#e0b23a", "#fae07a",
      "#3a2416", "#6a4428",
    ],
  },
  {
    id: "halloween",
    name: "Halloween",
    seasonal: true,
    keywords: w("halloween|dia das bruxas|ab[oó]boras?|pumpkins?|jack o'? ?lantern|bruxas?|witch(es)?|fantasmas?|ghosts?|esqueletos?|skeletons?|caveiras?|skulls?|morcegos?|bats?|vampir[oa]s?|vampires?|zumbis?|zombies?|ceifador|grim reaper|reaper|espantalho|scarecrow|assombrad[oa]|haunted|teia de aranha|cobweb"),
    mood: "spooky pumpkin orange, deep purple, black and bone white with eerie green glow",
    prompt: "spooky Halloween, pumpkin orange, deep purple and black, bone white, eerie green glow, cobwebs",
    palette: [
      "#0a080c", "#1a1420", "#2e2238", "#4a3460", "#6e4c8c", "#9a74b8",
      "#4a1e08", "#8a3a0c", "#c85e14", "#f08a24", "#ffbc4a",
      "#6a6458", "#a49c88", "#d8d0ba",
      "#1e4a12", "#3e8a1e", "#7ed23a",
    ],
  },
  {
    id: "pascoa",
    name: "Páscoa",
    seasonal: true,
    keywords: w("p[aá]scoa|easter|coelh(o|inho)s?( da p[aá]scoa)?|bunny|bunnies|ovos? de p[aá]scoa|easter eggs?|chocolate|primavera|spring"),
    mood: "soft pastel pink, lilac, mint and light yellow with chocolate brown",
    prompt: "cheerful Easter spring, pastel pink, lilac, mint green and light yellow, painted eggs, chocolate brown, white fluffy fur",
    palette: [
      "#2a1810", "#4a2c1c", "#6e4428", "#94623a",
      "#a0607a", "#d08aa4", "#f2b8cc", "#ffe0ea",
      "#6a5a9a", "#9a88cc", "#c8baf0",
      "#4a8a6a", "#7cc49a", "#b8ecca",
      "#c8a83a", "#f0d868", "#fff4b0",
      "#c4c4cc", "#ffffff",
    ],
  },
  {
    id: "medieval",
    keywords: w("medieval|cavaleiros?|knights?|castelos?|castles?|feudal|taverna|tavern|vila|village"),
    name: "Medieval",
    mood: "earthy muted natural colors",
    prompt:
      "medieval european fantasy, grey stone, dark oak wood, iron fittings, earthy muted colors",
    palette: [
      "#14110f", "#2b2621", "#4a423a", "#6e655a", "#958b7e", "#bdb3a4", "#e0d8ca",
      "#3a2416", "#5c3a22", "#7f5532", "#a37445", "#c89a62",
      "#2a3a1f", "#3f5a2b", "#5a7d38", "#7fa44c",
      "#5b1d1d", "#8c2f26", "#b9503a",
      "#8a6b1f", "#c49a2c", "#e8c75a",
    ],
  },
  {
    id: "elfico",
    keywords: w("[ée]lfic[oa]s?|elven|elf[oa]s?|elves|floresta|forest|fadas?|fair(y|ies)|druid[ae]?s?|ninfa|nymph"),
    name: "Élfico",
    mood: "soft fresh greens and pale silvery tones",
    prompt:
      "elven fantasy, pale carved wood, living vines, leaves, silver and soft emerald accents, elegant curved shapes",
    palette: [
      "#101a14", "#1d3326", "#2f5239", "#467a4f", "#64a366", "#93cc84", "#c8ecb0",
      "#3b2f22", "#5e4b34", "#8a7352", "#b9a07a", "#e3d3ae",
      "#5a6470", "#8b97a3", "#c4ccd4", "#f0f4f7",
      "#2a5a66", "#3f8a96", "#6cc0c4",
    ],
  },
  {
    id: "anao",
    keywords: w("an[aã]o|an[oõ]es|dwarf|dwarves|dwarven|minas?|mines?|min[eé]rios?|ores?|forjas?|forge|bigorna|anvil"),
    name: "Anão / Mina",
    mood: "dark warm earthy tones with bronze highlights",
    prompt:
      "dwarven mine, rough dark rock, heavy iron and bronze, glowing ore, sturdy blocky shapes",
    palette: [
      "#0f0d0c", "#221e1b", "#3a332d", "#554b42", "#73675b", "#968877",
      "#4a2a12", "#74411a", "#a05d22", "#c98236", "#e8ad5a",
      "#2f3438", "#4b5359", "#6d777e", "#9aa4aa",
      "#6a1c10", "#a8361a", "#e06a2a", "#ffb04a",
    ],
  },
  {
    id: "deserto",
    keywords: w("desertos?|deserts?|areia|sand|fara[oó]|pharaoh|eg[ií]pci[oa]s?|egypt(ian)?|m[uú]mias?|mumm(y|ies)|escaravelho|scarab|pir[aâ]mide|pyramid|o[aá]sis"),
    name: "Deserto",
    mood: "warm sunny sandy tones",
    prompt:
      "desert ancient civilization, sandstone, sun-bleached cloth, turquoise and gold ornaments",
    palette: [
      "#2a1c10", "#4d351d", "#76552f", "#a07a45", "#c9a263", "#e6c88c", "#f7e7bd",
      "#5c2f17", "#8c4a24", "#b86a35",
      "#145a5c", "#1f8a86", "#4cc2b0",
      "#7a5a12", "#b88a1c", "#e8c446",
    ],
  },
  {
    id: "gelo",
    keywords: w("gelo|ice|icy|geada|frost|frosty|neve|snow|snowy|congelad[oa]s?|frozen|inverno|winter|glacial|nevasca|blizzard|boneco de neve|snowman"),
    name: "Gelo",
    mood: "cold pale blue and white tones",
    prompt:
      "frozen north, snow, blue ice crystals, frosted stone, cold pale lighting",
    palette: [
      "#0c1420", "#18283c", "#284260", "#3e6488", "#5e8eb4", "#8ab8d8", "#bfe0f2", "#f2fbff",
      "#2c3036", "#4a5058", "#727a84", "#a4acb6",
      "#3a2c22", "#5e4a38",
    ],
  },
  {
    id: "pantano",
    keywords: w("p[aâ]ntanos?|swamps?|brejo|bog|marsh|veneno|venenos[oa]|poison(ous)?|t[oó]xic[oa]|toxic|lodo|sludge|sapos?|toads?|frogs?"),
    name: "Pântano",
    mood: "murky dark greens and browns",
    prompt:
      "swamp, murky water, moss, rotten wood, toxic green and purple tones",
    palette: [
      "#0e120c", "#1c2416", "#2f3a22", "#465630", "#627440", "#86954e", "#aab866",
      "#2a2018", "#463626", "#655038",
      "#2e1f3a", "#4c3260", "#73508c",
      "#4a6a18", "#7aa82a", "#b4e04a",
    ],
  },
  {
    id: "demoniaco",
    keywords: w("dem[oô]ni[oa]s?|demon(s|ic)?|demon[ií]ac[oa]|inferno|infernal|hell|hellish|lava|magma|diab[oa]|devil|enxofre|brimstone"),
    name: "Demoníaco",
    mood: "dark reddish and black tones with glowing embers",
    prompt:
      "hellish demonic, black obsidian, glowing lava cracks, bones, deep crimson",
    palette: [
      "#080506", "#170c0e", "#2a1216", "#44181c", "#6a1e1e", "#9a2a1e", "#d0461e",
      "#f2862a", "#ffd25a",
      "#2a2628", "#463f42", "#6a6064",
      "#c8bca4", "#e8dcc2",
    ],
  },
  {
    id: "celestial",
    keywords: w("celestial|sagrad[oa]s?|holy|santo|anjos?|angels?|angelical|angelic|divin[oa]|divine|c[eé]u|heaven(ly)?|templo|temple"),
    name: "Celestial",
    mood: "bright clean white and soft gold tones",
    prompt:
      "celestial holy temple, white marble, gold trim, soft light blue glow",
    palette: [
      "#1e2230", "#3a4058", "#626a88", "#9aa2bc", "#cdd2e2", "#f4f6fb",
      "#6a4c12", "#a07a1c", "#d4aa36", "#f6dc78",
      "#2a5a9a", "#4a8ad0", "#8cc0f2",
    ],
  },
];

/**
 * Sem tema reconhecido no Automático: materiais de fantasia medieval, mas as cores vêm da descrição
 * (o "earthy muted colors" do Medieval apagava o vermelho do Papai Noel).
 */
export const NEUTRAL: StylePreset = {
  id: "fantasia",
  name: "Fantasia",
  mood: "natural colors that follow the description",
  prompt: "classic medieval fantasy RPG, natural materials (stone, wood, iron, leather, cloth), colors exactly as described",
  palette: STYLES.find((s) => s.id === "medieval")!.palette,
};

export const AUTO_ID = "auto";
/** Só para a tela: o tema real é resolvido pela descrição (resolveStyle). */
export const AUTO: StylePreset = { ...NEUTRAL, id: AUTO_ID, name: "Automático", prompt: "o tema sai da descrição" };

/** Tema que a descrição pede, pela palavra-chave que aparece primeiro; datas comemorativas ganham no empate. */
export function detectStyle(subject: string): StylePreset | null {
  let best: { s: StylePreset; at: number } | null = null;
  for (const s of STYLES) {
    const m = s.keywords?.exec(subject);
    if (!m) continue;
    const at = m.index - (s.seasonal ? 1000 : 0);
    if (!best || at < best.at) best = { s, at };
  }
  return best?.s ?? null;
}

/** Tema de uma geração: escolhido na tela, ou (Automático) o que a descrição pede. */
export function resolveStyle(id: string | undefined, subject: string): StylePreset {
  if (!id || id === AUTO_ID) return detectStyle(subject) ?? NEUTRAL;
  return getStyle(id);
}

export function getStyle(id: string): StylePreset {
  if (id === AUTO_ID) return AUTO;
  if (id === NEUTRAL.id) return NEUTRAL;
  return STYLES.find((s) => s.id === id) ?? STYLES.find((s) => s.id === "medieval")!;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Cor geral pedida nos prompts de item/outfit: era sempre "dark medieval fantasy colors", até no Natal. */
export function paletteMood(style: StylePreset) {
  return style.id === "medieval" ? "dark medieval fantasy colors" : `rich saturated colors that follow the description and the theme (${style.mood})`;
}
