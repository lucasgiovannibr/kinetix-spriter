# Estudo: AI Sprite Studio (aispritestudio.com) — 09/12/2026

Concorrente direto: gerador pago de pixel art para OpenTibia/RPG 2D. Lido: home, /create, /docs, guias de
criatura e de itens, preços, pacote de amostras, editor, escala, GIF maker, dicas de prompt. A votação de
outfits (/outfit-comparison) pede login e não foi vista.

## O que oferecem

| Tipo | Saída | Custo | Observação |
|---|---|---|---|
| Creature Sheet | 256×192 (4 dir × 3 poses: parado + 2 de andar), células 64×64 | 50 créd. (US$0,50); 38 os seguintes do lote | controles: tipo de movimento (pernas/serpente/flutua/voa), tamanho (minúsculo…enorme), nº de pernas (2/4/6/8) |
| Flat 2D Item | 32×32 (ou "conjunto 64") | 12 créd.; 9 no lote | só prompt; animação à parte (4–16 quadros, a partir de 8 créd.) |
| Oblique Objects | 64×64 | 20 | móveis/cenário |
| Oblique Walls | 128×128, 4 peças em 2×2 (pilar, horizontal, vertical, quina) | 20 | entrega 2 folhas para comparar |
| Ground and borders | 256×256, centro + bordas e quinas | 60; 45 no lote | "pincel" de terreno |
| Effects (beta) | 32/64/96 px por quadro, 2–48 quadros | 20 | declaram usar **Nano Banana 3** |

Extras: editor de pixel no navegador (lápis, balde, laço, espelhar, níveis/gama), escala nearest 0,5–4×, corte,
GIF a partir de folha, comparação A/B com voto, API REST + servidor MCP, desconto de lote, reembolso **só por
perspectiva errada** (prova de que perspectiva é o problema nº 1 deles também). Exporta só PNG — nada de .dat/.spr.
Outfit não é produto ainda: estão votando folhas de exemplo ("which outfit sheet looks better?").

## O que medi nas amostras (8 folhas grátis)

- **Inclinação**: humanoides com 0,5–0,75 px/px (Tibia real: 0,65). Acertam a perspectiva.
- **Tamanho**: os humanoides ocupam **55–64 px de altura** na célula de 64. O Citizen oficial tem **37–46 px**.
  Os bonecos deles são ~1,4× maiores que um outfit do Tibia — por isso o rosto sai legível (cabeça de ~16 px
  contra ~10 px). Para outfit de verdade isso não serve (fica gigante ao lado dos outros), mas para criatura sim.
- **Cores**: 7.111 cores numa folha, alfa só 0/255. **Não reduzem a paleta**: é a saída do modelo reduzida, com
  alfa cortado — "conversão fiel", igual à nossa decisão.
- **Direções**: oeste não é espelho de leste (6,7% iguais); as 4 vistas são desenhadas.
- **Andar**: os 2 quadros de andar mudam pouco em relação ao parado (folha inteira gerada de uma vez).
- **Prompt**: pedem só o assunto. Proíbem escrever ângulo, "4 direções", "animação", fundo ou grade — o
  preset cuida disso.

## Itens (Flat 2D Item) em detalhe

- **Layout 1×1**: um item de 32×32. **Layout 2×2**: "conjunto de equipamento combinando" — 4 itens de 32 px numa
  folha de 64×64 (20 créd.; 15 no lote), cada um baixável separado.
- **Gabaritos de conjunto por vocação** (a escolha "define as posições", o prompt só dá o material/emblema comum):
  - Armor: elmo, armadura, calça, bota
  - Knight: espada, machado, clava, escudo
  - Paladin: arco, besta, flecha, virote
  - Mage: varinha, cajado, 2 livros
- Dica deles: um detalhe compartilhado ("brasão de folha prateada em couro escuro") une as 4 peças.
- **Imagem de referência opcional** no item (só logado) e "refinar prompt" sobre um resultado.
- Medido nos exemplos: item ocupa **o quadro inteiro, de borda a borda** (caixa 32×32); 300–500 cores; contorno
  escuro grosso; armas na diagonal de 45°. Itens do conjunto: 600–1.500 cores na folha.
- Erro publicado: o exemplo "steel helmet" é um peixe — não têm checagem do resultado contra o pedido.

Para o nosso: o **kit por vocação** é a melhor ideia do site e já temos meio caminho (folha 2×2 opcional para
itens). Trocar "4 variações do mesmo item" por "4 peças diferentes do mesmo kit" (elmo/armadura/calça/bota ou as
armas da vocação), com o tema dando o material. E checar o resultado contra o pedido (ex.: legenda automática da
imagem) para não entregar um peixe no lugar de um elmo.

## Hipótese do pipeline deles

Tudo aponta para **modelo de edição por instrução** (Nano Banana / Gemini Image, citado nos efeitos) recebendo
um **gabarito fixo** (folha 4×3 com um boneco na perspectiva certa) e a ordem "redesenhe este personagem como X,
mesma pose e posição". O preset é o gabarito; o usuário só escreve o assunto. Isso explica: perspectiva estável,
proibição de falar de ângulo no prompt, reembolso só por perspectiva, e quadros de andar quase iguais.

## O que levar para o nosso

1. **Modelo de edição local** — a peça que falta. O Flux img2img não "entende" que deve manter a pose; um modelo
   de edição entende. Opções gratuitas que rodam numa RTX 4070 Super (12 GB) com fp8/GGUF:
   **FLUX.1 Kontext [dev]** e **Qwen-Image-Edit**. Testar com o molde do Citizen como gabarito, na calibração.
2. **Separar "outfit" de "criatura"**: outfit no tamanho oficial (~40 px, molde do cliente); criatura grande
   (até 64 px) com controles de movimento/tamanho/pernas como os deles.
3. **Prompt só do assunto** na interface; ângulo, grade e fundo ficam escondidos no preset (já fazemos em parte).
4. **Folha completa**: parado + 2 de andar por direção; prévia em GIF animado.
5. **Comparar A/B**: gerar 2 opções por pedido e o usuário escolher (temos a seed; é barato no local).
6. **Tipos que ainda não temos**: paredes modulares (4 peças), chão com bordas, efeitos animados, animação de item.
7. **Exportar para o cliente** (.dat/.spr / assets novos): eles não fazem — diferencial nosso.

Ressalva: números de preço e limites foram lidos por extração automática; conferir no site antes de citar.
