# Estratégia de geração de sprites com qualidade (dez/2026)

Base: análise do magicpixel.art (páginas de produto, estilos, guias, skills do MCP, sprites de exemplo medidos pixel a pixel) + testes no nosso Flux local (`testes-ia/flux-matriz/`). Complementa `docs/estudo-magicpixel-cor-volume.md`.

## 1. O que o MagicPixel realmente faz

| Recurso | Como funciona | O que importa pra nós |
|---|---|---|
| **Estilo** ("art director") | Texto curto (≤500 caracteres) + imagens de calibração por tipo (item, personagem, prédio, UI) e por tamanho | A qualidade vem de **referência visual travada**, não de prompt longo |
| Texto do estilo | Sempre descreve: formas/proporções, paleta em palavras, **nº de degraus de sombra** ("two to three hard value steps"), direção da luz, como cada material aparece, clima | É exatamente a receita de um bom prompt de estilo |
| Prompt do sprite | Uma linha: assunto + poucos detalhes ("wooden treasure chest with gold trim"). Sem "pixel art", sem tamanho | Prompt longo dilui; o estilo carrega o visual |
| Tamanhos | Nativos 64 e 128; 256–1024 são 128 ampliado. "Quality" gera várias opções a 64 e 1 a 128+ | Gerar **várias e escolher** é parte do produto |
| Grade | "Draws several takes on a true pixel grid"; importação detecta o tamanho do pixel e encaixa na grade | Igual ao nosso `nativeConvert` |
| Cores | Sem estilo, o limite é 128 cores; com estilo, paleta de 16–256 (padrão 32). Ajuste de paleta rampa a rampa, Simplify, Snap | Paleta é **pós-ajuste opcional**, não o segredo |
| Variantes / Replace | Mesma composição, outro tema ("frozen ice", "cursed purple") ou outro objeto no mesmo lugar | Conjuntos coerentes saem de **um sprite âncora** |
| Fluxo recomendado | Estilo → sprites âncora → variantes → snap de paleta → retoque manual | Pipeline em camadas |

### Medição dos sprites de exemplo deles (64×64, sem estilo)

| | MagicPixel | Nosso (Flux "pixel art") |
|---|---|---|
| Cores | 123–127 | 41–88 |
| Ocupação do quadro | 40–56 px, centralizado, **com margem** | 55–62 px, encostado nas bordas |
| Contorno | escuro e contínuo (97–100%) | contínuo nos itens, falho nos efeitos |

**Conclusão que muda o plano anterior:** não somos "sujos por excesso de cores". Eles usam *mais* cores. A diferença está na **imagem de origem**: formas grandes e simples, gradientes suaves e ordenados, superfícies lisas, um brilho forte por material. Textura fina (arranhões, granulado, ferrugem) vira pontinhos a 64 px. Por isso o "render 3D realista" piorou: mais detalhe fotográfico = mais ruído (`docs/estrategia/01-magicpixel-vs-nosso.png`).

## 2. O que testamos agora

1. **Converter por média de célula em vez de voto de cor** (`scripts/conv-exp.ts`, figura `02-voto-vs-media.png`): fica mais liso e some o granulado do escudo, mas **apaga raios e chamas finos**. Serve como opção para itens sem efeito, não como padrão.
2. **Prompt "ícone limpo"** (`ITEM_FREE_LOOK=icon`, figuras `03` e `04`): mesmo Flux, mesma semente, mesmo molde. Pede ícone de RPG estilizado, formas grandes, cel shading em 3–4 degraus, superfícies lisas, contorno grosso. Não fala "pixel art". **Melhor resultado até aqui:** escudo, machado e espadas de efeito ficaram próximos do MagicPixel, e a conversão nativa por grade continua preservando os raios.

## 3. Resolução: 1024 ou menor?

- **Gerar em 1024×1024 continua certo.** O Flux foi treinado em ~1 megapixel; abaixo de 768 ele perde coerência (formas tortas, detalhe borrado). A 64 px de saída, 1024 dá 16 px de origem por pixel do sprite, folga de sobra para a grade e a média.
- **Não adianta gerar em 64 "de verdade"**: nenhum modelo de difusão desenha bem nessa escala. O MagicPixel também gera grande e encaixa na grade.
- **O próximo passo de resolução é a prancha 2×2**: uma geração de 1024 com 4 variações do mesmo item (512 px cada = 8 px de origem por pixel do sprite, ainda suficiente). Ganhos: 4 opções no tempo de 1 (~32 s), e as quatro saem no **mesmo estilo**, que é o "várias tomadas" do MagicPixel. Precisa de teste antes de virar padrão.
- **32×32**: sempre derivar do mesmo 1024 (como já fazemos), nunca do 64.

## 4. Pipeline proposto

```
pedido (PT) ──► tradução + dicas de material/efeito
            ──► prompt CURTO de assunto  +  bloco de ESTILO fixo (como o texto de estilo do MagicPixel)
            ──► Flux 1024 (ícone limpo; molde-guia 0.95 para pose/orientação)
            ──► [teste] prancha 2×2 = 4 opções por geração
            ──► nativeConvert 64 e 32 (grade, preserva fios de efeito)
            ──► pontuação automática (contorno, margem, ruído, legibilidade) para ordenar as opções
            ──► usuário escolhe ──► [opcional] snap de paleta por rampa / variantes a partir do escolhido
```

### 4.1 Bloco de estilo (nosso "art director")
Cada estilo do app (`lib/styles`) ganha um texto no formato MagicPixel:
1. formas/proporções;
2. paleta em palavras;
3. **nº de degraus de sombra**;
4. direção da luz;
5. como cada material aparece;
6. clima.

Hoje os estilos descrevem só tema. Esse é o maior ganho de qualidade com menor esforço.

### 4.2 Referências visuais (fase 2)
O equivalente às "imagens de calibração" deles: guardar 3–6 sprites aprovados por estilo e usá-los como referência de estilo (Flux Redux / IP-Adapter no ComfyUI). Isso trava a identidade visual entre pedidos diferentes, que é o que o MagicPixel vende.

### 4.3 Composição
Pedir margem (objeto em ~75% do quadro) e centralizado. O molde-guia atual empurra o objeto para as bordas; vale reduzir o molde em ~15% para deixar respiro.

### 4.4 Gerar várias e escolher
- 4 opções por pedido (prancha 2×2 ou 4 sementes).
- Ordenar automaticamente com métricas simples:
  - contorno contínuo;
  - margem;
  - % de pixels isolados (ruído);
  - contraste entre luz e sombra.

### 4.5 Pós-ajuste opcional (botões, não automático)
- Snap de paleta rampa a rampa (`rampQuantize` já existe).
- Média de célula (versão "lisa") para itens sem efeito.
- Mantém a regra: as cores da IA ficam como saíram por padrão.

## 5. Ordem de implementação sugerida

1. Tornar `ITEM_FREE_LOOK=icon` o padrão do modo livre (feito como teste; falta virar padrão no app).
2. Reescrever o texto dos estilos no formato de 6 partes.
3. Testar a prancha 2×2 (consistência e qualidade por item).
4. Pontuação automática para ordenar as opções.
5. Referências de estilo (Redux) com sprites aprovados.
6. Variantes a partir de um sprite escolhido (img2img com denoise baixo + novo tema).

## 6. Atualização (08/12/2026): prompt híbrido "rich" e prancha 2×2

- **O "ícone limpo" simplificou demais as armaduras.** O usuário mostrou armaduras excelentes feitas com o prompt antigo de pixel art. O que elas têm em comum:
  - detalhe **estruturado**, que segue a forma: friso nas bordas das placas, costelas, rebites;
  - sombra azul-marinho muito escura;
  - brilho forte em cada parte arredondada;
  - 2–3 materiais com cores contrastantes;
  - objeto grande (50–60 px de 64).

  O que vira ruído é a textura solta (arranhão, granulado), não o detalhe em si.
- **Novo padrão: `ITEM_FREE_LOOK=rich`.** O prompt pede o detalhe estruturado das armaduras e a superfície lisa e a margem pequena do MagicPixel. `icon`, `pixel` e `render` continuam disponíveis.
- **A prancha 2×2 virou opcional (`ITEM_FREE_SHEET=on`).** O teste 9-rico (`docs/estrategia/05-rico-prancha-vs-unico.png`) mostrou que, com só 512 px por item, o Flux desenha mais simples. Fica como modo rápido; o padrão é 1 geração de 1024 por opção.
- **A prancha rejeita automaticamente:**
  - item encostando na borda do quadrante;
  - arma invertida ou em pé;
  - chão ou pedras embaixo da arma;
  - efeito solto sem objeto (mais de 60% de pixels claros);
  - fragmento com menos de 300 px.

  Se sobrarem poucas opções, ela gera uma segunda prancha.
- **Editor:** a checagem de forma agora usa a escala do quadro. Os sprites de 64 deixaram de receber os falsos "grande demais" e "Quadro 64×64".
