# Contribuindo com o SpecMatch

Correções de números, jogos novos e melhorias na interface são bem-vindos. Este guia explica como o projeto está organizado e como mexer nos dados.

## Estrutura

```
index.html              página (sem etapa de build)
assets/css/style.css    estilos, tema claro e escuro automático
assets/js/engine.js     motor de cálculo (funções puras, roda no navegador e no Node)
assets/js/app.js        interface
data/gpus.json          placas de vídeo (gerado)
data/cpus.json          processadores (gerado)
data/games.json         jogos e suas medições (editado à mão)
tools/build_hardware.py gera gpus.json e cpus.json a partir das tabelas do Tom's Hardware
tests/engine.test.mjs   testes de consistência e de precisão
.github/workflows/      roda os testes a cada push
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

O site é estático e o GitHub Pages publica direto da branch `main`. Depois do merge, o site atualiza em um ou dois minutos. A cada push, o GitHub Actions roda os testes; se um dado quebrar o modelo, o commit aparece com ❌.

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
- `tech` (opcional): `{ "up": false, "fg": false }` quando o jogo não tem upscaling ou geração de quadros.
- `unsupportedGpus` (opcional): placas que o jogo não aceita.
- `confidence`: `alta` (3 ou mais placas), `média` ou `baixa`.
- `src`: chaves de `_fontes`, no topo do arquivo. Cadastre a fonte lá com nome e link.

Rode os testes antes do commit.

## Como adicionar placas ou processadores

Edite as tabelas em `tools/build_hardware.py` e rode `python3 tools/build_hardware.py`. Faça commit do script e dos JSON gerados juntos: o GitHub Actions confere se eles batem.
