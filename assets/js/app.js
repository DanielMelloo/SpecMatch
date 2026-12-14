// SpecMatch — interface
import { createEngine, RESOLUTIONS, QUALITIES, UPSCALING, FRAMEGEN } from "./engine.js";

const FPS_TARGETS = [30, 60, 90, 120, 144, 165, 240];
const QUICK_GAMES = ["counter-strike-2", "valorant", "fortnite", "gta-v", "marvel-rivals", "cyberpunk-2077", "battlefield-6", "forza-horizon-6"];
const OLD_YEAR = 2020;

const $ = (sel, el = document) => el.querySelector(sel);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString("pt-BR");
const resLabel = (id) => RESOLUTIONS.find((r) => r.id === id).label;
const qLabel = (id) => QUALITIES.find((q) => q.id === id).label;
const short = (name) => name.replace(/^(GeForce|Radeon|Intel) /, "");
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const ICON_GPU = `<svg class="part__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="2"/><path d="M5 18v2M9 18v2M13 18v2"/></svg>`;
const ICON_CPU = `<svg class="part__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></svg>`;

// ------------------------------------------------------------------ estado
const state = {
  tab: "play",
  play: { game: "counter-strike-2", res: "1080", q: "high", fps: 144, up: "off", rt: false, fg: 0, brands: new Set(["NVIDIA", "AMD", "Intel"]), old: false, expand: {} },
  pc: { gpu: "rtx-4060", cpu: "ryzen-5-5600", res: "1080", q: "high", fps: 60, up: "off", rt: false, fg: 0 },
};
let E; // motor

function readHash() {
  const [tab, qs] = location.hash.replace(/^#/, "").split("?");
  if (tab !== "play" && tab !== "pc") return;
  state.tab = tab;
  const p = new URLSearchParams(qs || "");
  const s = state[tab];
  if (p.get("r") && RESOLUTIONS.some((r) => r.id === p.get("r"))) s.res = p.get("r");
  if (p.get("q") && QUALITIES.some((q) => q.id === p.get("q"))) s.q = p.get("q");
  if (+p.get("f") > 0) s.fps = Math.min(600, Math.max(20, +p.get("f")));
  if (UPSCALING.some((u) => u.id === p.get("u"))) s.up = p.get("u");
  s.rt = p.get("rt") === "1";
  if (FRAMEGEN.some((f) => String(f.id) === p.get("fg"))) s.fg = +p.get("fg");
  if (tab === "play" && p.get("g") && E.games.some((g) => g.id === p.get("g"))) s.game = p.get("g");
  if (tab === "pc") {
    if (E.gpuById.has(p.get("gpu"))) s.gpu = p.get("gpu");
    if (E.cpuById.has(p.get("cpu"))) s.cpu = p.get("cpu");
  }
}
function writeHash() {
  const s = state[state.tab];
  const p = state.tab === "play"
    ? new URLSearchParams({ g: s.game, r: s.res, q: s.q, f: s.fps })
    : new URLSearchParams({ gpu: s.gpu, cpu: s.cpu, r: s.res, q: s.q, f: s.fps });
  if (s.up !== "off") p.set("u", s.up);
  if (s.rt) p.set("rt", "1");
  if (s.fg) p.set("fg", s.fg);
  history.replaceState(null, "", `#${state.tab}?${p}`);
}

// ------------------------------------------------------------------ componentes
function segmented(container, options, get, set) {
  container.innerHTML = "";
  for (const o of options) {
    const b = h(`<button type="button" aria-pressed="false">${esc(o.label)}</button>`);
    b.addEventListener("click", () => { set(o.id); sync(); });
    container.append(b);
    b._id = o.id;
  }
  const sync = (disabled = () => false) => { for (const b of container.children) { b.setAttribute("aria-pressed", String(b._id === get())); b.disabled = disabled(b._id); } };
  sync();
  return sync;
}

/** Campo de busca com lista de sugestões, navegável por teclado. */
function combobox(input, list, { items, label, sub, onPick, getValue }) {
  let active = -1, shown = [];
  const keyOf = (it) => norm([label(it), ...(it.aliases || [])].join(" "));
  const index = items.map((it) => ({ it, key: keyOf(it) }));

  function filter(text) {
    const q = norm(text);
    if (!q) return items.slice(0, 60);
    const words = q.split(" ");
    return index.filter(({ key }) => words.every((w) => key.includes(w))).map((x) => x.it).slice(0, 60);
  }
  function render() {
    list.innerHTML = "";
    if (!shown.length) { list.append(h(`<li class="empty">Nada encontrado</li>`)); return; }
    shown.forEach((it, i) => {
      const li = h(`<li role="option" id="${list.id}-${i}" aria-selected="${i === active}"><span>${esc(label(it))}</span><small>${esc(sub(it))}</small></li>`);
      li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(it); });
      list.append(li);
    });
    if (active >= 0) list.children[active]?.scrollIntoView({ block: "nearest" });
  }
  function open() { shown = filter(input.value === label(getValue()) ? "" : input.value); active = -1; render(); list.hidden = false; input.setAttribute("aria-expanded", "true"); }
  function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
  function pick(it) { onPick(it); input.value = label(it); close(); input.blur(); }
  function reset() { input.value = label(getValue()); }

  input.addEventListener("focus", () => { input.select(); open(); });
  input.addEventListener("input", () => { shown = filter(input.value); active = shown.length ? 0 : -1; render(); list.hidden = false; input.setAttribute("aria-expanded", "true"); });
  input.addEventListener("blur", () => { close(); reset(); });
  input.addEventListener("keydown", (e) => {
    if (list.hidden && (e.key === "ArrowDown" || e.key === "Enter")) { open(); return; }
    if (e.key === "ArrowDown") { active = Math.min(shown.length - 1, active + 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = Math.max(0, active - 1); render(); e.preventDefault(); }
    else if (e.key === "Enter") { if (shown[active]) pick(shown[active]); e.preventDefault(); }
    else if (e.key === "Escape") { close(); reset(); input.blur(); }
    if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
  });
  reset();
  return { reset };
}

function bar(value, target, max) {
  const w = Math.min(100, (value / max) * 100);
  const t = Math.min(100, (target / max) * 100);
  return `<div class="bar" aria-hidden="true"><div class="bar__fill ${value >= target ? "ok" : ""}" style="width:${w.toFixed(1)}%"></div><div class="bar__target" style="left:${t.toFixed(1)}%"></div></div>`;
}

const optsOf = (s, game) => (game ? E.effectiveOpts(game, s) : { up: s.up, rt: s.rt, fg: s.fg });
const upBadge = (gpu) => gpu.features ? `<span class="up ${gpu.features.upscalerGood ? "up--good" : "up--meh"}" title="${gpu.features.upscalerGood ? "Upscaling com IA: boa qualidade de imagem" : "FSR 3: funciona, mas a imagem fica pior que DLSS/FSR 4/XeSS"}">${esc(gpu.features.upscaler)}</span>` : "";
function techSummary(s) {
  const parts = [];
  if (s.rt) parts.push("ray tracing");
  if (s.up !== "off") parts.push(`upscaling ${UPSCALING.find((u) => u.id === s.up).label}`);
  if (s.fg) parts.push(`geração de quadros ${s.fg}×`);
  return parts;
}
function techInfo(s, game) {
  const notes = [];
  if (game && E.rtMode(game) === "none" && s.rt) notes.push(`<b>${esc(game.name)}</b> não tem ray tracing; a opção foi ignorada.`);
  if (game && game.tech?.up === false && s.up !== "off") notes.push(`<b>${esc(game.name)}</b> não tem DLSS/FSR/XeSS; o upscaling foi ignorado.`);
  if (game && game.tech?.fg === false && s.fg) notes.push(`<b>${esc(game.name)}</b> não tem geração de quadros; a opção foi ignorada.`);
  if (!game && (s.fg || s.up !== "off")) notes.push("Em jogos que não oferecem upscaling ou geração de quadros (como Valorant e CS2), essas opções são ignoradas.");
  if (game && E.rtMode(game) === "always") notes.push(`Em <b>${esc(game.name)}</b> o ray tracing é obrigatório e já entra no cálculo.`);
  if (s.rt) notes.push("Ray tracing usa a perda média de cada placa na suíte de RT do Tom's Hardware. O custo real varia muito de jogo para jogo.");
  if (s.up !== "off") notes.push("Upscaling renderiza numa resolução menor e reconstrói a imagem. DLSS 4, FSR 4 e XeSS usam IA e ficam bem próximos do nativo; FSR 3 (placas mais antigas e Radeon até a série 7000) perde mais nitidez. Por isso, com upscaling ligado, as recomendações preferem placas com upscaling de IA.");
  if (s.fg) notes.push(`Geração de quadros cria quadros intermediários: o número sobe, mas a resposta aos comandos continua a do fps base. Use com base acima de 50–60 fps e evite em jogos competitivos.${s.fg === 4 ? " O modo 4× existe só na GeForce RTX série 50." : ""}`);
  return notes.length ? `<div class="info"><strong>Sobre as tecnologias ligadas</strong><ul>${notes.map((n) => `<li>${n}</li>`).join("")}</ul></div>` : "";
}

const rec_opts = (rec) => rec.opts;
const confidenceText = { alta: "Precisão alta", "média": "Precisão média", baixa: "Precisão baixa" };
const confidenceHelp = {
  alta: "Várias placas medidas neste jogo.",
  "média": "Medido em uma ou duas placas; o resto é proporcional.",
  baixa: "Poucas medições; trate como uma ideia geral.",
};

// ------------------------------------------------------------------ Quero jogar
function playFilters() {
  const s = state.play;
  return {
    gpuFilter: (g) => s.brands.has(g.brand) && (s.old || g.year >= OLD_YEAR),
    cpuFilter: (c) => (s.old || c.year >= OLD_YEAR),
  };
}

function renderPlay() {
  const s = state.play;
  const out = $("#play-results");
  const game = E.games.find((g) => g.id === s.game);
  const opts = optsOf(s, game);
  const rec = E.recommend({ game, res: s.res, q: s.q, target: s.fps, opts, ...playFilters() });
  const tech = techSummary({ ...s, ...rec_opts(rec) });
  s._effUp = rec.opts.up;
  const blocks = [];

  blocks.push(`
    <div class="card headline">
      <h2>${esc(game.name)} em <em>${resLabel(s.res)}</em>, qualidade <em>${qLabel(s.q)}</em>, a <em>${s.fps} fps</em></h2>
      <div class="badges">
        <span class="badge badge--${esc(game.confidence)}" title="${esc(confidenceHelp[game.confidence])}">${confidenceText[game.confidence]}</span>
        <span class="badge">${esc(game.genre)} · ${game.year}</span>
        <span class="badge">${tech.length ? esc(tech.join(" · ")) : "Nativo, sem RT, sem DLSS/FSR"}</span>
      </div>
      ${game.note ? `<p>${esc(game.note)}</p>` : ""}
    </div>`);
  blocks.push(techInfo(s, game));

  if (rec.capped) {
    blocks.push(`<div class="alert"><strong>Este jogo trava em ${fmt(game.fpsCap)} fps.</strong> Não dá para passar disso com nenhum hardware.</div>`);
  } else if (!rec.tiers[0]?.gpu) {
    // Meta inalcançável: sugere o que dá
    const bestG = rec.gpus.at(-1), bestC = rec.cpus.at(-1);
    const limitByCpu = bestC && bestG && bestC.fps < bestG.fps;
    let tip = "";
    for (const q of ["high", "medium", "low"]) {
      if (QUALITIES.findIndex((x) => x.id === q) >= QUALITIES.findIndex((x) => x.id === s.q)) continue;
      const e = E.estimate({ gpu: bestG?.gpu, cpu: bestC?.cpu, game, res: s.res, q, opts });
      if (e.fps >= s.fps) { tip = ` Baixando a qualidade para <b>${qLabel(q)}</b> já dá.`; break; }
    }
    blocks.push(`<div class="alert"><strong>Nenhuma combinação chega a ${s.fps} fps aqui.</strong>
      O máximo estimado é <b class="num">${fmt(rec.reachable)} fps</b>${limitByCpu ? ", e quem segura é o processador: nem o mais rápido passa disso neste jogo" : ""}.${tip}${s.up === "off" && !s.fg ? " Ligar upscaling ou geração de quadros também pode ajudar." : ""}</div>`);
  }

  if (rec.tiers[0]?.gpu) {
    blocks.push(`<div class="tiers">${rec.tiers.map((t) => `
      <article class="card tier tier--${t.id}">
        <span class="tier__label">${t.label}</span>
        <div class="tier__fps num">${fmt(t.est.fps)}<small>fps${t.est.fg ? ` · base ${fmt(t.est.base)}` : ""}</small></div>
        <div class="part">${ICON_GPU}<span class="part__name">${esc(t.gpu.name)}${s._effUp !== "off" ? upBadge(t.gpu) : ""}</span><span class="part__meta">${t.gpu.vram} GB · até ${fmt(t.est.gpuFps * (t.est.fg ? FRAMEGEN.find((f) => f.id === t.est.fg).mult : 1))} fps</span></div>
        <div class="part">${ICON_CPU}<span class="part__name">${esc(t.cpu.name)}</span><span class="part__meta">${esc(t.cpu.cores)} núcleos/threads · até ${fmt(t.est.cpuFps * (t.est.fg ? FRAMEGEN.find((f) => f.id === t.est.fg).mult : 1))} fps</span></div>
      </article>`).join("")}</div>`);
  }

  if (rec.excluded.length) {
    const why = [...new Set(rec.excluded.map((g) => E.unsupported(g, game, opts)))].join(" / ");
    blocks.push(`<p class="muted" style="margin:0">${rec.excluded.length} placa(s) ficaram de fora (${esc(why)}).</p>`);
  }
  blocks.push(`<div class="lists">${listBlock("gpu", rec.gpus, s.fps, (x) => x.gpu)}${listBlock("cpu", rec.cpus, s.fps, (x) => x.cpu)}</div>`);
  out.innerHTML = blocks.join("");

  out.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => {
    s.expand[b.dataset.more] = !s.expand[b.dataset.more];
    renderPlay();
  }));
}

function listBlock(kind, list, target, getItem) {
  const s = state.play;
  const ok = list.filter((x) => x.fps >= target);
  const below = list.filter((x) => x.fps < target).reverse();
  const expanded = !!s.expand[kind];
  const okShown = expanded ? ok : ok.slice(0, 8);
  const belowShown = expanded ? below : below.slice(0, ok.length ? 3 : 8);
  const max = Math.max(target * 1.6, ...[...okShown, ...belowShown].map((x) => x.fps)) * 1.02;
  const title = kind === "gpu" ? "Placas de vídeo" : "Processadores";
  const row = (x, isBelow) => {
    const it = getItem(x);
    const meta = kind === "gpu" ? (/\dGB$/.test(it.name) ? "" : `${it.vram} GB`) : it.year;
    const warn = x.vramWarning ? `<span class="warn-ico" title="Pouca memória de vídeo para esta resolução/qualidade: pode travar ou ter texturas ruins em jogos pesados.">⚠</span>` : "";
    return `<li class="row ${isBelow ? "row--below" : ""}"><span class="row__name"><i class="dot dot--${it.brand}" title="${it.brand}"></i><span title="${esc(it.name)}">${esc(kind === "gpu" ? short(it.name) : it.name)}</span>${kind === "gpu" && s._effUp !== "off" ? upBadge(it) : meta ? `<small>${meta}</small>` : ""}${warn}</span>${bar(x.fps, target, max)}<span class="row__fps" ${x.base && x.base !== x.fps ? `title="base ${fmt(x.base)} fps"` : ""}>${fmt(x.fps)}</span></li>`;
  };
  const hidden = ok.length - okShown.length + below.length - belowShown.length;
  return `
    <section class="card list">
      <div class="list__head"><h3>${title}</h3><span>${ok.length} de ${list.length} chegam lá</span></div>
      <ul class="rows">
        ${ok.length ? `<li class="divider">A partir de</li>` : ""}
        ${okShown.map((x) => row(x, false)).join("")}
        ${belowShown.length ? `<li class="divider">Não chegam a ${target} fps</li>` : ""}
        ${belowShown.map((x) => row(x, true)).join("")}
      </ul>
      ${hidden > 0 || expanded ? `<button class="more" type="button" data-more="${kind}">${expanded ? "Mostrar menos" : `Ver todos (${list.length})`}</button>` : ""}
    </section>`;
}

// ------------------------------------------------------------------ Meu PC
function renderPc() {
  const s = state.pc;
  const out = $("#pc-results");
  const gpu = E.gpuById.get(s.gpu), cpu = E.cpuById.get(s.cpu);
  const all = E.games.map((game) => ({ game, ...E.estimate({ gpu, cpu, game, res: s.res, q: s.q, opts: optsOf(s, game) }) }))
    .sort((a, b) => b.fps - a.fps);
  const rows = all.filter((r) => !r.unsupported);
  const off = all.filter((r) => r.unsupported);
  const good = rows.filter((r) => r.fps >= s.fps).length;
  const byCpu = rows.filter((r) => r.limiter === "cpu");
  const byGpu = rows.filter((r) => r.limiter === "gpu");
  const median = rows.map((r) => r.fps).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
  const max = Math.max(...rows.map((r) => r.fps), s.fps * 1.5) * 1.02;

  let verdict;
  if (byCpu.length > byGpu.length) verdict = `O <b>processador</b> segura o desempenho em ${byCpu.length} de ${rows.length} jogos. Uma placa melhor quase não ajudaria aqui.`;
  else if (byCpu.length === 0) verdict = `A <b>placa de vídeo</b> é quem define o fps em todos os jogos. Upgrade de processador não mudaria nada nesta configuração.`;
  else verdict = `Na maioria dos jogos quem limita é a <b>placa de vídeo</b>; o processador segura em ${byCpu.length} (${byCpu.slice(0, 3).map((r) => esc(r.game.name)).join(", ")}${byCpu.length > 3 ? "…" : ""}).`;
  const vram = gpu && E.vramWarning(gpu, s.res, s.q, { rt: s.rt });
  const tech = techSummary(s);

  out.innerHTML = `
    <div class="card headline">
      <h2>${esc(gpu.name)} + ${esc(cpu.name)} em <em>${resLabel(s.res)}</em>, qualidade <em>${qLabel(s.q)}</em></h2>
      <div class="badges">${tech.length ? `<span class="badge">${esc(tech.join(" · "))}</span>` : `<span class="badge">Nativo, sem RT, sem DLSS/FSR</span>`}${s.up !== "off" ? upBadge(gpu) : ""}</div>
      <p>${verdict}</p>
    </div>
    ${techInfo(s, null)}
    ${vram ? `<div class="alert"><strong>Atenção à memória de vídeo:</strong> ${gpu.vram} GB é pouco para ${resLabel(s.res)} em qualidade ${qLabel(s.q)}. Jogos mais novos podem travar ou exigir texturas menores.</div>` : ""}
    <div class="card summary">
      <div><div class="stat__v num">${good}/${rows.length}</div><div class="stat__l">jogos a ${s.fps}+ fps</div></div>
      <div><div class="stat__v num">${fmt(median)}</div><div class="stat__l">fps típico (mediana)</div></div>
      <div><div class="stat__v num">${byGpu.length} · ${byCpu.length}</div><div class="stat__l">limitados pela placa · pelo processador</div></div>
    </div>
    <div class="card gametable">
      <div class="tablehead" aria-hidden="true"><span>Jogo</span><span>FPS vs. sua meta</span><span>FPS</span><span>Quem limita</span></div>
      <ul class="rows">
        ${rows.map((r) => `
          <li class="row ${r.fps < s.fps ? "row--below" : ""}">
            <span class="row__name">${esc(r.game.name)}</span>
            ${bar(r.fps, s.fps, max)}
            <span class="row__fps" ${r.fg ? `title="base ${fmt(r.base)} fps"` : ""}>${fmt(r.fps)}</span>
            <span class="tag tag--${r.limiter}" title="${r.limiter === "cap" ? "O próprio jogo trava o fps" : `Limitado pela ${r.limiter === "gpu" ? "placa de vídeo" : "CPU"} (placa: ${fmt(r.gpuFps)} fps · CPU: ${fmt(r.cpuFps)} fps)`}">${r.limiter === "gpu" ? "placa" : r.limiter === "cpu" ? "processador" : "trava"}</span>
          </li>`).join("")}
        ${off.map((r) => `
          <li class="row row--below">
            <span class="row__name">${esc(r.game.name)}</span>
            <span></span><span class="row__fps">—</span>
            <span class="tag tag--off">${esc(r.unsupported)}</span>
          </li>`).join("")}
      </ul>
    </div>`;
}

// ------------------------------------------------------------------ metodologia
function renderMethod(srcs) {
  const g = E.gpus.length, c = E.cpus.length, j = E.games.length;
  $("#method-body").innerHTML = `
    <p>O fps de um jogo depende de quem chega primeiro no limite: a placa de vídeo ou o processador. O SpecMatch calcula os dois e usa o menor:</p>
    <p><code>fps = mínimo(limite da placa, limite do processador, trava do jogo)</code></p>
    <h3>Limite da placa de vídeo</h3>
    <p>Cada uma das ${g} placas tem a média de fps medida pelo Tom's Hardware numa suíte de jogos atuais em 1080p, 1440p e 4K. Para cada jogo, guardamos medições reais de uma ou mais placas (Notebookcheck, Adrenaline e TechSpot). Comparar a medição com a média da suíte diz o quanto o jogo é mais leve ou mais pesado. Esse peso é aplicado a todas as outras placas. As mesmas medições dizem quanto o jogo ganha ao baixar a qualidade.</p>
    <h3>Limite do processador</h3>
    <p>Os ${c} processadores usam o índice de jogos do Tom's Hardware (Ryzen 7 9850X3D = 100). Cada jogo tem um teto de fps com o processador mais rápido; um processador com índice 60 chega a 60% desse teto.</p>
    <h3>Quão certo é?</h3>
    <p>Nos testes automáticos do projeto, o modelo reproduz as medições dos ${j} jogos com erro médio de cerca de 8%. Quando escondemos a medição de uma placa e pedimos para o modelo adivinhá-la, o erro médio fica perto de 11%. Conte com uma margem de ±15% e use o selo de precisão de cada jogo como guia.</p>
    <h3>Ray tracing, upscaling e geração de quadros</h3>
    <p><b>Upscaling</b> (DLSS, FSR, XeSS): o jogo roda numa resolução interna menor (Qualidade = 67% da largura e da altura, Equilibrado = 58%, Desempenho = 50%), com um custo de ~10% para reconstruir a imagem. Medições feitas com upscaling, como as do Adrenaline, entram no cálculo pela resolução interna.</p>
    <p><b>Ray tracing</b>: aplica a perda média de cada placa na suíte de ray tracing do Tom's Hardware. É a parte menos precisa, porque o custo do RT muda muito de um jogo para outro.</p>
    <p><b>Geração de quadros</b>: 2× multiplica os quadros exibidos por ~1,75 e 4× (só RTX 50) por ~3,1, sobre um fps base ~10% menor. A latência continua a do fps base.</p>
    <h3>Fontes</h3>
    <ul>
      <li><a href="https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html">Tom's Hardware — GPU Benchmarks Hierarchy 2026</a> (e a tabela de 2022–2024 para placas mais antigas)</li>
      <li><a href="https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html">Tom's Hardware — CPU Benchmarks Hierarchy 2026</a> (e as tabelas antigas para processadores mais velhos)</li>
      ${Object.values(srcs).map((s) => `<li><a href="${esc(s.url)}">${esc(s.nome)}</a></li>`).join("")}
    </ul>
    <p>Quer corrigir um número ou incluir um jogo? Os dados ficam em <code>data/*.json</code> no <a href="https://github.com/DanielMelloo/SpecMatch">repositório</a>.</p>`;
}

// ------------------------------------------------------------------ tecnologias
const techSyncers = [];
function setupTech(prefix, st, getGame, getGpu) {
  const syncRt = segmented($(`#${prefix}-rt`), [{ id: false, label: "Desligado" }, { id: true, label: "Ligado" }], () => st.rt, (v) => { st.rt = v; render(); });
  const syncUp = segmented($(`#${prefix}-up`), UPSCALING, () => st.up, (v) => { st.up = v; render(); });
  const syncFg = segmented($(`#${prefix}-fg`), FRAMEGEN, () => st.fg, (v) => { st.fg = v; render(); });
  const hint = $(`#${prefix}-tech-hint`);
  techSyncers.push(() => {
    const game = getGame?.();
    const gpu = getGpu?.();
    syncRt((v) => v === true && ((game && E.rtMode(game) !== "optional") || (gpu && !gpu.features?.rt)));
    syncUp();
    syncFg((v) => gpu ? (gpu.features?.fg ?? 0) < v : false);
    const msgs = [];
    if (game && E.rtMode(game) === "none") msgs.push("Este jogo não tem ray tracing.");
    if (game && E.rtMode(game) === "always") msgs.push("Neste jogo o ray tracing é obrigatório e já está no cálculo.");
    if (gpu && !gpu.features?.rt) msgs.push("Esta placa não tem ray tracing em hardware.");
    if (gpu && (gpu.features?.fg ?? 0) < 4) msgs.push("Geração 4× só existe na RTX série 50.");
    if (gpu && st.up !== "off") msgs.push(`Sua placa usa ${gpu.features.upscaler}${gpu.features.upscalerGood ? " (com IA)" : " (sem IA, imagem mais suave)"}.`);
    hint.textContent = msgs.join(" ");
    hint.hidden = !msgs.length;
  });
}

// ------------------------------------------------------------------ detecção da placa
/** Lê o nome da placa pelo WebGL (Chrome/Edge informam; Firefox/Safari costumam esconder). */
function readRenderer() {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch { return null; }
}
function matchGpu(renderer) {
  if (!renderer) return null;
  const r = renderer.replace(/\(0x[0-9a-f]+\)/gi, " ").replace(/_/g, " ");
  const m = r.match(/\b(RTX|GTX)\s*(\d{3,4})\s*(Ti)?\s*(SUPER)?/i)
    || r.match(/\bRX\s*(\d{3,4})\s*(XTX|XT|GRE)?/i)
    || r.match(/\bArc\s*\(?TM\)?\s*([AB]\d{3})/i)
    || r.match(/\bVega\s*(56|64)\b/i);
  if (!m) return null;
  const want = norm(m[0].replace(/\(TM\)/i, ""));
  const laptop = /laptop|mobile|max-q/i.test(r);
  // escolhe a placa cujo nome contém exatamente os termos detectados (sem "Ti"/"Super"/"XT" sobrando)
  const cands = E.gpus.filter((g) => {
    const n = norm(g.name).replace(/\b\d+gb\b/g, "").trim();
    return n.endsWith(want) || n.includes(want + " ") && !/ ti | super | xt | xtx | gre /.test(" " + n.slice(n.indexOf(want) + want.length) + " ");
  });
  const exact = cands.filter((g) => norm(g.name).replace(/\b\d+gb\b/g, "").trim().endsWith(want));
  // Mesmo chip com memórias diferentes (ex.: 4060 Ti 8/16 GB): o navegador não diz; usa a mais comum (menor)
  const list = (exact.length ? exact : cands).sort((a, b) => a.vram - b.vram);
  return { gpu: list[0] || null, alternatives: list.slice(1), laptop, renderer };
}

// ------------------------------------------------------------------ inicialização
function setTab(tab) {
  state.tab = tab;
  for (const t of ["play", "pc"]) {
    $(`#tab-${t}`).setAttribute("aria-selected", String(t === tab));
    $(`#panel-${t}`).hidden = t !== tab;
  }
  render();
}

function render() {
  techSyncers.forEach((f) => f());
  if (state.tab === "play") renderPlay(); else renderPc();
  writeHash();
}

async function main() {
  const load = (f) => fetch(`data/${f}`).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  let gpus, cpus, games;
  try {
    [gpus, cpus, games] = await Promise.all([load("gpus.json"), load("cpus.json"), load("games.json")]);
  } catch (e) {
    $("#play-results").innerHTML = `<div class="card empty-state"><strong>Não consegui carregar os dados.</strong>Recarregue a página. Se abriu o arquivo direto do computador, use um servidor local (veja o README).</div>`;
    throw e;
  }
  E = createEngine({ gpus: gpus.gpus, cpus: cpus.cpus, games: [...games.games].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) });
  readHash();

  // ---- Quero jogar
  const sp = state.play;
  const gameCombo = combobox($("#game-input"), $("#game-list"), {
    items: E.games, label: (g) => g.name, sub: (g) => `${g.genre} · ${g.year}`,
    getValue: () => E.games.find((g) => g.id === sp.game),
    onPick: (g) => { sp.game = g.id; syncQuick(); render(); },
  });
  const quick = $("#quick-games");
  for (const id of QUICK_GAMES) {
    const g = E.games.find((x) => x.id === id);
    if (!g) continue;
    const b = h(`<button type="button" class="chip" aria-pressed="false">${esc(g.name.replace(/ \(.*\)$/, "").replace("Counter-Strike 2", "CS2"))}</button>`);
    b.addEventListener("click", () => { sp.game = id; gameCombo.reset(); syncQuick(); render(); });
    b._id = id;
    quick.append(b);
  }
  const syncQuick = () => { for (const b of quick.children) b.setAttribute("aria-pressed", String(b._id === sp.game)); };
  syncQuick();

  segmented($("#play-res"), RESOLUTIONS, () => sp.res, (v) => { sp.res = v; render(); });
  segmented($("#play-q"), QUALITIES, () => sp.q, (v) => { sp.q = v; render(); });
  const fpsCustom = $("#fps-custom");
  const syncFps = segmented($("#play-fps"), FPS_TARGETS.map((f) => ({ id: f, label: f })), () => sp.fps, (v) => { sp.fps = v; fpsCustom.value = ""; render(); });
  if (!FPS_TARGETS.includes(sp.fps)) fpsCustom.value = sp.fps;
  fpsCustom.addEventListener("input", () => {
    const v = Math.round(+fpsCustom.value);
    if (v >= 20 && v <= 600) { sp.fps = v; syncFps(); render(); }
  });
  $("#brand-filters").addEventListener("change", (e) => {
    const box = e.target;
    if (box.checked) sp.brands.add(box.value); else sp.brands.delete(box.value);
    if (!sp.brands.size) { box.checked = true; sp.brands.add(box.value); } // pelo menos uma marca
    render();
  });
  $("#include-old").addEventListener("change", (e) => { sp.old = e.target.checked; render(); });

  // ---- Meu PC
  const pc = state.pc;
  const gpusSorted = [...E.gpus].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  const cpusSorted = [...E.cpus].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  combobox($("#gpu-input"), $("#gpu-list"), {
    items: gpusSorted, label: (g) => g.name, sub: (g) => `${g.vram} GB · ${g.year}`,
    getValue: () => E.gpuById.get(pc.gpu), onPick: (g) => { pc.gpu = g.id; render(); },
  });
  combobox($("#cpu-input"), $("#cpu-list"), {
    items: cpusSorted, label: (c) => c.name, sub: (c) => `${c.cores} · ${c.year}`,
    getValue: () => E.cpuById.get(pc.cpu), onPick: (c) => { pc.cpu = c.id; render(); },
  });
  segmented($("#pc-res"), RESOLUTIONS, () => pc.res, (v) => { pc.res = v; render(); });
  segmented($("#pc-q"), QUALITIES, () => pc.q, (v) => { pc.q = v; render(); });
  segmented($("#pc-fps"), FPS_TARGETS.map((f) => ({ id: f, label: f })), () => pc.fps, (v) => { pc.fps = v; render(); });
  setupTech("play", sp, () => E.games.find((g) => g.id === sp.game), null);
  setupTech("pc", pc, null, () => E.gpuById.get(pc.gpu));

  // ---- detectar placa / dica de processador
  const gpuInput = $("#gpu-input");
  $("#detect-gpu").addEventListener("click", () => {
    const msg = $("#detect-gpu-msg");
    const r = readRenderer();
    const found = matchGpu(r);
    msg.hidden = false;
    if (found?.gpu) {
      pc.gpu = found.gpu.id;
      gpuInput.value = found.gpu.name;
      msg.textContent = `Encontrei: ${found.gpu.name}.` + (found.alternatives.length ? ` Se a sua for a ${found.alternatives.map((g) => g.name).join(" / ")}, troque na lista.` : "") + (found.laptop ? " Atenção: é a versão de notebook, que costuma render bem menos que a de desktop." : "");
      render();
    } else if (r) {
      msg.textContent = `O navegador informou "${r.slice(0, 80)}", mas não encontrei essa placa na base. Escolha na lista.`;
    } else {
      msg.textContent = "Seu navegador não informa a placa de vídeo (Firefox e Safari escondem). Escolha na lista.";
    }
  });
  const threads = navigator.hardwareConcurrency;
  if (threads) {
    const hint = $("#cpu-hint");
    hint.textContent = `Seu navegador vê ${threads} threads no processador. Ele não informa o modelo; confira em Configurações › Sistema › Sobre (Windows) ou no Gerenciador de Tarefas.`;
    hint.hidden = false;
  }

  // ---- abas
  $("#tab-play").addEventListener("click", () => setTab("play"));
  $("#tab-pc").addEventListener("click", () => setTab("pc"));

  renderMethod(games._fontes);
  setTab(state.tab);
}

main().then(() => { window.__specmatch = { matchGpu }; });
