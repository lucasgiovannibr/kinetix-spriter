import { paletteMood, type StylePreset } from "./styles";
import { toEnglish } from "./translate";
import { stripTheme, wallDecorFor } from "./pixel/wallDecor";
import type { SetTemplate, TemplatePiece } from "./templates";

const PIXEL =
  "Pixel art game sprite in the style of classic 2D MMORPG tiles. " +
  "Crisp hard pixels, no anti-aliasing, no blur, rich hand-placed shading with several tones per material.";

const OBJECT_VIEW =
  "Oblique top-down perspective: the top face, the south (front) face and the east (right) face are visible. " +
  "Light comes from the top-left, shadows fall to the bottom-right. Dark 1px outline around the object.";

/**
 * Vista de cada tipo de equipamento, medida nas referências do cliente
 * (referencias-cliente/wiki-itens): equipamento NÃO usa a vista oblíqua dos móveis.
 */
const ITEM_VIEWS: [RegExp, string][] = [
  [/\b(boots?|botas?|sabatons?|greaves|shoes?|sapatos?|footwraps?|galoshes|soles)\b/i, "a pair of boots seen from the side, one boot slightly behind the other, both toes pointing left"],
  [/\b(helmet|helm|capacete|hat|chap[eé]u|hood|capuz|mask|m[aá]scara|visor|crown|coroa)\b/i, "seen from the front, symmetric, slightly from above"],
  [/\b(legs|pants|trousers|cal[cç]as?|leggings|greaves)\b/i, "armored trousers seen from the front: a waist belt on top and two separate leg tubes going down to the knees, symmetric, no chest, no body"],
  [/\b(armor|armour|armadura|chestplate|plate|robe|t[uú]nica|mail|cota|cloak|manto|garb|vest)\b/i, "a chest armor seen from the front, symmetric, with shoulder pieces attached"],
  [/\b(shield|escudo|buckler)\b/i, "a shield seen from the front, filling the frame, slightly tilted"],
  [/\b(spellbook|book|livro|tome|tomo|grim[oó]rio)\b/i, "a closed book seen from the front at a slight angle, ornate cover"],
  [/\b(chests?|ba[uú]s?|arcas?|coffers?|treasure)(?=$|[^\p{L}])/iu, "a treasure chest seen from the front and slightly from above, lid closed, a box body with a curved domed lid, metal bands at the corners and a lock plate in the front center"],
  [/\b(box|boxes|caixas?|crates?|caixotes?|gift|presentes?)\b/i, "a box seen from the front and slightly from above, showing its top face and front face"],
  [/\b(quiver|aljava)\b/i, "a quiver standing upright and tilted to the right, arrows sticking out of the top"],
];
export function itemView(subject: string): string | null {
  for (const [re, v] of ITEM_VIEWS) if (re.test(subject)) return v;
  return null;
}

// Estilo dos itens do cliente: sombras quase pretas e brilho forte só nas bordas de luz.
// Sombra mais saturada que a luz em 70–83% das rampas, matiz gira só 5–7° (docs/guia-sprites-tibia.md).
const ITEM_LOOK =
  "Strong contrast: deep near-black shadows, bright highlights on the top-left edges, bold readable shapes. " +
  "Shadows get darker AND more saturated (rich, never greyish); hue shifts only slightly toward the shadow. " +
  "Light comes from the top-left. Dark 1px outline around the object.";

const OBJECT_BG =
  "One single object, centered, filling most of the frame, on a flat solid magenta (#FF00FF) background. " +
  "No text, no border, no frame, no ground shadow, no scenery.";

const TEXTURE_RULES =
  "Seamless tileable texture filling the ENTIRE image edge to edge, uniform density and evenly lit everywhere, no vignette, no darker or bluer edges. " +
  "No objects, no props, no doors, no windows, no horizon, no perspective, no text, no border.";

// "no planks" só quando o material não é madeira: no lote 2 a parede "wooden planks" virou tijolo
// porque o prompt dizia ao mesmo tempo "planks" e "no planks".
const WOOD = /\b(wood|wooden|plank|planks|log|logs|timber|bamboo|madeira|t[aá]bua|tronco|bambu)/i;
const noStrayMaterial = (subject: string, extra: string) => (WOOD.test(subject) ? "" : extra);

/**
 * Texturas (pisos e paredes) usam só o "clima" de cor do estilo, nunca os materiais:
 * no lote 1, "grey stone, dark oak wood" fez a IA espalhar pedras e tábuas na grama.
 */
function texturePrompt(template: SetTemplate, style: StylePreset, subject: string) {
  if (template.type === "wall") {
    return [
      PIXEL,
      "Flat front view of a wall surface, orthographic, soft light from the top-left.",
      `Subject: only ${toEnglish(subject)}, a wall surface made of this one material, the same element repeated across the whole image.`,
      surfaceTheme(subject, "wall"),
      TEXTURE_RULES,
      noStrayMaterial(subject, "No wooden planks."),
      surfaceColors(style, surfaceTheme(subject, "wall")),
    ].filter(Boolean).join(" ");
  }
  return [
    PIXEL,
    "Viewed from directly above, flat, soft light from the top-left.",
    `Subject: only ${toEnglish(subject)}, a plain continuous ground surface and nothing else.`,
    surfaceTheme(subject, "ground"),
    TEXTURE_RULES,
    noStrayMaterial(subject, "No wooden planks, no stones unless they are the subject."),
    surfaceColors(style, surfaceTheme(subject, "ground")),
  ].filter(Boolean).join(" ");
}

/**
 * Prompt para repintar o molde da parede (peça H). O molde já tem a forma exata;
 * a IA só desenha os elementos. Regras tiradas do estudo do cliente (docs/estudo-visual.md).
 */
export function wallPaintPrompt(style: StylePreset, subject: string) {
  // tema com decoração desenhada (wallDecor): a IA pinta só o material, sem enfeite
  const decorated = !!wallDecorFor(toEnglish(subject));
  const theme = decorated ? "Plain material only, no decorations, no figures, no ornaments, no symbols painted on it." : surfaceTheme(subject, "wall");
  return [
    PIXEL,
    "A single straight wall segment in oblique top-down view, keeping EXACTLY the shape of the input image:",
    "a long front face, a thin top strip and a small square post at the right end.",
    `Material: ${decorated ? stripTheme(toEnglish(subject)) : toEnglish(subject)}.`,
    theme,
    "Paint the wall as a few large hand-drawn elements (each stone or plank about one fifth of the wall height),",
    "each element shaded on its own with light from the top-left and a dark gap around it.",
    "The front face, the end face and the top have the same overall brightness.",
    "The square post at the right end can be a different, sturdier material (a wooden beam or a bigger stone).",
    "No outline around the wall, nothing else in the image, plain light grey background.",
    decorated ? `Colors: ${style.mood}.` : surfaceColors(style, theme),
  ].filter(Boolean).join(" ");
}

// No cliente, toda arma (espada, machado, clava, arco, varinha…) é desenhada na diagonal.
export const WEAPON = /\b(?:long|short|broad|great|bastard)?(sword|blade|claymore|katar|claws|sceptre|scepter|cetro|chopper|cudgel|sabre|saber|dagger|knife|axe|hatchet|club|mace|hammer|flail|morning ?star|(?:long|short|cross)?bow|arbalest|spear|lance|halberd|staff|wand|rod|scythe|katana|espada|adaga|faca|machado|clava|ma[cç]a|martelo|arco|besta|lan[cç]a|cajado|varinha|foice)\b/i;
// Medido nas armas do cliente (referencias-cliente/wiki-itens/armas-oficiais.png):
// ponta ou cabeça em cima-esquerda, cabo embaixo-direita; ocupa o tile quase todo.
const WEAPON_POSE = "Shown diagonally across the frame: the tip or head at the top-left, the handle at the bottom-right, filling the frame.";
// Arcos e bestas do cliente (Bow, Crossbow, Elvish Bow, Crossbow of Destruction…):
const BOW_POSE =
  "One single bow with no arrow, lying diagonally: the straight thin bowstring runs from the bottom-left corner to the top-right corner, " +
  "the curved limb bulges towards the top-left corner, both bow tips touch the frame corners, filling the frame. Thick chunky limbs, a bold clearly visible bowstring, big simple shapes.";
const CROSSBOW_POSE =
  "One single crossbow seen from above with no bolt, lying diagonally: the curved bow arms and the string across the top-left part, " +
  "the long straight stock running from the top-left to the bottom-right corner, the stock is clearly longer than the bow arms, filling the frame. Thick chunky stock and bow arms, big simple shapes.";
function weaponPose(subject: string) {
  if (/\b(crossbows?|arbalests?|bestas?)\b/i.test(subject)) return CROSSBOW_POSE;
  if (/\b(?:long|short|hunting|war|composite)?bows?\b|\barcos?\b/i.test(subject)) return BOW_POSE;
  return WEAPON_POSE;
}

export function buildPrompt(opts: {
  template: SetTemplate;
  piece: TemplatePiece;
  style: StylePreset;
  subject: string;
  hasReference: boolean;
  referenceMode?: "convert" | "inspire";
  isVariationOfBase?: boolean;
}): string {
  const { template, piece, style, subject, hasReference, referenceMode, isVariationOfBase } = opts;

  if (template.mode === "texture") {
    const base = texturePrompt(template, style, subject);
    return hasReference ? `${base} Use the attached reference image only for colors and material.` : base;
  }

  // itens: vista do tipo de equipamento (ou só a luz/contraste); móveis e demais: vista oblíqua
  const isItem = template.type === "item";
  const view = isItem ? itemView(subject) : null;
  const look = isItem ? (view ? `View: ${view}. ${ITEM_LOOK}` : ITEM_LOOK) : OBJECT_VIEW;
  const parts = [PIXEL, look, `Subject: ${subject}, ${piece.prompt}.`, OBJECT_BG, `Art style: ${style.prompt}.`];
  if (template.type === "item" && WEAPON.test(subject)) parts.splice(3, 0, weaponPose(subject));

  if (isVariationOfBase) {
    parts.push(
      "Use the attached image as the base design: keep exactly the same material, colors, shading and pixel style; change only what is described above.",
    );
  } else if (hasReference) {
    parts.push(
      referenceMode === "convert"
        ? "Redraw the attached reference image as this pixel art sprite, keeping its shape and colors."
        : "Use the attached reference image only as inspiration for colors and mood.",
    );
  }

  return parts.join(" ");
}

/**
 * Prompt para repintar um molde oficial (img2img): a forma, o tamanho e o contorno já vêm do
 * molde; a IA troca material, cores e ornamentos.
 */
// Nome do tipo de item em inglês, pela categoria do molde: o Flux entende mal português
// ("capacete de cavaleiro" virou um cavaleiro de corpo inteiro, por causa de "cavaleiro").
const MOLD_NOUN: Record<string, string> = {
  helmet: "a helmet (head armor only, no face, no body)",
  armor: "a chest armor (torso piece only, no head, no arms, no legs)",
  legs: "leg armor (trousers only: belt and two leg pieces, no body)",
  boots: "a pair of boots",
  shield: "a shield",
  // a fitinha marcadora pendurada embaixo do molde virava cabo de cetro/estandarte
  book: "a spellbook (a book only, with a short cloth bookmark ribbon hanging at the bottom, no handle, no stick, no staff, no pole)",
  quiver: "a quiver with arrows",
  sword: "a sword",
  axe: "an axe",
  club: "a mace or hammer",
  rod: "a magic rod",
  wand: "a magic wand",
  bow: "a bow",
  crossbow: "a crossbow",
  arrow: "an arrow",
  fist: "a fist weapon (katar or claws)",
};

export function moldPrompt(style: StylePreset, subject: string, res: 32 | 64 | 128 = 32, bg: "magenta" | "green" = "magenta", category?: string) {
  const noun = category && MOLD_NOUN[category];
  const en = toEnglish(subject);
  const what = noun ? `${noun}, described as: ${en}` : en;
  const bgText = bg === "green" ? "Flat solid pure green (#00FF00) background." : "Flat solid magenta background.";
  if (res !== 32)
    return [
      `Detailed pixel art game item sprite on a ${res}x${res} pixel grid, upscaled, crisp hard square pixels, thin black outline.`,
      `Repaint the input image as ${what}.`,
      "Keep the same pose, silhouette and size as the input, one single item, with an empty margin around it.",
      "Rich hand-placed shading with 4 to 5 tones per material in solid pixel clusters, no dithering:",
      "bright white or pale-yellow specular highlights on the top-left edges of metal and gems, deep rich saturated shadows on the bottom-right (never greyish),",
      "gold with warm yellow highlights and brown shadows, inner lines between parts in the darkest tone of that material,",
      `light from the top-left, strong readable contrast, ${paletteMood(style)}.`,
      `Art style: ${style.prompt}.`,
      bgText,
    ].join(" ");
  return [
    "Pixel art game item sprite on a 32x32 pixel grid, upscaled, crisp hard square pixels, thin 1px black outline.",
    `Repaint the input image as ${what}.`,
    "Keep exactly the same pose, silhouette size, pixel grid, outline thickness, shading style and level of detail as the input;",
    "change only the materials, colors and ornaments to match the description. Light from the top-left.",
    `Art style: ${style.prompt}.`,
    bgText,
  ].join(" ");
}

/**
 * Prompt do modo livre (sem molde): o formato vem só do texto, para pedidos que nenhum molde
 * oficial cobre ("escudo triangular", "machado de lâmina dupla curva"…). Mesmo estilo do molde:
 * grade 64, contorno preto, 4–5 tons por material, brilho só no lado da luz; o refinamento
 * (processFree) recorta, encaixa no quadro de 32 e aplica as rampas calibradas na Rubinot.
 */
const SHAPE_EN = /\b(triangular|round|circular|square|oval|curved|double|twin|serrated|spiral|star|heart|crescent|moon|winged|horned|twisted|kite|heater)\b/i;
/**
 * Material incomum pedido no texto: o Flux puxava para a armadura de placas de metal "padrão"
 * (o estilo medieval pede ferro, e o guia é um molde de metal). Uma frase explícita logo depois
 * do item faz o material vencer ("armadura de ossos" saía de placas azuis e douradas).
 */
const MATERIAL_HINTS: [RegExp, string][] = [
  [/\b(bones?|ossos?|osso)\b/i, "Made entirely of bones: ribs, vertebrae, skull pieces and bone plates in ivory white and pale beige, with dark brown gaps between bones; no metal plates."],
  [/\b(scales?|escamas?)\b/i, "Covered in overlapping reptile scales, each scale a small shaded pixel cluster."],
  [/\b(crystal|cristal|ice|gelo)\b/i, "Made of translucent crystal or ice in cold light blues and white, sharp faceted shapes."],
  [/\b(leather|couro|fur|pele)\b/i, "Made of stitched brown leather and fur, soft rounded shapes, no metal plates."],
];
/**
 * Efeitos e acabamento pedidos no texto: "espada com chamas" saía uma lâmina laranja lisa,
 * sem nenhuma labareda. A frase descreve o efeito como forma desenhada, não só como cor.
 */
const EFFECT_HINTS: [RegExp, string][] = [
  [/\b(fire|flames?|flaming|burning|embers?|fogo|chamas?|flamejantes?|brasas?)\b/i,
    "Wreathed in fire: distinct wavy flame tongues licking up along the item and rising past its outline, glowing yellow-white core, orange flames with deep red tips, a few small floating embers."],
  [/\b(lightning|thunder|electric|raios?|trov[aã]o|el[eé]trico)\b/i,
    // raios finos e brilho difuso sumiam na redução para 32 px (teste "espada de raio"): poucos e grossos
    // e "bolts grossos" o Flux ignora: o raio vira parte da forma (lâmina em zigue-zague), que sobrevive
    "The lightning is part of the item's own shape: the blade or head is a jagged zigzag lightning bolt made of solid electric cyan and white energy with a dark blue outline, a few short thick spark spikes along its edges. No thin lightning strands floating around it, no glow haze."],
  [/\b(frost|frozen|congelad[oa])\b/i, "Covered in frost: icy crystals and pale blue rime along the edges."],
  [/\b(poison|venom|veneno|venenos[oa])\b/i, "Toxic green poison oozing and dripping down its own sides, the drips stay attached to the item; no drops, puddles or splashes on the ground."],
  [/\b(shadow|cursed|sombras?|amaldi[cç]oad[oa])\b/i, "Surrounded by a dark purple smoky aura with wisps trailing off the edges."],
];
/**
 * Temas de data: "baú de natal" saía uma armadura cinza (dez/2026) — o Flux não sabia o que era
 * "natal" e o estilo medieval pedia cores terrosas. A frase traz as cores e os símbolos do tema,
 * e o tema vence a paleta do estilo (artStyle no freePrompt).
 */
const THEME_HINTS: [RegExp, string][] = [
  [/\b(christmas|xmas|natal(ino|ina)?)\b/i,
    "Christmas themed: festive bright red and deep green as the main colors with gold accents, a big red ribbon bow, holly leaves with red berries, candy-cane red and white stripes and a little white snow on top."],
  [/\b(halloween)\b/i, "Halloween themed: pumpkin orange, black and purple colors, carved jack-o'-lantern faces, little bats and cobwebs."],
  [/\b(easter|p[aá]scoa)\b/i, "Easter themed: soft pastel pink, yellow, mint and sky-blue colors, painted eggs with stripes and dots, ribbons."],
  [/\b(pirates?|piratas?)\b/i, "Pirate themed: weathered dark wood, brass and gold, a skull-and-crossbones emblem, rope details."],
];
/**
 * Tema em parede e piso (dez/2026): "Wall with Christmas elements" saiu uma parede de madeira lisa —
 * o prompt só dizia "Material: <pedido>" e pedia as cores terrosas do estilo. Aqui o tema vira
 * decoração desenhada na própria peça, e as cores do tema vencem as do estilo.
 */
const SURFACE_THEMES: [RegExp, { wall: string; ground: string }][] = [
  [/\b(christmas|xmas|natal(ino|ina)?)\b/i, {
    wall: "Decorated for Christmas: a thick green pine garland with red berries hangs along the top of the wall, big red ribbon bows tied on it at intervals, small shiny red and gold baubles hanging from the garland, white snow piled on the top strip and on the post. Bright festive red, deep green and gold accents over the wall material.",
    ground: "Christmas themed: fresh white snow with soft blue shadows, a few small red berries with holly leaves and tiny gold sparkles scattered evenly.",
  }],
  [/\b(halloween)\b/i, {
    wall: "Decorated for Halloween: carved glowing jack-o'-lantern pumpkins along the top, cobwebs in the corners, small purple and orange candles. Pumpkin orange, purple and black accents over the wall material.",
    ground: "Halloween themed: dark earth with scattered orange autumn leaves, small pumpkins and purple mushrooms.",
  }],
  [/\b(easter|p[aá]scoa)\b/i, {
    wall: "Decorated for Easter: pastel ribbons and flower garlands along the top, painted pastel eggs set into the wall. Soft pink, yellow, mint and sky-blue accents.",
    ground: "Easter themed: fresh green grass with small pastel flowers and a few painted eggs.",
  }],
];
export function surfaceTheme(subject: string, kind: "wall" | "ground") {
  const en = toEnglish(subject);
  return SURFACE_THEMES.find(([re]) => re.test(subject) || re.test(en))?.[1][kind] ?? "";
}
/** Cores do estilo, ou só a luz do estilo quando o tema traz as próprias cores. */
function surfaceColors(style: StylePreset, theme: string) {
  return theme ? `Keep the festive theme colors bright and saturated; the base material follows: ${style.mood}.` : `Colors: ${style.mood}.`;
}

export function themeHint(subject: string) {
  const en = toEnglish(subject);
  return THEME_HINTS.find(([re]) => re.test(subject) || re.test(en))?.[1] ?? "";
}

const ORNATE = /\b(ornate|ornamental|ornaments?|engraved|filigree|ornamentad[oa]|ornamentais|ornad[oa]|entalhad[oa]|detalhes|details?)\b/i;
const ORNATE_HINT = "Richly ornamented: engraved filigree patterns, a decorated crossguard or rim with curled ends, a set gemstone, gold trim.";

/** Pedido com efeito (fogo, raio…) ou ornamento: o Flux segue melhor que o LoRA. */
export function wantsEffect(subject: string) {
  const en = toEnglish(subject);
  return [...EFFECT_HINTS.map(([re]) => re), ORNATE].some((re) => re.test(subject) || re.test(en));
}

export function materialHint(subject: string) {
  const en = toEnglish(subject);
  const test = (re: RegExp) => re.test(subject) || re.test(en);
  return [
    MATERIAL_HINTS.find(([re]) => test(re))?.[1],
    EFFECT_HINTS.find(([re]) => test(re))?.[1],
    test(ORNATE) ? ORNATE_HINT : "",
    themeHint(subject),
  ].filter(Boolean).join(" ");
}

/**
 * Fundo: uma cor só, sólida, de borda a borda (pedido do usuário, dez/2026). O Flux trocava o
 * "#FF00FF" por vinho/rosa apagado com sombra e neve flutuando, e a remoção do fundo comia o item.
 * Junto com o guia em branco (blankGuide) o fundo sai liso.
 */
export function solidBg(bg: "magenta" | "green") {
  const c = bg === "green" ? "pure bright green (#00FF00)" : "pure bright magenta (#FF00FF)";
  return `The whole background is one single flat ${c} color from edge to edge: perfectly uniform and evenly lit, no gradient, no vignette, no texture, no floor, no cast shadow, no puddle or spilled liquid under the item, no particles, snowflakes or sparkles on the background, no dark border, frame or grunge around the image edges.`;
}

/** Visual do modo livre: "rich" (detalhado, padrão), "icon" (limpo), "pixel" (clássico), "render" (3D). */
export type FreeLook = "rich" | "icon" | "pixel" | "render";

export function freePrompt(style: StylePreset, subject: string, bg: "magenta" | "green" = "magenta", category?: string | null, lookOverride?: FreeLook) {
  const noun = category && MOLD_NOUN[category];
  // "uma espada" → "a sword": sem o artigo, para não sair "One single a sword"
  const en = toEnglish(subject).replace(/^\s*(a|an|the)\s+/i, "");
  // o texto do usuário vem primeiro: com o substantivo do molde na frente o Flux desenhava o escudo
  // "padrão" e ignorava "triangular"
  const what = noun ? `${en} (${noun})` : en;
  const view = WEAPON.test(subject) ? weaponPose(subject) : itemView(subject) ? `View: ${itemView(subject)}.` : "";
  const shape = SHAPE_EN.exec(en);
  // armas de cabeça (machado, maça, martelo): no teste livre vinham com cabo comprido de 1 px e
  // cabeça minúscula; nas do cliente a cabeça ocupa metade do item
  const head = /\b(axe|hatchet|club|mace|hammer|flail|halberd|scythe|morning ?star)\b/i.test(en)
    ? "Oversized head taking up about half of the item, short thick handle."
    : "";
  // ITEM_FREE_LOOK=render: pede ilustração 3D de alta qualidade em vez de pixel art; a conversão
  // nativa (grade 64) é quem pixeliza. O usuário notou que imagem com mais volume/qualidade vira
  // sprite melhor; o "pixel art" do Flux vem com grade irregular (16 a 23 px por pixel).
  // "Ícone limpo" (ITEM_FREE_LOOK=icon) — o que se vê nos sprites do MagicPixel — formas grandes e
  // simples, sombreamento chapado em poucos degraus, superfícies lisas (textura fina vira ruído a 64 px),
  // contorno escuro, objeto centralizado com margem. Sem "pixel art" nem tamanho no prompt.
  // ITEM_FREE_LOOK=icon: ícone limpo; =pixel: prompt antigo de pixel art; =render: ilustração 3D.
  const look = lookOverride ?? process.env.ITEM_FREE_LOOK ?? "rich";
  // equipamento (molde, arma ou vista de equipamento) mantém o texto de placas e frisos
  const equipment = !!category || WEAPON.test(subject) || WEAPON.test(en) || /armor|boots|trousers|shield|helmet|symmetric/.test(itemView(subject) ?? "");
  // tema com cores próprias (Natal, Halloween…) vence a paleta do estilo ("earthy muted colors")
  const artStyle = themeHint(subject)
    ? `Art style for shading and outline only, keep the theme colors bright: ${style.prompt.replace(/,?[^,]*\bcolou?rs?\b[^,]*/gi, "")}.`
    : `Art style: ${style.prompt}.`;
  // Padrão (dez/2026): "rich", híbrido — venceu o "ícone limpo" no teste 9-rico (o ícone deixava
  // armaduras simples demais). As armaduras que o usuário achou excelentes vieram
  // do prompt "pixel art detalhado": detalhe rico mas ESTRUTURADO (friso nas bordas das placas, costelas,
  // rebites), sombra azul-marinho muito escura, brilho forte em cada parte arredondada, 2–3 materiais de
  // cores contrastantes, objeto grande (50–60 px de 64). Do MagicPixel fica a superfície lisa (sem
  // arranhão/granulado, que viram ruído) e a margem pequena.
  if (look === "rich")
    return [
      "Detailed pixel art game item sprite on a 64x64 pixel grid, upscaled, crisp hard square pixels, dark outline.",
      `One single ${what}, centered, big, about 85% of the frame, with a small empty margin around it, compact chunky silhouette, every part at least 3 pixels thick.`,
      materialHint(subject),
      shape ? `Its overall silhouette is clearly ${shape[0]}, exactly as described.` : "",
      head,
      view,
      // equipamento: placas, frisos e tecido. Outros objetos (baú, poção, comida…): essa frase puxava
      // para armadura — o "baú de natal" saiu um peitoral com ombreiras.
      equipment
        ? "Rich structured detail that follows the form: ornate trim lines along every plate edge, layered plates, rivets, engravings and gems, with smooth clean surfaces between them, no scratches, no grain, no noisy texture."
        : "Rich structured detail that follows the object's own form and parts as described, with smooth clean surfaces between details, no scratches, no grain, no noisy texture. It is not armor and not clothing.",
      equipment
        ? "Two or three clearly different materials with contrasting colors, like steel with gold trim and colored cloth."
        : "Two or three clearly different materials with contrasting colors that fit the object.",
      "Shading with 4 to 5 tones per material in solid pixel clusters, no dithering: a bright specular hotspot on every rounded part, very dark cool navy shadows, light from the top-left, high contrast.",
      artStyle,
      solidBg(bg),
      "No text, no frame, no ground shadow, no reflection, no scenery, no glow haze on the background.",
    ].filter(Boolean).join(" ");
  if (look === "icon")
    return [
      "Clean stylized fantasy RPG inventory icon, hand-painted game art.",
      `One single ${what}, centered, about three quarters of the frame, with empty margin around it, bold simple readable silhouette.`,
      materialHint(subject),
      shape ? `Its overall silhouette is clearly ${shape[0]}, exactly as described.` : "",
      head,
      view,
      "Large simple shapes and few big details, smooth clean surfaces with no noisy texture, no scratches, no grain.",
      "Cel shading in three or four hard value steps per material, one bright highlight band on metal, light from the top-left, rich saturated shadows on the bottom-right.",
      "A thick dark outline around the whole item.",
      `Art style: ${style.prompt}.`,
      solidBg(bg),
      "No text, no frame, no ground shadow, no reflection, no scenery, no glow haze on the background.",
    ].filter(Boolean).join(" ");
  if (look === "render")
    return [
      "High-quality 3D rendered fantasy game item icon, like a polished RPG inventory illustration.",
      `One single ${what}, centered, big, filling most of the frame, compact chunky silhouette with bold readable shapes.`,
      materialHint(subject),
      shape ? `Its overall silhouette is clearly ${shape[0]}, exactly as described.` : "",
      head,
      view,
      "Sculpted volume and detailed materials: polished metal with sharp specular highlights, worn leather, faceted gems, engraved ornaments.",
      "Strong key light from the top-left, deep rich saturated shadows on the bottom-right (never greyish), high contrast, a thin dark outline around the whole item.",
      `Art style: ${style.prompt}.`,
      solidBg(bg),
      "No text, no frame, no ground shadow, no reflection, no scenery, no glow haze on the background.",
    ].filter(Boolean).join(" ");
  return [
    "Detailed pixel art game item sprite on a 64x64 pixel grid, upscaled, crisp hard square pixels, thin black outline.",
    `One single ${what}, centered, big, filling most of the frame, compact chunky silhouette, every part at least 3 pixels thick.`,
    materialHint(subject),
    shape ? `Its overall silhouette is clearly ${shape[0]}, exactly as described.` : "",
    head,
    view,
    "Rich hand-placed shading with 4 to 5 tones per material in solid pixel clusters, no dithering:",
    "small bright specular highlights on the top-left edges of metal and gems, deep dark saturated shadows on the bottom-right (never greyish),",
    "gold with yellow highlights and orange-brown shadows, small details like rivets, gems and engravings,",
    `inner lines between parts in the darkest tone of that material, light from the top-left, ${paletteMood(style)}.`,
    `Art style: ${style.prompt}.`,
    solidBg(bg),
    "No text, no frame, no ground shadow, no scenery.",
  ].filter(Boolean).join(" ");
}

/**
 * Prancha 2×2 (dez/2026): o prompt de item único (ícone limpo) vira 4 variações do mesmo item, uma por
 * quadrante, no mesmo estilo — as "várias tomadas" do MagicPixel numa geração só. Cada item flutua no
 * seu quadrante (o teste trouxe machados com chão e pedras).
 */
export function freeSheetPrompt(single: string): string {
  return single
    .replace("Clean stylized fantasy RPG inventory icon, hand-painted game art.", "Clean stylized fantasy RPG inventory icons, hand-painted game art, item sheet.")
    .replace("Detailed pixel art game item sprite on a 64x64 pixel grid,", "Detailed pixel art game item sprites, item sheet, each on its own 64x64 pixel grid,")
    .replace(
      /One single (.+?), centered, .*?with (?:a small )?empty margin around it,/,
      "A 2x2 sheet of four design variations of the same $1, all four keep the same material, colors and magic effect and only the shape details change, one in each quadrant, each centered in its own quadrant with wide empty margin, never crossing into the next quadrant, all four in the same art style, colors and lighting, each with",
    )
    .replaceAll("filling the frame", "filling its quadrant")
    .replace("No text, no frame,", "Each item floats alone on the plain background: nothing under it, no ground, no rocks, no pedestal, no debris. No text, no frame, no dividing lines,");
}
