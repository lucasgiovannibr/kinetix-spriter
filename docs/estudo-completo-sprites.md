# Estudo completo: como é uma sprite do Tibia (base para reformular o sistema)

Dezembro de 2026. Este documento junta tudo o que sabemos sobre sprites no estilo Tibia: formato, perspectiva, pixel, luz, sombra, cor, tamanhos por tipo, anatomia de outfit, monstros, animação, efeitos, e o que uma sprite deve e não deve ter.

Ele **substitui como ponto de partida** os documentos anteriores, que continuam válidos como detalhe:

| Documento | O que tem |
|---|---|
| `docs/regras-tibia.md` | Formato, paredes, pisos e bordas medidos |
| `docs/estudo-visual.md` | Linguagem visual por tipo (paredes, pisos, árvores, móveis) |
| `docs/guia-sprites-tibia.md` | Estudo de cor (contorno, rampas, brilho) e receitas por tipo |
| `docs/pesquisa-ia-sprites.md` | Como gerar com IA: pixel real, templates, modelos |

**De onde vem cada número.**

- **[M]** medido no cliente 15.40. Os scripts são `tools/client_ref/study*.py`. O estudo novo é `study_anatomy.py`, que grava `referencias-cliente/estudo-anatomia.json`.
- **[C]** lido no código-fonte do OTClient (`D:\OT SERVER\CLIENTES\otclient\src`).
- **[W]** tutorial ou artigo da web (lista na seção 15).

Sprites da CipSoft são só para estudo local. Nunca entram em pacote, publicação ou treino.

---

## 1. Resumo em 12 regras

Se uma sprite quebra uma destas regras, ela não parece Tibia.

| # | Regra | Fonte |
|---|---|---|
| 1 | Tile de **32×32**. Sprites de 32×32, 32×64, 64×32 ou 64×64. | M |
| 2 | Ancoragem no canto **inferior direito**. O que é grande cresce para cima e para a esquerda. | M |
| 3 | Perspectiva **oblíqua (cavaleira)**: vista de cima, inclinada 45° para cima-esquerda. Tudo que é alto deita na diagonal. | M, W |
| 4 | Luz de **cima-esquerda**. Sombra para baixo-direita. A luz de lâmpadas **não** é desenhada: é atributo. | M, C, W |
| 5 | Alpha **binário**: 0 pixels semitransparentes, inclusive em efeitos mágicos. | M |
| 6 | **Sem anti-aliasing por fora**. AA só por dentro, com tons escuros do material. | M, W |
| 7 | Contorno de 1 px, **preto** em itens, criaturas e outfits; **tingido** em plantas; **ausente** em paredes e pisos. | M |
| 8 | Rampas de **6–8 tons** por material, sombra **mais saturada** que a luz, hue-shift **pequeno** (5–7°). | M |
| 9 | Detalhes "gordos": nada importante com menos de 2–3 px. Tem que ler a 1×. | M, W |
| 10 | Pedras, tábuas e folhas são **desenhadas uma a uma**, cada uma com luz e sombra própria. Nada de textura aplicada. | M |
| 11 | Criaturas têm **4 direções redesenhadas**. Os lados leste e oeste não são espelho um do outro. | M |
| 12 | Outfits de jogador têm **base em cinza puro + máscara de 4 cores** para tingir cabeça, corpo, pernas e pés. | M, C |

---

## 2. Formato técnico

### 2.1 Grade e ancoragem [M]

- Todas as sprites vivem em sheets de 384×384 compactadas com LZMA.
- Há quatro tamanhos: 32×32, 32×64, 64×32 e 64×64. **Não existe sprite maior que 64×64** no formato atual. Coisas maiores (árvores grandes, móveis, bosses enormes) são montadas com várias peças.
- O ponto de ancoragem é o canto inferior direito do tile. Uma sprite de 64×64 ocupa o tile dela e os três de cima e da esquerda.

### 2.2 Como uma appearance é organizada [M]

Cada objeto, outfit, efeito ou míssil tem estes eixos:

| Eixo | Para que serve | Exemplos |
|---|---|---|
| pattern X | Direção ou variação | 4 direções em criaturas; 3×3 direções em mísseis |
| pattern Y | Variação | Addons (base, addon 1, addon 2); quantidade em empilháveis (4×2 = 8 sprites) |
| pattern Z | Variação | Sem montaria / montado |
| camadas (layers) | Sobreposição | Outfit: 0 = base cinza, 1 = máscara de cor |
| fases | Animação | 1 a 22 por animação |
| grupos | Estados | Criaturas: grupo 0 = parado, grupo 1 = andando |

### 2.3 Flags que mudam como a sprite deve ser desenhada [M]

| Flag | O que faz | Consequência para o desenho |
|---|---|---|
| `elevation` | Levanta o que for posto em cima, normalmente 8 px (2.241 objetos) | O topo da mesa ou caixa precisa estar 8 px acima da base |
| `shift` | Desenha a sprite deslocada, quase sempre (8, 8) (575 objetos) | O conteúdo fica fora do lugar padrão |
| `hook` sul/leste | Pendurável na parede (1.736 objetos) | Tocha e quadro têm uma versão para cada face |
| `light` | Intensidade + cor de luz | A sprite **não** desenha o brilho; o cliente aplica |
| `top` / `bottom` | Ordem de desenho | Porta aberta é desenhada por cima da parede |
| `cumulative` | Empilhável | 8 sprites para 1, 2, 3, 4, 5, 10, 25 e 50 unidades |
| `corpse` | Cadáver | 3.812 cadáveres; tamanho na seção 11 |

---

## 3. Perspectiva

### 3.1 O que é [M, W]

- É uma **projeção oblíqua cavaleira**. Um artista que trabalhou com a CipSoft a descreve como "projeção oblíqua de −135°".
- O objeto é desenhado visto de cima e depois **inclinado 45° para cima-esquerda**.
- Um ponto (x, y, altura z) vai para a tela em **(x − z, y − z)**. A altura sobe na diagonal, nunca na vertical pura.

### 3.2 Como os sprite-artists constroem [W]

O tutorial "Creature Perspective" (OTLand, 2008) mapeia os eixos assim:

| Eixo no mundo | Na tela |
|---|---|
| frente / trás | cima / baixo |
| esquerda / direita | esquerda / direita |
| para cima / para baixo (altura) | **diagonal cima-esquerda / baixo-direita** |

O passo a passo do tutorial:

1. Desenhe a vista de cima normal.
2. Incline 45° para cima-esquerda.
3. Para um corpo redondo, faça uma "bola de grade": um círculo de 25×25 px (12 px para cada lado do centro).
4. Marque os pontos onde as pernas encaixam: 3 de cada lado, espelhados.
5. Trace uma "linha de chão" uns 10 px abaixo do corpo, para criatura baixa.
6. Desenhe as pernas de trás primeiro, cada uma numa camada.

O vídeo "Entendendo a perspectiva do Tibia" (já resumido em `guia-sprites-tibia.md`) usa um quadro de 64×64 dividido em 4 tiles, com a diagonal do canto inferior direito ao superior esquerdo.

### 3.3 Medido no corpo dos outfits [M]

Na direção sul, a máscara de cor mostra onde fica cada parte do corpo (mediana de 252 outfits, coordenadas no quadro de 64×64):

| Parte | Linhas (y) | Centro horizontal (x) |
|---|---|---|
| Cabeça | 29–41 | 37 |
| Corpo | 36–55 | 47 |
| Pernas | 37–56 | 48 |
| Pés | 38–57 | 48 |

A cabeça fica **10 px à esquerda** do corpo. Essa é a diagonal da perspectiva na prática: o personagem "deita" para cima-esquerda.

---

## 4. Luz e sombra

### 4.1 Direção [M, W]

- A luz vem de **cima-esquerda**: 72–100% dos itens e ~82% dos móveis seguem isso.
- O tutorial do Yellowhat (OTLand) diz o mesmo: luz cima-esquerda, sombra para sudeste, com um reflexo.
- A luz bate mais forte numa faixa no meio da forma e cai para as bordas. Mesmo as áreas escuras têm esse gradiente.

### 4.2 Como sombrear [M, W]

- **Volume por elemento.** Cada pedra, tábua ou cacho de folhas tem brilho em cima-esquerda e sombra em baixo-direita.
- **Não fazer "pillow shading".** É o sombreamento que só acompanha o contorno (escuro em volta, claro no meio), sem direção de luz. Deixa tudo achatado.
- **Não fazer "banding".** São faixas paralelas de tons do mesmo comprimento correndo junto do contorno. Elas reforçam a grade em vez de suavizar. As zonas de luz e sombra devem ter larguras variadas e se misturar de forma irregular.
- **Brilho especular** quase branco (até ~12 px) na borda cima-esquerda de metal, gema e vidro: 30–48% das armas e 41% das poções.
- **Contraste alto.** Itens têm contraste de 55–87 contra 22 dos pisos. Uma revisão no OTLand pede "cores mais escuras nas partes escuras".

### 4.3 Luz de lâmpadas e tochas [M, C]

- A luz **não é pintada** na sprite. É um atributo com dois valores: intensidade e cor.
- **Intensidade = raio em tiles.** O cliente desenha um círculo de raio `intensidade × 32 px` que enfraquece para fora.
- **Cor** é um índice de 0 a 215 numa paleta de 6×6×6 (6 níveis para R, G e B).
- Intensidades mais comuns: 2 a 5. Poucas chegam a 6 ou 7.
- 1.228 objetos animados são luzes (chama, lareira).

---

## 5. Pixel, contorno e anti-aliasing

### 5.1 Pixel real [M, W]

- Cada pixel é um pixel de verdade. Nada de "pixel falso" ampliado, com blocos de tamanhos diferentes.
- O tutorial do Yellowhat dá um teste simples: se dá para fazer a imagem sem dar zoom, não é pixel art.
- Usar balde e linha não é problema. O que importa é ter controle no nível do pixel.

### 5.2 Contorno [M]

| Tipo | Contorno escuro (% da borda) | Preto puro | Observação |
|---|---|---|---|
| Itens | 97–100% | 65–80% | 1 px; só 5–10% dos trechos têm 2 px |
| Outfits de jogador | mediana 97% (p10 = 68%) | — | Medido agora, nos 252 outfits |
| Criaturas | 96% | 52% | Fica tingido onde a pele ou o pelo é claro |
| Árvores | 96% | 22% | Verde ou marrom bem escuro |
| Paredes | 55% | 2,5% | Mais claro do lado da luz |
| Pisos | ~4% | — | Sem contorno |

### 5.3 Regras de linha [W]

Da Lospec e do Pixel Parmesan:

- **Linha de 1 px** se conecta só pela diagonal (canto com canto). Pixels "dobrados" (dois que tocam pela lateral sem precisar) engrossam a linha. São os "doubles".
- **Diagonal limpa** usa degraus do mesmo comprimento (1-1-1 ou 2-2-2). Um degrau diferente (1-2-1-3-1) vira um calombo, o "jaggy".
- **Curvas:** degraus longos no topo, embaixo e nas laterais, encurtando aos poucos até a diagonal. Exemplo certo: 5, 2, 2, 1, 1. Errado: 5, 2, 1, 2, 1.
- **Ponto de contato:** onde o objeto toca o chão ou outro objeto, pode-se tirar o contorno para não parecer flutuando.

### 5.4 Anti-aliasing [M, W]

- **Por fora: nunca.** A borda externa é sempre pixel opaco ao lado de transparente, porque o fundo muda (grama, pedra, água) e o alpha é binário.
- **Por dentro: pouco e escuro.** No OTLand, a regra da comunidade é "contornos pretos, com AA", e o AA vai para dentro com tons mais escuros do material.
- Regra de cobertura: um pixel ~50% coberto recebe um tom no meio do caminho entre a linha e o fundo. Quanto mais longo o trecho da linha, mais longo o AA.
- Em sprites pequenas, AA vira ruído. A pergunta antes de cada AA é: "precisa mesmo?"
- **Sel-out** (contorno colorido que clareia no lado da luz) **não** é o padrão Tibia em itens e criaturas. Só as paredes fazem algo parecido.

---

## 6. Cor

### 6.1 Rampas [M]

- Itens e criaturas: **6–8 tons por material**. Pisos: 4–5.
- Total por sprite: itens 45–260 cores, paredes ~390–450. O Tibia **não** usa paleta fixa pequena. O que é limitado é o número de tons **por material**.
- **Efeitos mágicos usam poucas cores:** mediana de **9 cores** por quadro.
- Mísseis: mediana de 30 cores.

### 6.2 Saturação e matiz [M, W]

- Em 70–83% das rampas, o tom mais escuro é **mais saturado** que o mais claro. A luz vai "lavando" a cor até quase branco.
- O hue-shift médio é só **5–7°**. Em metade das rampas é praticamente zero.
- Guias de pixel art moderna recomendam 10–20° (PixelPad) ou até 20° por tom (Slynyrd). **Isso afasta do Tibia.** No Tibia, a sombra escurece e satura mais do que gira de cor.
- O erro que o Slynyrd chama de "o maior": cor muito saturada **e** muito clara ao mesmo tempo. No Tibia, o tom mais claro é quase sempre dessaturado.

### 6.3 Pontilhado (dither) [M]

Só em texturas orgânicas (grama, folhas) e um pouco no brilho de metal (~10% nas armas). Não é usado para gradiente liso.

---

## 7. Tamanhos e ocupação por tipo

As medidas são da caixa ocupada (pixels opacos), não do quadro.

| Tipo | Quadro | Caixa ocupada (mediana) | Posição | Fonte |
|---|---|---|---|---|
| Espadas, machados, clavas, armas de distância | 32×32 | ~30×31 | Diagonal: ponta em cima-esquerda, cabo embaixo-direita | M |
| Armadura, calça, escudo | 32×32 | ~27–29 × 30 | De frente, quase o tile todo | M |
| Capacete, bota, amuleto, mochila | 32×32 | ~25–28 | Centralizado | M |
| Poção, ferramenta | 32×32 | ~24–27 | Centralizado | M |
| Comida, valiosos | 32×32 | ~21–24 | Centralizado | M |
| Anel, runa | 32×32 | ~18×19 | Pequeno, centralizado | M |
| Munição | 32×32 | ~11×24 | Fina, vertical ou diagonal | M |
| **Outfit de jogador** | 64×64 | **~35×35** (p90: ~44×44) | Pés em y=62, lado direito em x=62 | M |
| **Montaria** | 64×64 | **~46×46** (p10 33, p90 57) | Pés em y=62 | M |
| **Monstro pequeno** | 32×32 | ~30×29 | Pés em y=30 | M |
| **Monstro médio/grande** | 64×64 | **~48×48** (p10 31, p90 62) | Pés em y=62 | M |
| **Cadáver** | 32 ou 64 | ~35×34 (p10 26×24, p90 59×51) | Deitado, ancorado embaixo-direita | M |
| **Efeito mágico** | 32×32 (113) ou 64×64 (102) | ~30×30 (p90 ~48×50) | Centralizado no tile | M |
| **Míssil** | 32×32 (91%) | ~23×23 | Centralizado, 1 sprite por direção | M |
| Árvore | 64×64 ou composição 2×2, 3×3 | Quadro todo | Tronco no tile de baixo-direita | M |
| Parede | 64×64 | H 64×40, V 40×64 | Borda sul (H) ou leste (V) | M |
| Piso | 32×32 | Tile cheio | Sem perspectiva própria | M |

**Correção em relação aos documentos antigos.** Eles diziam que o corpo do outfit ocupa ~32×45. Medindo os **252 outfits** (antes era uma amostra pequena), a mediana é **~35×35** nas quatro direções. Só 10% passam de ~44 px. Personagens com capa, asas ou armas grandes chegam a 60.

**Quanto do outfit sai do tile.** Na mediana, só **10–12% dos pixels** ficam fora do tile de baixo-direita. Em 10% dos outfits passa de 31–35%. Ou seja: o personagem mora no tile dele e só a cabeça, o topo e as armas invadem os vizinhos.

**Uma referência da comunidade** (OTLand): outfits "de 36×36 a 40×40, dá para ir até ~50×50 e continuar bom; demon é 64×64 no máximo". Isso bate com a medição.

---

## 8. Outfits de jogador em detalhe

> Anatomia por blocos (cabeça, rosto/olhos, corpo, mãos, pernas, pés) e o padrão fixo dos olhos: ver
> [anatomia-outfit.md](anatomia-outfit.md).

### 8.1 Estrutura [M]

| Item | Valor medido (252 outfits) |
|---|---|
| Quadro | 64×64 em todos |
| Direções | 4 (N, L, S, O) |
| Fases paradas | 1 em 210 outfits; **8 (animação idle)** em 42 |
| Fases andando | **8 em todos** |
| Addons | pattern Y = 3: base, addon 1, addon 2 |
| Montado | pattern Z = 2 |
| Camadas | 2: base + máscara |

### 8.2 As direções não são espelhadas [M]

Comparando a silhueta de leste com a de oeste espelhada, só **~73% dos pixels coincidem** (mínimo 62%, máximo 85%). Cada lado é redesenhado: a arma fica na mesma mão, a capa cai para o lado certo e a luz continua vindo de cima-esquerda.

**Para o gerador:** espelhar L para obter O é proibido. No máximo, serve como esboço inicial a ser repintado.

### 8.3 Sistema de cores (máscara) [M, C]

Como funciona:

1. A **camada 0** é o personagem desenhado. As partes tingíveis são pintadas em **cinza puro**: medimos 97 mil pixels sob a máscara e a diferença entre R, G e B é **0** em praticamente todos.
2. A **camada 1** é a máscara. Cada pixel diz qual parte é:

   | Cor na máscara | Parte | % do corpo (mediana) |
   |---|---|---|
   | Amarelo | Cabeça (cabelo, chapéu) | 14% |
   | Vermelho | Corpo (tronco) | 20% |
   | Verde | Pernas | 13% |
   | Azul | Pés | 9% |
   | Transparente | Fixo (pele, metal, contorno) | 41% |

3. O cliente **multiplica** o cinza pela cor escolhida (modo `MULTIPLY` no OTClient). Por isso a base precisa ser cinza: o cinza vira o "valor" (claro/escuro) e a cor do jogador vira o matiz.
4. As **133 cores** do jogador vêm de uma grade HSI: **19 matizes × 7 níveis** de saturação/intensidade. O índice 0, 19, 38… (múltiplos de 19) é a coluna de cinzas. O código está em `src/client/outfit.cpp` (`Outfit::getColor`).

**Consequências para o gerador:**

- Áreas tingíveis precisam ser **cinza neutro**, com a rampa de luz e sombra só no valor (6–8 tons de cinza).
- O contorno e a pele ficam **fora da máscara**, coloridos de verdade.
- Em média, só 57% do corpo é tingível (p10 33%, p90 75%). O resto é cor fixa.

### 8.4 Addons [M]

- Cada addon é uma **camada por cima** da base, não um personagem inteiro.
- Tamanho mediano: **~208 pixels opacos** por addon (p10 92, p90 425). É algo como um chapéu, uma capa ou uma arma.
- O addon precisa encaixar exatamente na base, nas 4 direções e nos 8 quadros de andar.

### 8.5 Montado [M]

- Quando o jogador monta, o personagem é desenhado **16–20 px mais alto** (20 px em 105 dos casos).
- A montaria tem seu próprio quadro de 64×64, com 8 fases de andar.

### 8.6 Andar [M, C]

- **8 quadros** por direção.
- O corpo sobe e desce **2 px** durante o passo (187 de 252 outfits). Alguns usam 3–4 px.
- **Velocidade:** a duração gravada nas sprites é 300 ms por quadro, mas o cliente ignora isso no andar. O OTClient calcula o tempo de cada quadro como `duração do passo ÷ fases`, limitado entre 30 e 80 ms (`Creature::updateWalkAnimation`). A animação acompanha a velocidade do personagem.

### 8.7 Animação parada (idle) [M, W]

- Só 42 outfits (17%) têm idle de 8 quadros. Os outros ficam com 1 quadro parado.
- Segundo o OTLand, foi a CipSoft que adicionou idle em algum momento, e clientes antigos (10.98) não têm esses quadros.

---

## 9. Monstros

### 9.1 Classes de tamanho [M]

Medidos 776 monstros com looktype próprio:

| Quadro | Quantidade | Caixa ocupada (mediana) |
|---|---|---|
| 64×64 | 674 (87%) | 48×48 (p10 31, p90 62) |
| 32×32 | 101 (13%) | 30×29 |
| 32×64 | 1 | — |

Por classe de caixa ocupada, considerando famílias:

- **Pequenos (≤ 32 px):** insetos, ratos, morcegos, slimes, pássaros, muitos humanoides baixos.
- **Médios (33–48 px):** humanos, orcs, elfos, répteis, lobisomens.
- **Grandes (> 48 px):** dragões, demônios, gigantes, mágicos, 54 dos 75 bosses.

Exemplos: `giants` são 9 grandes de 9; `dragons` 5 grandes e 2 médios; `vermins` 24 grandes, 19 médios e 10 pequenos.

### 9.2 Estrutura [M]

| Item | Valor |
|---|---|
| Direções | 4 em todos (776) |
| Fases andando | **8** em 616; **2** em 135 (monstros antigos) |
| Fases paradas | 1 em 671; 8 em 88 |
| Camadas | 1 em 672; **2 (com máscara)** em 104 |

Os 104 com máscara são humanoides que reaproveitam corpo de outfit (bandidos, cavaleiros) e podem ser tingidos.

### 9.3 Trabalho por quadro [W]

Um artista experiente no OTLand (Shadowsong) dá esta noção:

- Até 64×64 é manejável. Acima de ~100 px, "vira muito trabalho por quadro".
- Uma criatura grande pode levar **5–8 horas**.
- Dica de animação: **reaproveitar membros**, só reposicionando ou girando, em vez de redesenhar cada quadro.

---

## 10. Efeitos mágicos e mísseis

### 10.1 Efeitos [M]

| Item | Valor (246 efeitos) |
|---|---|
| Quadro | 32×32 (113) ou 64×64 (102); 32×64 (12); 64×32 (7) |
| Direção | Não tem: 235 de 246 têm uma só |
| Fases | Mais comuns: 8, 11, 12, 7, 6, 14, 16 |
| Duração por fase | ~100 ms (p10 40, p90 135) |
| Alpha | **Binário** em todos (0 semitransparente) |
| Cores | Mediana de **9** por quadro |

Ou seja: um efeito dura ~0,6–1,6 s, tem forma simples e poucas cores fortes, e "some" sem transparência.

### 10.2 Mísseis [M]

| Item | Valor (76 mísseis) |
|---|---|
| Direções | **3×3** em todos: as 8 direções mais o centro, que fica vazio |
| Fases | 1 (não animam: o cliente só move a sprite) |
| Quadro | 32×32 em 91% |
| Caixa ocupada | ~23×23 |

O míssil precisa de **8 desenhos**, um por direção. Não basta girar: a perspectiva e a luz mudam.

---

## 11. Itens, cadáveres e objetos animados

- **Itens:** tamanhos na seção 7, e receitas por tipo em `guia-sprites-tibia.md`.
- **Cadáveres:** 3.812 medidos, caixa mediana ~35×34. Seguem o tamanho do monstro, deitados.
- **Objetos animados:** as fases mais comuns são 14, 8, 4 e 6. A mediana é **150 ms** por fase (p10 100, p90 200). São 1.228 luzes, 978 itens que se pegam, 361 pisos (água, lava) e 2.670 outros.

---

## 12. Checklist: o que a sprite deve e não deve ter

### Deve ter

- [ ] Quadro exato (32 ou 64) e ancoragem embaixo-direita.
- [ ] Caixa ocupada dentro da faixa do tipo (seção 7).
- [ ] Perspectiva oblíqua: altura na diagonal cima-esquerda.
- [ ] Luz cima-esquerda, sombra baixo-direita, por elemento.
- [ ] Alpha 100% binário.
- [ ] Contorno conforme o tipo (seção 5.2).
- [ ] 6–8 tons por material, sombra mais saturada que a luz.
- [ ] Brilho especular em metal, gema e vidro.
- [ ] Formas legíveis a 1×, com detalhe mínimo de 2–3 px.
- [ ] Criaturas: 4 direções redesenhadas e 8 quadros de andar.
- [ ] Outfits: área tingível em cinza puro + máscara de 4 cores.
- [ ] Mísseis: 8 direções.
- [ ] Luminárias: intensidade (2–5) e cor como atributo.

### Não deve ter

- [ ] Pixels semitransparentes ou AA na borda externa.
- [ ] "Pixels" de tamanhos diferentes (imagem grande reduzida sem grade).
- [ ] Pillow shading (escuro em volta, claro no meio).
- [ ] Banding (faixas paralelas de tons seguindo o contorno).
- [ ] Jaggies (degraus irregulares) e doubles (linha engrossada sem querer).
- [ ] Hue-shift forte (20°+) ou tons claros muito saturados.
- [ ] Textura repetida aplicada (tijolo de padrão, ruído de filtro).
- [ ] Contorno preto em paredes e pisos; sel-out em itens.
- [ ] Brilho de luz pintado na sprite.
- [ ] Lado oeste como espelho do leste.
- [ ] Cor no lugar do cinza da área tingível do outfit.
- [ ] Sprite maior que 64×64 numa peça só.

---

## 13. O que isso muda no nosso sistema

Propostas concretas para a reformulação, por ordem de impacto.

1. **Uma especificação por tipo, como dados.** Cada tipo (item por categoria, outfit, monstro P/M/G, montaria, efeito, míssil, cadáver, parede, piso, árvore) vira um registro com: quadro, caixa-alvo (mediana e faixa p10–p90), posição dos pés, regra de contorno, tons por material, quantidade de direções, fases e duração. Os números estão nas seções 7–11 e em `estudo-anatomia.json`.

2. **QA automático com essas faixas.** Toda sprite gerada é medida como o cliente foi medido, e reprovada ou marcada se sair da faixa. Hoje o `styleCheck` já compara contorno e rampas; falta comparar tamanho, posição dos pés, quantidade de cores (efeitos ~9) e alpha.

3. **Outfit em duas etapas.**
   - Primeiro: gerar o personagem colorido sobre o manequim (template).
   - Depois: separar as áreas tingíveis, converter para cinza (só o valor) e gerar a máscara de 4 cores.
   - Pré-visualizar com algumas das 133 cores do cliente, multiplicando, para provar que tinge bem.

4. **Manequins medidos.** Os templates de outfit devem respeitar a anatomia medida: cabeça em y≈29–41 e x≈37, corpo em y≈36–55 e x≈47, pés em y≈62, caixa ~35×35. Um template por arquétipo (pelado, roupa, armadura pesada, mago com manto).

5. **Direções.** Gerar as 4 direções separadamente, cada uma com seu template, nunca espelhar no fim. O lado oeste pode partir do leste espelhado apenas como esboço para a IA repintar.

6. **Animação por reaproveitamento.** Andar = 8 quadros com balanço de 2 px, montados movendo pernas e braços do quadro parado, como fazem os artistas. A IA só corrige.

7. **Efeitos e mísseis como tipos próprios.** Paleta curta (~9 cores), sem transparência, 6–16 fases a ~100 ms. Mísseis com 8 direções.

8. **Luz como atributo no export.** Luminárias saem com intensidade e índice de cor (0–215), e a sprite não pinta o brilho.

### Já implementado (dez/2026)

| Item | Onde | Resultado |
|---|---|---|
| 1. Especificação por tipo | `lib/spec.ts`: 21 categorias de item, outfit, monstro 32/64, montaria, cadáver, efeito, míssil, piso, parede | O tamanho dos itens (`itemFill`) agora sai da mediana medida da categoria |
| 2. QA de forma | `lib/pixel/shapeCheck.ts`, ligado em `validateSprite`, no gerador (itens, outfit, piso), no Editor (seção "Forma") e na Biblioteca (anel laranja) | Calibrado com 681 sprites oficiais: **93% passam sem aviso** (folga de 3 px para menor e 1 px para maior: o erro típico da IA é encher o tile). A contagem de cores ficou só como medida nos itens, porque varia de ~10 a ~500 na mesma categoria |

Para rodar o QA em lote: `npx tsx scripts/shape-check.ts <pasta>` (subpastas `item_<categoria>/` ou `outfit/`) ou `--raw` (imagens cruas da IA em `testes-ia/local/raw`).

---

## 14. O que não deu para verificar

- **Fluxo interno da CipSoft.** Não há entrevista pública com os artistas sobre o processo. O que existe:
  - uma notícia da CipSoft, citada em resultado de busca, sobre o artista gráfico fazer arte conceitual a lápis ou direto no editor com mesa digitalizadora, e ideias vindas dos designers de conteúdo;
  - um artigo do TibiaVIP (2013) dizendo que dá para partir de 3D pré-renderizado, vetor ou pintura e reduzir, mas que só o pixel colocado à mão controla os detalhes.

  As duas páginas do TibiaVIP não abriram (servem só a página inicial), então isso **não foi lido diretamente**.
- **Histórico de mudanças gráficas** (atualização de 2008, criaturas 64×64, idle). As páginas do TibiaWiki (Fandom) recusaram o acesso automático (HTTP 402).
- **Tutoriais do TibiaBR** continuam atrás da verificação da Cloudflare.
- **Vídeo do Shadowsong** sobre fluxo de animação não foi visto (só o texto do fórum).
- **Páginas 2+ do tutorial do Yellowhat** (cor, AA, perspectiva) não foram lidas.

Se quiser, abra essas páginas no navegador e cole o texto, que eu incorporo.

---

## 15. Fontes

**Medição e código (locais)**

- Cliente 15.40: `D:\OT SERVER\CLIENTES\otclient\data\things\1540`
- Scripts: `tools/client_ref/study.py`, `study_color.py`, `study_anatomy.py` (novo)
- OTClient: `src/client/outfit.cpp` (133 cores HSI), `creature.cpp` (multiplicação da máscara, tempo do andar), `lightview.cpp` (raio e cor da luz)
- Canary (`outfits.xml`, `mounts.xml`, monstros) e Remere's Map Editor

**Web**

- OTLand: [Creature Perspective Tutorial](https://otland.net/threads/sprite-creature-perspective-tutorial.8824/), [Yellowhat's Tutorial Thread](https://otland.net/threads/yellowhats-tutorial-thread.190851/), [Sprite animation workflow](https://otland.net/threads/sprite-animation-workflow.257006/), [Spriting tutorial by Cardinale](https://otland.net/threads/spriting-tutorial-by-cardinale.284840/), [Creating sprites / designing them](https://otland.net/threads/creating-spritits-designing-them.267547/), [Upscaled sprites 64x64 no OTCv8](https://otland.net/threads/how-to-use-upscaled-sprites-64x64-or-bigger-in-otcv8.288544/)
- Técnica de pixel art: [Lospec — Pixel Art Outlines](https://lospec.com/articles/pixel-art-outlines), [Pixel Parmesan — Anti-Aliasing Fundamentals](https://pixelparmesan.com/anti-aliasing-fundamentals-for-pixel-artists), [PixelPad — erros comuns](https://pixelpadpro.pages.dev/pixel-art-mistakes.html), [Slynyrd — Color Palettes](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)
- Tibia: [PixelJoint — Deeplings Mockup](https://pixeljoint.com/pixelart/77410.htm) (projeção oblíqua −135°), [Perspectibia — Dark Mage Set](https://perspectibia.itch.io/dark-mage-set) (licença: uso comercial sim, revenda não, IA não mencionada), [WsT no itch.io](https://itch.io/profile/westudesign) (monstros 32/64 em quadros 64/128; voadores com idle 2, andar 4, ataque 4, morte 3; projéteis em 8 direções), [Tibia 1.03 alpha sprites](https://roverdiani.github.io/en/posts/tibia-alfa-sprites/) (já eram 32×32)
- Já resumidas em `guia-sprites-tibia.md` e `pesquisa-ia-sprites.md`: vídeos do Nogard Lab e do canal tibia Sprite, PixelLab, Retro Diffusion, PAPify, LoRAs da comunidade.
