# Guia de sprites no estilo Tibia (para gerar com IA)

Este guia junta três fontes:

1. as **medidas do cliente 15.40** (`docs/regras-tibia.md` e `docs/estudo-visual.md`);
2. um **novo estudo de cor** (`tools/client_ref/study_color.py`, que grava `referencias-cliente/estudo-cor.json`), com ~3.000 sprites;
3. a **pesquisa nos links** enviados (Nogard Lab, vídeos do YouTube, packs do itch.io).

A ideia é ter, num lugar só, *o que* uma sprite do Tibia precisa ter e *como* chegar nisso com IA.

---

## 1. As regras que definem o "jeito Tibia"

Se uma sprite quebra qualquer uma destas regras, ela não parece Tibia.

| # | Regra | Valor |
|---|---|---|
| 1 | Grade | Tile de **32×32**. Sprites de 32×32, 32×64, 64×32 ou 64×64. |
| 2 | Ancoragem | Canto **inferior direito**. O que é grande cresce para cima e para a esquerda. |
| 3 | Perspectiva | **Oblíqua 45° (cavaleira)**: o objeto é visto de frente e de cima, e tudo que é alto "deita" na diagonal para cima-esquerda. |
| 4 | Luz | Vem de **cima-esquerda**. Sombras para baixo-direita. |
| 5 | Pixel | **Sem anti-aliasing**, alpha 100% binário (0 pixel semitransparente). Cada pixel tem 1×1 real, nada de "pixel falso" ampliado. |
| 6 | Contorno | Depende do tipo (seção 4). Itens: preto puro, 1 px. |
| 7 | Detalhe | Nada importante com menos de 2–3 px. Formas "gordas" e legíveis a 1×. |
| 8 | Cor | Rampas de 4–8 tons por material, contraste alto, sombra **mais saturada** que a luz. |

---

## 2. Perspectiva 45°, explicada

O vídeo *"TIBIA: Entendendo a perspectiva do tibia"* (canal **tibia Sprite**) mostra o método mais usado pelos sprite-artists:

1. Desenhe um quadro de **64×64** e divida em 4 tiles de 32.
2. Trace a **diagonal** do canto inferior direito até o superior esquerdo.
3. Monte uma "caixa oblíqua": a **face da frente** fica no tile de baixo-direita e o **topo** é a mesma face deslocada para cima-esquerda, ao longo da diagonal.
4. O personagem é desenhado **ao longo dessa diagonal**:
   - o **pé** fica no tile de baixo-direita;
   - a **cabeça** sobe para cima-esquerda.

   Ele parece "deitado" quando visto fora do jogo.
5. Para sprites de 32×32 é igual, só que em escala menor: um quadrado de 16 px.

Os packs do itch.io confirmam o mesmo esquema:

- a base "Character 45 Degree" (Akiro Art) tem o corpo inclinado na diagonal, cabeça em cima-esquerda e pés em baixo-direita;
- o pack de árvores do Nogard se chama literalmente *"cavalier perspective 45º"*.

**Fórmula (já usada no nosso molde de parede):** um ponto (x, y, altura z) vai para a tela em **(x − z, y − z)**. Altura de parede é 32 px, espessura 8 px.

---

## 3. Tamanho e ocupação por tipo

| Tipo | Canvas | Ocupa | Posição |
|---|---|---|---|
| Itens (espada, machado, arco) | 32×32 | ~30×31 | **Diagonal**: ponta em cima-esquerda, cabo em baixo-direita |
| Armadura, calça, escudo | 32×32 | ~27–29×30 | De frente, quase o tile inteiro |
| Capacete, bota, amuleto | 32×32 | ~25–28 | Centralizado |
| Comida, valiosos | 32×32 | ~21–24 | Centralizado |
| Anel, runa | 32×32 | ~18×19 | Pequeno, centralizado |
| Munição | 32×32 | ~11×24 | Fina, vertical/diagonal |
| Personagem (outfit) | 64×64 | corpo ~35×35 (p90 ~44) | Ancorado embaixo-direita; só cabeça e arma saem do tile |
| Monstro grande | 64×64 | ~47×46 | Ocupa o quadro |
| Árvore | 64×64 (ou 2×2, 3×3 tiles) | quadro todo | Tronco no tile de baixo-direita, copa para cima-esquerda |
| Parede | 64×64 | H 64×40, V 40×64 | Placa na borda sul (H) ou leste (V) |
| Piso | 32×32 | tile cheio | Sem perspectiva própria |

---

## 4. Contorno: preto, tingido ou nenhum (medido)

Este é o ponto em que o estilo mais varia por tipo. Números do novo estudo:

| Tipo | Contorno escuro | Preto puro (RGB < 12) | Tingido com a cor do material | Mais claro do lado da luz? |
|---|---|---|---|---|
| Itens (média das categorias) | 97–100% | **65–80%** | 10–16% | não |
| Criaturas | 96% | **52%** | 24% (64% no mesmo matiz) | não |
| Árvores | 96% | 22% | **58%** (86% no mesmo matiz) | não |
| Pedras | 79% | 18% | 34% | não |
| Paredes | 55% | 2,5% | 59% | **sim (+16 de luminância)** |
| Pisos | ~4% | — | — | — |

Como usar:

- **Itens:** contorno de **1 px, preto puro**, em volta de tudo. É fino: só 5–10% dos contornos têm 2 px. Não use *sel-out* (contorno colorido que clareia no lado da luz).
- **Criaturas:** preto na maior parte. Onde a pele ou o pelo é claro, o contorno vira um **tom bem escuro da própria cor** (marrom-escuro numa pele, verde-escuro num orc).
- **Árvores e plantas:** contorno **verde ou marrom muito escuro**, nunca preto chapado. Cada cacho de folhas tem o seu.
- **Paredes:** quase sem contorno externo. A borda é um tom escuro do material e fica **mais clara no lado da luz**.
- **Pisos:** sem contorno.

---

## 5. Cor, rampas e brilho (medido)

### 5.1 Rampas

- Itens e criaturas: **6–8 tons por material**. Pisos: ~4–5.
- Cores totais por sprite: itens 45–260, paredes ~390–450. **Não é paleta limitada de 16 cores.** O que é limitado é o número de tons **por material**.

### 5.2 A sombra fica mais saturada

- Em **70–83%** das rampas de itens e criaturas, o tom mais escuro é **mais saturado** que o mais claro.
- Ou seja: a sombra não é "a mesma cor com preto por cima", é **mais profunda e mais viva**. A luz vai lavando a cor, chegando a quase branco no brilho.
- Exemplo de ouro: luz amarelo-pálido → amarelo → laranja → marrom-alaranjado saturado → contorno preto.

### 5.3 Hue-shift é sutil

- O desvio médio de matiz entre sombra e luz é de só **5–7°**. Em ~50–60% das rampas ele é praticamente zero.
- Quando existe, vai na direção clássica: **sombra puxando para frio, luz puxando para quente**.
- Conclusão: **não exagere no hue-shift** (o estilo "pixel art moderna" usa 20–40°, e isso afasta do Tibia). Prefira **escurecer e saturar**.

### 5.4 Brilho especular

- Pontinhos quase brancos (até ~12 px) aparecem em:
  - **30–48%** das armas, munições e ferramentas;
  - ~20–27% das armaduras, capacetes e valiosos;
  - **41%** das poções (o reflexo no vidro).
- O brilho fica sempre na **borda cima-esquerda** de metal, gema ou vidro.
- Armas também têm um pouco de pontilhado (~10%) para dar o brilho de metal.

### 5.5 Ruído e textura

- **Pisos são ruidosos de propósito.** A mesma cor se repete por só ~1,4 px. Piso "limpo" não parece Tibia.
- **Nada de textura aplicada.** Pedras, tábuas e folhas são **desenhadas uma a uma**, cada uma com:
  - contorno escuro próprio;
  - brilho em cima-esquerda;
  - sombra em baixo-direita.
- Pedras de parede têm 10–14 px, tábuas ~8 px de altura e tijolos ~16×8.

---

## 6. Por tipo de sprite: receita rápida

**Arma (32×32).**

- Na diagonal: ponta em cima-esquerda, cabo em baixo-direita.
- Contorno preto de 1 px.
- Lâmina com 4–6 tons de cinza-azulado, um filete claro na aresta de cima e um brilho branco perto da ponta.
- Cabo de couro ou madeira em 3–4 tons.

**Armadura e escudo.**

- De frente, enchendo o tile.
- Linhas internas (entre placas e rebites) no **tom mais escuro do próprio material**, não em preto.

**Personagem / outfit (64×64).**

- Corpo inclinado na diagonal, proporção "cartoon": cabeça, mãos e pés grandes.
- **4 direções redesenhadas**, nunca espelhadas.
- 1 frame parado + 8 frames andando.
- Camadas para addons, e máscara de cor (cabeça, corpo, pernas, pés) para tingir.

**Árvore.**

- Tronco com raízes abertas no tile de baixo-direita.
- Copa feita de **cachos redondos**, cada um com brilho amarelo-esverdeado em cima-esquerda e verde-escuro embaixo.
- Contorno verde-escuro.
- 7–8 tons. O pack do Nogard segue exatamente isso.

**Parede.**

- Geometria pelo molde (32 px de altura, 8 px de espessura).
- Pintura com elementos grandes desenhados à mão.
- Face H e V com **o mesmo brilho**, sem contorno externo preto.

**Piso.**

- Tile cheio, ruidoso, sem contorno nem direção de luz.
- 1 variação principal e 2–4 raras com detalhe (pedrinha, rachadura).

---

## 7. O que aprender com quem já gera sprites de Tibia com IA

O vídeo *"Essa IA cria sprites na perspectiva do Tibia"* (Nogard Lab, mar/2026) mostra a ferramenta **Perspectibia**.

- Ela usa Gemini (o usuário traz a própria chave de API).
- É vendida por R$ 497 em lab.nogard.com.br.

As lições técnicas, segundo o autor:

1. **Template é tudo.** A IA recebe um **manequim** (base do corpo de frente e de costas, já na perspectiva) e desenha a roupa por cima. As proporções, a "mãozona" e o "pezão" vêm do template, não do texto. É o mesmo princípio dos nossos moldes (`referencias-cliente/moldes`).
2. **Pixel real, não simulado.** O erro mais comum de IA é devolver uma imagem que *parece* pixel art mas, ao dar zoom no Aseprite, tem "pixels" de tamanhos diferentes. O resultado tem que ser reduzido para a grade real (32/64) e ter a paleta forçada. É o que o nosso `postprocess` faz.
3. **Criatividade baixa.** Com o slider de "criatividade" no zero, a IA segue o template à risca. Com liberdade alta, o resultado piora.
4. **Iterar sobre o próprio resultado.**
   - Gerar de novo usando a saída anterior como entrada **melhora** a sprite: um Goku "poluído" ficou bom na segunda passada.
   - Usar um personagem pronto como template para **addons e variações** (cabelo, transformações) preserva braços e pernas no lugar.
5. **Ainda precisa de revisão humana.** O próprio autor diz que o resultado "agiliza", mas não sai perfeito. O ganho é de 2 dias para 1–2 horas por outfit.

Nos comentários do vídeo também aparecem:

- pessoas com o mesmo problema que nós ("ComfyUI pra itens 32×32 está sendo sofrido");
- a menção ao **PixelLab** como concorrente, que já gera animação nessa perspectiva.

---

## 8. Pipeline recomendado para o nosso gerador

```
molde (código)  →  IA repinta (img2img / ControlNet, criatividade baixa)
   →  reduz para a grade real (32/64, nearest)  →  força silhueta do molde
   →  quantiza a paleta por material (6–8 tons, sombra mais saturada)
   →  aplica o contorno conforme o tipo  →  alpha binário  →  QA automático
   →  (opcional) 2ª passada da IA usando o resultado como entrada
```

### QA automático: o que medir em cada sprite gerada

Todos os valores são comparáveis com `estudo.json` e `estudo-cor.json`.

| Verificação | Item | Criatura | Árvore | Parede | Piso |
|---|---|---|---|---|---|
| Pixels semitransparentes | 0 | 0 | 0 | 0 | 0 |
| Contorno escuro (% da borda) | > 95 | > 90 | > 90 | ~55 | < 10 |
| Contorno preto puro (%) | 60–85 | 40–65 | < 30 | < 10 | — |
| Luz vem de cima-esquerda | sim | sim | sim | sim | neutra |
| Tons por material | 6–8 | ~8 | 7–8 | ~7 | 4–5 |
| Ocupação | pela categoria (seção 3) | ~32×45 | quadro todo | molde | cheio |

### O que já está aplicado no gerador (dez/2026)

| Regra | Onde | Resultado medido |
|---|---|---|
| A sombra nunca é menos saturada que a luz; o matiz gira no máximo ±12° dentro da rampa | `shapeRamp` em `lib/pixel/postprocess.ts` (desliga com `RAMP_SHAPE=off`) | Em 25 itens: rampas com sombra saturada passaram de 61% para 85%; avisos caíram de 9 para 6 |
| O contorno do outfit fica tingido junto a materiais coloridos | `tintOutline`, usado no `processOutfit` (desliga com `OUTFIT_TINT=off`) | Preto puro na borda: de ~100% para ~80–85%; borda continua 100% escura |
| Checagem de estilo em toda sprite gerada | `lib/pixel/styleCheck.ts`, que preenche `validation.style` | Editor mostra "Estilo (comparado com o cliente)"; Biblioteca marca com um anel laranja |
| Prompts pedem sombra saturada e mudança de matiz sutil | `lib/prompt.ts` | — |

Para comparar o pipeline sem chamar a IA, use as imagens cruas salvas: `npx tsx scripts/style-ab.ts [pasta]`.

---

## 9. Direitos e licenças

- As sprites da **CipSoft** são só para estudo local. Nunca entram em pacote, publicação ou treino de modelo para distribuir.
- Packs do itch.io:
  - **Cinderhollow** (Cobble House) **proíbe explicitamente usar as sprites para treinar IA generativa**;
  - os packs **WsT** permitem uso comercial, mas não revenda nem redistribuição dos assets.
- Para o futuro **LoRA de estilo**, a base precisa ser **arte própria** ou de um pack cuja licença **permita treino**. Confirme isso por escrito antes de comprar.

---

## 10. Fontes

| Fonte | O que trouxe |
|---|---|
| Cliente 15.40 + `study.py` / `study_color.py` | Todas as medidas numéricas |
| YouTube: "Essa IA cria sprites na perspectiva do Tibia" (Nogard Lab) | Fluxo com template/manequim, pixel real, criatividade baixa, iteração |
| YouTube: "TIBIA: Entendendo a perspectiva do tibia" (tibia Sprite) | Construção da grade 45° em 64×64 / 32×32 |
| lab.nogard.com.br | Ferramenta Perspectibia (Gemini, templates, 45° oblíqua) |
| nogardlab.itch.io/pixel-art-trees | Referência de árvore: cachos, contorno verde-escuro, tronco embaixo-direita |
| itch.io (busca "tibia sprite"): WsT, Akiro Art, Cobble House | Confirmação de 64×64, alpha binário, sem AA, paredes de 32 px e cercas de 18 px; base de personagem na diagonal; licenças |
| forums.tibiabr.com (tutorial 243060) | **Não lido**: o site exige uma verificação anti-bot da Cloudflare |
