import type { RGBA } from "./image";

/**
 * Carimbo de rosto dos outfits (docs/anatomia-outfit.md §2).
 *
 * No cliente o rosto é quase um carimbo:
 * - olho = 1 px preto;
 * - frente: 2 olhos na mesma linha, a 4 px;
 * - leste: 1 olho + boca 4 linhas abaixo;
 * - costas e oeste: nenhum olho.
 *
 * A IA desenha olhos grandes, com branco e brilho. Como o molde É um outfit do cliente, o rosto certo
 * já está nele. Aqui se pega o rosto do molde (pele + olhos, nas mesmas coordenadas da arte) e ele é
 * redesenhado na arte com o tom de pele que a IA escolheu: a forma e os olhos vêm do Tibia, a cor
 * vem da IA.
 *
 * Se a IA cobriu o rosto (elmo fechado, máscara), a área não parece pele e nada é feito.
 */

type Pt = [number, number];

/** Rampa de pele do cliente (estudo-outfit-partes): quente, r > g > b. */
function isClientSkin(r: number, g: number, b: number) {
  return r >= 80 && r > g && g > b && r - b >= 55 && r - b <= 115 && g - b >= 25 && g - b <= 70 && r - g <= 60;
}

export interface MoldFace {
  /** pixels de pele do rosto (grade 64 do molde) */
  face: Pt[];
  /** olhos (e a boca, no leste): 1 px preto cercado de pele */
  eyes: Pt[];
  /** as outras manchas de pele (≥ 3 px): mãos e, se o outfit tem, braços nus */
  limbs: Pt[][];
}

/** Acha o rosto no molde 64×64: a maior mancha de pele nas 16 linhas de cima do boneco. */
export function moldFace(mold: RGBA): MoldFace | null {
  const { w, h, data: d } = mold;
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128;
  let top = -1;
  for (let y = 0; y < h && top < 0; y++) for (let x = 0; x < w; x++) if (op(x, y)) { top = y; break; }
  if (top < 0) return null;
  const skin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (op(x, y) && isClientSkin(d[o], d[o + 1], d[o + 2])) skin[y * w + x] = 1;
    }
  // manchas de pele (vizinhança 4)
  const seen = new Uint8Array(w * h);
  let best: Pt[] = [];
  const all: Pt[][] = [];
  for (let i = 0; i < w * h; i++) {
    if (!skin[i] || seen[i]) continue;
    const comp: Pt[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w, y = (j - x) / w;
      comp.push([x, y]);
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const n = b * w + a;
        if (skin[n] && !seen[n]) ((seen[n] = 1), stack.push(n));
      }
    }
    if (comp.length >= 3) all.push(comp);
    if (comp.some(([, y]) => y <= top + 15) && comp.length > best.length) best = comp;
  }
  // mão/braço = mancha abaixo da cabeça; a do alto (rosto, nuca) nunca é carimbada como mão
  const body = all.filter((c) => c !== best && !c.some(([, y]) => y <= top + 12));
  if (best.length < 4) return body.length ? { face: [], eyes: [], limbs: body } : null;
  const inFace = new Set(best.map(([x, y]) => y * w + x));
  const xs = best.map((p) => p[0]), ys = best.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const eyes: Pt[] = [];
  for (let y = y0 + 1; y < y1; y++)
    for (let x = x0; x <= x1; x++) {
      const o = (y * w + x) * 4;
      if (!op(x, y) || inFace.has(y * w + x) || Math.max(d[o], d[o + 1], d[o + 2]) > 30) continue;
      const around = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => inFace.has(b * w + a)).length;
      if (around >= 3) eyes.push([x, y]);
    }
  // sem olho (costas, oeste), a mancha do alto é nuca ou braço: entra com as outras
  return eyes.length ? { face: best, eyes, limbs: body } : { face: [], eyes: [], limbs: body };
}

const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;

/**
 * Redesenha o rosto do molde na arte. art: 64·k × 64·k, no mesmo enquadramento do molde (cada pixel
 * do molde vira um bloco k×k). mold: o molde ORIGINAL (antes de tingir), onde a pele é a do cliente.
 * Devolve quantos pixels do molde foram carimbados (0 se a IA cobriu o rosto).
 */
export function stampFace(art: RGBA, mold: RGBA, k: number): number {
  const mf = moldFace(mold);
  // só onde o molde mostra rosto com olho (frente e leste); de costas/oeste a "pele" achada é braço ou
  // nuca, e ali a arte da IA fica como está
  if (!mf || !mf.eyes.length) return 0;
  const M = art.w, md = mold.data, ad = art.data;
  const at = (x: number, y: number) => ((y * k + Math.floor(k / 2)) * M + x * k + Math.floor(k / 2)) * 4; // centro do bloco
  const pts = [...mf.face, ...mf.eyes];
  const px = (x: number, y: number): [number, number, number, number] => {
    const o = at(x, y);
    return [ad[o], ad[o + 1], ad[o + 2], ad[o + 3]];
  };
  // pele na arte: a proporção dos canais da rampa de pele do cliente (g/r 0,72–0,85, (r−b)/r 0,40–0,55),
  // com folga. Elmo azul/cinza, dourado (b baixo demais) e pano laranja (g baixo demais) não passam.
  const skinLike = (x: number, y: number) => {
    const [r, g, b, a] = px(x, y);
    if (a < 128 || lum(r, g, b) <= 70 || r < g || g < b) return false;
    const gr = g / r, rb = (r - b) / r;
    return gr >= 0.62 && gr <= 0.88 && rb >= 0.25 && rb <= 0.62;
  };
  // olho da IA: escuro, ou branco do olho
  const eyeLike = (x: number, y: number) => {
    const [r, g, b, a] = px(x, y);
    const L = lum(r, g, b);
    return a >= 128 && (L < 80 || (L > 190 && Math.max(r, g, b) - Math.min(r, g, b) < 40));
  };
  const skin = mf.face.filter(([x, y]) => skinLike(x, y));
  if (process.env.FACE_DEBUG) console.log("pele parecida", skin.length, "de", mf.face.length);
  // pouca pele: a IA cobriu o rosto (elmo fechado, máscara) — fica como está
  if (skin.length < Math.max(6, mf.face.length * 0.25)) return 0;
  // tom base: mediana por luz, na arte e no molde; o rosto do molde é recolorido por canal
  const med = (list: [number, number, number][]) => list.sort((p, q) => lum(...p) - lum(...q))[list.length >> 1];
  const ai = med(skin.map(([x, y]) => px(x, y).slice(0, 3) as [number, number, number]));
  const base = med(mf.face.map(([x, y]) => [md[(y * 64 + x) * 4], md[(y * 64 + x) * 4 + 1], md[(y * 64 + x) * 4 + 2]] as [number, number, number]));
  const ratio = [0, 1, 2].map((c) => ai[c] / Math.max(1, base[c]));
  // o que vira rosto: pele da IA, e olho da IA encostado nessa pele. O resto (elmo, cabelo) fica.
  const key = (x: number, y: number) => y * 64 + x;
  const isSkin = new Set(skin.map(([x, y]) => key(x, y)));
  const near = (x: number, y: number) => [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => isSkin.has(key(x + i, y + j))));
  const repaint = new Set<number>(isSkin);
  for (const [x, y] of pts) if (!isSkin.has(key(x, y)) && eyeLike(x, y) && near(x, y)) repaint.add(key(x, y));
  const paint = (x: number, y: number, col: number[]) => {
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) {
        const o = ((y * k + j) * M + x * k + i) * 4;
        ad[o] = col[0]; ad[o + 1] = col[1]; ad[o + 2] = col[2]; ad[o + 3] = 255;
      }
  };
  let n = 0;
  for (const [x, y] of mf.face)
    if (repaint.has(key(x, y))) ((n++), paint(x, y, [0, 1, 2].map((c) => Math.min(255, Math.round(md[(key(x, y)) * 4 + c] * ratio[c])))));
  // olho/boca do molde: 1 px preto, só se a volta dele virou rosto (≥ 2 dos 4 vizinhos)
  for (const [x, y] of mf.eyes) {
    const around = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => repaint.has(key(a, b))).length;
    if (around >= 2) ((n++), paint(x, y, [1, 1, 1]));
  }
  return n;
}

/** Pele na arte pela proporção dos canais da rampa do cliente (igual ao teste do rosto). */
export function skinRatio(r: number, g: number, b: number) {
  if (lum(r, g, b) <= 70 || r < g || g < b) return false;
  const gr = g / r, rb = (r - b) / r;
  return gr >= 0.62 && gr <= 0.88 && rb >= 0.25 && rb <= 0.62;
}

/**
 * Braços e mãos (docs/anatomia-outfit.md §6). No cliente:
 * - a mão é um bloquinho de pele de 4–9 px (caixa 3×3 ou 2×3), com 3–4 tons;
 * - a mão é sempre cercada de contorno ou manga, nunca solta;
 * - o braço é manga (cor do corpo), salvo nos ~10% de outfits de braço nu.
 *
 * A IA erra de dois jeitos:
 * 1. arma pequena do molde vira "dedo"/espeto de pele (a faca na mão erguida virou braço de pele);
 * 2. a mão vira um borrão comprido.
 *
 * O que se faz aqui:
 * 1. Cada mancha de pele do molde (mão, braço nu) é redesenhada com a forma e o sombreado do molde e o
 *    tom de pele da IA, com o contorno escuro do molde em volta. Se a IA pôs luva ou manopla ali
 *    (pouca pele), fica como está.
 * 2. Pele "sobrando" (tons de pele da IA onde o molde não tem pele num raio de 1 px):
 *    - fora do boneco do molde: é espeto, sai;
 *    - dentro: recebe a cor do vizinho mais próximo que não é pele (ou a do molde, se ali o molde é
 *      contorno ou lâmina de metal).
 *
 * Os tons de pele da IA são os da paleta já quantizada que aparecem nas manchas de pele do molde. Por
 * isso couro e madeira marrons não são confundidos com pele, a não ser que sejam a mesma cor.
 * Devolve quantos pixels do molde mudaram.
 */
export function stampLimbs(art: RGBA, mold: RGBA, k: number): number {
  const mf = moldFace(mold);
  if (!mf) return 0;
  const M = art.w, ad = art.data, md = mold.data;
  const key = (x: number, y: number) => y * 64 + x;
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < 64 && y < 64;
  const at = (x: number, y: number) => ((y * k + (k >> 1)) * M + x * k + (k >> 1)) * 4;
  const aRGB = (x: number, y: number): [number, number, number] => { const o = at(x, y); return [ad[o], ad[o + 1], ad[o + 2]]; };
  const aOp = (x: number, y: number) => inb(x, y) && ad[at(x, y) + 3] >= 128;
  const mOp = (x: number, y: number) => inb(x, y) && md[key(x, y) * 4 + 3] >= 128;
  const mRGB = (x: number, y: number): [number, number, number] => { const o = key(x, y) * 4; return [md[o], md[o + 1], md[o + 2]]; };
  const paint = (x: number, y: number, c: number[] | null) => {
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) {
        const o = ((y * k + j) * M + x * k + i) * 4;
        if (!c) { ad[o + 3] = 0; continue; }
        ad[o] = c[0]; ad[o + 1] = c[1]; ad[o + 2] = c[2]; ad[o + 3] = 255;
      }
  };
  const moldSkin = new Set<number>();
  for (const c of [mf.face, ...mf.limbs]) for (const [x, y] of c) moldSkin.add(key(x, y));
  // paleta de pele da IA: cores (exatas) com cara de pele nas manchas de pele do molde
  const pal = new Map<string, number>();
  for (const c of [mf.face, ...mf.limbs])
    for (const [x, y] of c) if (aOp(x, y) && skinRatio(...aRGB(x, y))) pal.set(aRGB(x, y).join(), (pal.get(aRGB(x, y).join()) ?? 0) + 1);
  // (lum > 115: couro e madeira escuros não contam como pele)
  const skinPal = new Set([...pal].filter(([c, v]) => v >= 2 && lum(...(c.split(",").map(Number) as [number, number, number])) > 115).map(([c]) => c));
  const isAiSkin = (x: number, y: number) => aOp(x, y) && skinPal.has(aRGB(x, y).join());
  if (process.env.FACE_DEBUG) console.log("tons de pele da IA", skinPal.size);
  if (!skinPal.size) return 0;
  // só segue se a pele da IA bate com uma mancha do molde: o rosto (≥ 25%) ou uma mão (≥ 50%).
  // Senão é luva/elmo/couro, e a pele "sobrando" seria engano.
  const share = (c: Pt[]) => c.filter(([x, y]) => isAiSkin(x, y)).length / Math.max(1, c.length);
  const faceOk = mf.face.length > 0 && share(mf.face) >= 0.25;
  const limbOk = mf.limbs.filter((c) => share(c) >= 0.5);
  if (!faceOk && !limbOk.length) return 0;
  // tom de referência: mediana dos tons de pele da IA nas manchas
  const tones: [number, number, number][] = [];
  for (const c of [mf.face, ...mf.limbs]) for (const [x, y] of c) if (isAiSkin(x, y)) tones.push(aRGB(x, y));
  tones.sort((p, q) => lum(...p) - lum(...q));
  const ai = tones[tones.length >> 1];
  const allSkin: [number, number, number][] = [];
  for (const c of [mf.face, ...mf.limbs]) for (const [x, y] of c) allSkin.push(mRGB(x, y));
  allSkin.sort((p, q) => lum(...p) - lum(...q));
  const base = allSkin[allSkin.length >> 1];
  const ratio = [0, 1, 2].map((c) => ai[c] / Math.max(1, base[c]));
  let n = 0;
  // 1. mãos e braços nus com a forma do molde
  for (const limb of limbOk) { // as outras: luva/manopla, ficam
    const ls = new Set(limb.map(([x, y]) => key(x, y)));
    for (const [x, y] of limb) ((n++), paint(x, y, [0, 1, 2].map((c) => Math.min(255, Math.round(mRGB(x, y)[c] * ratio[c])))));
    // contorno do molde em volta da mão
    for (const [x, y] of limb)
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (!inb(a, b) || ls.has(key(a, b)) || !mOp(a, b)) continue;
        const m = mRGB(a, b);
        if (Math.max(...m) <= 40) ((n++), paint(a, b, m));
      }
  }
  // 2. pele sobrando
  const near = (x: number, y: number) => [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => moldSkin.has(key(x + i, y + j))));
  const cleared = new Set<number>();
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      if (!isAiSkin(x, y) || near(x, y)) continue;
      n++;
      if (!mOp(x, y)) { cleared.add(key(x, y)); continue; }
      const m = mRGB(x, y);
      const metal = Math.max(...m) - Math.min(...m) < 25 && lum(...m) > 120;
      if (Math.max(...m) <= 40 || metal) { paint(x, y, m); continue; }
      // vizinho mais próximo que não é pele (anéis de raio 1 a 3)
      let col: [number, number, number] | null = null;
      for (let r = 1; r <= 3 && !col; r++)
        for (let j = -r; j <= r && !col; j++)
          for (let i = -r; i <= r && !col; i++)
            if (Math.max(Math.abs(i), Math.abs(j)) === r && aOp(x + i, y + j) && !isAiSkin(x + i, y + j) && mOp(x + i, y + j)) col = aRGB(x + i, y + j);
      paint(x, y, col ?? m);
    }
  // o espeto inteiro sai: a pele fora do boneco e o contorno dela (fora do boneco do molde, colado)
  const queue = [...cleared];
  for (let step = 0; step < 3 && queue.length; step++) {
    const next: number[] = [];
    for (const c of queue) {
      const x = c % 64, y = (c - x) / 64;
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const kk = key(a, b);
        if (!inb(a, b) || cleared.has(kk) || mOp(a, b) || !aOp(a, b)) continue;
        cleared.add(kk);
        next.push(kk);
      }
    }
    queue.splice(0, queue.length, ...next);
  }
  for (const c of cleared) paint(c % 64, Math.floor(c / 64), null);
  return n;
}
