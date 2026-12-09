# Kinetix Spriter

Gerador de sprites no estilo Tibia para OT servers. A IA desenha a base; o pós-processamento aplica as regras
do cliente (grade de 32/64 px, perspectiva oblíqua, fundo transparente, contorno) e converte a imagem em
pixel art sem perder as cores da IA.

## Rodar

```powershell
npm install
npm run dev
```

Abra http://localhost:3210.

Sem configuração, o app usa o provedor **mock** (sprites procedurais, sem IA, sem custo) para testar o fluxo.
Para gerar com IA, copie `.env.example` para `.env.local` e escolha o `IMAGE_PROVIDER`:

| Provedor | O que usa |
| --- | --- |
| `comfy` | ComfyUI local na sua placa de vídeo (grátis). Flux dev fp8 para itens e outfits; SDXL + ControlNet para paredes |
| `fal` | fal.ai (Flux / Kontext), pago |
| `openai` | API de imagens da OpenAI, pago |

## O que gera

| Tipo | O que gera |
| --- | --- |
| Item | 1–4 opções de um item 32×32 (ou 64×64), com tema e paleta |
| Empilhável | 8 sprites por quantidade (1, 2, 3, 4, 5, 10, 25, 50) |
| Piso + bordas | variações do piso + bordas derivadas automaticamente |
| Paredes | peças H, V, canto, poste, janela, passagem e portas (normal, trancada, de nível, de casa) |
| Outfit | 4 direções (N, L, S, O) a partir de moldes do cliente, com temas por palavra-chave (Natal, Halloween, personagens) |

- **Temas**: detecção automática pelo texto (Auto), datas comemorativas e ambientes (Medieval, Élfico, Anão,
  Deserto, Gelo, Pântano, Demoníaco, Celestial…), cada um com paleta própria.
- **Referência**: envie uma imagem para inspirar ou converter.
- **Editor**: lápis, borracha, balde, conta-gotas, espelhar, contorno, desfazer, prévia 1×/2×/3×, validação ao vivo.
- **Mini-mapa** 12×9: pisos com bordas automáticas, paredes que conectam sozinhas, portas, itens, dia/noite.
- **Exportação**: PNG individual, sprite sheet + JSON, ZIP com pastas por set e `manifest.json`.

Os sets ficam salvos no navegador (localStorage); ainda não há conta nem banco.

## Galeria

Sprites geradas pelo app com o Flux local, sem retoque manual. As pranchas estão ampliadas; os arquivos em
tamanho real (e a exportação completa, com `manifest.json` e sprite sheet) ficam em
[`galeria/exportacao/`](galeria/exportacao).

**Itens 64×64** — armaduras, elmos, baú e espada de Natal

![Itens](galeria/itens.png)

**Piso do deserto** — 4 variações em padrão 2×2 que emendam sem costura, e as 12 bordas derivadas

![Piso](galeria/piso.png)

![Bordas do piso](galeria/piso-bordas.png)

**Paredes de Natal** — canto, paredes H/V, poste, janela, passagem e portas (normal, trancada, de casa, de nível)

![Paredes de Natal 1](galeria/paredes-natal-1.png)

![Paredes de Natal 3](galeria/paredes-natal-3.png)

Com enfeites sobrepostos (guirlanda e luzes acesas):

![Paredes de Natal 2](galeria/paredes-natal-2.png)

## Estrutura

```
app/                  páginas e rota /api/generate
components/           Criar, Biblioteca, Editor, Mini-mapa, Inspetor
lib/templates.ts      o que cada tipo gera (regras do Tibia por tipo)
lib/styles.ts         temas, paletas e detecção automática
lib/prompt.ts         montagem do prompt
lib/pixel/            pós-processamento: fundo, redução, paleta, contorno, rosto/mãos do molde, limpeza
lib/server/           orquestração da geração, outfits e adaptadores de IA (mock, comfy, fal, openai)
scripts/              testes e calibrações (ex.: scripts/calibra-outfit.ts mede a perspectiva contra o cliente)
tools/client_ref/     extração e estudo de sprites do cliente instalado (uso local)
tools/convert_fp8_comfy.py   converte modelos fp8 com escala por canal para o formato do ComfyUI
docs/                 estudos: regras do Tibia, anatomia de outfit, cor e volume, estratégia, concorrentes
```

## Arquivos que ficam só na sua máquina

Algumas pastas citadas nos documentos **não são versionadas**:

- `referencias-cliente/`: sprites e moldes extraídos do cliente oficial pelos scripts de `tools/client_ref/`
  (`npm run ref:extract`, `python tools/client_ref/moldes_outfit.py`). Os sprites do Tibia pertencem à
  CipSoft; gere-os a partir do seu próprio cliente e não os redistribua.
- `testes-ia/`: saídas dos testes de IA.

Sem `referencias-cliente/`, os itens geram sem molde; o **outfit exige** os moldes e avisa para rodar
`python tools/client_ref/moldes_outfit.py` (precisa do cliente do Tibia instalado; caminhos em `tools/client_ref/extract.py`).

## Trocar de fornecedor de IA

Todo fornecedor implementa `ImageProvider` (`lib/server/providers/types.ts`): uma função
`generate({ prompt, reference, denoise, keep })` que devolve a imagem. Para adicionar outro, crie o adaptador e
registre em `lib/server/providers/index.ts`.

Projeto independente, sem vínculo com a CipSoft. Tibia é marca registrada da CipSoft GmbH.
