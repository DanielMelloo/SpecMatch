<div align="center">

<img src="assets/img/icon.svg" width="72" alt="">

# SpecMatch

**Qual placa de vídeo e processador rodam o seu jogo no FPS que você quer?**

[![Site](https://img.shields.io/website?down_color=important&down_message=offline&style=for-the-badge&up_color=lime&up_message=online&url=https%3A%2F%2Fdanielmelloo.github.io%2FSpecMatch%2F)](https://danielmelloo.github.io/SpecMatch/)
[![Testes](https://img.shields.io/github/actions/workflow/status/DanielMelloo/SpecMatch/ci.yml?label=testes&style=for-the-badge)](https://github.com/DanielMelloo/SpecMatch/actions)

### 👉 [Abrir o SpecMatch](https://danielmelloo.github.io/SpecMatch/)

</div>

![Tela "Quero jogar": Cyberpunk 2077 em 1440p a 90 fps, com as combinações Mínimo, Equilibrado e Com folga](docs/quero-jogar.png)

## O que ele faz

Montar ou atualizar um PC geralmente começa com uma pergunta simples: *"isso roda o jogo que eu quero, do jeito que eu quero?"* O SpecMatch responde com base em benchmarks reais, não em "requisitos mínimos" de caixa.

**Quero jogar** — você escolhe o jogo, a resolução, a qualidade gráfica e o FPS desejado. O site mostra:

- três combinações prontas de placa e processador: **Mínimo**, **Equilibrado** e **Com folga**;
- todas as placas de vídeo e processadores que chegam lá, da mais fraca para a mais forte;
- avisos quando a memória de vídeo é pouca ou quando o próprio jogo trava o FPS.

**Meu PC** — você informa a sua placa e o seu processador e vê quantos FPS eles fazem em cada jogo e quem está segurando o desempenho em cada um. O site também tenta identificar a sua placa de vídeo pelo navegador.

![Tela "Meu PC": RTX 4060 com Ryzen 5 5600, FPS estimado em cada jogo e quem limita](docs/meu-pc.png)

Também dá para ligar **ray tracing**, **upscaling** (DLSS, FSR, XeSS) e **geração de quadros**. Cada placa mostra qual tecnologia usa, porque um FSR 3 não entrega a mesma imagem que um DLSS 4 ou FSR 4.

Os links são compartilháveis: o endereço da página guarda tudo o que você escolheu.

## Números

- **79** placas de vídeo, da GTX 1050 Ti à RTX 5090
- **76** processadores, do Ryzen 3 2200G ao Ryzen 7 9850X3D
- **48** jogos, de CS2 e Valorant a Cyberpunk, Forza Horizon 6 e Battlefield 6

## De onde vêm os dados

- [Tom's Hardware](https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html): desempenho médio de cada placa e de cada processador em jogos, inclusive com ray tracing
- [Notebookcheck](https://www.notebookcheck.net/), [Adrenaline](https://www.adrenaline.com.br/) e [TechSpot](https://www.techspot.com/): medições de FPS jogo a jogo

Com essas medições, o SpecMatch calcula quanto cada jogo é mais leve ou mais pesado que a média e aplica isso a todas as placas. O FPS final é o menor entre o que a placa e o que o processador conseguem entregar.

## Quão certo é?

Testes automáticos rodam a cada atualização. Quando escondemos a medição de uma placa e pedimos para o modelo adivinhá-la, ele erra em média **cerca de 11%**. Conte com uma margem de ±15%. Cada jogo tem um selo de precisão (alta, média ou baixa), conforme a quantidade de medições disponíveis.

São estimativas: cenas diferentes, atualizações do jogo e drivers mudam o resultado real.

## Contribuindo

Achou um número errado ou quer um jogo que não está lá? Abra uma [issue](https://github.com/DanielMelloo/SpecMatch/issues) com o link do benchmark, ou veja o [guia de contribuição](CONTRIBUTING.md) para editar os dados direto.

## Autor

**Daniel Mello** — [danielmello.tech](https://danielmello.tech) · [@DanielMelloo](https://github.com/DanielMelloo) · danielmello.dev@gmail.com

## Licença

GNU GPL v2, veja [LICENSE](LICENSE). A fonte Lato é distribuída sob a SIL Open Font License (`assets/fonts/OFL.txt`).
