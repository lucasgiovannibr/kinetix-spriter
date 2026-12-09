# Regras de sprite do Tibia (medidas no cliente 15.40)

Tudo aqui foi **medido** nos assets do cliente em `D:\OT SERVER\CLIENTES\otclient\data\things\1540`. Os nomes vêm do `items.xml` do Canary e os encaixes das brushes do Remere's Map Editor.

- Para regenerar as pranchas e o `medidas.json`, rode `npm run ref:extract`. A saída vai para `referencias-cliente/`.
- As sprites originais são da CipSoft. Use-as **só para estudo local**, nunca para empacotar ou publicar.

## Formato geral

| Regra | Valor medido |
|---|---|
| Tamanhos de sprite | 32×32, 32×64, 64×32 e 64×64 (sheets de 384×384 em LZMA) |
| Ancoragem | Canto **inferior direito** do tile. Uma sprite 64×64 "sobe" para cima e para a esquerda. |
| Alpha | 100% binário: 0 pixels semitransparentes em ~4.000 sprites medidas |
| Cores por sprite | Itens: 45–260 cores. Paredes: ~390. Não é paleta de 16 cores. |
| Contorno | Depende do tipo (ver `docs/estudo-visual.md`). Itens e criaturas: quase preto (85–92% dos pixels de borda com RGB < 40). Paredes e pisos: praticamente sem contorno. |
| Luz | Vem de cima e da esquerda. Faces voltadas para leste/sul ficam mais escuras. |

## Itens (32×32)

A caixa ocupada varia por categoria (média em px, largura×altura):

| Categoria | Ocupa | Observação |
|---|---|---|
| Espadas, machados, clavas, armas de distância | ~30×31 | Desenhadas na **diagonal**: ponta/cabeça em cima-esquerda, cabo embaixo-direita (rods quase em pé; katares com a lâmina para baixo-esquerda). Corrigido com as referências de armas (`referencias-cliente/wiki-itens/armas-oficiais.png`) |
| Armaduras, calças, escudos | ~27–29 × 30 | Quase o tile inteiro, de frente |
| Capacetes, botas, amuletos, mochilas | ~25–28 | |
| Poções, ferramentas | ~24–27 | |
| Comida, valiosos, produtos de criatura | ~21–24 | |
| Anéis, runas | ~18×19 / 18×21 | Pequenos, centralizados |
| Munição | ~11×24 | Fina e vertical/diagonal |

- **Empilháveis** (flag `cumulative`) usam pattern 4×2, que dá 8 sprites para as quantidades 1, 2, 3, 4, 5, 10, 25 e 50. Isso bate com o nosso `STACK_COUNTS`.
- Cerca de 77 decorações usam 64×64 (móveis, estátuas): itens "altos" ancorados embaixo-direita.

## Pisos e bordas

- O piso é um tile 32×32 cheio. Uma brush tem 1 piso principal com chance alta e 2–4 variações raras (chance baixa).
- As **12 bordas** (nomes do Remere's) se dividem assim:
  - `n e s w` são beiradas de ~12–16 px de profundidade.
  - `cnw cne csw cse` são cantos **externos** pequenos, de ~13×13 px.
  - `dnw dne dsw dse` são cantos **internos** (diagonal): ocupam o tile inteiro, preenchidos pela metade na diagonal.
- A borda pertence ao piso "de fora" e é desenhada **por cima** do tile vizinho.

## Paredes (64×64, modulares)

As pranchas estão em `referencias-cliente/paredes-pecas.png` e `paredes-portas.png`.

- A projeção é oblíqua: um ponto (x, y, altura z) vai para a tela em (x − z, y − z).
- A altura é de 32 px e a espessura de **8 px**.
- A placa fica na borda **sul** (peça H) ou **leste** (peça V) do tile. O encontro das duas é o quadrado 8×8 de baixo-direita.

| Peça | Caixa medida | Liga com |
|---|---|---|
| `horizontal` | 64×40 | oeste |
| `vertical` | 40×64 | norte |
| `corner` (canto) | 64×64, formato ┘ | oeste **e** norte |
| `pole` (poste) | 40×40 | ninguém (ponta solta ou canto NO da sala) |
| extras de algumas brushes | — | `north/south/east/west end`, `T` nas 4 direções, `intersection`, 4 diagonais |

**Encaixe automático.** Cada peça só se estende para oeste e/ou norte, então só esses dois vizinhos importam:

- oeste e norte → `corner`
- só oeste → `horizontal`
- só norte → `vertical`
- nenhum dos dois → `pole`

Os vizinhos a leste e ao sul já chegam até o tile por conta própria.

**Portas e janelas.** Cada uma tem uma versão H e uma V:

- porta `normal`, `locked`, `quest` e `magic`, cada uma fechada e aberta;
- `window`;
- `hatch_window`, fechada e aberta;
- `archway`.

A porta fechada é um painel inclinado a 45° no lugar da face da parede. A aberta mostra o painel girado, perpendicular à parede.

## Criaturas (outfits)

Uma appearance de outfit tem dois grupos de frames:

- **parado**: 1 fase;
- **andando**: 8 fases.

Os padrões dentro de cada grupo:

| Padrão | Valor | Uso |
|---|---|---|
| pattern X | 4 | direções N, L, S, O |
| pattern Y | 3 | addons: base, addon 1, addon 2 |
| pattern Z | 2 | sem montaria / montado |
| camadas | 2 | 0 = sprite em tons de cinza; 1 = máscara de cor (amarelo/vermelho/verde/azul = cabeça, corpo, pernas, pés) |

- Personagens de jogador usam sprites 64×64, mas o corpo ocupa só ~35×35 px (mediana de 252 outfits; ver `estudo-completo-sprites.md`), ancorado embaixo-direita. Só a cabeça e as armas passam do tile.
- Monstros: 1.365 em 64×64 (corpo médio de ~47×46 px) e 203 em 32×32 (~26×28).
- As montarias seguem o mesmo esquema de 4 direções × fases de andar.

## Luminárias

- 2.347 objetos fixos têm a flag `light`. As intensidades mais comuns vão de 2 a 5; poucas chegam a 6 ou 7.
- A luz não está desenhada na sprite: é um atributo (intensidade + cor) aplicado pelo cliente. Uma lâmpada gerada precisa sair com esses dois valores.

## O que isso mudou no gerador

1. As paredes passaram para a borda sul/leste, com 8 px de espessura. O canto agora é ┘. A conexão automática do mini-mapa olha só oeste e norte.
2. As bordas de piso agora têm 8–13 px de profundidade (antes eram 5–9).
3. O tamanho do item agora depende da categoria (`itemFill`) e as armas são pedidas na diagonal.
4. A paleta passou a ser adaptativa: até 40 cores da própria imagem (32 em texturas), somadas às cores do estilo.
5. **Portas.** Cada set de paredes ganhou 16 portas:
   - tipos: normal, trancada, de nível e de casa;
   - fechada e aberta;
   - H e V.

   Como são desenhadas:
   - o vão tem 16 px de largura por 27 de altura, com verga em cima;
   - a porta fechada é um painel de tábuas rente à face;
   - a porta aberta é o painel girado 90°, desenhado por cima da parede, como a flag `top` do cliente.

   Marcas de cada tipo: placa com fechadura (trancada), barras douradas (de nível) e plaquinha de número (de casa).

   No mini-mapa, a porta vira H ou V sozinha, e clicar nela de novo com o mesmo pincel abre ou fecha.
6. Ainda falta: outfits com máscara de cor, e as peças extras (pontas, T e diagonais) de algumas paredes.

## Linguagem visual (estudo ampliado das sprites reais)

A prancha de estudo é gerada pelo extrator, com paredes, árvores e objetos ampliados 5×.

### O Tibia não usa textura aplicada

Cada peça é **ilustrada à mão já na perspectiva**:

- **Parede de pedra.** Tem poucas pedras grandes (10–14 px), irregulares e arredondadas. Cada uma tem contorno escuro, brilho em cima-esquerda e sombra embaixo-direita. Não há grade de argamassa. O topo é uma fileira de pedras arredondadas, e não uma faixa clara.
- **Parede de madeira.** São 3–4 tábuas grossas, cada uma com contorno escuro forte e borda clara no topo, seguindo a inclinação.

### Inclinação de 45°

Tudo que é vertical "deita" na diagonal para cima-esquerda: poste de lâmpada, tronco de palmeira, estátua. Barril e baú mostram topo, frente e lateral ao mesmo tempo.

### Árvores e arbustos

A copa é um bloco grande de folhas em cachos, com contorno escuro. O tronco fica no tile de baixo-direita e a copa ocupa o 64×64 para cima-esquerda.

### Cor e traço

- Cada material usa uma rampa de 4–6 tons, com contraste alto e cores saturadas.
- Contorno: quase preto em itens e criaturas; ausente em paredes e pisos. Isso corrige uma afirmação anterior, medida em `docs/estudo-visual.md`.
- Usa-se pontilhado (dither) só em texturas orgânicas, como grama e folhas.
- Os detalhes são "gordos": nenhum elemento importante tem menos de 2–3 px.

### Geometria H e V

A silhueta da parede V é a da H **transposta** (trocar x por y): IoU de 0,99 na stone wall. Já o desenho é refeito, porque a face visível muda de sul para leste, e com ela o sombreamento.
