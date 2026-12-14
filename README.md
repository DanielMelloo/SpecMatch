# SpecMatch

![Site](https://img.shields.io/website?down_color=important&down_message=offline&style=for-the-badge&up_color=lime&up_message=online&url=https%3A%2F%2Fdanielmelloo.github.io%2FSpecMatch%2F)
![Testes](https://img.shields.io/github/actions/workflow/status/DanielMelloo/SpecMatch/ci.yml?label=testes&style=for-the-badge)

**Qual placa de vídeo e processador rodam o seu jogo no FPS que você quer?**

Escolha o jogo, a resolução, a qualidade gráfica e a meta de FPS. O SpecMatch mostra:

- três combinações prontas: **Mínimo**, **Equilibrado** e **Com folga**;
- todas as placas de vídeo e processadores que chegam lá, do mais fraco ao mais forte;
- no modo **Meu PC**: quanto o seu computador roda em cada jogo e quem segura o desempenho, a placa ou o processador. O botão "Detectar minha placa de vídeo" lê o modelo pelo navegador (Chrome/Edge);
- opções de ray tracing, upscaling (DLSS/FSR/XeSS) e geração de quadros.

👉 **[danielmelloo.github.io/SpecMatch](https://danielmelloo.github.io/SpecMatch/)**

Os links podem ser compartilhados: a URL guarda o jogo, a resolução, a qualidade e o FPS escolhidos.

## Como o cálculo funciona

```
fps = mínimo(limite da placa de vídeo, limite do processador, trava do jogo)
```

- **Limite da placa**: o Tom's Hardware mede a média de FPS de cada placa numa suíte de jogos atuais. Para cada jogo do SpecMatch há medições reais em uma ou mais placas, principalmente do Notebookcheck. A comparação entre as duas diz quanto aquele jogo é mais leve ou mais pesado que a média, e quanto ele ganha ao baixar a qualidade.
- **Limite do processador**: índice de jogos do Tom's Hardware (Ryzen 7 9850X3D = 100) aplicado ao teto de FPS de cada jogo.

Os testes automáticos medem a precisão do modelo a cada commit:

| Teste | Erro médio |
| --- | --- |
| Reproduzir as medições usadas (425 pontos) | ~8% |
| Prever uma placa sem usar a medição dela (validação cruzada, 340 pontos) | ~11% |

### Ray tracing, upscaling e geração de quadros

São opções na tela, desligadas por padrão:

- **Upscaling** (DLSS / FSR / XeSS): calcula na resolução interna (Qualidade 67%, Equilibrado 58%, Desempenho 50%) com ~10% de custo. Cada placa mostra qual tecnologia usa: DLSS 4, FSR 4 e XeSS têm IA; FSR 3 (Radeon até a série 7000, GTX) tem imagem pior. Com upscaling ligado, as recomendações preferem placas com IA.
- **Ray tracing**: perda média de cada placa na suíte de RT do Tom's Hardware. É a parte menos precisa.
- **Geração de quadros**: 2× ≈ 1,75× os quadros exibidos e 4× ≈ 3,1× (só RTX 50), sobre um fps base ~10% menor. O app mostra o fps base, que é o que define a resposta aos comandos.
- Jogos que não oferecem a tecnologia (ex.: Valorant e CS2 sem geração de quadros) ignoram a opção, via campo `tech` em `data/games.json`.

## Estrutura

```
index.html              página (sem etapa de build)
assets/css/style.css    estilos, tema claro e escuro automático
assets/js/engine.js     motor de cálculo (funções puras, roda no navegador e no Node)
assets/js/app.js        interface
data/gpus.json          79 placas de vídeo (gerado)
data/cpus.json          76 processadores (gerado)
data/games.json         48 jogos e suas medições (editado à mão)
tools/build_hardware.py gera gpus.json e cpus.json a partir das tabelas do Tom's Hardware
tests/engine.test.mjs   testes de consistência e de precisão
.github/workflows/      roda os testes a cada push
```

## Publicação

O site é estático e o GitHub Pages publica direto da branch `main`. Basta dar commit: em um ou dois minutos o site atualiza sozinho. Não tem build, nem dependência para instalar.

A cada push, o GitHub Actions roda os testes. Se um dado quebrar o modelo, o commit aparece com um ❌ no GitHub.

## Rodar no computador

Os dados são carregados com `fetch`, então é preciso um servidor local (abrir o `index.html` direto não funciona):

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

Testes (Node 20 ou mais novo):

```bash
node --test tests/*.test.mjs
```

## Como adicionar um jogo

Abra `data/games.json` e acrescente um item. Dá para usar poucos dados: uma única medição já funciona; com mais placas, a precisão aumenta.

```json
{
  "id": "meu-jogo", "name": "Meu Jogo", "aliases": ["mj"], "year": 2025, "genre": "Ação", "esports": false,
  "cpuCap": 200, "confidence": "média", "src": ["nbc-4070"],
  "refs": [
    { "gpu": "rtx-4070", "fps": [150, 120, 100, 80, 60, 35] }
  ]
}
```

- `refs[].fps`: FPS medido em `[baixa, média, alta, ultra]` em 1080p, depois `ultra 1440p` e `ultra 4K`. Use `null` quando não houver medição.
- `refs[].points` (alternativa mais flexível): medições soltas, por exemplo `{ "res": "1440", "q": "ultra", "fps": 84 }`. Aceita `"up": "q" | "b" | "p"` para testes feitos com upscaling (como os do Adrenaline) e `"rt": true` para testes com ray tracing.
- `refs[].w` (opcional): peso da medição, por exemplo para dar mais valor a dados mais recentes.
- `refs[].gpu`: o `id` da placa em `data/gpus.json`.
- `cpuCap`: FPS máximo do jogo com o processador mais rápido. Sem uma medição direta, use cerca de 1,2× o maior valor de "baixa" medido.
- `fpsCap` (opcional): trava de FPS do próprio jogo.
- `rt` (opcional): `"none"` se o jogo não tem ray tracing; `"always"` se é obrigatório e já está nas medições.
- `tech` (opcional): `{ "up": false, "fg": false }` quando o jogo não tem upscaling ou geração de quadros.
- `unsupportedGpus` (opcional): placas que o jogo não aceita.
- `confidence`: `alta` (3 ou mais placas, ou 2 gerações diferentes), `média` ou `baixa`.

Rode os testes antes do commit.

## Como adicionar placas ou processadores

Edite as tabelas em `tools/build_hardware.py` e rode `python3 tools/build_hardware.py`. Faça commit do script e dos JSON gerados juntos.

## Fontes

- [Tom's Hardware — GPU Benchmarks Hierarchy](https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html)
- [Tom's Hardware — CPU Benchmarks Hierarchy](https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html)
- [Notebookcheck](https://www.notebookcheck.net/), [Adrenaline](https://www.adrenaline.com.br/) (gráficos em benchmarks.com.br) e [TechSpot](https://www.techspot.com/) — medições por jogo; os links de cada página estão em `data/games.json`

## Autor

**Daniel Mello** — [danielmello.tech](https://danielmello.tech) · [@DanielMelloo](https://github.com/DanielMelloo) · danielmello.dev@gmail.com

## Licença

GNU GPL v2. Veja [LICENSE](LICENSE). A fonte Lato é distribuída sob a SIL Open Font License (`assets/fonts/OFL.txt`).
