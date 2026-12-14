# Contribuindo com o SpecMatch

Correções de números, jogos novos e melhorias na interface são bem-vindos. Este guia explica como o projeto está organizado e como mexer nos dados.

## Estrutura

```
index.html              página (sem etapa de build)
assets/css/style.css    estilos, tema claro e escuro automático
assets/js/engine.js     motor de cálculo (funções puras, roda no navegador e no Node)
assets/js/app.js        interface
data/gpus.json          placas de vídeo, inclusive de notebook (gerado)
data/cpus.json          processadores (gerado)
data/games.json         jogos e suas medições (editado à mão)
tools/build_hardware.py gera gpus.json e cpus.json a partir das tabelas do Tom's Hardware
tools/build_pages.mjs   gera as páginas estáticas de cada jogo (jogos/) e o sitemap
tests/engine.test.mjs   testes de consistência e de precisão (placa e processador)
.github/workflows/      testes em PRs; na main, testa e só publica se passar
```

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

## Publicação

O site é estático. Na `main`, o workflow **Publicar** roda as verificações (dados gerados, testes de precisão e páginas de jogos) e só publica no GitHub Pages se tudo passar.

Para isso valer, em **Settings › Pages › Build and deployment**, a opção **Source** precisa estar em **GitHub Actions**. Se estiver em "Deploy from a branch", o GitHub publica a `main` direto, sem esperar os testes (o workflow avisa com um alerta amarelo).

Depois de mudar dados ou o motor, rode:

```bash
python3 tools/build_hardware.py   # se mexeu em placas ou processadores
node tools/build_pages.mjs        # atualiza jogos/ e sitemap.xml
node --test tests/*.test.mjs
```

## Como o cálculo funciona

```
fps renderizado = mínimo(limite da placa, limite do processador, trava do jogo)
fps exibido     = fps renderizado × geração de quadros (se ligada)
```

- **Limite da placa**: média de FPS da placa na suíte do Tom's Hardware × peso do jogo × multiplicador da qualidade. O peso do jogo vem da comparação entre medições reais e a média da suíte.
- **Limite do processador**: índice de jogos do Tom's Hardware (Ryzen 7 9850X3D = 100) × teto de FPS do jogo (`cpuCap`).
- **Upscaling**: calcula na resolução interna (Qualidade 67%, Equilibrado 58%, Desempenho 50%) com ~10% de custo.
- **Ray tracing**: perda média de cada placa na suíte de RT do Tom's Hardware.
- **Geração de quadros**: 2× ≈ 1,75× e 4× ≈ 3,1× sobre um fps base ~10% menor.
- **Compatibilidade**: upscaling e geração de quadros só valem quando o jogo e a placa têm a tecnologia em comum (`gameTech`, `upscalerFor`, `framegenFor` no motor).
- **Notebooks**: estimados pela média do 3DMark Time Spy comparada a uma placa desktop (`LAPTOP` em `tools/build_hardware.py`), com margem de erro maior.
- **Faixa de previsão**: `ERROR_BAND` no motor, calibrada pelo percentil 75 do erro da validação cruzada.

## Como adicionar um jogo

Abra `data/games.json` e acrescente um item. Dá para começar com poucos dados: uma única medição já funciona, e mais placas aumentam a precisão.

```json
{
  "id": "meu-jogo", "name": "Meu Jogo", "aliases": ["mj"], "year": 2025, "genre": "Ação", "esports": false,
  "cpuCap": 200, "confidence": "média", "src": ["nbc-4070"],
  "refs": [
    { "gpu": "rtx-4070", "fps": [150, 120, 100, 80, 60, 35] },
    { "gpu": "rx-9070-xt", "points": [{ "res": "1440", "q": "ultra", "fps": 84 }] }
  ]
}
```

- `refs[].gpu`: o `id` da placa em `data/gpus.json`.
- `refs[].fps`: FPS em `[baixa, média, alta, ultra]` em 1080p, depois `ultra 1440p` e `ultra 4K`. Use `null` quando não houver medição.
- `refs[].points`: medições soltas. Aceitam `"up": "q" | "b" | "p"` para testes feitos com upscaling e `"rt": true` para testes com ray tracing.
- `refs[].w` (opcional): peso da medição, por exemplo para valorizar dados mais recentes.
- `cpuCap`: FPS máximo do jogo com o processador mais rápido. Sem medição direta, use cerca de 1,2× o maior valor de "baixa" medido.
- `fpsCap` (opcional): trava de FPS do próprio jogo.
- `rt` (opcional): `"none"` se o jogo não tem ray tracing; `"always"` se é obrigatório e já está nas medições.
- `unsupportedGpus` (opcional): placas que o jogo não aceita.
- `confidence`: `alta` (3 ou mais placas), `média` ou `baixa`.
- `cpuRefs` (opcional): medições de processador, como `{ "cpu": "ryzen-5-9600x", "res": "720", "q": "ultra", "fps": 185 }` (com `"rt": true` se for com ray tracing). Com elas, o teto de CPU e o ajuste dos X3D saem dos dados, e o teste de CPU passa a validar o jogo.
- `cpuX3D` (opcional): ganho extra dos processadores X3D neste jogo, quando houver fonte e não houver `cpuRefs`.
- `tech` (opcional): tecnologias que o jogo oferece, por exemplo `{ "up": ["dlss", "fsr"], "fg": ["dlss"], "fsr4": true }`; `false` quando não tem. Sem esse campo, o motor usa um padrão pelo ano de lançamento.
- `vram` (opcional): memória de vídeo (GB) que o jogo pede em 1080p no Ultra.
- `src`: chaves de `_fontes`, no topo do arquivo. Cadastre a fonte lá com nome e link.

Rode os testes antes do commit.

## Como adicionar placas ou processadores

Edite as tabelas em `tools/build_hardware.py` e rode `python3 tools/build_hardware.py`. Faça commit do script e dos JSON gerados juntos: o GitHub Actions confere se eles batem.
