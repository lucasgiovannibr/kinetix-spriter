# Estudo MagicPixel: como cor, luz, sombra e brilho criam o volume 3D

Data: 2026-12-08. Base do estudo:
- Página de estilos salva em `D:\OT SERVER\TibiaWiki\MagicPixelArt`: 288 sprites de exemplo de 47 estilos, com 223 sprites de 64×64 e 65 de 128×128.
- Páginas públicas do magicpixel.art: guias, paletas, preços, `llms.txt`, MCP server card e skills.

O estudo trata só de **cor e volume**. Ângulo, grade de 32 px e anatomia do Tibia continuam em `regras-tibia.md`, `estudo-visual.md` e `estudo-completo-sprites.md`.

As imagens `docs/magicpixel/rampa_1..6.png` mostram três coisas lado a lado: a sprite, o mapa de valor em 6 faixas de luminância e as rampas extraídas.

---

## 1. Como o site funciona (o que importa para a cor)

| Sistema | Como funciona |
|---|---|
| **Estilo** | Um texto curto de até 500 caracteres (formas, paleta, sombreamento, luz, clima) mais imagens de calibração por "slot": personagem, item, construção e UI, em 64 e em 128. Os nomes dos arquivos baixados mostram isso (`s64-character-…`, `s128-building-…`). Toda geração se calibra nessas imagens. |
| **Paleta do estilo** | Fica entre 13 e 32 cores, "lidas da arte" do estilo (por exemplo: Old School MMORPG 31, Classic Diablo 22, Brutalist 13). Estilo próprio tem limite padrão de 32 cores, ajustável de 16 a 256. |
| **color_policy** | Padrão de 128 cores quando não há paleta travada. Isso explica as sprites com ~125 cores (seção 2). |
| **Tamanhos nativos** | Só **64 e 128**. 256, 512 e 1024 são um 128 com cada pixel desenhado 2×, 4× ou 8×. 64 → poucas formas, legíveis; 128 → espaço para rosto, dobras e acabamentos. |
| **Densidade** | Max = 1 resultado com mais detalhe; Quality = alguns resultados; Quantity = vários, mais simples. |
| **Recolour (sem IA)** | *Match palette* move as cores **rampa por rampa**: o escuro continua escuro e o claro continua claro, então a sombra sobrevive. *Hue shift* gira um grupo de cor inteiro e mantém todos os tons. |
| **Limpeza (sem IA)** | Simplify Palette (junta cores quase iguais), Snap to Palette, Clean Edges/Outlines, Add Outline, Remove BG + Defringe. |
| **Modos de IA** | New, Texture, Convert to Pixel Art, Edit (muda um detalhe e mantém a pegada), Replace, **Relight**, Variants (Reskin / Creative / Set / Prompted), Directions, Merge, Animate. |
| **Prompt** | Sujeito → 2–3 detalhes que se leem no tamanho → pose → câmera. O estilo decide o visual; o prompt não fala de tamanho nem de "pixel art". |

Ponto central: **o visual "bem trabalhado" vem da paleta travada do estilo e das imagens de calibração**, não do prompt.

---

## 2. Três tipos de acabamento nos exemplos

| Grupo | Cores por sprite | Cores "reais"* | Pixels órfãos** | PNG | Estilos |
|---|---|---|---|---|---|
| **A, limpo** | 17–52 (mediana 32) | 10–22 | 5–14% | **indexado (P)** | Old School MMORPG, Cute Chibi, Golden Relic, Regal/Heraldic, Illuminated, Whimsical Toon, Top Down Chess, Obsidian Ruby… |
| **B, ruidoso** | ~125 (teto de 128) | 15–27 | 30–50% | RGBA | Viking, Classic Diablo, Storybook, Neon City, Opulence… |
| **C, sem quantizar** | 200–260 | 12–26 | 40–58% | RGBA | Underwater, hairy world, Slime, Zodiac, Faeries… |

\* "Cores reais" = grupos de cores a menos de 20 níveis RGB uma da outra.
\** "Órfão" = pixel cuja cor não aparece em nenhum dos 8 vizinhos.

**Conclusão:** os três grupos têm praticamente o **mesmo número de cores reais** (~15–25). Os grupos B e C só têm variações quase idênticas espalhadas pelo desenho, ruído que sobra da redução de uma ilustração maior. As sprites que parecem mais "pixel a pixel" (grupo A) são justamente as que têm **menos** cores, em paleta indexada com 32 ou menos. Detalhe é organização, não quantidade de cor. Compare `docs/magicpixel/zoom_limpo_oldschool.png` com `docs/magicpixel/zoom_ruidoso_viking.png`: de longe os dois parecem ricos, mas de perto só o primeiro tem clusters legíveis.

---

## 3. As regras de volume, medidas nos pixels (grupo A, 116 sprites)

### 3.1 Contorno
- **99,6%** dos pixels de borda são quase pretos (luminância < 40). O contorno tem 1 px: só ~12% do segundo anel é escuro.
- Há **linhas internas escuras** separando peças (elmo/rosto, braço/tronco, tábua/ferragem): ~15% do interior. São elas que fazem cada peça parecer um volume separado.
- Isso bate com o Tibia: itens e criaturas usam contorno quase preto (`regras-tibia.md`).

### 3.2 Direção da luz
- Luminância média por terço da altura: **topo 124 → meio 110 → base 104**. A luz vem de cima.
- Esquerda × direita: +3 para a esquerda. A luz vem de **cima-esquerda**, com o "de cima" bem mais forte. É a mesma direção do Tibia.

### 3.3 Sombra que abraça o contorno (o truque principal do 3D)
O anel de pixels logo dentro do contorno muda conforme o lado:
- do lado da luz (cima-esquerda) é **+6** mais claro que o corpo;
- do lado oposto (baixo-direita) é **−18** mais escuro que o corpo.

Ou seja: toda forma ganha uma **faixa de sombra própria colada ao contorno, do lado contrário à luz**, e uma borda levemente acesa do lado da luz. Não há luz de recorte (rim light) no lado escuro, só nos estilos neon. É isso que faz cada peça parecer arredondada, e não chapada.

### 3.4 Rampas (uma por material)
- **~5 tons por material** (mediana 5, média 6).
- Passo médio entre tons vizinhos: **~13 de luminância** (de 0 a 255). Amplitude total de cada rampa: **~65**.
- Área ocupada: **tons médios ~63%**, sombra mais escura ~11%, tom mais claro ~11%. A maior parte é tom médio; os extremos são poucos e bem colocados.
- Sombreamento em blocos chapados (cel shading de 2–4 passos), sem gradiente suave e quase sem dithering. O dithering em xadrez só aparece de propósito no estilo *Buster*.

### 3.5 Desvio de matiz (hue shift): luz quente, sombra fria
- **80%** das rampas puxam para o **amarelo** no tom claro. 11% não mudam e 9% esfriam.
- A **saturação sobe** do escuro para o claro (0,47 → 0,52 → 0,64): as sombras são mais "sujas" e acinzentadas, e as luzes mais vivas.
- Exemplos reais (`rampa_2.png`, `rampa_3.png`):
  - **Ouro:** `#533420` marrom → `#945719` → `#c57e22` laranja → `#fbd43e` → `#ffea63` → `#fdf3ab` creme. Sombra em marrom-avermelhado, luz em amarelo-creme. O ouro nunca é "amarelo mais escuro".
  - **Vermelho/gema:** `#641025` vinho → `#80252b` → `#b01d3e` → `#b9293a` → brilho `#f6c1cc` rosa-claro.
  - **Azul (tecido/estandarte):** `#152c58` → `#244176` → `#2460a6`. São só 3 passos: tecido tem menos degraus que metal.
  - **Madeira:** `#583828` → `#69452e` → `#7a5437` → `#8e6544`, com passos pequenos e baixo contraste.

### 3.6 Brilho especular (o "polido")
- O brilho é **pequeno**: o tamanho mediano do cluster mais claro é 2 px, e **57%** dos brilhos são pontos de 1–2 px.
- Fica na **metade superior** da forma (em média a 41% da altura, a partir do topo).
- **41%** dos pixels de brilho encostam direto num pixel escuro. Pôr o mais claro ao lado do mais escuro dá o contraste máximo, e é isso que faz metal e gema parecerem refletir luz.
- Gema: um núcleo escuro (vinho), tons médios saturados e **1 pixel quase branco** no canto de cima-esquerda.

### 3.7 Material = forma da rampa

| Material | Passos | Contraste | Brilho | Matiz |
|---|---|---|---|---|
| Metal polido / ouro | 5–9 | alto (saltos grandes) | pontos de 1–2 px colados no escuro | sombra quente-escura → luz creme |
| Ferro/aço | 4–5 cinzas | alto | risco claro na aresta de cima | sombra levemente azulada |
| Gema | 4–5 + 1 brilho | máximo | 1 px quase branco | vinho → rosa |
| Tecido | 3 | médio | nenhum | dobras com a faixa de sombra da seção 3.3 |
| Madeira | 4 | baixo | nenhum; veios com o tom escuro | marrom → marrom-laranja |
| Pedra | 3–4 cinzas | médio | borda clara no topo de cada pedra | neutro/frio |

---

## 4. Receita de cor e volume para o Criador Sprite

1. **Uma rampa por material**, com 4–5 tons e passo de ~13 de luminância. Metal e gema podem ter 6+.
2. **Hue shift:** a luz gira levemente para o amarelo. **Atenção:** no MagicPixel a sombra perde saturação, mas no Tibia a sombra é *mais* saturada e o desvio de matiz é pequeno (5–7°). Para o Tibia, vale a regra do Tibia (ver seção "Checador implementado").
3. **Luz cima-esquerda.** Terço de cima mais claro; faixa de sombra de 1–2 px colada no contorno de baixo-direita de **cada peça**, não só da silhueta.
4. **Contorno de 1 px quase preto** fora, mais **linhas internas escuras** entre as peças.
5. **Tons médios dominam (~60%).** Extremos em pouca área.
6. **Brilho = 1–2 px**, na metade de cima, encostado no tom mais escuro. Só em metal, gema, vidro e olhos.
7. **Blocos chapados, sem gradiente e sem dithering.** Evitar pixels órfãos: abaixo de ~15% é o grupo A, acima de 30% é ruído.
8. **Paleta final de ~16–32 cores por sprite.**

### Duas medidas que podem virar um checador automático (sem mexer nas cores)
- *% de pixels órfãos* e *nº de cores reais (agrupadas a ΔRGB ≤ 20)*: indicam se a conversão saiu "limpa" (grupo A) ou "ruidosa" (grupo B).
- *Luminância topo × base* e *anel interno cima-esquerda × baixo-direita*: indicam se a sprite tem volume com luz de cima-esquerda.

### Checador implementado (2026-12-08)
`lib/pixel/volumeCheck.ts` mede 9 valores. `lib/pixel/styleCheck.ts` junta esses valores às métricas de cor que já existiam e transforma em aviso o que foge do Tibia. Os avisos aparecem no mesmo lugar dos outros: no editor e no resultado da geração.

**Calibração no cliente** (`npm run volume:calibrate`, com 181 itens e 112 outfits parados):

| Métrica | Itens Tibia (p10–mediana–p90) | Outfits Tibia | MagicPixel |
|---|---|---|---|
| Pixels órfãos % | 14 – 50 – 96 | 18 – 31 – 53 | 5 – 29 – 55 |
| Cores reais | 12 – 22 – 45 | 16 – 24 – 32 | 11 – 18 – 27 |
| Tons quase iguais (razão) | 1,3 – 4,6 – 17 | 3,2 – 4,7 – 10 | 1,4 – 5,4 – 15 |
| Topo − base (luz) | −14 – 16 – 51 | −29 – 5 – 65 | −16 – 15 – 45 |
| Sombra no contorno BD | −50 – −14 – 17 | −42 – −14 – 20 | −49 – −18 – 8 |
| Brilho, tamanho (px) | 1 – 1 – 2 | 1 – 1 – 4 | 1 – 2 – 9 |

**O que a calibração mostrou:**
- O Tibia tem **mais textura pixel a pixel** que os sprites limpos do MagicPixel. Os itens chegam a 50% de pixels órfãos na mediana. Por isso, "pixels soltos" não gera aviso em item, e em outfit só acima de 63%.
- A sombra colada no contorno de baixo-direita (−14) e o brilho de 1–2 px se confirmam no Tibia. Isso vale nos dois lados.
- O Tibia **diverge** do MagicPixel na saturação: no Tibia a sombra é **mais** saturada que a luz, e o hue-shift é pequeno (5–7°, ver `guia-sprites-tibia.md`). Nesses dois pontos o checador segue o Tibia, não o MagicPixel.

**Avisos novos** (limite no p95 do cliente, para pegar só o que foge de verdade):

| Aviso | Item | Outfit |
|---|---|---|
| Cores demais | > 51 | > 33 |
| Tons quase iguais espalhados | > 25 | > 13 |
| Pixels soltos demais | — | > 63% |
| Brilho em mancha grande | > 3 px | > 7 px |
| Sem volume (topo mais escuro que a base **e** sem sombra no contorno) | topo − base < −20 e contorno > +15 | igual |

Com esses limites, 15% dos itens reais e 20% dos outfits reais recebem algum aviso novo. As 27 gerações salvas do pipeline só tiveram 4 avisos, todos de "brilho em mancha grande". `midtonePct`, `glintY` e `glintContrast` ficam só como medida, porque variam demais com o material.

Observação sobre a decisão já tomada de fazer **conversão fiel** (manter as cores da IA): as sprites mais limpas do MagicPixel são exatamente as que passaram por **redução para paleta indexada de 32 cores ou menos, rampa por rampa**. Isso é uma redução, não pós-processamento pesado. Fica como opção a avaliar.
