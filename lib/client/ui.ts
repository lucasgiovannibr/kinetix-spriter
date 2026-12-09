"use client";
import type { GenerateRequest, Sprite, SpriteSet, SpriteType } from "../types";

/** Rascunho do formulário de criação (persistido; a referência fica só em memória). */
export interface Draft {
  type: SpriteType;
  styleId: string;
  subject: string;
  reference?: string | null;
  referenceMode: "convert" | "inspire";
  options: number;
  look: NonNullable<GenerateRequest["look"]>;
  fast: boolean;
}

export const DEFAULT_DRAFT: Draft = {
  type: "item",
  styleId: "auto",
  subject: "",
  reference: null,
  referenceMode: "inspire",
  options: 4,
  look: "rich",
  fast: false,
};

/** Um pedido na fila de geração. */
export interface Job {
  id: string;
  request: GenerateRequest;
  status: "queued" | "running" | "done" | "error";
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
  warnings?: string[];
  setIds?: string[];
}

/** Opção de item = par 64×64 + 32×32 da mesma imagem; nos outros tipos cada sprite é uma opção. */
export interface SpriteGroup {
  key: string;
  label: string;
  big?: Sprite;
  small?: Sprite;
  /** Sprite principal (para seleção e ações). */
  main: Sprite;
}

export function groupSprites(set: SpriteSet): SpriteGroup[] {
  if (set.type !== "item") return set.sprites.map((s) => ({ key: s.key, label: s.label, main: s, big: s.width > 32 ? s : undefined, small: s.width <= 32 ? s : undefined }));
  const groups = new Map<string, SpriteGroup>();
  for (const s of set.sprites) {
    const base = s.key.replace(/\/64$/, "");
    const g = groups.get(base) ?? { key: base, label: optionLabel(s.label), main: s };
    if (s.width >= 64) ((g.big = s), (g.main = s));
    else {
      g.small = s;
      if (!g.big) g.main = s;
    }
    groups.set(base, g);
  }
  return [...groups.values()];
}

/** "Opção 1 (livre · Flux) 64×64" → "Opção 1". */
export function optionLabel(label: string) {
  return label.replace(/\s*\(.*?\)/g, "").replace(/\s*\d+×\d+\s*$/, "").trim();
}

export function setTitle(set: SpriteSet) {
  return set.name?.trim() || set.subject;
}

export function timeAgo(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "agora";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Tempo médio por imagem no Flux local (RTX 4070 SUPER): ~33 s. */
export function estimateMs(req: GenerateRequest) {
  // medidos no app (dez/2026): parede ~4 min (pintura com ControlNet), outfit e piso mais longos que item
  if (req.type === "wall") return 240_000;
  // outfit: frente sozinha + folha 2×2 ancorada (2 gerações, 09/12)
  if (req.type === "outfit") return 150_000;
  // piso com tema (Natal, Halloween, Páscoa): 3 versões × 2 passes no Flux (gera + emenda), ~3,5 min
  if (req.type === "ground" && /natal|christmas|xmas|halloween|p[aá]scoa|easter/i.test(req.subject)) return 210_000;
  if (req.type !== "item") return 60_000;
  const n = req.options ?? 4;
  return (req.fast ? 1 : n) * 34_000;
}

/** Atalhos que completam a descrição (o tradutor já conhece todas as palavras). */
export const CHIPS: Record<SpriteType, { label: string; text: string }[]> = {
  item: [
    { label: "🔥 fogo", text: "com chamas de fogo" },
    { label: "⚡ raio", text: "de raio" },
    { label: "❄ gelo", text: "congelado" },
    { label: "☠ veneno", text: "venenoso" },
    { label: "🌑 sombra", text: "amaldiçoado com sombras" },
    { label: "✨ dourado", text: "com detalhes dourados" },
    { label: "ᚱ runas", text: "com runas" },
    { label: "❖ ornamentado", text: "ornamentado" },
    { label: "💀 ossos", text: "de ossos com caveira" },
    { label: "💎 cristal", text: "de cristal" },
    { label: "💠 gema", text: "com uma gema" },
    { label: "🎄 natal", text: "de natal" },
    { label: "🎃 halloween", text: "de halloween" },
    { label: "🥚 páscoa", text: "de páscoa" },
    { label: "🏴‍☠️ pirata", text: "de pirata" },
  ],
  stackable: [
    { label: "ouro", text: "moedas de ouro" },
    { label: "flechas", text: "flechas de ferro" },
    { label: "gemas", text: "gemas vermelhas" },
  ],
  ground: [
    { label: "grama", text: "grama alta" },
    { label: "terra", text: "terra batida" },
    { label: "pedra", text: "pedra de calçamento" },
    { label: "areia", text: "areia do deserto" },
    { label: "neve", text: "neve" },
  ],
  wall: [
    { label: "castelo", text: "pedra cinza de castelo" },
    { label: "madeira", text: "madeira escura" },
    { label: "tijolo", text: "tijolo vermelho" },
  ],
  outfit: [
    { label: "mago", text: "mago com manto" },
    { label: "cavaleiro", text: "cavaleiro de armadura" },
    { label: "arqueiro", text: "arqueiro com capuz" },
  ],
};

const IDEAS: Record<SpriteType, string[]> = {
  item: [
    "espada longa com chamas de fogo e guarda ornamentada",
    "machado de guerra anão com runas",
    "escudo de ferro com leão dourado",
    "cajado de cristal com gema azul",
    "armadura de ossos com ombreiras de placa com caveira",
    "elmo de cavaleiro com chifres",
    "arco élfico de madeira clara com folhas",
    "poção vermelha em frasco redondo",
    "martelo de guerra de raio",
    "adaga venenosa com lâmina verde",
    "armadura mística com detalhes dourados",
    "coroa de ouro com rubis",
    "botas de couro com fivelas",
    "amuleto de prata com esmeralda",
    "livro de feitiços amaldiçoado",
  ],
  stackable: ["moedas de ouro", "flechas de fogo", "gemas azuis", "ossos"],
  ground: ["grama alta", "pedra de calçamento", "lava", "pântano lamacento", "neve"],
  wall: ["pedra cinza de castelo", "madeira escura de taverna", "tijolo vermelho", "gelo"],
  outfit: ["mago com manto vermelho de fogo", "cavaleiro de armadura dourada", "necromante com capuz", "caçador com capa verde"],
};

export function randomIdea(type: SpriteType, not?: string) {
  const list = IDEAS[type].filter((i) => i !== not);
  return list[Math.floor(Math.random() * list.length)];
}

/** Junta um atalho ao texto, sem repetir. */
export function appendChip(subject: string, text: string) {
  const s = subject.trim();
  if (s.toLowerCase().includes(text.toLowerCase())) return s;
  return s ? `${s} ${text}` : text;
}

export const TYPE_ICON: Record<SpriteType, string> = {
  item: "⚔",
  stackable: "◎",
  ground: "▦",
  wall: "▥",
  outfit: "♟",
};

export const LOOKS: { id: Draft["look"]; name: string; hint: string }[] = [
  { id: "rich", name: "Detalhado", hint: "Frisos, rebites, sombra profunda. O melhor para armaduras e armas." },
  { id: "icon", name: "Limpo", hint: "Formas grandes e sombreamento chapado, estilo ícone." },
  { id: "pixel", name: "Clássico", hint: "Prompt antigo de pixel art." },
];

/** Fundos de prévia, como o chão do jogo. */
export const PREVIEW_BG: { id: string; name: string; css: string }[] = [
  { id: "checker", name: "Xadrez", css: "" },
  { id: "grass", name: "Grama", css: "#4b6b3a" },
  { id: "dirt", name: "Terra", css: "#6b5236" },
  { id: "stone", name: "Pedra", css: "#5d5a55" },
  { id: "dark", name: "Escuro", css: "#0e0f12" },
];
