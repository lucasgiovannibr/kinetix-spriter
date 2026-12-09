# Estudo: pack "100 Christmas Decorations & Gifts" (WsT)

Fonte: https://westudesign.itch.io/100-christmas-decorations-gifts-tibia-godot-wst
(pack pago, US$ 9,99; analisado só pelas imagens da página e pela descrição — **referência de regras, nunca de arte para copiar**).
Data: 2026-12-08.

## O que o pack é

- 100 designs em 8 famílias: presentes 14, guirlandas 14, enfeites 14, árvores 12, e ainda guirlandas de porta
  (wreaths), bonecos de neve, barraca de feira de inverno, lampiões, tochas, braseiros, mesas.
- 502 arquivos: 274 sprites, 144 camadas de brilho (glow), 84 camadas de sombra.
- Grade oblíqua de 32×32 (a do Tibia). Ocupação (footprint) de 1×1 a 3×3 tiles (a árvore 026 tem 3×3 = 96 px).
- Alfa binário (pixel cheio ou vazio), nada reescalado. Mesma regra que já seguimos.
- `catalog.json` por design: footprint, ponto de chão (âncora), estados, quadros, luz, sombra.

## Regras que valem para o nosso gerador

### 1. A decoração de parede é uma sobreposição, não faz parte da parede
É a lição mais importante. Nas imagens, as paredes de madeira **não são do pack** ("timber house walls … not included").
A guirlanda é uma peça separada, com fundo transparente, desenhada por cima de qualquer parede:
- 23 sobreposições de parede: trecho H, trecho V e um **canto** para emendar os dois;
- 7 peças em poste (H e V) para cercas e colunas;
- **uma peça por tile**: as guirlandas são modulares e emendam lado a lado.

No Tibia é igual: guirlanda, coroa de Natal e quadro são itens colocados no tile da parede, não a parede em si.
Hoje a gente desenha o enfeite **gravado** nas 24 peças (wallDecor.ts). Devíamos gerar também a guirlanda
sozinha (H, V, canto) com fundo transparente, para usar em qualquer parede que o servidor já tenha.

### 2. Como a guirlanda é desenhada
- Pende da borda de cima da face da frente, com **6–8 px de espessura** (a nossa tem 3–4, fica fina).
- Pinheiro bem cheio: 3 tons de verde, pontas de folha saindo da silhueta (não é uma faixa reta).
- Laço vermelho grande e frutinhas a intervalos regulares; bolas de 2–3 px com 1 pixel de brilho.
- Na parede vertical (V) a guirlanda acompanha a diagonal da face leste, com o mesmo espaçamento.
- Não há neve no topo da parede (a neve é do piso). A neve que pusemos no topo é escolha nossa, não regra.

### 3. Perspectiva
- Tudo segue a mesma projeção oblíqua das paredes: o que é alto sobe na diagonal para cima-esquerda
  (as árvores "deitam" na diagonal). É um estilo da WsT que leva a projeção das paredes a todo objeto.
  **No cliente oficial, árvores e itens ficam em pé**; vale como opção de estilo, não como regra do Tibia.
- Um único "ponto de chão" (ground point) por peça: a base fica no tile de baixo-direita, como já fazemos
  nos objetos 64×64. O desenho cresce para cima-esquerda.

### 4. Luz e animação
- 29 designs com luz têm 2 estados: **apagado / aceso**, no mesmo canvas e mesmo ponto de chão (só troca a textura).
- Aceso pisca: **4 quadros a 6 fps** (*twinkle*): as lampadinhas mudam de cor ou de brilho entre os quadros.
- O brilho (glow) é uma **camada separada** e opcional, sobreposta; a sombra no chão também é separada.
  Isso mantém a sprite principal limpa (sem halo misturado no pixel), igual ao que fazemos ao tirar a poça/sombra.

### 5. Cor e acabamento
- Vermelho, verde e dourado bem saturados, sobre sombras escuras quase pretas. Contraste alto.
- Contorno escuro colorido (verde-escuro na árvore, vinho no presente), não preto puro.
- Luz sempre de cima-esquerda; brilho de 1 pixel quase branco nos enfeites e laços.
- Presentes com faixa e laço contrastando com o papel (vermelho/dourado, verde/branco, azul/branco).

### 6. Tamanhos observados
| Família | Tamanho típico |
|---|---|
| Presentes pequenos (001–007) | 1×1 (32 px), ocupam ~16–20 px |
| Pilhas de presentes (013, 014) | 2×2 (64 px) |
| Árvores pequenas (015, 016, 024) | 1×1 |
| Árvores médias (017–023) | 2×2 |
| Árvore grande (026) | 3×3 (96 px) |
| Barraca de feira (090), mesa (095) | 2×2 / 3×2 |
| Guirlandas de parede | 1 tile por peça |

## O que dá para trazer para o Tibia Sprite Studio
1. **Guirlanda como sobreposição** (tipo novo ou opção em Paredes): H, V e canto com fundo transparente,
   uma peça por tile, além das 24 paredes com a guirlanda já gravada. Reaproveita o wallDecor.ts.
2. **Guirlanda mais cheia** nas paredes: 6–8 px, pontas saindo da silhueta, laço maior, sem a faixa de neve
   (ou neve opcional).
3. **Itens com luz**: estado apagado/aceso e 4 quadros de pisca-pisca a 6 fps para árvore, lampião e guirlanda.
4. **Objetos maiores**: 2×2 e 3×3 para árvores e barracas (hoje o item é 32 ou 64).
5. **Ponto de chão no export**: anotar a âncora de cada sprite, como o catalog.json deles.
