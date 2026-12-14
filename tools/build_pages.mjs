// Gera páginas estáticas por jogo (jogos/<id>/index.html), a lista de jogos e o sitemap.
// Servem para o Google encontrar o SpecMatch em pesquisas como "placa de vídeo para rodar Cyberpunk".
// Rode: node tools/build_pages.mjs   (o GitHub Actions confere se está atualizado)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { createEngine, RESOLUTIONS, QUALITIES } from "../assets/js/engine.js";

const ROOT = new URL("../", import.meta.url);
const SITE = "https://danielmelloo.github.io/SpecMatch/";
const load = (f) => JSON.parse(readFileSync(new URL(`data/${f}`, ROOT)));
const data = { gpus: load("gpus.json").gpus, cpus: load("cpus.json").cpus, games: load("games.json").games };
const E = createEngine(data);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Math.round(n).toLocaleString("pt-BR");
// Placas populares no Brasil, das mais simples às mais fortes
const SHOW = ["gtx-1650", "gtx-1660-super", "rx-6600", "rtx-3060-12gb", "rtx-4060", "rx-7600", "arc-b580", "rtx-5060",
  "rx-9060-xt-16gb", "rtx-4070-super", "rtx-5070", "rx-9070-xt", "rtx-5070-ti", "rtx-5080", "rtx-5090"]
  .map((id) => E.gpuById.get(id)).filter(Boolean);
const CPU = E.cpuById.get("ryzen-5-7600");
const COLS = [["1080", "high"], ["1440", "high"], ["2160", "high"]];

function minFor(game, res, q, target) {
  const r = E.recommend({ game, res, q, target, gpuFilter: (g) => !g.laptop && g.year >= 2020, cpuFilter: (c) => c.year >= 2020 });
  return r.tiers[0]?.gpu ? r.tiers[0] : null;
}

function page({ title, description, path, body }) {
  const depth = path.split("/").filter(Boolean).length;
  const up = "../".repeat(depth);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${SITE}${path}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta name="theme-color" content="#0d1117">
  <link rel="icon" href="${up}assets/img/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${up}assets/css/style.css">
</head>
<body>
  <header class="top"><div class="wrap top__row">
    <a class="brand" href="${up}" aria-label="SpecMatch, início"><img src="${up}assets/img/icon.svg" alt="" width="32" height="32"><span>Spec<b>Match</b></span></a>
    <nav class="tabs"><a class="tabs__link" href="${up}">Abrir o SpecMatch</a></nav>
  </div></header>
  <main class="wrap static">
${body}
  </main>
  <footer class="foot wrap">
    <p>SpecMatch · <a href="${up}jogos/">Todos os jogos</a> · <a href="https://github.com/DanielMelloo/SpecMatch">código no GitHub</a></p>
    <p class="muted">Estimativas com base em benchmarks do Tom's Hardware, Notebookcheck, Adrenaline e TechSpot. Sem ray tracing, upscaling ou geração de quadros.</p>
  </footer>
</body>
</html>
`;
}

const gamesSorted = [...data.games].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
const out = [];

for (const game of gamesSorted) {
  const m60 = minFor(game, "1080", "high", 60);
  const m144 = minFor(game, "1080", "high", Math.min(144, game.fpsCap ?? 144));
  const m1440 = minFor(game, "1440", "high", 60);
  const rows = SHOW.filter((g) => !E.unsupported(g, game)).map((g) => {
    const cells = COLS.map(([res, q]) => E.estimate({ gpu: g, cpu: CPU, game, res, q }));
    return `<tr><th scope="row">${esc(g.name)}</th>${cells.map((e) => `<td>${fmt(e.fps)}${e.limiter === "cpu" ? "*" : e.limiter === "cap" ? "†" : ""}</td>`).join("")}</tr>`;
  }).join("\n");
  const link = (res, q, f) => `../../#play?g=${game.id}:${res}:${q}:${f}`;
  const tierLine = (t, label, res, f) => t
    ? `<li><b>${label}:</b> ${esc(t.gpu.name)} + ${esc(t.cpu.name)} <a href="${link(res, "high", f)}">ver todas as opções</a></li>`
    : `<li><b>${label}:</b> nenhuma combinação chega lá</li>`;
  const description = `Quantos fps ${game.name} roda em cada placa de vídeo, em 1080p, 1440p e 4K, e qual o hardware mínimo para 60 e 144 fps. Estimativas com base em benchmarks reais.`;
  const body = `
    <article class="card static__card">
      <h1>${esc(game.name)}: qual placa de vídeo e processador?</h1>
      <p class="muted">${esc(game.genre)} · ${game.year} · precisão ${esc(game.confidence)}</p>
      ${game.note ? `<p>${esc(game.note)}</p>` : ""}
      <h2>O mínimo para jogar</h2>
      <ul>
        ${tierLine(m60, "60 fps em 1080p (qualidade Alta)", "1080", 60)}
        ${tierLine(m144, `${Math.min(144, game.fpsCap ?? 144)} fps em 1080p (qualidade Alta)`, "1080", Math.min(144, game.fpsCap ?? 144))}
        ${tierLine(m1440, "60 fps em 1440p (qualidade Alta)", "1440", 60)}
      </ul>
      <p><a class="cta" href="${link("1080", "high", 60)}">Escolher resolução, qualidade e fps no SpecMatch →</a></p>
      <h2>FPS estimado por placa de vídeo</h2>
      <p class="muted">Qualidade Alta, nativo, com um Ryzen 5 7600. A margem de erro típica é de ±15%.</p>
      <div class="static__table"><table>
        <thead><tr><th scope="col">Placa de vídeo</th>${COLS.map(([r]) => `<th scope="col">${RESOLUTIONS.find((x) => x.id === r).label}</th>`).join("")}</tr></thead>
        <tbody>
${rows}
        </tbody>
      </table></div>
      <p class="muted">* limitado pelo processador (Ryzen 5 7600): com um processador mais rápido, a placa entrega mais.${game.fpsCap ? ` † o jogo trava em ${fmt(game.fpsCap)} fps.` : ""}</p>
    </article>`;
  const path = `jogos/${game.id}/`;
  out.push({ path, html: page({ title: `${game.name}: placa de vídeo e processador para rodar | SpecMatch`, description, path, body }) });
}

// lista de jogos
const listBody = `
    <article class="card static__card">
      <h1>Jogos no SpecMatch</h1>
      <p>Veja quantos fps cada jogo roda em cada placa de vídeo e qual o hardware mínimo. Para combinar resolução, qualidade e fps do seu jeito, <a href="../">abra o SpecMatch</a>.</p>
      <ul class="static__games">
        ${gamesSorted.map((g) => `<li><a href="${g.id}/">${esc(g.name)}</a> <span class="muted">${esc(g.genre)} · ${g.year}</span></li>`).join("\n        ")}
      </ul>
    </article>`;
out.push({ path: "jogos/", html: page({ title: "Jogos: placa de vídeo e processador para cada um | SpecMatch", description: `FPS estimado e hardware mínimo para ${gamesSorted.length} jogos, de CS2 e Valorant a Cyberpunk 2077.`, path: "jogos/", body: listBody }) });

// escreve (recria a pasta para não deixar páginas de jogos removidos)
const dir = new URL("jogos/", ROOT);
if (existsSync(dir)) rmSync(dir, { recursive: true });
for (const { path, html } of out) {
  const d = new URL(path, ROOT);
  mkdirSync(d, { recursive: true });
  writeFileSync(new URL("index.html", d), html);
}
const urls = ["", ...out.map((o) => o.path)];
writeFileSync(new URL("sitemap.xml", ROOT), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(new URL("robots.txt", ROOT), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`${out.length} páginas geradas`);
