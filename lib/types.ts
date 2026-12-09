import type { ShapeReport } from "./pixel/shapeCheck";
import type { StyleReport } from "./pixel/styleCheck";

export type SpriteType = "item" | "stackable" | "ground" | "wall" | "outfit";

/** Categoria usada no mini-mapa e na exportação. */
export type SpriteCategory = "item" | "ground" | "border" | "wall" | "outfit";

export interface ValidationResult {
  ok: boolean;
  issues: string[];
  /** Checagem de estilo contra as medidas do cliente: só avisos, não invalida a sprite. */
  style?: StyleReport;
  /** Checagem de forma (tamanho, base, ancoragem, cores) contra lib/spec.ts: só avisos. */
  shape?: ShapeReport;
}

export interface Sprite {
  id: string;
  setId: string;
  /** Chave da variação dentro do set, ex.: "wall/h", "border/inner_ne", "stack/25". */
  key: string;
  label: string;
  category: SpriteCategory;
  width: number;
  height: number;
  /** PNG em data URL. */
  png: string;
  /** Tira de animação: quantos quadros lado a lado (cada um com width/frames de largura). */
  frames?: number;
  /** Velocidade da tira (quadros por segundo). Sem isto, ~9 fps (andar do outfit). Luzes: 6 fps. */
  fps?: number;
  /** Especificação medida (lib/spec.ts) que o QA usa para esta sprite. */
  specId?: string;
  validation: ValidationResult;
  favorite?: boolean;
}

export interface SpriteSet {
  id: string;
  type: SpriteType;
  styleId: string;
  subject: string;
  provider: string;
  createdAt: number;
  sprites: Sprite[];
  /** Nome dado pelo usuário (senão mostra o pedido). */
  name?: string;
  favorite?: boolean;
  /** Parâmetros do pedido (sem a imagem de referência), para "gerar de novo". */
  request?: Omit<GenerateRequest, "reference">;
  /** Tempo da geração em ms. */
  elapsedMs?: number;
}

export interface GenerateRequest {
  type: SpriteType;
  styleId: string;
  subject: string;
  /** Imagem de referência opcional (data URL). */
  reference?: string;
  /** "convert" redesenha a referência; "inspire" usa só como guia de estilo. */
  referenceMode?: "convert" | "inspire";
  /** Quantas opções gerar para itens comuns (1–4). */
  options?: number;
  /** Visual do item no modo livre: detalhado (padrão), limpo, pixel clássico ou render 3D. */
  look?: "rich" | "icon" | "pixel" | "render";
  /** Modo rápido: as opções saem de uma prancha 2×2 (uma geração só, menos detalhe). */
  fast?: boolean;
}

export interface GenerateResponse {
  sets: SpriteSet[];
  warnings: string[];
}
