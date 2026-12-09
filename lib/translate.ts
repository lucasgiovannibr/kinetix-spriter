/**
 * Tradução palavra a palavra dos pedidos em português para o inglês, só para o prompt da IA.
 * O Flux entende mal português: "capacete de cavaleiro" virou um cavaleiro de corpo inteiro.
 * Palavras fora do dicionário passam como estão (nomes próprios, palavras já em inglês).
 */
const WORDS: Record<string, string> = {
  // itens
  capacete: "helmet", elmo: "helmet", chapeu: "hat", "chapéu": "hat", capuz: "hood", mascara: "mask", "máscara": "mask",
  coroa: "crown", armadura: "armor", peitoral: "chestplate", cota: "mail", malha: "chainmail", manto: "cloak", capa: "cape",
  tunica: "tunic", "túnica": "tunic", robe: "robe", calca: "legs", "calça": "legs", calcas: "legs", "calças": "legs",
  perneira: "greaves", perneiras: "greaves", bota: "boot", botas: "boots", sapato: "shoe", sapatos: "shoes",
  escudo: "shield", broquel: "buckler", livro: "book", tomo: "tome", grimorio: "grimoire", "grimório": "grimoire",
  aljava: "quiver", espada: "sword", sabre: "sabre", adaga: "dagger", faca: "knife", machado: "axe", machadinha: "hatchet",
  clava: "club", maca: "mace", "maça": "mace", martelo: "hammer", mangual: "flail", lanca: "spear", "lança": "spear",
  arco: "bow", besta: "crossbow", flecha: "arrow", flechas: "arrows", virote: "bolt", cajado: "staff", varinha: "wand",
  cetro: "sceptre", garra: "claw", garras: "claws", soqueira: "knuckles", anel: "ring", amuleto: "amulet", colar: "necklace",
  feitico: "spell", "feitiço": "spell", feiticos: "spells", "feitiços": "spells", magias: "magic",
  mochila: "backpack", pocao: "potion", "poção": "potion", frasco: "flask",
  // partes
  punho: "hilt", cabo: "handle", lamina: "blade", "lâmina": "blade", ponta: "tip", guarda: "crossguard", pomo: "pommel",
  pluma: "plume", penacho: "plume", chifre: "horn", chifres: "horns", asa: "wing", asas: "wings", viseira: "visor",
  placa: "plate", placas: "plates", fivela: "buckle", fivelas: "buckles", correia: "strap", correias: "straps",
  borda: "rim", emblema: "emblem", gema: "gem", gemas: "gems", joia: "jewel", "jóia": "jewel", pedra: "stone",
  runa: "rune", runas: "runes", corda: "string", ombreira: "pauldron", ombreiras: "pauldrons", detalhe: "detail",
  detalhes: "details", elementos: "elements", ornamentos: "ornaments", espinhos: "spikes", espinho: "spike", caveira: "skull",
  // materiais
  aco: "steel", "aço": "steel", ferro: "iron", prata: "silver", ouro: "gold", bronze: "bronze", cobre: "copper",
  madeira: "wood", couro: "leather", pele: "fur", osso: "bone", ossos: "bones", cristal: "crystal", vidro: "glass",
  tecido: "cloth", seda: "silk", la: "wool", "lã": "wool", escamas: "scales", escama: "scale", obsidiana: "obsidian",
  diamante: "diamond", rubi: "ruby", safira: "sapphire", esmeralda: "emerald", ametista: "amethyst",
  // cores
  vermelho: "red", vermelha: "red", vermelhos: "red", vermelhas: "red", azul: "blue", azuis: "blue", verde: "green",
  verdes: "green", amarelo: "yellow", amarela: "yellow", dourado: "golden", dourada: "golden", dourados: "golden",
  douradas: "golden", prateado: "silver", prateada: "silver", preto: "black", preta: "black", negro: "black", negra: "black",
  branco: "white", branca: "white", roxo: "purple", roxa: "purple", marrom: "brown", laranja: "orange", rosa: "pink",
  cinza: "grey", escuro: "dark", escura: "dark", claro: "light", clara: "light",
  // adjetivos
  medieval: "medieval", magico: "magic", "mágico": "magic", magica: "magic", "mágica": "magic", magia: "magic",
  elfico: "elven", "élfico": "elven", elfica: "elven", "élfica": "elven", anao: "dwarven", "anão": "dwarven",
  demoniaco: "demonic", "demoníaco": "demonic", sagrado: "holy", sagrada: "holy", antigo: "ancient", antiga: "ancient",
  pesado: "heavy", pesada: "heavy", leve: "light", grande: "large", pequeno: "small", pequena: "small", longo: "long",
  longa: "long", curto: "short", curta: "short", brilhante: "glowing", gelo: "ice", fogo: "fire", veneno: "poison",
  chama: "flame", chamas: "flames", flamejante: "flaming", flamejantes: "flaming", brasa: "ember", brasas: "embers",
  raio: "lightning", raios: "lightning", trovao: "thunder", "trovão": "thunder", eletrico: "electric", "elétrico": "electric",
  sangue: "blood", sombra: "shadow", sombras: "shadows", luz: "light", energia: "energy", brilho: "glow", aura: "aura",
  congelado: "frozen", congelada: "frozen", venenoso: "poisonous", venenosa: "poisonous", amaldicoado: "cursed",
  "amaldiçoado": "cursed", amaldicoada: "cursed", "amaldiçoada": "cursed", runico: "runic", "rúnico": "runic", runica: "runic", "rúnica": "runic",
  ornamental: "ornamental", ornamentais: "ornamental", ornamentado: "ornate", ornamentada: "ornate", ornado: "ornate", ornada: "ornate",
  entalhado: "engraved", entalhada: "engraved", gravado: "engraved", gravada: "engraved", detalhado: "detailed", detalhada: "detailed",
  sombrio: "dark", sombria: "dark", real: "royal", cavaleiro: "knight-style", guerreiro: "warrior-style", guerra: "war",
  mago: "mage-style", feiticeiro: "sorcerer-style", druida: "druid-style", paladino: "paladin-style", leao: "lion", "leão": "lion",
  dragao: "dragon", "dragão": "dragon", serpente: "serpent", lobo: "wolf", aguia: "eagle", "águia": "eagle",
  // formas (modo livre: o formato vem só do texto)
  duplo: "double", dupla: "double", curvo: "curved", curva: "curved", curvas: "curved", triangular: "triangular",
  redondo: "round", redonda: "round", circular: "circular", quadrado: "square", quadrada: "square", oval: "oval",
  serrilhado: "serrated", serrilhada: "serrated", espiral: "spiral", estrela: "star", coracao: "heart", "coração": "heart",
  crescente: "crescent", lua: "moon", alado: "winged", alada: "winged", torto: "twisted", torta: "twisted",
  // recipientes e objetos (fora dos moldes: o Flux só entende em inglês)
  bau: "treasure chest", "baú": "treasure chest", arca: "chest", caixa: "box", caixote: "crate", presente: "gift box",
  presentes: "gift boxes", saco: "sack", sacola: "bag", bolsa: "pouch", cesta: "basket", cesto: "basket", barril: "barrel",
  jarro: "jug", vaso: "vase", garrafa: "bottle", caneca: "mug", taca: "goblet", "taça": "goblet", calice: "chalice", "cálice": "chalice",
  chave: "key", chaves: "keys", cadeado: "padlock", tocha: "torch", lanterna: "lantern", lampiao: "lantern", "lampião": "lantern",
  vela: "candle", velas: "candles", castical: "candlestick", "castiçal": "candlestick", sino: "bell", sinos: "bells",
  moeda: "coin", moedas: "coins", mapa: "map", pergaminho: "scroll", carta: "letter", bilhete: "note", relogio: "clock", "relógio": "clock",
  estatua: "statue", "estátua": "statue", trono: "throne", cadeira: "chair", mesa: "table", cama: "bed", armario: "wardrobe", "armário": "wardrobe",
  estante: "bookshelf", espelho: "mirror", tapete: "rug", quadro: "painting", bandeira: "banner", estandarte: "banner",
  ferramenta: "tool", picareta: "pickaxe", pa: "shovel", "pá": "shovel", vara: "rod", pesca: "fishing",
  orbe: "orb", esfera: "orb", totem: "totem", idolo: "idol", "ídolo": "idol", cristais: "crystals", pena: "feather", penas: "feathers",
  laco: "ribbon bow", "laço": "ribbon bow", fita: "ribbon", fitas: "ribbons", enfeite: "ornament", enfeites: "ornaments",
  arvore: "tree", "árvore": "tree", pinheiro: "pine tree", guirlanda: "wreath", azevinho: "holly", neve: "snow", boneco: "doll",
  abobora: "pumpkin", "abóbora": "pumpkin", ovo: "egg", ovos: "eggs", doce: "candy", doces: "candies", bengala: "cane",
  // Natal (paredes imaginadas)
  papai: "Santa", noel: "Claus", rena: "reindeer", renas: "reindeer", meia: "stocking", biscoito: "cookie", gengibre: "gingerbread",
  // paredes e pisos
  parede: "wall", paredes: "walls", muro: "wall", muralha: "rampart", tijolo: "brick", tijolos: "bricks",
  telhado: "roof", piso: "floor", chao: "ground", "chão": "ground", grama: "grass", terra: "dirt", areia: "sand",
  lama: "mud", cascalho: "gravel", calcamento: "cobblestone", "calçamento": "cobblestone", paralelepipedo: "cobblestone",
  musgo: "moss", folhas: "leaves", flores: "flowers", tabuas: "planks", "tábuas": "planks", castelo: "castle",
  // comida
  "maçã": "apple", pao: "bread", "pão": "bread", carne: "meat", queijo: "cheese", bolo: "cake",
  peixe: "fish", cenoura: "carrot", uva: "grapes", uvas: "grapes", cogumelo: "mushroom", cogumelos: "mushrooms",
  // temas e datas
  natal: "Christmas", natalino: "Christmas", natalina: "Christmas", halloween: "Halloween", pascoa: "Easter", "páscoa": "Easter",
  festivo: "festive", festiva: "festive", tesouro: "treasure", pirata: "pirate", piratas: "pirate", rei: "king", rainha: "queen",
  aberto: "open", aberta: "open", fechado: "closed", fechada: "closed", cheio: "full", cheia: "full", quebrado: "broken", quebrada: "broken",
  velho: "old", velha: "old", novo: "new", enferrujado: "rusty", enferrujada: "rusty", bordas: "rims", madeiras: "wood",
  // ligações
  topo: "top", no: "on the", na: "on the", nos: "on the", nas: "on the",
  de: "of", do: "of the", da: "of the", com: "with", e: "and", em: "in", sem: "without", para: "for", um: "a", uma: "a",
};

// "baú de natal" → "natal baú" → "Christmas treasure chest": em inglês o tema vem antes do objeto,
// e "chest of Christmas" o Flux não entendia (saiu uma armadura).
const THEME_AFTER = /(^|\s)(\p{L}+)\s+(?:de|do|da)\s+(natal|halloween|p[aá]scoa|piratas?|gelo|fogo|ouro|prata|a[cç]o|ferro|madeira|ossos?|cristal|sangue|sombras?|guerra)(?=$|[\s,.;])/giu;

const lookup = (w: string) => WORDS[w.toLowerCase()];

export function toEnglish(text: string): string {
  return text
    // expressões de mais de uma palavra, antes da troca "X de natal" (senão "papai noel de natal" virava "Santa Christmas Claus")
    .replace(/\bpap[aá]i\s+noel\b/gi, "SantaClaus")
    .replace(/\bbonecos?\s+de\s+neve\b/gi, "snowman")
    .replace(THEME_AFTER, (_m, pre, noun, theme) => `${pre}${theme} ${noun}`)
    .split(/(\s+|[,.;])/)
    .map((w) => lookup(w) ?? w)
    .join("")
    .replace(/SantaClaus/g, "Santa Claus");
}

/** Palavras em português que o dicionário não conhece: passam como estão e a IA não entende. */
export function unknownWords(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().split(/[^\p{L}]+/u)) {
    if (w.length < 3 || lookup(w)) continue;
    // com acento ou terminação típica do português, é quase certo que não é inglês
    if (/[áàâãéêíóôõúç]/.test(w) || /(ção|ões|ado|ada|inho|inha|eiro|eira|oso|osa|ês)$/.test(w)) out.push(w);
  }
  return [...new Set(out)];
}
