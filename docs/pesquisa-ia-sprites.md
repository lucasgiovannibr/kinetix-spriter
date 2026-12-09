# Gerar sprites do Tibia com IA: pesquisa do zero (dez/2026)

Esta pesquisa recomeça a pergunta do zero, sem partir do que o gerador já faz:

> Qual é a melhor forma de uma IA produzir uma sprite do Tibia de verdade? Em que tamanho gerar? Como transformar a imagem em pixels reais?

O que já foi medido sobre o **estilo** (perspectiva, contorno, cor) continua valendo e está em `docs/guia-sprites-tibia.md`. Este documento trata do **processo**.

---

## 1. O problema central: a IA não desenha pixel, desenha "cara de pixel"

Todas as fontes chegam ao mesmo diagnóstico: o unfake, o MonoPix, o artigo do PAPify, o fundador do Retro Diffusion e o autor do Perspectibia no vídeo.

- Modelos de imagem (Flux, SDXL, Gemini, GPT-Image) geram em **512–1024 px**. Pedir "pixel art 32×32" produz uma imagem grande que *parece* pixel art.
- Ao dar zoom, os "pixels" têm **tamanhos diferentes**, a grade **escorrega**, as bordas têm **anti-aliasing**, e cada bloco tem **várias cores**.
- Reduzir com *nearest neighbor* pega um pixel qualquer do bloco, às vezes a borda borrada. Reduzir pela *média* inventa cores novas e borra.
- Nem o Retro Diffusion, que treinou um modelo próprio, resolve isso só no modelo. O fundador admite que o modelo ainda erra a quantidade de cores e os "quadradinhos perfeitos", e eles usam pós-processamento próprio.

**Conclusão 1.** A qualidade final depende tanto da **conversão para pixel real** quanto do modelo. Toda ferramenta séria tem essa etapa.

---

## 2. Como as ferramentas que funcionam fazem

### 2.1 Perspectibia (Nogard Lab), o projeto dos prints

O que os prints e o vídeo mostram:

| Elemento | Como é |
|---|---|
| Modelo | Gemini (o usuário traz a própria chave de API) |
| Entrada | Texto + **template travado** ("MANNEQUIN_LOCKED"), de frente e de costas, já na pose diagonal do Tibia |
| Criatividade | Slider em **0,00**. A tela recomenda 0,00–0,10, porque "valores altos fazem a sprite perder a forma ou borrar" |
| Saída | Grade de ~64×64 em fundo branco, pixels "em tamanho real" (o autor mostra no Aseprite) |
| Dica da própria tela | O **arquétipo** do template precisa combinar com o pedido: "spider hero" (roupa colante) numa base **pelada**, "steel warrior" numa base **de armadura** |
| Iteração | Gerar de novo usando a saída anterior como entrada melhora o resultado. Um personagem pronto vira template para addons e transformações |
| Limites | Só frente e costas (sem os lados L/O nem animação). O resultado ainda pede revisão humana. Preço: R$ 497 no site, US$ 100 mínimo no itch |

Nos prints dá para ver que o "steel warrior" e o "dragon bones armor" saem exatamente na silhueta e no tamanho do manequim. Só os materiais mudam. **O template faz 80% do trabalho.**

### 2.2 PixelLab, o líder comercial

- Gera **direto no tamanho pequeno** (16–256 px; tamanhos nativos 24, 32, 48, 64, 96 e 128). Usa modelos próprios treinados em pixel art.
- Personagem a partir de um **template de esqueleto**: `mannequin` para bípedes e urso, gato, cachorro, cavalo ou leão para quadrúpedes.
  - Saída em 4 ou 8 direções.
  - Animação por esqueleto (pose por quadro) ou por modelos prontos de animação (andar, respirar, soco).
- Tem câmera **"oblique"** (beta, 4 direções, até 128 px). É o mais perto da perspectiva do Tibia entre as ferramentas comerciais.
- Os parâmetros que expõe são um bom mapa do que importa:
  - `outline`: preto, cor única, seletivo ou sem linha;
  - `shading`: de chapado a muito detalhado;
  - `detail`;
  - `palette`, com 2–256 cores obrigatórias;
  - `max_colors`;
  - `no_background`;
  - `seed`;
  - `ai_freedom`, de 0 (rígido) a 900;
  - `style_image`, para copiar estilo;
  - `use_color_palette_from_reference`.
- Regra da documentação: **"rode toda referência pixel art por `/unzoom` antes de enviar"**. Uma referência ampliada piora muito o resultado.

### 2.3 Retro Diffusion

- O modelo é baseado em FLUX, treinado com dataset curado: paletas limitadas, linhas bem formadas, sombreamento de artistas.
- Depois do modelo vem uma **redução por clustering** e uma **quantização de cor**, ambas proprietárias.

### 2.4 PAPify (artigo, nov/2026): a ideia mais forte publicada

- Gera numa tela de **R·p pixels**, com p = 8. Exemplo: grade 64 → tela de **512**, grade 48 → 384.
- **Durante** a difusão, a cada 5 passos, projeta a imagem na grade e na paleta (média por bloco p×p + cor mais próxima da paleta) e continua a partir daí.
- Resultado: no julgamento estético, venceu a pós-produção pura em 87% dos casos e o GPT-Image em 66%.
- Limitações:
  - em grade grosseira e com poucas cores, objetos pequenos somem;
  - em 128×128 o GPT-Image ainda ganha.

### 2.5 O que a comunidade OT já fez

- **LoRA "Tibia v2 SDXL"** (Toor/OTLand, Civitai 2361704, fev/2026) e **"Tibia64 v1"** (Civitai 2446702, treinado em sprites 64×64).
  - Workflow de ComfyUI público (`dennisvink/tibia-comfyui-workflows`): gera em **640×640** → reduz para **32 px com nearest** → remove o fundo (rembg u2net) → contorno de 1 px `#222222` com o nó `comfyui-outline`, que também limpa alpha e ilhas.
  - Trigger: `tibia`. Exemplo de prompt: "tibia, demon helmet, isometric art, cartoon". 15 passos, CFG 6,5, dpmpp_2m karras.
  - O próprio autor chama a saída de "crua", para depois limpar e retocar.
  - Licença: uso livre com crédito, proibido vender o LoRA. Provavelmente foi treinado com sprites da CipSoft, um ponto de risco para uso comercial.
- A thread antiga de IA no OTLand (2023–2025) aponta o problema clássico: **sem imagem-base, o texto sozinho gera lixo**, e modelos genéricos não conhecem a perspectiva do Tibia.

**Conclusão 2.** Quem chega perto do Tibia usa **template/imagem-base**. Quem gera só por texto falha na perspectiva.

---

## 3. Respostas diretas às perguntas

### "É melhor gerar num tamanho muito grande?"

**Sim, mas não "o maior possível".** O tamanho certo é um **múltiplo inteiro exato da grade final**:

| Sprite final | Gerar em | Fator |
|---|---|---|
| 32×32 (item) | 512 ou 640 | 16× ou 20× |
| 64×64 (outfit, monstro, parede) | 512 (ou 1024) | 8× (ou 16×) |

- Fator inteiro: cada pixel final corresponde a um bloco exato, sem grade "quebrada".
- **8–16×** é o ponto bom. Abaixo disso o modelo de difusão desenha mal (ele foi treinado em ~1024). Muito acima, ele inventa detalhe fino demais, que vira ruído na redução.
- O PAPify usa 8× e o workflow do Tibia LoRA usa 20× (640 → 32).
- Gerar *direto* em 32 px só funciona com modelo treinado para isso (PixelLab, Retro Diffusion), não com Flux, SDXL ou Gemini.

### "Como os pixels são trabalhados lá dentro?"

1. **Não deixe a IA decidir a grade.** Se o *template* foi ampliado pelo fator conhecido (ex.: 16×), a grade é conhecida e não precisa ser detectada. Só se procura o deslocamento (0–15 px) que melhor alinha as bordas (método do unfake).
2. **Quantize a cor antes de reduzir.** Paleta da própria imagem, com ~24–48 cores para 32 px (Wu ou k-means), e só depois a redução. Isso elimina degradê, anti-aliasing e sujeira.
3. **Cor de cada célula por voto.** A cor dominante do bloco vence (unfake: se ganhar por mais de 5%). Se não houver vencedora clara, desempata pelo bloco vizinho, nunca pela média.
4. **Alpha binário.** Na borda, um pixel semitransparente encostado no sólido é descartado. Ilhas soltas saem, como no `comfyui-outline`.
5. **Regras de estilo por cima**, conforme o tipo (guia de estilo): contorno preto em itens, rampas com sombra saturada, luz de cima-esquerda.

### "O que define a qualidade?"

Em ordem de impacto:

1. o **template** (silhueta, pose, perspectiva e arquétipo certos);
2. a **conversão para pixel real**;
3. o **modelo** (Gemini, Flux, SDXL+LoRA);
4. o prompt.

O prompt é o que menos pesa. O Perspectibia funciona com prompts de três palavras.

---

## 4. Tipos de sprite do Tibia e o que cada um pede da IA

| Tipo | Formato no cliente | Dificuldade para IA | Estratégia |
|---|---|---|---|
| **Item** (arma, armadura, poção) | 32×32, 1 quadro | Baixa | Template por categoria (espada diagonal, armadura de frente…) + img2img |
| **Empilhável** | 32×32 × 8 quantidades (1, 2, 3, 4, 5, 10, 25, 50) | Baixa | Gerar 1 unidade e **compor** as pilhas por código |
| **Piso** | 32×32, 1 principal + 2–4 variações | Média (precisa emendar) | Textura grande → recorte em tiles; variações raras como detalhe |
| **Borda** | 12 peças 32×32 | Alta para IA, fácil por código | **Derivar por código** do piso (máscaras), não gerar |
| **Parede** | 64×64 modular (H, V, canto, poste, portas) | Alta (encaixe exato) | Template 3D da peça + IA só pinta o material; peças derivadas por geometria |
| **Decoração e móvel** | 32×32 a 64×64, às vezes multi-tile | Média | Template de caixa oblíqua (topo + frente + lado) |
| **Árvore** | 64×64 ou composições 2×2 e 3×3 | Média | Template de tronco embaixo-direita + copa; cachos pela IA |
| **Outfit** (jogador) | 64×64 × 4 direções × (1 parado + 8 andando) × 3 addons × montaria, **em cinza + máscara de cor** | Muito alta | Template-manequim por direção; os quadros de andar são **transferidos** do template; a máscara de cor vem do template, que já sabe onde é cabeça, corpo, pernas e pés |
| **Monstro** | 32×32 a 64×64 (às vezes 128) × 4 direções × andar | Muito alta | Igual ao outfit, com templates de corpo (humanoide, quadrúpede, serpente, voador…) |
| **Montaria** | 64×64 × 4 direções × andar | Muito alta | Template quadrúpede |
| **Efeito e mágica** | 32×32 a 64×64 animado | Média | Gerar quadros-chave e interpolar; paleta brilhante, sem contorno |
| **Míssil** | 32×32 × 8 direções | Baixa | 1 desenho + rotação e espelhamento por código |

Duas coisas valem para quase todos os tipos:

- **Tudo que é repetitivo ou geométrico deve ser código, não IA:** pilhas, bordas, encaixe de paredes, direções de míssil e quadros de andar a partir do template.
- **A IA só pinta material e detalhe** dentro de uma forma que o código já garante.

---

## 5. Arquitetura proposta (do zero)

```
 ┌─────────────── 1. TEMPLATE ───────────────┐
 │ Biblioteca por tipo e ARQUÉTIPO:          │
 │  item/espada, item/armadura…              │
 │  outfit/pelado, outfit/armadura, outfit/  │
 │  robe; monstro/humanoide, quadrúpede…     │
 │ Desenhado na grade REAL (32/64), já na    │
 │ perspectiva do Tibia, com tons chapados e │
 │ mapa de partes (cabeça/corpo/pernas/pés). │
 └──────────────────┬────────────────────────┘
                    ▼  amplia ×K exato (nearest): 32→512, 64→512
 ┌─────────────── 2. IA ─────────────────────┐
 │ img2img / edição com o template como base │
 │ criatividade baixa (denoise ~0,55–0,75 ou │
 │ temperature 0); prompt curto: material,   │
 │ cores, tema + regras fixas de estilo.     │
 │ Provider plugável: Gemini | Flux local |  │
 │ SDXL + LoRA Tibia | PixelLab              │
 └──────────────────┬────────────────────────┘
                    ▼
 ┌─────────── 3. PIXEL REAL ─────────────────┐
 │ a) acha o deslocamento da grade (0..K-1)  │
 │ b) quantiza cores ANTES (Wu/k-means)      │
 │ c) cor de cada célula por voto            │
 │ d) alpha binário pela silhueta do         │
 │    template (ou da IA, se for livre)      │
 └──────────────────┬────────────────────────┘
                    ▼
 ┌─────────── 4. ESTILO TIBIA ───────────────┐
 │ contorno por tipo, rampas (sombra         │
 │ saturada), luz NO, brilho especular       │
 └──────────────────┬────────────────────────┘
                    ▼
 ┌─────────── 5. DERIVADOS (código) ─────────┐
 │ pilhas, bordas, peças de parede, quadros  │
 │ de andar, máscara de cor do outfit        │
 └──────────────────┬────────────────────────┘
                    ▼
 ┌─────────── 6. QA + 2ª PASSADA ────────────┐
 │ checagem de estilo; se falhar, roda de    │
 │ novo usando o resultado como template     │
 └───────────────────────────────────────────┘
```

### Qual modelo usar

| Opção | Custo | Prós | Contras |
|---|---|---|---|
| **Gemini Nano Banana 2** (API; é o que o Perspectibia usa) | ~US$ 0,067/imagem (o Lite custa metade). O AI Studio tem cota grátis, com limite | Ótimo em **editar respeitando a imagem-base**; entende "mantenha a pose"; consistência entre vistas | Pago na API; menos controle fino (sem denoise e sem LoRA) |
| **Flux dev local** (o que você já tem) | Grátis | Boa qualidade de material; já roda na 4070 SUPER | Não conhece a perspectiva do Tibia; depende 100% do template |
| **SDXL + LoRA Tibia (Toor)** | Grátis, local | **Já conhece o estilo do Tibia**; workflow pronto | Licença: crédito obrigatório, sem vender o LoRA, e provavelmente treinado com arte da CipSoft. SDXL é mais fraco que Flux em detalhe |
| **PixelLab** (API) | Assinatura | Pixel nativo, templates de esqueleto, 4/8 direções, animação | Pago; a perspectiva "oblique" é beta e não é igual à do Tibia; menos controle de estilo |

**Recomendação:**

1. Mantenha o provedor **plugável** e faça um teste cego com os mesmos 10 templates nos três candidatos (Gemini, Flux local e SDXL + LoRA Tibia), medindo com a checagem de estilo.
2. A minha aposta é:
   - **Gemini para outfits e monstros**, onde a consistência entre vistas é o mais difícil;
   - **modelo local para itens, pisos e paredes**, em grande volume e de graça.

### O que construir primeiro, em ordem

1. **A biblioteca de templates por arquétipo.** É o que mais melhora o resultado (lição dos prints). Começar com 6–8: espada, machado, armadura, capacete, escudo; outfit pelado e outfit de armadura; monstro humanoide.
2. **A conversão para pixel real com grade conhecida:** deslocamento, quantização antes, voto por célula e alpha pela silhueta.
3. **Um provider Gemini** ao lado do ComfyUI, para o teste comparativo.
4. **A 2ª passada automática** quando a checagem de estilo falha.

### Ideia para depois: grade forçada durante a geração (PAPify)

- No ComfyUI dá para imitar o PAPify:
  1. a cada N passos do sampler, decodificar a imagem;
  2. projetar na grade e na paleta;
  3. reencodar e continuar.
- É um nó customizado de sampler: mais trabalho, mas é o método publicado com melhor resultado para modelos que não foram treinados em pixel art.

---

## 6. Lacunas desta pesquisa

- **Tutorial do fórum TibiaBR** (thread 243060): não foi lido, porque o site exige uma verificação anti-bot (Cloudflare) que eu não posso resolver. Se você abrir e colar o texto, eu incorporo.
- **Perspectibia por dentro:** não é público como ele converte a saída do Gemini em pixel real. É provável que seja grade conhecida (template ampliado) + redução, mas isso é inferência.
- **Preços do Gemini:** vieram de blogs de terceiros; confirme em ai.google.dev/pricing antes de decidir.
- **Imagens de exemplo do LoRA Tibia:** não foram avaliadas visualmente em detalhe; vale baixar e testar.

## 7. Fontes

- Perspectibia: prints do usuário; vídeo "Essa IA cria sprites na perspectiva do Tibia" (youtube.com/watch?v=YEC211oGoug); lab.nogard.com.br
- PixelLab: api.pixellab.ai/v2/llms.txt, api.pixellab.ai/mcp/docs, pixellab.ai/pixellab-api
- Retro Diffusion: runware.ai/blog/retro-diffusion-creating-authentic-pixel-art-with-ai-at-scale; replicate.com/retro-diffusion/rd-plus
- PAPify: arxiv.org/abs/2611.40102 · SD-πXL: arxiv.org/abs/2410.06236
- Conversão para pixel real: dev.to/jenissimo/how-to-tame-your-ai-pixel-art-3pk5 (unfake); dev.to/handsupmin/why-ai-pixel-art-looks-fake… (MonoPix); github.com/KennethJAllen/proper-pixel-art; github.com/harjeb/perfectPixel
- Comunidade OT:
  - civitai.com/models/2361704 e civitai.com/models/2446702
  - github.com/dennisvink/tibia-comfyui-workflows e github.com/dennisvink/comfyui-outline
  - otland.net/threads/tibia-sdxl-sprite-diffuser-comfyui-workflows.303841
  - otland.net/threads/tibia64-v1-lora-high-quality-sprite-generator.304100
  - otland.net/threads/ai-sprite-generation.283892
- Gemini: codelabs.developers.google.com/gemini-consistent-imagery-notebook; preços em magichour.ai/blog/nano-banana-pro-pricing e apidog.com/blog/nano-banana-2-api-pricing

## Teste cego local (2026-12-08): Flux × SDXL + LoRA Tibia

Script: `scripts/model-matrix.ts` → `testes-ia/matriz/prancha.png` e `resumo.json`. 4 itens (espada de fogo, machado de guerra, capacete com chifres, escudo de madeira com borda de ferro) × 7 configurações; cada saída convertida pelo refinamento atual (`processOnGrid`) e pela conversão de grade conhecida (`lib/pixel/gridConvert.ts`).

| Config | Tempo | O que se viu |
|---|---|---|
| F1024: Flux, molde suave, d 0,84 (o app hoje) | ~34 s | Mais limpo e consistente; segue o molde. Avisos de estilo: 0,2 por sprite. |
| F1024g: Flux, molde em blocos, d 0,7 | ~32 s | Quase igual ao F1024, um pouco mais chapado. |
| F512: Flux 512 (×16) | ~11 s | Bom e 3× mais rápido; o refinamento atual vai melhor que a conversão de grade nele. |
| T640: SDXL + Tibia v2, só texto, 640 | ~13 s | Segue o TEXTO (chifres, fogo), mas ignora o fundo pedido (sai preto) e vaza o magenta do prompt no objeto; escudo ocupa o tile todo. |
| T640m / T1024m: SDXL + Tibia v2 + molde, d 0,65 | 6–10 s | Nível do Flux com molde, 3–5× mais rápido. |
| T64: SDXL + Tibia64, só texto | ~8 s | Espada com cara de Tibia; escudo e capacete falham. |

Conclusões:
1. Com molde, **o molde manda na forma**: em nenhuma config com molde o capacete ganhou chifres nem a espada virou "de fogo". O texto só troca materiais e cores.
2. A conversão de grade conhecida empata com a atual (melhor no F1024, pior no F512): não compensa trocar.
3. SDXL + LoRA Tibia com molde iguala o Flux em 1/3 do tempo: bom modo "rápido".
4. O LoRA sem molde é o único que obedece formas novas do texto: caminho para o modo livre, pedindo fundo preto (e tirando o fundo preto) em vez de magenta.
