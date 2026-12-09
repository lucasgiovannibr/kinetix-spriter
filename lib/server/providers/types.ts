import type { SpriteType } from "../../types";

export interface GenerateImageInput {
  prompt: string;
  /** Imagem base (PNG/JPG) para edição: variações do set ou referência do usuário. */
  reference?: Buffer;
  /** Força do img2img quando há referência (0–1). Padrão do fornecedor se não vier. */
  denoise?: number;
  /**
   * Mapa de força por região (PNG cinza, mesmo enquadramento da referência): branco = a IA repinta com
   * a força toda, escuro = mexe pouco (preto = mantém a referência). Quem não suporta ignora.
   */
  keep?: Buffer;
  /** Dicas estruturadas. Os provedores reais ignoram; o mock usa para desenhar. */
  hint: {
    type: SpriteType;
    pieceKey: string;
    subject: string;
    palette: string[];
    seed: number;
  };
}

/**
 * Adaptador de modelo de imagem. Trocar de fornecedor = escrever outro adaptador;
 * o resto do pipeline não muda.
 */
export interface ImageProvider {
  name: string;
  generate(input: GenerateImageInput): Promise<Buffer>;
  /**
   * Repinta um molde (silhueta em tons chapados) mantendo a forma: image-to-image com ControlNet.
   * Opcional: sem ele, as paredes usam o caminho da textura.
   */
  paintGuide?(input: PaintGuideInput): Promise<Buffer>;
  /**
   * Item no estilo Tibia só pelo texto (SDXL + LoRA Tibia, sem molde), em fundo preto.
   * É o caminho que obedece formas novas do pedido (chifres, fogo, lâmina dupla); com molde a
   * forma vem do molde. Opcional: sem ele o modo livre usa o Flux.
   */
  tibiaSprite?(input: { subject: string; seed: number }): Promise<Buffer>;
}

export interface PaintGuideInput {
  prompt: string;
  /** Molde ampliado (PNG): imagem inicial e controle de arestas. */
  guide: Buffer;
  /** Mapa de profundidade do molde (PNG), mais claro = mais perto. */
  depth: Buffer;
  seed?: number;
  /** Material pedido pelo usuário (provedores com prompt curto, como o SDXL local, usam só isto). */
  subject?: string;
  /** Modelo: "wall" (padrão, SDXL nas paredes) ou "main" (o modelo dos itens, Flux). */
  model?: "wall" | "main";
  /** Força do img2img sobre o guia (padrão COMFY_GUIDE_DENOISE ou 0,9). */
  denoise?: number;
}
