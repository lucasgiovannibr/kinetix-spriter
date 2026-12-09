# Anatomia dos outfits do Tibia por blocos

Medido nos **252 outfits de jogador** do cliente 15.40 (todos os `looktype` do `outfits.xml` do Canary).
Os quadros usados são: parado, fase 0, sem addon, nas 4 direções. As seções vêm da **máscara de cor do
próprio cliente** (camada 1). A pele é o que fica fora da máscara e cai na rampa de pele.

- Script: `python -W ignore tools/client_ref/study_outfit_parts.py`
- Números: `referencias-cliente/estudo-outfit-partes.json`
- Pranchas (estudo local, não distribuir):
  - `referencias-cliente/outfit-anatomia.png`: Citizen M/F a 8×, original | seções, com legenda;
  - `referencias-cliente/outfit-secoes.png`: 32 outfits, 4 direções, original | seções;
  - `referencias-cliente/outfit-rostos.png`: cabeças a 8×.

Cores das pranchas: amarelo = cabeça, vermelho = corpo, verde = pernas, azul = pés, rosa = pele,
ciano = olho, cinza = fixo (não tingível), preto = contorno.

Todas as medidas abaixo são **na arte de 64×64** (no app, que entrega em 2×, dobre os valores).
"y acima dos pés" conta a partir da última linha do boneco.

## 0. A regra que muda tudo: o boneco é inclinado

O cliente desenha em projeção oblíqua: a altura vira um deslocamento **para cima e para a esquerda**.
Por isso o boneco não fica "em pé" na imagem: a cabeça fica em cima à esquerda e os pés embaixo à
direita, em diagonal.

- A cabeça fica **~24 px à esquerda** da borda direita do boneco.
- O corpo fica ~17 px à esquerda dessa borda, e os pés ~15 px.

Isso vale para as 4 direções. A diagonal da cabeça até os pés é o "eixo" do boneco.

## 1. Os blocos (mediana; entre parênteses, p10–p90)

| Bloco | Como achar | Topo (y acima dos pés) | Tamanho (larg × alt) | % dos pixels |
|---|---|---|---|---|
| Boneco inteiro | caixa do alfa | 34 (32–39) | 35 × 34 | 100 |
| **Cabeça** (cabelo/capuz/capacete) | máscara amarela | 31–32 (29–36) | 13–14 × 13–14 | 14 (frente) · 18 (costas) |
| **Rosto** | pele que encosta na cabeça | ver §2 | 8 × 6 (S) · 6 × 7 (L) | ~27 px |
| **Corpo** (tronco, mangas, braços) | máscara vermelha | 24–30 | 20–27 × 20–27 | ~20 |
| **Mãos** | as outras manchas de pele | — | ~7–8 px cada, 2 por quadro | — |
| **Pernas** | máscara verde | 23–30 | 18–26 × 17–25 | ~12 |
| **Pés** (botas) | máscara azul | — | — | 7–8 |
| Contorno | preto/quase preto fora da máscara | — | — | ~16 |
| Fixo | detalhes não tingíveis (cinto, arma, enfeite) | — | — | ~11 |

Como ler a tabela:

- **A máscara é por material, não por altura.** O vermelho cobre tronco, mangas e às vezes capa e capuz.
  O azul pode subir até o cinto ou as luvas. Por isso as faixas se sobrepõem tanto na vertical. A
  ordem diagonal sempre se mantém: cabeça → corpo → pernas → pés.
- **Os braços fazem parte do corpo** (vermelho). Só a **mão** é pele: uma mancha pequena de ~7 px na
  ponta da manga. São 2 mãos na frente; nas costas, às vezes 1.
- **Pele visível:** ~8% do boneco de frente e de lado (L), ~4% de costas (N, O).

## 2. Rosto e olhos: é quase um carimbo

Os olhos são **o detalhe mais padronizado do outfit**, e é por isso que a gente estranha quando a IA
desenha um olho "de verdade".

### Em quais direções aparecem

| Direção | O que se vê | Olhos |
|---|---|---|
| **S** (frente) | rosto de frente | **2 olhos** |
| **L** (leste) | rosto de 3/4 virado para a direita | **1 olho + 1 boca** |
| **O** (oeste) | nuca/cabelo de 3/4 | **nenhum** (195 de 252; o resto não tem rosto visível) |
| **N** (costas) | nuca | **nenhum** (0 em 252) |

A câmera vê o mundo por baixo-direita. Por isso quem olha para o oeste está "de costas" para a câmera
e só mostra cabelo e uma lasca de bochecha.

### O olho

- **1 pixel só.** Nunca 2×2, sem branco do olho, sem brilho, sem sobrancelha.
- A cor é **preto puro**: (1,1,1) em ~70% e (0,0,0) no resto.
- **Acima do olho há pele**, a testa (85% dos casos). O cabelo para 1–2 linhas acima do olho.
- **Abaixo do olho**: o tom base de pele (223,175,124), ou a sombra escura (86,55,27) quando o rosto é
  curto.

### Frente (S)

- **2 olhos na mesma linha** (97 de 99 pares).
- **4 px de distância em x**, ou seja, 3 pixels de pele entre eles (97 de 99): `E S S S E`.
- O olho fica na 3ª ou 4ª linha do rosto, contando o topo do rosto como linha 1. Fica ~9–11 px abaixo do topo do boneco.
- O rosto mede ~8×6 px: cabelo em cima, os 2 olhos, e embaixo bochechas e queixo em tons mais escuros.
- **Não há boca nem nariz** de frente.

```
cabelo cabelo cabelo cabelo cabelo
    S  S  S  S  S
 S  S  S  S  S  S  S
 S  E  S  S  S  E  S      E = olho (1 px preto)
 S  S  S  S  S  S  S      S = pele
    s  s  s  s  s         s = pele em sombra (queixo)
```

### Leste (L, 3/4)

- **1 olho** e, **4 linhas abaixo e na mesma coluna**, **1 pixel preto de boca** (93 casos).
- O rosto mede ~6×7 px e fica inclinado (mais alto à esquerda).
- O contorno do perfil (nariz/queixo) fica do lado direito.

```
 S  S  .
 S  E  S          E = olho
 S  S  S  S
 S  S  S  S
    S  S  S
    S  B  S       B = boca (1 px preto, 4 linhas abaixo do olho)
       S  S
```

### Pele

Esta é a rampa de pele padrão, do claro ao escuro:

- **(243,203,157)**: brilho;
- **(234,188,137)**;
- **(223,175,124)**: base;
- **(203,158,111)**;
- **(196,148,100)**;
- **(168,121,75)**: sombra;
- **(124,84,45)**;
- **(107,68,31)**;
- **(86,55,27)**: sombra funda / contorno interno.

Um rosto usa em média 7–10 desses tons. A luz vem da esquerda: o lado esquerdo do rosto é mais claro
em 66% dos outfits e o direito em 20%.

## 3. Por direção (resumo)

- **S (frente):**
  - rosto e 2 olhos;
  - 2 mãos visíveis, uma de cada lado do tronco;
  - pernas e pés separados embaixo à direita.
- **L (leste):**
  - rosto de 3/4 com 1 olho e boca;
  - o braço da frente cruza o tronco;
  - pés em fila diagonal.
- **O (oeste):**
  - cabelo e nuca dominam (cabeça 18% do boneco);
  - 0–1 mão;
  - **não é espelho do L** (só 73% do alfa coincide).
- **N (costas):**
  - só cabelo e costas, sem olhos;
  - as mãos aparecem como pontas de pele nas laterais.

## 4. O que isso significa para o gerador

1. **O olho não deve vir da IA.** Na conversão, a IA desenha olhos grandes, com branco e brilho. No
   Tibia o olho é 1 px preto com espaçamento fixo. O caminho mais fiel é um **carimbo de rosto**
   depois da conversão:
   - achar a pele que encosta no cabelo;
   - apagar os escuros "de olho" da IA;
   - pôr os olhos no padrão: S = 2 olhos a 4 px na 3ª–4ª linha do rosto; L = 1 olho + boca 4 linhas
     abaixo; N e O = nenhum.

   No app, que entrega em 2× na grade 128, o olho vira um bloco 2×2.
2. **A pele pode usar a rampa do cliente** (os tons acima), só no rosto e nas mãos. Isso é trocar tons
   de pele por tons de pele, não "corrigir" a armadura.
3. **A divisão em blocos da máscara** (cabeça/corpo/pernas/pés) serve:
   - para gerar a camada de máscara de cor do outfit;
   - para conferir proporção (cabeça ~14×14 no topo da diagonal, ~31 px acima dos pés).

## 5. Implementado: carimbo de rosto (`lib/pixel/faceStamp.ts`)

Roda em `generateOutfit`, depois da conversão fiel e antes de montar o andar. Por isso os 8 quadros de
andar herdam o rosto. Para desligar: `OUTFIT_FACE=off`.

1. **Rosto e olhos saem do molde original** (antes de tingir), que é um outfit do próprio cliente:
   - o rosto é a maior mancha de pele nas 16 linhas de cima do boneco;
   - os olhos são os pixels pretos (máx. ≤ 30) com ≥ 3 vizinhos de pele.
2. **Só nas direções em que o molde tem olho** (S e L). Em N e O a arte da IA fica intacta.
3. **Na arte, só vira rosto o que a IA pintou como pele.** O teste é a proporção dos canais da rampa:
   g/r entre 0,62 e 0,88 e (r−b)/r entre 0,25 e 0,62. Também viram rosto os olhos da IA (escuros ou
   brancos) encostados nessa pele.
   - Elmo, capuz, aba de chapéu e cachecol laranja ficam como estão.
   - Com menos de 25% (ou menos de 6 px) de pele, nada é feito (elmo fechado).
4. **A cor é da IA, a forma é do Tibia:** cada pixel do rosto do molde é recolorido por canal, na razão
   entre a pele mediana da IA e a do molde.
5. **Olho e boca = 1 px preto** (bloco 2×2 na grade 128), só se ≥ 2 dos 4 vizinhos viraram rosto. Se a
   aba do chapéu cobre a linha dos olhos, não se desenha olho por cima dela.

Testado em 3 folhas cruas (`testes-ia/carimbo-rosto-*.png`):
- os rostos visíveis ganharam os 2 olhos a 4 px (S) e olho + boca (L);
- o elmo fechado ficou intacto.

Limite: se a IA desenhou o rosto deslocado em relação ao molde, o carimbo segue o molde.

## 6. Implementado: braços e mãos (`stampLimbs` em `lib/pixel/faceStamp.ts`)

**Medido no cliente** (manchas de pele fora do rosto, 252 outfits × 4 direções):
- a mão tem 4–9 px, numa caixa de 3×3 ou 2×3, com 3–4 tons de pele;
- 56% da borda da mão é contorno escuro e o resto é manga: a mão nunca fica solta;
- ~10% das manchas passam de 20 px (braço nu).

**Erros da IA:**
- a arma pequena do molde vira "dedo"/espeto de pele;
- a mão vira um borrão comprido.

**O que faz** (roda logo depois do rosto; `OUTFIT_LIMBS=off` desliga):
1. **Mãos e braços nus redesenhados.** Cada mancha de pele do molde abaixo da cabeça é redesenhada
   com a forma e o sombreado do molde, o tom de pele da IA e o contorno escuro do molde em volta.
   - Só se a IA pintou pele em ≥ 50% da mancha; senão é luva ou manopla e fica.
2. **Pele "sobrando" corrigida.** Vale para os tons de pele da IA, com luz > 115, onde o molde não tem
   pele num raio de 1 px:
   - fora do boneco do molde: é espeto, sai com o contorno colado;
   - dentro do boneco: recebe a cor do molde (se ali é contorno ou lâmina de metal) ou a do vizinho
     mais próximo que não é pele.
3. **Trava.** Só roda se a pele da IA bate com o rosto (≥ 25%) ou com uma mão (≥ 50%). Assim couro,
   madeira e elmo dourado não são tratados como pele.

**Testado** nas 3 folhas cruas:
- a faca da mão erguida, que tinha virado braço de pele, voltou a ser lâmina (S, L);
- a mão de baixo virou bloquinho;
- o cavaleiro de armadura fechada ficou intacto.

**Limites:**
- Quando a IA não desenha a mão (cobre com a roupa), não se inventa mão: não dá para distinguir
  "faltou a mão" de "luva".
- Se a pele que sobra encosta numa mão do molde, ela fica.

## 7. Implementado: a IA respeitar as mãos do molde

**Causa:** no img2img (força 0,65) a IA esticava manga, capa ou luva por cima das mãos do molde. Elas
têm só 3×3 px na arte e somem fácil.

**Duas medidas:**
1. **Mapa de força por região** (Differential Diffusion no ComfyUI: `keep` em `GenerateImageInput`,
   `outfitKeep` em `lib/server/outfit.ts`):
   - as mãos do molde, com 1 px de folga e borda suavizada, recebem força 0,35;
   - o resto do boneco continua com a força toda;
   - `OUTFIT_HAND_KEEP=0.2` muda a força nas mãos; `OUTFIT_HAND_KEEP=off` desliga.
2. **Prompt:**
   - em geral: "both hands stay visible as small bare skin-colored hands at the ends of the sleeves...";
   - com armadura de metal ou luva no pedido: só "hands stay visible", sem exigir pele.

**Medido em 4 outfits** (aldeão, mago, bárbaro, caçadora; mesmas sementes e moldes, sem o carimbo de
mãos, para ver a IA crua). Mãos do molde que saem como pele:

| Versão | Mãos |
|---|---|
| antes | **1/25** |
| mapa 0,35 + prompt | **11/25** |
| mapa 0,15 + prompt | 8/25 (mais forte não ajudou; variação da IA) |

Imagens: `testes-ia/maos-antes.png`, `testes-ia/maos-depois.png` e `testes-ia/maos-app.png` (aldeão
gerado pelo app, mãos visíveis nas 4 direções).

**Limite:** quando o pedido tem luva ou manopla, a "mão" sai da cor da luva. A forma fica, e o
carimbo de mãos (§6) não troca por pele.
