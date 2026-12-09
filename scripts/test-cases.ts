/** Casos de teste com imagens da fal (nome do arquivo → tipo, estilo, descrição, peça). */
import type { SpriteType } from "../lib/types";

export const cases: [string, SpriteType, string, string, string?][] = [
  // Lote 2 (7 imagens + 1 reserva). Lote 1 (01–04) já foi feito.
  ["05-wall-medieval", "wall", "medieval", "grey castle stone blocks"],
  ["06-ground-medieval", "ground", "medieval", "short green grass"],
  ["07-item-medieval", "item", "medieval", "red health potion in a round glass flask"],
  ["08-item-anao", "item", "anao", "heavy dwarven plate armor chestpiece"],
  ["09-ground-deserto", "ground", "deserto", "desert sand with small pebbles"],
  ["10-wall-elfico", "wall", "elfico", "pale carved wooden planks"],
  ["11-item-elfico", "item", "elfico", "elven longbow made of pale wood with leaf carvings"],
  // arcos e bestas (pose medida no cliente)
  ["20-arco-madeira", "item", "medieval", "simple wooden bow with a golden grip"],
  ["21-arco-fogo", "item", "medieval", "red demonic bow with flame ornaments"],
  ["22-besta-madeira", "item", "medieval", "wooden crossbow with iron fittings"],
  ["23-besta-gelo", "item", "medieval", "icy blue crystal crossbow with silver details"],
  ["24-capacete", "item", "medieval", "green orcish war helmet with bone horns"],
  ["25-calcas", "item", "medieval", "golden plate legs with red gems"],
  ["26-botas", "item", "medieval", "purple leather boots with silver buckles"],
  ["27-escudo", "item", "medieval", "blue kite shield with a white eagle emblem"],
  ["28-machado", "item", "medieval", "black iron battle axe with a red blade"],
  ["29-wand", "item", "medieval", "green poison wand with a snake head"],
  ["30-capacete-magia", "item", "medieval", "medieval helmet with blue magic elements"],
  ["31-legs-ouro", "item", "medieval", "golden plate legs with red gems"],
  ["32-legs-aco", "item", "medieval", "steel knight legs with blue cloth"],
  ["33-espada", "item", "medieval", "steel longsword with a golden hilt"],
  ["34-machado", "item", "medieval", "black iron battle axe with a red blade"],
  ["35-botas", "item", "medieval", "golden boots with blue gems"],
  // outfit: contorno tingido e checagem de estilo
  ["40-outfit", "outfit", "medieval", "knight in blue steel armor with a red cape"],
  // modo livre pelo LoRA Tibia: forma/efeito que o molde ignora
  ["41-livre-espada-fogo", "item", "medieval", "espada de fogo"],
  ["42-livre-capacete-chifres", "item", "medieval", "capacete de aço com chifres"],
  ["43-livre-machado-duplo", "item", "medieval", "machado de lâmina dupla curva"],
  ["44-livre-escudo-triangular", "item", "medieval", "escudo triangular de ouro"],
  ["45-livre-cajado-caveira", "item", "medieval", "cajado com uma caveira no topo"],
  ["46-livre-armadura-ossos", "item", "medieval", "armadura de ossos de dragão"],
];
