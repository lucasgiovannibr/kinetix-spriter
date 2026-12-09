import { createImage, type RGBA } from "../pixel/image";

/**
 * Animação de andar sem pedir 32 imagens à IA (cada uma sairia com roupa diferente e piscaria).
 * O cliente já tem, para cada molde, o parado e os 8 quadros de andar com as mesmas cores. A IA
 * repintou só o parado; aqui cada pixel de um quadro de andar procura no molde parado o pedaço do
 * corpo de que ele veio (janela 5×5 parecida, até R px de distância) e pega a cor que a IA pôs lá.
 * Braço e perna mudam de lugar e a roupa pintada vai junto, igual nos 8 quadros.
 *
 * mold0: molde parado (64×64), art: arte gerada parada no mesmo enquadramento (64×64),
 * walk: quadro de andar do molde (64×64). Devolve o quadro de andar pintado (64×64).
 */
export function transferWalk(mold0: RGBA, art: RGBA, walk: RGBA, R = 8): RGBA {
  const N = 64, P = 2; // patch 5×5
  // arte pode estar na grade 64 ou 128 (k = 2): o casamento é na grade do molde, a cópia em blocos k×k
  const k = art.w / N, M = art.w;
  const A = (img: RGBA, x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : img.data[(y * N + x) * 4 + 3] >= 128 ? 1 : 0);
  const out = createImage(M, M);
  const copy = (sx: number, sy: number, tx: number, ty: number, onlyEmpty: boolean) => {
    const j = (sy * M + sx) * 4, i = (ty * M + tx) * 4;
    if (art.data[j + 3] < 128 || (onlyEmpty && out.data[i + 3])) return;
    out.data[i] = art.data[j]; out.data[i + 1] = art.data[j + 1]; out.data[i + 2] = art.data[j + 2]; out.data[i + 3] = 255;
  };
  // casamento de cada pixel do andar com um pixel do parado (-1: sem par)
  const match = new Int32Array(N * N).fill(-1);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!A(walk, x, y)) continue;
      let best = Infinity, bp = -1;
      for (let py = Math.max(0, y - R); py <= Math.min(N - 1, y + R); py++)
        for (let px = Math.max(0, x - R); px <= Math.min(N - 1, x + R); px++) {
          if (!A(mold0, px, py)) continue;
          // distância pequena ajuda a desempatar (partes paradas ficam no lugar)
          let cost = ((px - x) ** 2 + (py - y) ** 2) * 40;
          for (let oy = -P; oy <= P && cost < best; oy++)
            for (let ox = -P; ox <= P; ox++) {
              const wa = A(walk, x + ox, y + oy), ma = A(mold0, px + ox, py + oy);
              // peso maior no centro da janela
              const wgt = ox === 0 && oy === 0 ? 4 : Math.abs(ox) <= 1 && Math.abs(oy) <= 1 ? 2 : 1;
              if (wa !== ma) { cost += 3 * 255 * 255 * wgt; continue; }
              if (!wa) continue;
              const i = ((y + oy) * N + x + ox) * 4, j = ((py + oy) * N + px + ox) * 4;
              const dr = walk.data[i] - mold0.data[j], dg = walk.data[i + 1] - mold0.data[j + 1], db = walk.data[i + 2] - mold0.data[j + 2];
              cost += (dr * dr + dg * dg + db * db) * wgt;
            }
          if (cost < best) ((best = cost), (bp = py * N + px));
        }
      match[y * N + x] = bp;
      if (bp < 0) continue;
      // a IA pode ter afinado a silhueta: onde a arte é vazia, o quadro também fica vazio
      const px = bp % N, py = (bp / N) | 0;
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) copy(px * k + dx, py * k + dy, x * k + dx, y * k + dy, false);
    }
  // Partes que a IA acrescentou fora do molde (aba de chapéu, capa mais larga): vão junto com o
  // pedaço do molde mais próximo, pelo mesmo deslocamento que esse pedaço teve no quadro.
  const shift = new Map<number, [number, number]>();
  for (let q = 0; q < N * N; q++) if (match[q] >= 0 && !shift.has(match[q])) shift.set(match[q], [(q % N) - (match[q] % N), ((q / N) | 0) - ((match[q] / N) | 0)]);
  for (let Y = 0; Y < M; Y++)
    for (let X = 0; X < M; X++) {
      const x = (X / k) | 0, y = (Y / k) | 0;
      if (art.data[(Y * M + X) * 4 + 3] < 128 || A(mold0, x, y)) continue;
      let d: [number, number] | undefined, bd = Infinity;
      for (let r = 1; r <= 6 && !d; r++)
        for (let yy = y - r; yy <= y + r; yy++)
          for (let xx = x - r; xx <= x + r; xx++) {
            const s = shift.get(yy * N + xx);
            const dd = (xx - x) ** 2 + (yy - y) ** 2;
            if (s && dd < bd && xx >= 0 && yy >= 0 && xx < N && yy < N) ((bd = dd), (d = s));
          }
      if (!d) continue;
      const tx = X + d[0] * k, ty = Y + d[1] * k;
      if (tx < 0 || ty < 0 || tx >= M || ty >= M) continue;
      copy(X, Y, tx, ty, true);
    }
  return out;
}
