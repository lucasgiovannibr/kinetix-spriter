import type { SpriteCategory, SpriteType } from "./types";

export interface TemplatePiece {
  key: string;
  label: string;
  /** Instrução extra para a IA sobre esta peça. */
  prompt: string;
  /**
   * Quanto do tile o objeto ocupa (0–1), alinhado embaixo e centralizado.
   * A IA não respeita tamanho relativo (no lote 1, "25 moedas" encheu o quadro todo),
   * então o tamanho é decidido aqui, não no prompt.
   */
  fill?: number;
}

export interface SetTemplate {
  type: SpriteType;
  name: string;
  description: string;
  category: SpriteCategory;
  /**
   * "object": a IA desenha cada peça; o app recorta e reduz.
   * "texture": a IA desenha UMA textura; o app monta todas as peças a partir dela.
   */
  mode: "object" | "texture";
  width: number;
  height: number;
  /** Contorno escuro de 1 px (objetos sim, pisos não). */
  outline: boolean;
  pieces: TemplatePiece[];
}

export const STACK_COUNTS = [1, 2, 3, 4, 5, 10, 25, 50];
const STACK_FILL: Record<number, number> = { 1: 0.4, 2: 0.5, 3: 0.55, 4: 0.6, 5: 0.65, 10: 0.75, 25: 0.88, 50: 1 };

// Tamanho dos itens: medido por categoria em lib/spec.ts (fonte única).
export { itemFill } from "./spec";

export const WALL_PIECES: TemplatePiece[] = [
  { key: "h", label: "Horizontal", prompt: "" },
  { key: "v", label: "Vertical", prompt: "" },
  { key: "corner", label: "Canto", prompt: "" },
  { key: "pillar", label: "Poste", prompt: "" },
  { key: "window_h", label: "Janela H", prompt: "" },
  { key: "window_v", label: "Janela V", prompt: "" },
  { key: "arch_h", label: "Passagem H", prompt: "" },
  { key: "arch_v", label: "Passagem V", prompt: "" },
  // Portas: 4 tipos × fechada/aberta × H/V (16), geradas da mesma textura.
  ...(["default", "locked", "experience", "house"] as const).flatMap((k) =>
    (["closed", "open"] as const).flatMap((st) =>
      (["h", "v"] as const).map((ax) => ({
        key: `door_${k}_${st}_${ax}`,
        label: `${{ default: "Porta", locked: "Porta trancada", experience: "Porta de nível", house: "Porta de casa" }[k]} ${ax.toUpperCase()}${st === "open" ? " aberta" : ""}`,
        prompt: "",
      })),
    ),
  ),
];

export const BORDER_KEYS = [
  "edge_n", "edge_e", "edge_s", "edge_w",
  "outer_ne", "outer_nw", "outer_se", "outer_sw",
  "inner_ne", "inner_nw", "inner_se", "inner_sw",
] as const;
export type BorderKey = (typeof BORDER_KEYS)[number];

export const TEMPLATES: Record<SpriteType, SetTemplate> = {
  item: {
    type: "item",
    name: "Item",
    description: "Arma, poção, ferramenta, armadura… 1 sprite 32×32, várias opções para escolher.",
    category: "item",
    mode: "object",
    width: 32,
    height: 32,
    outline: true,
    pieces: [{ key: "item", label: "Item", prompt: "a single item icon" }],
  },
  outfit: {
    type: "outfit",
    name: "Outfit",
    description: "Personagem parado e andando nas 4 direções. Arte na grade 64 entregue em 2× (128×128), como os custom do Rubinot.",
    category: "outfit",
    mode: "object",
    width: 128,
    height: 128,
    outline: true,
    pieces: [
      { key: "outfit/S", label: "Frente (S)", prompt: "" },
      { key: "outfit/L", label: "Direita (L)", prompt: "" },
      { key: "outfit/O", label: "Esquerda (O)", prompt: "" },
      { key: "outfit/N", label: "Costas (N)", prompt: "" },
      // tiras de 8 quadros (1024×128), formato do Rubinot
      { key: "outfit/walk_S", label: "Andando (S)", prompt: "" },
      { key: "outfit/walk_L", label: "Andando (L)", prompt: "" },
      { key: "outfit/walk_O", label: "Andando (O)", prompt: "" },
      { key: "outfit/walk_N", label: "Andando (N)", prompt: "" },
    ],
  },
  stackable: {
    type: "stackable",
    name: "Empilhável",
    description: "Gold, flechas, gemas… 8 sprites por quantidade (1 a 50).",
    category: "item",
    mode: "object",
    width: 32,
    height: 32,
    outline: true,
    pieces: STACK_COUNTS.map((n) => ({
      key: `stack/${n}`,
      label: `×${n}`,
      fill: STACK_FILL[n],
      prompt:
        n === 1
          ? "exactly one single unit lying flat"
          : n <= 5
            ? `exactly ${n} units lying together in a tiny cluster`
            : `a pile of about ${n} units, ${n >= 25 ? "a large heap" : "a small heap"}`,
    })),
  },
  ground: {
    type: "ground",
    name: "Piso + bordas",
    description: "1 imagem de IA vira 4 variações de piso e 12 bordas automáticas.",
    category: "ground",
    mode: "texture",
    width: 32,
    height: 32,
    outline: false,
    pieces: [
      { key: "ground/0", label: "Variação 1", prompt: "" },
      { key: "ground/1", label: "Variação 2", prompt: "" },
      { key: "ground/2", label: "Variação 3", prompt: "" },
      { key: "ground/3", label: "Variação 4", prompt: "" },
    ],
  },
  wall: {
    type: "wall",
    name: "Paredes",
    description: "1 imagem de IA vira 24 peças: H, V, canto, poste, janelas, passagens e 16 portas (normal, trancada, de nível e de casa; abertas e fechadas).",
    category: "wall",
    mode: "texture",
    // Paredes altas ocupam 2×2 tiles; a base fica no tile de baixo-direita.
    width: 64,
    height: 64,
    outline: true,
    pieces: WALL_PIECES.map((p) => ({ ...p, key: `wall/${p.key}` })),
  },
};
