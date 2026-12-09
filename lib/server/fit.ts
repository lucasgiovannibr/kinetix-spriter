import sharp from "sharp";
import { colorDist2, createImage, crop, setPx, type RGBA } from "../pixel/image";
import { dropGroundShadow, removeGreenSpill, removeKeyPockets } from "../pixel/postprocess";
import { knownGridConvert } from "../pixel/gridConvert";
import type { Placement } from "../spec";

/** Encaixe antigo: enche o tile (31 de 32), apoiado embaixo-direita. */
const FULL: Placement = { cells: 31, base: 31, centered: false };

// Só no servidor (usa sharp): lib/pixel/postprocess.ts também roda no navegador, no Editor.
/**
 * Modo livre (sem molde): a IA desenha o item onde quiser no quadro. Recorta pelo contorno do
 * objeto e reencaixa num quadro quadrado 1024 no tamanho e na base medidos da categoria
 * (lib/spec.ts → itemPlacement): armas e armaduras enchem o tile apoiadas embaixo-direita; anel,
 * comida e runa ficam menores e centrados. Depois segue o mesmo refinamento do molde.
 */
export async function fitForGrid(src: RGBA, bg: "magenta" | "green", place: Placement = FULL): Promise<RGBA> {
  const clean = removeFreeBackground(src, bg);
  removeKeyPockets(clean, bg);
  if (bg === "green") removeGreenSpill(clean);
  return fitClean(clean, place);
}

/**
 * Saída do LoRA Tibia: item em fundo preto. Fundo = escuro ligado à borda (o contorno preto do item
 * vai junto; o refinamento recoloca o contorno na silhueta). Manchas soltas pequenas (faísca,
 * poeira) saem; fica o maior objeto e o que encosta nele.
 */
export async function fitBlackBg(src: RGBA, dark = 34, place: Placement = FULL): Promise<RGBA> {
  const { w, h, data } = src;
  const out: RGBA = { w, h, data: new Uint8ClampedArray(data) };
  const d = out.data;
  const isDark = (p: number) => Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) < dark;
  const seen = new Uint8Array(w * h);
  const st: number[] = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (isDark(y * w + x)) ((seen[y * w + x] = 1), st.push(y * w + x));
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (isDark(y * w + x) && !seen[y * w + x]) ((seen[y * w + x] = 1), st.push(y * w + x));
  while (st.length) {
    const p = st.pop()!;
    d[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
      if (q >= 0 && !seen[q] && isDark(q)) ((seen[q] = 1), st.push(q));
  }
  // Peças: o contorno preto sai junto com o fundo e separa partes do mesmo item (caveira e cabo do
  // cajado). Peças a menos de ~2,5% do quadro uma da outra são o mesmo item; fica só o grupo com mais
  // pixels: o LoRA às vezes desenha um 2º item ao lado (dois cajados), ou faísca solta.
  const r = Math.max(2, Math.round(w * 0.025));
  const opaque = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) opaque[p] = d[p * 4 + 3] ? 1 : 0;
  const grown = dilate(opaque, w, h, r);
  const group = new Int32Array(w * h).fill(-1);
  const count: number[] = [];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (group[p0] >= 0 || !grown[p0]) continue;
    const id = count.length;
    let n = 0;
    st.push(p0);
    group[p0] = id;
    while (st.length) {
      const p = st.pop()!;
      n += opaque[p];
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && group[q] < 0 && grown[q]) ((group[q] = id), st.push(q));
    }
    count.push(n);
  }
  const best = count.indexOf(Math.max(0, ...count));
  for (let p = 0; p < w * h; p++) if (opaque[p] && group[p] !== best) d[p * 4 + 3] = 0;
  return fitClean(out, place);
}

/** Dilatação quadrada de raio r (máximo separável: linhas, depois colunas). */
function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) {
      if (m[y * w + x]) last = x;
      if (x - last <= r) a[y * w + x] = 1;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (m[y * w + x]) last = x;
      if (last - x <= r) a[y * w + x] = 1;
    }
  }
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (a[y * w + x]) last = y;
      if (y - last <= r) b[y * w + x] = 1;
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (a[y * w + x]) last = y;
      if (last - y <= r) b[y * w + x] = 1;
    }
  }
  return b;
}

async function fitClean(clean: RGBA, place: Placement): Promise<RGBA> {
  const { w, h, data } = clean;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]) ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
  if (x1 < 0) return clean;
  const part = crop(clean, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  // lado maior = tamanho medido da categoria (lib/spec.ts), no máximo 31 células de 32 px
  // (1 célula de folga para o contorno não colar na borda)
  const target = place.cells * 32;
  const k = target / Math.max(part.w, part.h);
  const nw = Math.max(1, Math.round(part.w * k)), nh = Math.max(1, Math.round(part.h * k));
  const buf = await sharp(Buffer.from(part.data.buffer, part.data.byteOffset, part.data.length), { raw: { width: part.w, height: part.h, channels: 4 } })
    .resize(nw, nh, { kernel: "lanczos3" })
    .raw()
    .toBuffer();
  const out = createImage(1024, 1024);
  // base na linha medida (meia célula de folga); itens que enchem o tile encostam à direita,
  // os menores ficam centrados na horizontal, alinhados à grade de células
  const oy = Math.max(0, (place.base + 1) * 32 - 16 - nh);
  const ox = place.centered ? Math.round((1024 - nw) / 2 / 32) * 32 : 1024 - 16 - nw;
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const i = (y * nw + x) * 4;
      // alfa binário: a borda suavizada do redimensionamento viraria meio-fundo
      if (buf[i + 3] >= 128) setPx(out, ox + x, oy + y, buf[i], buf[i + 1], buf[i + 2], 255);
    }
  return out;
}


/**
 * Fundo do txt2img: o Flux não pinta o #00FF00 pedido, e sim um verde (ou magenta) escuro e apagado,
 * com vinheta e sombra no chão. A remoção do molde (que só aceita cor-chave pura) deixava o quadro
 * inteiro opaco. Aqui: tudo ligado à borda que puxa para a matiz da chave (claro, escuro ou sombra)
 * ou que parece as cores da moldura é fundo; o item (metal cinza, contorno preto neutro) fica.
 */
export function removeFreeBackground(src: RGBA, bg: "magenta" | "green", keepBright = false): RGBA {
  const { w, h, data } = src;
  const out: RGBA = { w, h, data: new Uint8ClampedArray(data) };
  // Fundo MEDIDO (dez/2026): a regra antiga apagava tudo "puxando para a matiz da chave" ligado à
  // borda — o laço vermelho, as frutinhas e o azevinho do baú de natal sumiam junto com o fundo.
  // Agora: a cor real do fundo vem da moldura da imagem e só sai o que é essa cor (ou um tom mais
  // escuro/claro dela, com a mesma matiz: vinheta e sombra no chão).
  const ref = measureBackground(src, bg);
  const [br, bgG, bb] = ref.color;
  const T2 = ref.tol * ref.tol;
  const refHsv = hsv(br, bgG, bb);
  const dist2 = (o: number, r: number, g: number, b: number) => {
    const dr = data[o] - r, dg = data[o + 1] - g, db = data[o + 2] - b;
    return dr * dr + dg * dg + db * db;
  };
  // sombra/vinheta: mesma matiz (±14°), saturada, mais escura que o fundo. Vermelho (≈350°) e
  // roxo (≈270°) ficam fora para o magenta (300°); amarelo e azul, fora para o verde (120°).
  const shadeOfBg = (o: number) => {
    const [hh, ss, vv] = hsv(data[o], data[o + 1], data[o + 2]);
    if (vv < 0.16) return false; // quase preto: é contorno; sombra preta sai depois (dropGroundShadow)
    // diferença de matiz com sinal: negativa = mais azulada. A sombra no chão esfria (rosa → roxo);
    // o vermelho do item fica do outro lado (mais quente) e nunca entra.
    const dh = ((hh - refHsv[0] + 540) % 360) - 180;
    const darker = vv < refHsv[2] * 0.85;
    return dh <= 12 && dh >= (darker ? -45 : -14) && ss >= Math.max(0.3, refHsv[1] * 0.5) && vv <= refHsv[2] + 0.06;
  };
  const isBg = (o: number) => dist2(o, br, bgG, bb) < T2 || (ref.keyLike && shadeOfBg(o));
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (p: number) => {
    if (seen[p]) return;
    if (isBg(p * 4)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  // faixa da beirada: sempre fundo (o item tem margem). A moldura escura/granulada que a IA pinta às
  // vezes (poção de veneno, dez/2026) cercava o fundo e o preenchimento nem começava.
  const m = frameBand(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x < m || y < m || x >= w - m || y >= h - m) ((out.data[(y * w + x) * 4 + 3] = 0), (seen[y * w + x] = 1));
  for (let x = m; x < w - m; x++) (visit(m * w + x), visit((h - 1 - m) * w + x));
  for (let y = m; y < h - m; y++) (visit(y * w + m), visit(y * w + w - 1 - m));
  while (stack.length) {
    const p = stack.pop()!;
    out.data[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  // rede de segurança: quase nada saiu (fundo sem ligação com a beirada, ou medido errado) → tira a
  // cor medida no quadro inteiro
  let clear = 0;
  for (let p = 0; p < w * h; p++) if (!out.data[p * 4 + 3]) clear++;
  if (clear < w * h * 0.2)
    for (let p = 0; p < w * h; p++) if (isBg(p * 4)) out.data[p * 4 + 3] = 0;
  // fundo preso dentro do item (entre a alça e o corpo): mancha grande e lisa da cor exata do fundo
  const label0 = new Uint8Array(w * h);
  for (let p0 = 0; p0 < w * h; p0++) {
    if (label0[p0] || !out.data[p0 * 4 + 3] || dist2(p0 * 4, br, bgG, bb) >= T2) continue;
    const comp: number[] = [p0];
    label0[p0] = 1;
    for (let k = 0; k < comp.length; k++) {
      const p = comp[k], x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && !label0[q] && out.data[q * 4 + 3] && dist2(q * 4, br, bgG, bb) < T2) ((label0[q] = 1), comp.push(q));
    }
    if (comp.length >= 600) for (const p of comp) out.data[p * 4 + 3] = 0;
  }
  // peças soltas pequenas (resto de sombra, manchas) somem; peças grandes (item em duas partes) ficam
  const label = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [], brights: number[] = [];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!out.data[p0 * 4 + 3] || label[p0] >= 0) continue;
    const id = sizes.length;
    let n = 0, nb = 0;
    stack.push(p0);
    label[p0] = id;
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      if (Math.max(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) >= 190) nb++;
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && label[q] < 0 && out.data[q * 4 + 3]) ((label[q] = id), stack.push(q));
    }
    sizes.push(n);
    brights.push(nb);
  }
  const min = Math.max(...sizes, 0) * 0.02;
  // keepBright: raio solto em volta do item (fino, poucos pixels, mas claro) fica
  const drop = (id: number) => sizes[id] < min && !(keepBright && brights[id] * 2 >= sizes[id] && sizes[id] >= 40);
  for (let p = 0; p < w * h; p++) if (out.data[p * 4 + 3] && drop(label[p])) out.data[p * 4 + 3] = 0;
  return out;
}

/** Largura da faixa da beirada tratada sempre como fundo: ~3,5% do quadro (36 px em 1024). */
function frameBand(w: number) {
  return Math.round(w * 0.035);
}

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, b, g), d = mx - mn;
  let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
}

/**
 * Cor real do fundo: a cor mais comum na moldura da imagem (o item quase nunca toma a borda toda) e
 * a tolerância pela variação dela (fundo liso → tolerância apertada; vinheta → mais larga).
 * Sem moldura usável (item cobrindo a borda), cai na cor-chave pura.
 */
export function measureBackground(src: RGBA, bg: "magenta" | "green"): { color: [number, number, number]; tol: number; keyLike: boolean } {
  const { w, h, data } = src;
  const samples: [number, number, number][] = [];
  for (let i = 0; i < 256; i++) {
    const t = Math.floor((i / 256) * (w - 1)), u = Math.floor((i / 256) * (h - 1));
    // anel um pouco para dentro da borda: a IA às vezes pinta uma moldura escura na beirada
    const m = frameBand(w), q = m + 2;
    for (const [x, y] of [[t, q], [t, q + 1], [t, h - 1 - q], [t, h - 2 - q], [q, u], [q + 1, u], [w - 1 - q, u], [w - 2 - q, u]]) {
      const o = (y * w + x) * 4;
      samples.push([data[o], data[o + 1], data[o + 2]]);
    }
  }
  const pure: [number, number, number] = bg === "green" ? [0, 255, 0] : [255, 0, 255];
  // mediana por canal (robusta ao item que encosta na borda e à textura do fundo), depois a média
  // das amostras perto dela; precisa cobrir ao menos 35% da moldura
  const med = [0, 1, 2].map((k) => samples.map((c) => c[k]).sort((a, b) => a - b)[samples.length >> 1]) as [number, number, number];
  const near = samples.filter((c) => colorDist2(c[0], c[1], c[2], ...med) < 56 * 56);
  // reserva (relógio de natal, dez/2026): a mediana caiu fora do fundo e a chave pura (255,0,255) não
  // batia com o rosa apagado que a IA pintou — nada saía. Usa a média das amostras com matiz de chave.
  const keyHue0 = bg === "green" ? 120 : 300;
  const hueOk = (c: [number, number, number]) => {
    const [hh, ss, vv] = hsv(...c);
    return Math.min(Math.abs(hh - keyHue0), 360 - Math.abs(hh - keyHue0)) <= 45 && ss >= 0.2 && vv >= 0.3;
  };
  const fallback = () => {
    const ks = samples.filter(hueOk);
    if (ks.length < samples.length * 0.1) return { color: pure, tol: 60, keyLike: true };
    const mk = [0, 1, 2].map((k) => Math.round(ks.reduce((s, c) => s + c[k], 0) / ks.length)) as [number, number, number];
    return { color: mk, tol: 48, keyLike: true };
  };
  if (near.length < samples.length * 0.35) return fallback();
  const mean = [0, 1, 2].map((k) => near.reduce((s, c) => s + c[k], 0) / near.length) as [number, number, number];
  // a moldura também pode ser um tom do item (armadura larga encostando): só confia se a cor tem a
  // matiz da chave; senão usa a chave pura
  const [hh, ss] = hsv(...mean);
  const keyHue = bg === "green" ? 120 : 300;
  const off = Math.min(Math.abs(hh - keyHue), 360 - Math.abs(hh - keyHue));
  if (off > 45 || ss < 0.2) return fallback();
  const ds = near.map((c) => Math.sqrt(colorDist2(c[0], c[1], c[2], ...mean))).sort((a, b) => a - b);
  const p95 = ds[Math.floor(ds.length * 0.95)] ?? 0;
  // keyLike: o fundo é rosa/verde de verdade (matiz perto da chave). Fundo vinho (≈337°) fica colado
  // no vermelho do item: aí a regra de sombra por matiz desliga e só sai a cor medida.
  return { color: [Math.round(mean[0]), Math.round(mean[1]), Math.round(mean[2])], tol: Math.max(26, Math.min(60, p95 * 1.6 + 16)), keyLike: off <= 32 };
}

/**
 * Conversão nativa do modo livre (dez/2026): o Flux já desenha pixel art numa grade ~64×64 (16 px
 * por pixel). O caminho antigo (fitForGrid) recortava, reescalava com suavização e reduzia a 32:
 * os pixels da IA escorregavam e metade do detalhe sumia (o usuário comparou com as imagens cruas
 * e achou "deformado"). Aqui cada célula da grade vira um pixel, direto do quadro 1024, sem
 * recorte nem reescala: o item fica onde a IA desenhou. Sai em 64 (fiel) e em 32 (tamanho do tile).
 */
export function nativeConvert(src: RGBA, bg: "magenta" | "green", n: 64 | 32, thin = false): RGBA {
  const clean = removeFreeBackground(src, bg, thin);
  removeKeyPockets(clean, bg);
  if (bg === "green") removeGreenSpill(clean);
  // sombra de novo depois da limpeza: o anel escuro da poça rosa só aparece como sombra no chão
  // depois que a poça sai
  return dropGroundShadow(cleanFreeSprite(dropGroundShadow(knownGridConvert(clean, n, { bg: "none", colors: 48, thin })), bg));
}

/**
 * Limpeza final do modo livre, já na grade 32×32 (teste "espada de raio"):
 * - bolsão de fundo preso dentro do item (fundo entre o raio e a lâmina saía como mancha magenta);
 * - fragmentos soltos: restos de fios de raio viravam pontinhos pretos em volta da lâmina. Sai o
 *   pedaço pequeno (< 4% do corpo principal) e o pedaço que é quase só contorno escuro (< 25%);
 *   brasa colorida de tamanho razoável fica.
 */
export function cleanFreeSprite(img: RGBA, bg: "magenta" | "green"): RGBA {
  const { w, h } = img;
  const d = new Uint8ClampedArray(img.data);
  // sobra da cor-chave: só a quase pura e só encostada no transparente (franja da borda). Antes
  // saía qualquer rosa/verde do item inteiro (gema rosa, azevinho), deixando buracos.
  const keyLike = (r: number, g: number, b: number) =>
    bg === "green" ? g > 170 && g >= r + 90 && g >= b + 90 : r > 190 && b > 170 && g < 90 && Math.abs(r - b) < 50;
  const touchesClear = (p: number) => {
    const x = p % w, y = (p / w) | 0;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const xx = x + dx, yy = y + dy;
      return xx < 0 || yy < 0 || xx >= w || yy >= h || !d[(yy * w + xx) * 4 + 3];
    });
  };
  for (let pass = 0; pass < 2; pass++) {
    const kill: number[] = [];
    for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] && keyLike(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) && touchesClear(p)) kill.push(p);
    for (const p of kill) d[p * 4 + 3] = 0;
  }

  // franja da sombra rosa/roxa misturada na borda (poção de veneno, dez/2026): pixel da borda com a
  // matiz do fundo magenta ou da sombra dele (260–340°), saturado e não escuro. Contorno de verdade é
  // quase preto ou azul-marinho (< 250°) e fica.
  const keyTint = (p: number) => {
    const [hh, ss, vv] = hsv(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    return bg === "green" ? hh >= 90 && hh <= 150 && ss >= 0.35 && vv >= 0.25 : hh >= 260 && hh <= 340 && ss >= 0.2 && vv >= 0.22;
  };
  // faísca rosa bem clara (quase branca): só conta para pedaço solto, nunca descasca o item
  const paleKey = (p: number) => {
    const [hh, ss, vv] = hsv(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    return bg === "green" ? hh >= 80 && hh <= 160 && ss >= 0.06 && vv >= 0.6 : hh >= 270 && hh <= 350 && ss >= 0.06 && vv >= 0.6;
  };
  // descasca até parar no contorno: a poça rosa que a IA desenhou no chão (poção, dez/2026) tinha
  // muitos pixels de largura; 2 passadas deixavam o miolo dela
  for (let pass = 0; pass < 64; pass++) {
    const kill: number[] = [];
    for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] && touchesClear(p) && keyTint(p)) kill.push(p);
    if (!kill.length) break;
    for (const p of kill) d[p * 4 + 3] = 0;
  }

  // fios escuros grudados no contorno (resto de raio fino): pixel escuro que não encosta em nenhuma
  // cor e tem no máximo 2 vizinhos. Contorno de verdade sempre encosta na cor; cabo preto grosso tem
  // mais vizinhos. Repete para comer o fio da ponta para dentro.
  const isDark = (p: number) => Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) < 60;
  for (let pass = 0; pass < 8; pass++) {
    const cut: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!d[p * 4 + 3] || !isDark(p)) continue;
        let opaque = 0, color = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (!(dx || dy) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const q = yy * w + xx;
            if (d[q * 4 + 3]) ((opaque++), isDark(q) || color++);
          }
        if (!color && opaque <= 2) cut.push(p);
      }
    if (!cut.length) break;
    for (const p of cut) d[p * 4 + 3] = 0;
  }

  // componentes 8-conectados
  const label = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [], darks: number[] = [], brights: number[] = [], tints: number[] = [];
  const st: number[] = [];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!d[p0 * 4 + 3] || label[p0] >= 0) continue;
    const id = sizes.length;
    let n = 0, dark = 0, bright = 0, tint = 0;
    st.push(p0);
    label[p0] = id;
    while (st.length) {
      const p = st.pop()!;
      n++;
      if (Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) < 60) dark++;
      if (Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) >= 190) bright++;
      if (keyTint(p) || paleKey(p)) tint++;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if ((dx || dy) && xx >= 0 && yy >= 0 && xx < w && yy < h) {
            const q = yy * w + xx;
            if (label[q] < 0 && d[q * 4 + 3]) ((label[q] = id), st.push(q));
          }
        }
    }
    sizes.push(n);
    darks.push(dark);
    brights.push(bright);
    tints.push(tint);
  }
  const main = Math.max(0, ...sizes);
  for (let p = 0; p < w * h; p++) {
    const id = label[p];
    if (id < 0 || sizes[id] === main) continue;
    // pedaço claro (fio de raio solto, brasa) fica; o resto pequeno sai
    const tiny = sizes[id] < main * 0.04 && brights[id] * 2 < sizes[id];
    const outlineOnly = darks[id] >= sizes[id] * 0.7 && sizes[id] < main * 0.25;
    // faísca solta na cor do fundo (rosa claro em volta da poção): mesmo clara, sai
    const keySpark = sizes[id] < main * 0.04 && tints[id] * 2 >= sizes[id];
    if (tiny || outlineOnly || keySpark) d[p * 4 + 3] = 0;
  }
  return { w, h, data: d };
}

/**
 * Arma de cabeça para baixo: no cliente a cabeça/ponta fica em cima-esquerda e o cabo embaixo-direita.
 * Compara a massa de cada lado da diagonal (cima-esq. × baixo-dir.) que passa pelo centro do item:
 * a cabeça pesa mais. Usado para refazer a opção quando o Flux desenha invertido mesmo com o guia.
 */
export function headAtBottomRight(img: RGBA): boolean {
  const { w, h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]) ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
  if (x1 < 0) return false;
  const c = (x0 + x1 + y0 + y1) / 2;
  let tl = 0, br = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) if (data[(y * w + x) * 4 + 3]) (x + y < c ? tl++ : br++);
  return br > tl * 1.25;
}

/**
 * Espada/lâmina com a ponta abaixo do cabo (dez/2026). headAtBottomRight compara massas e funciona em
 * machado/martelo (cabeça pesada), mas não em espada: guarda e cabo pesam tanto quanto a lâmina. Aqui:
 * eixo principal do item (PCA); a seção mais larga ao longo do eixo é a guarda, que fica do lado do
 * cabo; a outra ponta é a lâmina e precisa estar mais alta que o cabo (no cliente a espada aponta para
 * cima-direita ou cima-esquerda). Testado em 39 espadas dos testes: só as 2 invertidas de fato acusam.
 */
export function bladeTipBelow(img: RGBA): boolean {
  const { w, h, data } = img;
  const pts: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) pts.push([x, y]);
  if (pts.length < 20) return false;
  let mx = 0, my = 0;
  for (const [x, y] of pts) ((mx += x), (my += y));
  ((mx /= pts.length), (my /= pts.length));
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) ((sxx += (x - mx) ** 2), (syy += (y - my) ** 2), (sxy += (x - mx) * (y - my)));
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ax = Math.cos(ang), ay = Math.sin(ang);
  const s = pts.map(([x, y]) => (x - mx) * ax + (y - my) * ay);
  let smin = Infinity, smax = -Infinity;
  for (const v of s) ((smin = Math.min(smin, v)), (smax = Math.max(smax, v)));
  const bins = new Array(Math.ceil(smax - smin) + 1).fill(0);
  for (const v of s) bins[Math.floor(v - smin)]++;
  const L = bins.length, edge = Math.floor(L * 0.1);
  let best = -1, bi = 0;
  for (let i = Math.max(1, edge); i < L - Math.max(1, edge); i++) {
    const v = bins[i - 1] + bins[i] + bins[i + 1];
    if (v > best) ((best = v), (bi = i));
  }
  const guardNearMax = bi / (L - 1) > 0.5;
  const handleY = my + ay * (guardNearMax ? smax : smin), tipY = my + ay * (guardNearMax ? smin : smax);
  return tipY > handleY;
}

/** Espelha na vertical (ponta da lâmina volta para cima; a luz da esquerda continua na esquerda). */
export function flipVertical(img: RGBA): RGBA {
  const out = new Uint8ClampedArray(img.data.length), row = img.w * 4;
  for (let y = 0; y < img.h; y++) out.set(img.data.subarray(y * row, (y + 1) * row), (img.h - 1 - y) * row);
  return { ...img, data: out };
}

/** Lâmina (espada, adaga, sabre…): a orientação é conferida por bladeTipBelow, não por massa. */
export const BLADE = /\b(swords?|blades?|sabres?|sabers?|katanas?|scimitars?|rapiers?|daggers?|knives|knife|longswords?|claymores?)\b/i;

/**
 * Chão desenhado sob um item qualquer (poça na poção, base de neve no baú, dez/2026): alguma linha do
 * quarto de baixo é bem mais larga que o objeto acima dela. Arma tem o próprio teste (hasGround, cabo
 * estreito); aqui serve para itens largos, por isso compara com a parte de cima e não com a caixa toda.
 */
export function groundUnder(img: RGBA): boolean {
  const { w, h, data } = img;
  const span: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) ((a = a < 0 ? x : a), (b = x));
    if (a >= 0) span[y] = [a, b];
  }
  const ys = Object.keys(span).map(Number);
  if (ys.length < 8) return false;
  const y0 = ys[0], y1 = ys[ys.length - 1], hh = y1 - y0 + 1;
  // a poça começa no meio do corpo da poção: compara a metade de cima com o terço de baixo
  const topEnd = y0 + Math.floor(hh * 0.55), botStart = y0 + Math.floor(hh * 0.65);
  let top = 0, bottom = 0;
  for (const y of ys) {
    const wdt = span[y][1] - span[y][0] + 1;
    if (y < topEnd) top = Math.max(top, wdt);
    else if (y >= botStart) bottom = Math.max(bottom, wdt);
  }
  return bottom > top * 1.22 + 2;
}
