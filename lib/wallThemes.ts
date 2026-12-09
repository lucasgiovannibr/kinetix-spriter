import type { StylePreset } from "./styles";
import { stripTheme } from "./pixel/wallDecor";

/**
 * Paredes temáticas "imaginadas" (dez/2026). O usuário não quer a mesma guirlanda desenhada por código
 * em toda parede: quer que a IA invente — madeira de outra cor, guirlanda diferente, rosto do Papai Noel…
 * O SDXL + molde não desenha figura legível nesse tamanho (virava confete), então o Flux desenha a
 * FRENTE da parede de chapado, e o código aplica esse desenho nas 24 peças (paintHFromFace).
 * Cada pedido gera várias versões, cada uma com uma ideia desta lista (sorteada pela semente).
 */
const CONCEPTS: { re: RegExp; ideas: string[] }[] = [
  {
    re: /\b(christmas|xmas|natal(ino|ina)?)\b/i,
    ideas: [
      "red painted wooden planks with one big green Christmas wreath with a red bow in the center",
      "white-washed timber boards with one large friendly Santa Claus face painted in the center, big white beard and red hat",
      "dark green wooden planks framed by red and white candy-cane stripes, a big golden star in the middle",
      "gingerbread cookie wall with thick white icing swirls and colorful candy buttons",
      "grey stone bricks with a thick pine garland across the top, big red bows and colored Christmas lights",
      "rustic brown log wall with one big red Christmas stocking hanging in the middle and holly leaves",
      "frozen pale blue ice bricks with big snowflake carvings and icicles hanging from the top edge",
      "red and white striped painted boards with one big golden bell and a green ribbon",
      "pale blue painted boards with one big red ribbon bow and two silver baubles",
      "deep red brick wall with snow on top and a big round wreath of pine and pine cones",
    ],
  },
  {
    re: /\bhalloween\b/i,
    ideas: [
      "dark purple wooden planks with one big carved glowing jack-o'-lantern in the center",
      "old grey stone bricks covered with cobwebs and a big painted white skull",
      "black wooden boards with orange painted bats and a big full moon",
      "mossy green stone with glowing green witch runes and a small cauldron painting",
    ],
  },
  {
    re: /\b(easter|p[aá]scoa)\b/i,
    ideas: [
      "pastel pink wooden planks with one big painted Easter egg with zigzag stripes",
      "light yellow boards with a painted white bunny face and spring flowers",
      "soft mint green bricks with a garland of pastel eggs across the top",
      "light sky-blue wooden boards with one big basket full of colorful painted eggs in the center",
      "cream stone bricks with a big wreath of spring flowers and pastel ribbons",
      "lavender painted planks with one big yellow chick hatching from a cracked egg",
      "white picket boards with green grass at the bottom edge and tulips painted in the middle",
    ],
  },
];

const conceptsFor = (en: string) => CONCEPTS.find((c) => c.re.test(en));

/** O tema tem lista de ideias (Natal, Halloween, Páscoa)? */
export function hasWallConcepts(en: string) {
  return !!conceptsFor(en);
}

/**
 * n ideias diferentes para o pedido. Se o usuário descreveu algo além do tema ("parede de madeira com
 * papai noel"), a 1ª versão é o pedido dele inteiro e as outras completam com ideias da lista.
 */
export function wallConcepts(en: string, seed: number, n: number): string[] {
  const list = conceptsFor(en)?.ideas ?? [];
  const own = stripTheme(en);
  const out: string[] = [];
  const said = !/^(wall of grey stone bricks|walls?)$/i.test(own);
  if (said) out.push(ownConcept(en));
  const start = Math.abs(seed) % Math.max(1, list.length);
  // passo 3 espalha as ideias pela lista; com tamanho múltiplo de 3 o passo voltava sempre à mesma
  // ideia (as 3 paredes de Páscoa saíram iguais, dez/2026), então aí anda de 1 em 1
  const step = list.length % 3 === 0 ? 1 : 3;
  for (let i = 0; out.length < n && i < list.length; i++) out.push(list[(start + i * step) % list.length]);
  return out.slice(0, n);
}

/**
 * O pedido do usuário como "material + um elemento grande pintado no meio": com o texto cru
 * ("wood wall with Christmas Santa Claus") o Flux desenhava uma cena inteira (porta, árvore, presentes).
 */
function ownConcept(en: string) {
  const m = en.match(/^(.*?)\s+with\s+(.*)$/i);
  const theme = /(christmas|xmas|halloween|easter)/i.exec(en)?.[1] ?? "";
  if (!m) return `${en}, plain material with one big ${theme} decoration painted in the center`;
  let deco = m[2].replace(/\b(christmas|xmas|halloween|easter)\b/gi, "").replace(/\s+/g, " ").trim();
  if (/^santa( claus)?$/i.test(deco)) deco = "Santa Claus face with white beard and red hat";
  return `${m[1]} made of plain ${theme ? theme + "-colored " : ""}material, with one ${deco || theme + " decoration"} painted directly on it in the center`;
}

/**
 * Prompt do Flux para a frente da parede. Começa pelo enquadramento (close-up só da superfície):
 * o Flux ignora "sem porta, sem árvore" e o que vem primeiro manda.
 */
export function wallFacePrompt(style: StylePreset, concept: string) {
  return [
    `Extreme close-up of a flat wall surface seen straight from the front, the wall fills the whole image edge to edge: ${concept}.`,
    "The camera sees only the wall itself, nothing in front of it and nothing around it.",
    "The decoration is medium sized, about half the height of the wall, centered, with plenty of plain wall material visible all around it.",
    "Pixel art game texture in the style of classic 2D MMORPG tiles: crisp hard pixels, rich hand-placed shading.",
    "Big bold shapes that stay readable when shrunk to 32x32 pixels, dark outlines around the decoration, light from the top-left, bright saturated festive colors.",
    `The wall material keeps ${style.mood}.`,
  ].join(" ");
}

// ---------------- pisos ----------------
// Mesmo caminho das paredes (dez/2026): "piso de halloween" saía terra marrom com folhinhas de 2 px
// desenhadas por código. Agora o Flux imagina o chão do tema, 3 versões com ideias diferentes.
const GROUND_CONCEPTS: { re: RegExp; ideas: string[] }[] = [
  {
    re: /\b(christmas|xmas|natal(ino|ina)?)\b/i,
    ideas: [
      "lumpy fresh snow with soft blue shadows, a few holly sprigs with red berries and tiny gold sparkles",
      "red and green festive checkered stone tiles with a dusting of snow",
      "snowy grey cobblestones with frost in the gaps and scattered red berries",
      "warm wooden floor planks with scattered candy canes, wrapped sweets and pine needles",
      "packed snow path with footprints and fallen pine cones",
    ],
  },
  {
    re: /\bhalloween\b/i,
    ideas: [
      "dark purple cobblestones with glowing orange cracks between the stones",
      "graveyard dirt with scattered small bones, skulls and dry orange autumn leaves",
      "old dark wooden floorboards with cobwebs, wax drips and a few small candles",
      "mossy dark green flagstones with small glowing purple mushrooms",
      "black soil with fallen orange and red autumn leaves and tiny pumpkins",
    ],
  },
  {
    re: /\b(easter|p[aá]scoa)\b/i,
    ideas: [
      "fresh green grass with small pastel painted eggs and white daisies",
      "pastel pink and mint checkered tiles with small flowers",
      "spring flower meadow with tulips, daisies and short green grass",
      "light sand path with pastel eggs and clover leaves",
    ],
  },
];

export function hasGroundConcepts(en: string) {
  return GROUND_CONCEPTS.some((c) => c.re.test(en));
}

/** n ideias de piso; se o usuário descreveu algo além do tema, a 1ª versão é o pedido dele. */
export function groundConcepts(en: string, seed: number, n: number): string[] {
  const list = GROUND_CONCEPTS.find((c) => c.re.test(en))?.ideas ?? [];
  const own = en.replace(/\b(christmas|xmas|halloween|easter|floor|ground|of|with|and)\b/gi, "").trim();
  const out: string[] = own ? [`${en}, seamless ground`] : [];
  const step = list.length % 3 === 0 ? 1 : 3;
  const start = Math.abs(seed) % Math.max(1, list.length);
  for (let i = 0; out.length < n && i < list.length; i++) out.push(list[(start + i * step) % list.length]);
  return out.slice(0, n);
}

/** Prompt do Flux para o piso: visto de cima, contínuo, elementos pequenos espalhados por igual. */
export function groundFacePrompt(style: StylePreset, concept: string) {
  return [
    `Seamless tileable floor texture seen straight from above, filling the whole image edge to edge: ${concept}.`,
    "Small and medium elements spread evenly over the whole image, nothing big in the middle, uniform density everywhere.",
    "Pixel art game tile in the style of classic 2D MMORPG ground tiles: crisp hard pixels, rich hand-placed shading, light from the top-left.",
    "Evenly lit from edge to edge, no vignette, no darker corners, no border, no perspective, no horizon.",
    `Base colors follow ${style.mood}, the themed elements are bright and saturated.`,
  ].join(" ");
}
