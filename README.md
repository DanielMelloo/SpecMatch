<div align="center">

<img src="assets/img/icon.svg" width="72" alt="">

# SpecMatch

**Descubra qual placa de vídeo e qual processador rodam o seu jogo do jeito que você quer, ou quanto o seu PC atual aguenta.**

### 👉 [Abrir o SpecMatch](https://danielmelloo.github.io/SpecMatch/)

É grátis, não precisa de cadastro e funciona no celular.

</div>

![Tela "Quero jogar": Cyberpunk 2077 em 1440p a 90 fps, com as combinações Mínimo, Equilibrado e Com folga](docs/quero-jogar.png)

## Para que serve

- **Vai montar ou atualizar um PC?** Informe o jogo, a resolução, a qualidade e quantos FPS você quer. O SpecMatch mostra as placas de vídeo e os processadores que chegam lá.
- **Quer saber o que o seu PC roda?** Informe a sua placa e o seu processador e veja quantos FPS eles fazem em cada jogo.
- **Pensando em trocar uma peça?** Compare o seu PC com a peça nova e veja quanto cada jogo melhora.

Os números vêm de testes reais publicados por sites especializados, e não dos "requisitos mínimos" da caixa do jogo.

## Como usar

### "Quero jogar": descobrir o que comprar

1. **Escolha o jogo.** Digite o nome (aceita apelidos, como "cs2", "rdr2" ou "gta") ou clique num dos atalhos.
2. **Escolha a resolução** do seu monitor: 1080p (Full HD), 1440p (Quad HD) ou 4K.
3. **Escolha a qualidade gráfica**: Baixa, Média, Alta ou Ultra.
4. **Escolha quantos FPS você quer.** 60 é o padrão para jogar liso. Em jogos competitivos, o ideal é chegar à taxa do seu monitor (144, 165, 240 Hz…).

O resultado aparece na hora, em três combinações:

- **Mínimo**: o hardware mais simples que chega na meta.
- **Equilibrado** (recomendado): um pouco de folga, para o jogo não cair abaixo da meta nas cenas mais pesadas e para aguentar os próximos lançamentos.
- **Com folga**: margem grande.

Abaixo delas vêm as listas com **todas** as placas e todos os processadores que chegam lá.

> **Sobre preços:** o SpecMatch ainda não compara preços. As três combinações usam os modelos *mais fracos* que atendem a cada nível, o que não quer dizer que sejam os mais baratos. **Confira os preços nas listas**: às vezes um modelo igual ou melhor está custando menos.

Cada combinação também mostra a **fonte de alimentação sugerida**, o **soquete** e o **tipo de memória** do processador (DDR4 ou DDR5). Assim você sabe que placa-mãe e que memória vai precisar.

### Vários jogos de uma vez

Joga mais de um jogo? Clique em **"+ Adicionar outro jogo"**. Cada jogo pode ter a sua própria resolução, qualidade e meta de FPS, por exemplo CS2 a 240 fps e Cyberpunk a 60 fps. O SpecMatch procura um PC que atenda a todos.

![Recomendação para CS2, Cyberpunk 2077 e Fortnite ao mesmo tempo](docs/varios-jogos.png)

### "Meu PC": ver o que o seu computador roda

1. Clique na aba **Meu PC**.
2. Escolha a sua **placa de vídeo**, ou clique em **"Detectar minha placa de vídeo"** (funciona no Chrome e no Edge).
3. Escolha o seu **processador**.
4. Escolha a resolução, a qualidade e a partir de quantos FPS você considera bom.

Para cada jogo aparecem o **FPS estimado**, uma **faixa provável** (por exemplo, "105–135") e **quem limita** o desempenho:

- **placa**: a placa de vídeo está no limite, e uma placa melhor aumentaria o FPS.
- **processador**: o processador está no limite, e trocar só a placa quase não ajudaria.
- **trava**: o próprio jogo tem um limite de FPS.

O símbolo ⚠ indica que, nessas configurações, o jogo pede mais memória de vídeo do que a sua placa tem.

![Tela "Meu PC": RTX 4060 com Ryzen 5 5600, FPS estimado em cada jogo e quem limita](docs/meu-pc.png)

**Simular um upgrade:** abra **"Comparar / simular upgrade"** e escolha a placa ou o processador novo. A tabela mostra o FPS atual, o novo e o ganho em cada jogo. Ela também avisa se a troca de processador exige outra placa-mãe e qual fonte a nova placa pede.

Dica: o endereço da página guarda tudo o que você escolheu. Copie o link para mandar a configuração para um amigo.

### Como descobrir qual é o seu hardware

- **No Windows:** abra o **Gerenciador de Tarefas** (Ctrl + Shift + Esc) e vá na aba **Desempenho**. Em "CPU" aparece o processador, e em "GPU" aparece a placa de vídeo.
- **Em notebooks:** escolha a versão de notebook na lista (elas aparecem com "Laptop" no nome, como "RTX 4050 Laptop"). Para enxergá-las no "Quero jogar", marque **"Incluir placas de notebook"**. Notebooks com o mesmo chip podem render bem diferente, conforme a potência e a refrigeração de cada modelo, por isso a faixa de erro é maior.

## Ray tracing, upscaling e geração de quadros

Essas opções ficam em **Tecnologias** e vêm desligadas.

- **Ray tracing**: deixa a luz e os reflexos mais realistas, mas pesa bastante na placa.
- **Upscaling** (DLSS, FSR, XeSS): o jogo roda numa resolução menor e a imagem é reconstruída, o que dá bastante FPS a mais. DLSS 4 (GeForce RTX), FSR 4 (Radeon RX 9000) e XeSS (Intel Arc) usam IA e ficam muito perto da imagem original. Já o FSR 3, usado nas placas mais antigas, perde um pouco de nitidez. O SpecMatch mostra qual tecnologia cada placa usa em cada jogo.
- **Geração de quadros** (Frame Generation): cria quadros intermediários e quase dobra o FPS. A resposta aos comandos, porém, continua igual à do FPS original, por isso não é indicada para jogos competitivos. O modo 4× existe só nas GeForce RTX da série 50.

Cada tecnologia só é aplicada nos jogos que realmente a oferecem. O Valorant, por exemplo, não tem geração de quadros.

## Quão certo é?

São **estimativas**. Quando o modelo é testado contra medições reais que ele não conhecia, o erro médio fica perto de 11%, e em 3 de cada 4 casos o erro fica abaixo de 15%. Por isso o site mostra uma **faixa provável** e um selo de precisão em cada jogo:

- **Precisão alta**: o jogo foi medido em várias placas.
- **Precisão média**: há poucas medições, e o resto é proporcional.
- **Precisão baixa**: trate o número como uma ideia geral.

O FPS real também muda com a cena do jogo, as atualizações, os drivers, a memória RAM e a temperatura do PC.

## De onde vêm os dados

- [Tom's Hardware](https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html): desempenho médio de cada placa de vídeo e de cada processador em jogos.
- [Adrenaline](https://www.adrenaline.com.br/), [Notebookcheck](https://www.notebookcheck.net/) e [TechSpot](https://www.techspot.com/): testes de FPS jogo a jogo.

Hoje a base tem **79 placas de desktop**, **22 placas de notebook**, **76 processadores** e **48 jogos**, de CS2 e Valorant a Cyberpunk 2077 e Forza Horizon 6. Veja a [lista de jogos](https://danielmelloo.github.io/SpecMatch/jogos/).

## Achou um erro ou quer um jogo novo?

[Abra uma issue](https://github.com/DanielMelloo/SpecMatch/issues) dizendo o jogo ou o número que está errado e, se puder, mande o link de um teste de desempenho. Quem quiser contribuir com código ou com dados encontra tudo no [guia de contribuição](CONTRIBUTING.md).

## Autor

**Daniel Mello** — [danielmello.tech](https://danielmello.tech) · [@DanielMelloo](https://github.com/DanielMelloo) · danielmello.dev@gmail.com

Licença GNU GPL v2 ([LICENSE](LICENSE)). A fonte Lato é distribuída sob a SIL Open Font License.
