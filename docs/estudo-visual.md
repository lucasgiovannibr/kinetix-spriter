# Estudo visual do Tibia: como os gráficos são feitos

Fonte: cliente 15.40 (`D:\OT SERVER\CLIENTES\otclient`), com nomes do Canary e encaixes do Remere's.

- As medidas vêm de cerca de 4.500 sprites, numa amostra de até 150 por categoria (`tools/client_ref/study.py`, que grava `referencias-cliente/estudo.json`).
- As pranchas ampliadas ficam em `referencias-cliente/estudo-*.png` e são geradas por `tools/client_ref/study_sheets.py`.
- Uso só para estudo local: as sprites são da CipSoft.

## 1. Perspectiva

- A perspectiva é oblíqua: o objeto é desenhado visto de cima e depois **inclinado a 45° para cima-esquerda**. Os tutoriais da comunidade descrevem exatamente esse método (ver Fontes).
- Tudo que é vertical deita na diagonal: postes, troncos, estátuas, monstros altos.
- A base do objeto fica no tile de **baixo-direita**. O que é alto "sobe" para o tile de cima-esquerda.

## 2. Paredes

As pranchas estão em `referencias-cliente/estudo-paredes.png`.

**A geometria do nosso gerador está certa.** Medindo linha a linha a framework wall:

- o topo é uma faixa de 8 px;
- a face tem 32 px, inclinada a 45°;
- o encontro das paredes é um poste 8×8 na ponta leste.

Isso é idêntico ao nosso molde 3D. **O que está errado é a pintura.**

| O que o Tibia faz | O que o nosso gerador faz hoje |
|---|---|
| Face H e face V com **o mesmo brilho**: diferença média de 0,1 em 96 paredes | Escurece a face lateral em 40% |
| Topo e face do mesmo material, sem "clarear o topo" (framework, mármore) | Clareia o topo |
| O poste do encontro pode ser de **outro material**: viga de madeira na framework, pedra na wooden wall | Tudo da mesma textura |
| Poucos elementos grandes, desenhados um a um: pedras de 10–14 px, tábuas de 8 px, tijolos de ~16×8 | Textura repetida, elementos pequenos e regulares |
| Paredes quase **sem contorno externo**: 12% de pixels pretos na borda | Contorno escuro de 1 px em volta |
| Volume dado pelo sombreamento de **cada** pedra ou tábua (luz cima-esquerda em 90% das peças) | Volume dado só pela orientação da face |

## 3. Pisos e bordas

Prancha: `estudo-pisos.png`.

- O piso é **ruidoso de propósito**: a mesma cor se repete por só 1,4 px em média. A comunidade comenta que, "limpo demais, fica com cara de limpo demais". Por isso **desfiz a suavização** que eu tinha posto na grama.
- Não há contorno nem direção de luz no piso (luz neutra em 47% dos casos).
- Variações: 4–8 por piso, uma principal com chance alta. Elas **nem sempre emendam perfeitamente**: a areia mostra emendas.
- Os detalhes vêm como **variações raras**: pedrinhas, rachaduras e marcas aparecem em poucos tiles, e não espalhadas por todos.
- O piso de pedra (cobblestone) usa pedras grandes e irregulares com vão escuro, desenhadas à mão.
- Pisos de água e lava são animados: 14 fases para água rasa e até 22 em alguns pisos.

## 4. Árvores, plantas e pedras

Prancha: `estudo-arvores.png`.

- **Copa:** cachos de folhas em blocos, cada cacho com contorno escuro (62% dos pixels de borda quase pretos) e brilho cima-esquerda.
- **Tronco:** fica no tile de baixo-direita, com raízes abertas; a copa sobe para cima-esquerda e ocupa o 64×64.
- Árvores grandes são **composições de vários 64×64**. No Remere's: 112 composições 2×2, 15 de 3×3 e muitas 2×1 e 1×2.
- Têm de 7 a 8 tons por material, com contraste alto.

## 5. Objetos, móveis e decoração

Prancha: `estudo-moveis.png`.

- Mostram topo, frente e lado direito ao mesmo tempo (caixa, baú, barril).
- Contorno quase preto em ~80% da borda e luz de cima-esquerda em ~82%.
- Móveis grandes (mesa, estante, fonte) também são composições de vários tiles.
- **Elevação:** 2.241 objetos (mesas, caixas, camas, barris) levantam o que é posto em cima, normalmente em 8 px.
- **Shift:** 575 objetos são desenhados deslocados, quase sempre (8, 8).
- **Ganchos:** 1.736 objetos são penduráveis em parede (sul ou leste), como tochas, quadros e tapeçarias.

## 6. Itens (32×32)

Prancha: `itens-por-categoria.png`.

- Contorno **quase preto** em 85–92% da borda. Isso corrige o que eu tinha escrito antes ("nunca preto puro").
- Luz cima-esquerda em 72–100% dos itens, dependendo da categoria.
- Usam 6–8 tons por material, com o maior contraste de todas as categorias: 55–87 contra 22 dos pisos.
- Armas têm mais pontilhado (10% nas espadas e armas de distância), para dar o brilho do metal.

## 7. Criaturas

Prancha: `estudo-criaturas.png`.

- São 4 direções, cada uma **redesenhada**, não espelhada (os lados L e O são diferentes).
- Têm contorno quase preto (81%), luz cima-esquerda (84%) e ~8 tons por material.
- Criaturas grandes (dragão, demônio, ciclope) ocupam o 64×64 inteiro; pequenas (orc, troll, minotauro) ocupam ~32×40 no canto de baixo-direita.

## 8. Animação

Há animação em pisos (361), bordas (1.116), luzes (1.200), paredes (863) e itens (504). As quantidades de fases mais comuns são 14, 8, 4 e 6.

## Resumo por tipo

| Tipo | Contorno | Luz | Contraste | Ruído | Como o volume é feito |
|---|---|---|---|---|---|
| Piso | nenhum | neutra | baixo (22) | alto | não tem, é superfície |
| Parede | quase nenhum | por elemento | médio (37) | médio | cada pedra ou tábua sombreada |
| Árvore/planta | escuro por cacho | cima-esquerda | médio-alto | médio | cachos com brilho e sombra |
| Objeto/móvel | quase preto | cima-esquerda | alto | baixo | 3 faces visíveis + sombreamento |
| Item | quase preto | cima-esquerda | muito alto | baixo | sombreamento forte |
| Criatura | quase preto | cima-esquerda | alto | médio | anatomia sombreada, 4 vistas |

## Conclusão para o gerador

1. **Código e IA têm papéis diferentes.**
   - O código deve controlar: silhueta, encaixe, tamanho, ancoragem, contorno (conforme o tipo) e paleta. O molde 3D das paredes já está certo.
   - A IA deve desenhar os elementos: pedras, tábuas, folhas, rostos. Isso é o que a textura aplicada não consegue imitar.
2. **Caminho recomendado.** É o mesmo que as ferramentas de assets isométricos usam:
   - o código gera um **molde** de cada peça, só com a silhueta e as faces em tons chapados, sem escurecer a lateral;
   - a IA repinta o molde, com controle de estrutura (ControlNet *canny* ou *depth*) para não perder a forma;
   - o app volta para o grid de 32/64 px, força a silhueta do molde e reduz a paleta.

   Na fal isso existe pronto: `flux-control-lora-canny`, `flux-control-lora-depth` e `flux-general` (com ControlNet, LoRA e IP-Adapter).
3. **Correções sem IA (todas aplicadas):**
   - não escurecer a face V nem clarear o topo;
   - tirar o contorno externo das paredes;
   - poste do encontro com material próprio;
   - pisos sem suavização.
4. **Para chegar perto do traço do Tibia de forma consistente:** um LoRA treinado em arte com esse estilo. Por direitos autorais, o ideal é usar arte própria ou de packs licenciados, não as sprites da CipSoft.

## Como o gerador faz as paredes agora

1. O código desenha o **molde** da peça H em 64×64 (`renderWallGuide` em `lib/pixel/walls.ts`):
   - silhueta exata, com faces em tons chapados e o poste mais escuro;
   - um mapa de profundidade;
   - a máscara da silhueta.
2. A IA repinta o molde ampliado 16× (`paintGuide` em `lib/server/providers/fal.ts`):
   - modelo `fal-ai/flux-general/image-to-image`;
   - ControlNet Union com *canny* (arestas) e *depth* (profundidade);
   - prompt em `wallPaintPrompt`.
3. `processPaintedWall` volta o resultado para 64×64:
   - paleta tirada só de dentro da silhueta;
   - silhueta forçada pela máscara.
4. `composeWallsFromPainted` deriva as 24 peças dessa única H, amostrando cada ponto 3D no ponto equivalente da H:
   - a V é a H transposta;
   - o pilar é o poste da H;
   - os batentes de janela, arco e porta usam a ponta da H, escurecida em 20%;
   - os painéis das portas continuam desenhados pelo código.
5. Sem ControlNet (mock, ou `WALL_MODE=texture`), a H é pintada com a textura e o resto é igual.

**Ainda não testado com a fal** (sem créditos):
- o caminho do ControlNet Union;
- os pesos `InstantX/FLUX.1-dev-Controlnet-Union`, que dá para trocar por `FAL_CONTROLNET_UNION`;
- a força `FAL_GUIDE_STRENGTH`, padrão 0,9.

Para testar pelo site, sem o app:
1. Rode `npm run wall:guide`. Ele gera `testes-ia/molde-parede.png` e `testes-ia/molde-parede-profundidade.png` e imprime o prompt.
2. Salve o resultado como `testes-ia/entrada/<nº>-wallpaint-<estilo>.png`.
3. Rode `npm run process:raw`.

## Fontes

- [OTLand: tutorial de perspectiva de criaturas](https://otland.net/threads/sprite-creature-perspective-tutorial.8824/latest)
- [OTLand: textura e "limpo demais"](https://otland.net/goto/post?id=2722965)
- [OTLand: tutorial do Yellowhat](https://otland.net/threads/yellowhats-tutorial-thread.190851/)
- [OpenGameArt: Perspective Walls Template](https://opengameart.org/content/perspective-walls-template)
- [Scenario: esboço → assets isométricos coesos](https://help.scenario.com/articles/4330764997-turning-sketches-into-cohesive-isometric-assets)
- [Runware: consistência de assets com ControlNet Canny](https://runware.ai/docs/guides/game-assets-canny)
- [fal: FLUX com ControlNets e LoRAs](https://fal.ai/models/fal-ai/flux-general/llms.txt)
- [fal: Control LoRA Canny](https://fal.ai/models/fal-ai/flux-control-lora-canny/llms.txt)
- [fal: Control LoRA Depth](https://fal.ai/models/fal-ai/flux-control-lora-depth/image-to-image/llms.txt)

## 9. Equipamentos e armas (referências escolhidas pelo usuário)

As pranchas ficam em `referencias-cliente/wiki-itens/` e são geradas por `tools/client_ref/wiki_refs.py`. São 50 itens da lista do TibiaWiki, extraídos do cliente local; 9 não existem na 15.40.

**Tamanho e cores**
- Ocupam o tile quase inteiro: ~30×31 px.
- **40–52% dos pixels são quase pretos** (canal máximo < 50): sombra funda, com brilho só nas bordas de luz.
- Contorno preto em 95–99% da borda.
- Usam de 50 a 200 cores por item, com acentos saturados (gemas, ouro, ciano).

**Vista por tipo**
- Equipamento **não** usa a vista oblíqua:
  - capacete e escudo de frente;
  - armadura e calça de frente, simétricas;
  - botas em par, de lado, uma atrás da outra.
- Armas na diagonal "\", com a ponta ou cabeça em cima-esquerda e o cabo embaixo-direita.
  - Rods ficam quase em pé.
  - Katares e garras ficam com a lâmina para baixo-esquerda.
  - Flechas ficam em pé.

**O que mudou no gerador**
- Vista por tipo de equipamento: `itemView` em `lib/prompt.ts`.
- Pose das armas corrigida: `WEAPON_POSE`, e `weaponAngle` no fornecedor local.
- Sombras fundas: `deepenShadows`.
- Limpeza de "chuvisco": `despeckle`.
- 64 cores por item.
- Equipamento ocupando o tile todo: `itemFill`.
- Fundo preso dentro do item (gola) removido.
