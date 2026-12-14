// SpecMatch — interface
import { createEngine, RESOLUTIONS, QUALITIES, UPSCALING, FRAMEGEN } from "./engine.js";

const FPS_TARGETS = [30, 60, 90, 120, 144, 165, 240];
const QUICK_GAMES = ["counter-strike-2", "valorant", "fortnite", "gta-v", "marvel-rivals", "cyberpunk-2077", "battlefield-6", "forza-horizon-6"];
const OLD_YEAR = 2020;
const MAX_GAMES = 6;

const $ = (sel, el = document) => el.querySelector(sel);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString("pt-BR");
const fmtR = (n) => Math.round(n).toLocaleString("pt-BR");
const resLabel = (id) => RESOLUTIONS.find((r) => r.id === id).label;
const qLabel = (id) => QUALITIES.find((q) => q.id === id).label;
const short = (name) => name.replace(/^(GeForce|Radeon|Intel) /, "");
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const fgMult = (id) => FRAMEGEN.find((f) => f.id === id).mult;

const ICON_GPU = `<svg class="part__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="2"/><path d="M5 18v2M9 18v2M13 18v2"/></svg>`;
const ICON_CPU = `<svg class="part__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></svg>`;

// ------------------------------------------------------------------ estado
const newEntry = (game, from) => ({ game, res: from?.res ?? "1080", q: from?.q ?? "high", fps: from?.fps ?? 144 });
const state = {
  tab: "play",
  play: {
    list: [newEntry("counter-strike-2")], active: 0,
    up: "off", rt: false, fg: 0,
    brands: new Set(["NVIDIA", "AMD", "Intel"]), old: false, laptop: false, expand: {},
  },
  pc: { gpu: "rtx-4060", cpu: "ryzen-5-5600", res: "1080", q: "high", fps: 60, up: "off", rt: false, fg: 0, gpu2: null, cpu2: null },
};
let E; // motor
const cur = () => state.play.list[state.play.active];

function readHash() {
  const [tab, qs] = location.hash.replace(/^#/, "").split("?");
  if (tab !== "play" && tab !== "pc") return;
  state.tab = tab;
  const p = new URLSearchParams(qs || "");
  const s = state[tab];
  const okRes = (v) => RESOLUTIONS.some((r) => r.id === v);
  const okQ = (v) => QUALITIES.some((q) => q.id === v);
  const okFps = (v) => +v >= 20 && +v <= 600;
  if (UPSCALING.some((u) => u.id === p.get("u"))) s.up = p.get("u");
  s.rt = p.get("rt") === "1";
  if (FRAMEGEN.some((f) => String(f.id) === p.get("fg"))) s.fg = +p.get("fg");
  if (tab === "play") {
    const g = p.get("g") || "";
    const list = g.split(",").map((part) => {
      const [id, r, q, f] = part.split(":");
      if (!E.games.some((x) => x.id === id)) return null;
      // formato antigo: g=id&r=..&q=..&f=..
      return { game: id, res: okRes(r) ? r : okRes(p.get("r")) ? p.get("r") : "1080", q: okQ(q) ? q : okQ(p.get("q")) ? p.get("q") : "high", fps: okFps(f) ? +f : okFps(p.get("f")) ? +p.get("f") : 144 };
    }).filter(Boolean).slice(0, MAX_GAMES);
    if (list.length) { s.list = list; s.active = 0; }
    if (p.get("b")) s.brands = new Set(p.get("b").split(",").filter((b) => ["NVIDIA", "AMD", "Intel"].includes(b)));
    if (!s.brands.size) s.brands = new Set(["NVIDIA", "AMD", "Intel"]);
    s.old = p.get("old") === "1";
    s.laptop = p.get("nb") === "1";
  } else {
    if (okRes(p.get("r"))) s.res = p.get("r");
    if (okQ(p.get("q"))) s.q = p.get("q");
    if (okFps(p.get("f"))) s.fps = +p.get("f");
    for (const k of ["gpu", "gpu2"]) if (E.gpuById.has(p.get(k))) s[k] = p.get(k);
    for (const k of ["cpu", "cpu2"]) if (E.cpuById.has(p.get(k))) s[k] = p.get(k);
  }
}
function writeHash() {
  const s = state[state.tab];
  const p = new URLSearchParams();
  if (state.tab === "play") {
    p.set("g", s.list.map((e) => `${e.game}:${e.res}:${e.q}:${e.fps}`).join(","));
    if (s.brands.size < 3) p.set("b", [...s.brands].join(","));
    if (s.old) p.set("old", "1");
    if (s.laptop) p.set("nb", "1");
  } else {
    p.set("gpu", s.gpu); p.set("cpu", s.cpu); p.set("r", s.res); p.set("q", s.q); p.set("f", s.fps);
    if (s.gpu2 && s.gpu2 !== s.gpu) p.set("gpu2", s.gpu2);
    if (s.cpu2 && s.cpu2 !== s.cpu) p.set("cpu2", s.cpu2);
  }
  if (s.up !== "off") p.set("u", s.up);
  if (s.rt) p.set("rt", "1");
  if (s.fg) p.set("fg", s.fg);
  history.replaceState(null, "", `#${state.tab}?${p.toString().replace(/%2C/g, ",").replace(/%3A/g, ":")}`);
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
    if (!q) return items.slice(0, 80);
    const words = q.split(" ");
    return index.filter(({ key }) => words.every((w) => key.includes(w))).map((x) => x.it).slice(0, 80);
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
  const current = () => getValue();
  function open() { shown = filter(current() && input.value === label(current()) ? "" : input.value); active = -1; render(); list.hidden = false; input.setAttribute("aria-expanded", "true"); }
  function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
  function pick(it) { onPick(it); input.value = label(it); close(); input.blur(); }
  function reset() { input.value = current() ? label(current()) : ""; }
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
  return { reset, focus: () => input.focus() };
}

function bar(value, target, max) {
  const w = Math.min(100, (value / max) * 100);
  const t = Math.min(100, (target / max) * 100);
  return `<div class="bar" aria-hidden="true"><div class="bar__fill ${value >= target * 0.999 ? "ok" : ""}" style="width:${w.toFixed(1)}%"></div><div class="bar__target" style="left:${t.toFixed(1)}%"></div></div>`;
}

const confidenceText = { alta: "Precisão alta", "média": "Precisão média", baixa: "Precisão baixa" };
const confidenceHelp = {
  alta: "Várias placas medidas neste jogo.",
  "média": "Medido em poucas placas; o resto é proporcional.",
  baixa: "Poucas medições; trate como uma ideia geral.",
};
const gpuName = (g) => g.name + (g.laptop && !/Laptop/.test(g.name) ? " (notebook)" : "");
const lapTag = (g) => (g.laptop ? `<span class="lap" title="Estimativa: o desempenho de notebooks varia muito com o limite de energia (TGP) de cada modelo">notebook</span>` : "");
const upBadge = (gpu, game) => {
  const u = game ? E.upscalerFor(gpu, game) : gpu.features && { name: gpu.features.upscaler, good: gpu.features.upscalerGood };
  if (!u) return "";
  return `<span class="up ${u.good ? "up--good" : "up--meh"}" title="${u.good ? "Upscaling com IA: boa qualidade de imagem" : "Sem IA: funciona, mas a imagem fica pior que DLSS/FSR 4/XeSS"}">${esc(u.name)}</span>`;
};
/** Fonte sugerida (W) para o par: margem para picos e o resto do PC. */
function psuFor(gpu, cpu) {
  const cpuW = cpu.tdp >= 125 ? 180 : cpu.tdp * 1.2;
  return Math.max(450, Math.ceil(((gpu.power ?? 150) * 1.5 + cpuW + 150) / 50) * 50);
}
function techSummary(o) {
  const parts = [];
  if (o.rt) parts.push("ray tracing");
  if (o.up !== "off") parts.push(`upscaling ${UPSCALING.find((u) => u.id === o.up).label}`);
  if (o.fg) parts.push(`geração de quadros ${o.fg}×`);
  return parts;
}
function techInfo(s, games) {
  const notes = [];
  for (const game of games) {
    const t = E.gameTech(game);
    if (E.rtMode(game) === "none" && s.rt) notes.push(`<b>${esc(game.name)}</b> não tem ray tracing; a opção foi ignorada.`);
    if (E.rtMode(game) === "always") notes.push(`Em <b>${esc(game.name)}</b> o ray tracing é obrigatório e já entra no cálculo.`);
    if (!t.up.length && s.up !== "off") notes.push(`<b>${esc(game.name)}</b> não tem DLSS/FSR/XeSS; o upscaling foi ignorado.`);
    if (!t.fg.length && s.fg) notes.push(`<b>${esc(game.name)}</b> não tem geração de quadros; a opção foi ignorada.`);
    else if (s.fg && !t.fg.includes("fsr")) notes.push(`<b>${esc(game.name)}</b> só tem geração de quadros da NVIDIA (DLSS): placas AMD, Intel e GeForce até a série 30 ficam de fora.`);
  }
  if (s.rt) notes.push("Ray tracing usa a perda média de cada placa na suíte de RT do Tom's Hardware. O custo real varia muito de jogo para jogo.");
  if (s.up !== "off") notes.push("Upscaling só vale com uma tecnologia que o jogo e a placa tenham em comum. DLSS 4, FSR 4 (Radeon RX 9000) e XeSS em placas Intel usam IA e ficam perto do nativo; FSR 3 perde nitidez. Com upscaling ligado, as recomendações preferem placas com IA.");
  if (s.fg) notes.push(`Geração de quadros cria quadros intermediários: o número sobe, mas a resposta aos comandos continua a do fps base. Use com base acima de 50–60 fps e evite em jogos competitivos.${s.fg === 4 ? " O modo 4× existe só na GeForce RTX série 50, em jogos com DLSS Frame Generation." : ""}`);
  const uniq = [...new Set(notes)];
  return uniq.length ? `<div class="info"><strong>Sobre as tecnologias</strong><ul>${uniq.map((n) => `<li>${n}</li>`).join("")}</ul></div>` : "";
}

// ------------------------------------------------------------------ Quero jogar
function playFilters() {
  const s = state.play;
  return {
    gpuFilter: (g) => s.brands.has(g.brand) && (s.old || g.year >= OLD_YEAR) && (s.laptop || !g.laptop),
    cpuFilter: (c) => (s.old || c.year >= OLD_YEAR),
  };
}

function renderPlay() {
  const s = state.play;
  const out = $("#play-results");
  const entries = s.list.map((e) => ({ game: E.games.find((g) => g.id === e.game), res: e.res, q: e.q, target: e.fps }));
  const multi = entries.length > 1;
  const rec = E.recommendMulti({ entries, opts: { up: s.up, rt: s.rt, fg: s.fg }, ...playFilters() });
  const blocks = [];
  const anyTech = techSummary({ up: s.up, rt: s.rt, fg: s.fg });

  if (!multi) {
    const { game } = entries[0];
    const e = s.list[0];
    const tech = techSummary(rec.opts);
    blocks.push(`
      <div class="card headline">
        <h2>${esc(game.name)} em <em>${resLabel(e.res)}</em>, qualidade <em>${qLabel(e.q)}</em>, a <em>${e.fps} fps</em></h2>
        <div class="badges">
          <span class="badge badge--${esc(game.confidence)}" title="${esc(confidenceHelp[game.confidence])}">${confidenceText[game.confidence]}</span>
          <span class="badge">${esc(game.genre)} · ${game.year}</span>
          <span class="badge">${tech.length ? esc(tech.join(" · ")) : "Nativo, sem RT, sem DLSS/FSR"}</span>
        </div>
        ${game.note ? `<p>${esc(game.note)}</p>` : ""}
      </div>`);
  } else {
    blocks.push(`
      <div class="card headline">
        <h2>Um PC para <em>${entries.length} jogos</em></h2>
        <ul class="goals">${entries.map((e) => `<li><b>${esc(e.game.name)}</b> · ${resLabel(e.res)} · ${qLabel(e.q)} · ${e.target} fps</li>`).join("")}</ul>
        <p>As recomendações atendem a todos ao mesmo tempo.${anyTech.length ? ` Tecnologias: ${esc(anyTech.join(" · "))}.` : ""}</p>
      </div>`);
  }
  if (anyTech.length) blocks.push(techInfo(s, entries.map((e) => e.game)));

  const cappedList = rec.entries.filter((e) => e.target > e.capD);
  if (cappedList.length) {
    blocks.push(`<div class="alert"><strong>Trava de fps:</strong> ${cappedList.map((e) => `${esc(e.game.name)} não passa de ${fmt(e.capD)} fps`).join("; ")}. A meta foi limitada a esse valor.</div>`);
  }
  if (!rec.tiers[0]?.gpu) {
    const bestG = rec.gpus.at(-1), bestC = rec.cpus.at(-1);
    const hard = rec.entries.map((e, i) => ({ e, reach: rec.reachable[i] })).filter((x) => x.reach < x.e.goal * 0.999);
    const cpuLimited = hard.some((x) => bestC && bestG && bestC.per[rec.entries.indexOf(x.e)] < bestG.per[rec.entries.indexOf(x.e)]);
    let tip = "";
    if (!multi) {
      const e = s.list[0], game = entries[0].game;
      for (const q of ["high", "medium", "low"]) {
        if (QUALITIES.findIndex((x) => x.id === q) >= QUALITIES.findIndex((x) => x.id === e.q)) continue;
        const est = E.estimate({ gpu: bestG?.gpu, cpu: bestC?.cpu, game, res: e.res, q, opts: rec.opts });
        if (est.fps >= e.fps) { tip = ` Baixando a qualidade para <b>${qLabel(q)}</b> já dá.`; break; }
      }
    }
    blocks.push(`<div class="alert"><strong>Nenhuma combinação atende a tudo.</strong>
      ${hard.map((x) => `${esc(x.e.game.name)}: máximo estimado de <b class="num">${fmt(x.reach)} fps</b>`).join("; ")}${cpuLimited ? " (quem segura é o processador: nem o mais rápido passa disso)" : ""}.${tip}${s.up === "off" && !s.fg ? " Ligar upscaling ou geração de quadros também pode ajudar." : ""}</div>`);
  }

  if (rec.tiers[0]?.gpu) {
    blocks.push(`<div class="tiers">${rec.tiers.map((t) => tierCard(t, rec, multi)).join("")}</div>`);
    blocks.push(`<div class="info"><strong>Sobre preços:</strong> o SpecMatch ainda não compara preços. As três combinações acima usam a placa e o processador <b>mais fracos</b> que chegam em cada nível de folga, não os mais baratos. Nas listas abaixo estão todos os que atendem: confira os preços, porque um modelo igual ou melhor pode estar custando menos.</div>`);
  }

  if (rec.excluded.length) {
    const reasons = [...new Set(rec.excluded.flatMap((g) => entries.map((e) => E.unsupported(g, e.game, rec.opts)).filter(Boolean)))];
    blocks.push(`<p class="muted" style="margin:0">${rec.excluded.length} placa(s) ficaram de fora (${esc(reasons.join(" / "))}).</p>`);
  }
  blocks.push(`<div class="lists">${listBlock("gpu", rec, multi)}${listBlock("cpu", rec, multi)}</div>`);
  out.innerHTML = blocks.join("");
  out.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => {
    s.expand[b.dataset.more] = !s.expand[b.dataset.more];
    renderPlay();
  }));
}

function tierCard(t, rec, multi) {
  const gpuEst = t.ests;
  const mult = fgMult(t.est.fg || 0);
  const g = t.gpu, c = t.cpu;
  const first = gpuEst[0];
  const head = multi
    ? `<ul class="tier__games">${gpuEst.map((e, i) => `<li><span>${esc(rec.entries[i].game.name)}</span><b class="num">${fmt(e.fps)} fps</b></li>`).join("")}</ul>`
    : `<div class="tier__fps num">${fmt(first.fps)}<small>fps${first.fg ? ` · base ${fmt(first.base)}` : ""}</small></div>
       <div class="tier__range">${first.limiter === "cap" ? "na trava de fps do jogo" : `provável entre ${fmtR(first.lo)} e ${fmtR(first.hi)} fps`}</div>`;
  const upOn = rec.opts.up !== "off";
  return `
    <article class="card tier tier--${t.id}">
      <span class="tier__label">${t.label}</span>
      ${head}
      <div class="part">${ICON_GPU}<span class="part__name">${esc(g.name)}${lapTag(g)}${upOn ? upBadge(g, rec.entries[0].game) : ""}</span><span class="part__meta">${g.vram} GB · ${g.power} W${multi ? "" : ` · até ${fmt(Math.min(first.gpuFps * mult, rec.entries[0].capD))} fps`}</span></div>
      <div class="part">${ICON_CPU}<span class="part__name">${esc(c.name)}</span><span class="part__meta">${esc(c.socket)} · ${esc(c.memory)} · ${esc(c.cores)}${multi ? "" : ` · até ${fmt(Math.min(first.cpuFps * mult, rec.entries[0].capD))} fps`}</span></div>
      <div class="tier__foot">Fonte sugerida: ${psuFor(g, c)} W ${first.vramWarning ? " · <span style='color:var(--warn)'>pouca memória de vídeo</span>" : ""}</div>
    </article>`;
}

function listBlock(kind, rec, multi) {
  const s = state.play;
  const list = kind === "gpu" ? rec.gpus : rec.cpus;
  const ok = list.filter((x) => x.ratio >= 0.999);
  const below = list.filter((x) => x.ratio < 0.999).reverse();
  const expanded = !!s.expand[kind];
  const okShown = expanded ? ok : ok.slice(0, 8);
  const belowShown = expanded ? below : below.slice(0, ok.length ? 3 : 8);
  const title = kind === "gpu" ? "Placas de vídeo" : "Processadores";
  const single = !multi ? rec.entries[0] : null;
  const val = (x) => (single ? x.fps : x.ratio * 100);
  const goal = single ? single.goal : 100;
  const max = Math.max(goal * 1.6, ...[...okShown, ...belowShown].map(val)) * 1.02;
  const upOn = rec.opts.up !== "off";
  const row = (x, isBelow) => {
    const it = kind === "gpu" ? x.gpu : x.cpu;
    const meta = kind === "gpu" ? (/\dGB$/.test(it.name) ? "" : `${it.vram} GB`) : it.year;
    const warn = x.vramWarning ? `<span class="warn-ico" title="Pouca memória de vídeo para estas configurações: pode travar ou ter texturas ruins.">⚠</span>` : "";
    const badge = kind === "gpu" && upOn ? upBadge(it, rec.entries[0].game) : meta ? `<small>${meta}</small>` : "";
    const name = kind === "gpu" ? short(it.name) : it.name;
    const worst = multi ? rec.entries[x.worst].game.name : null;
    const value = single ? fmt(x.fps) : `${Math.round(x.ratio * 100)}%`;
    const tip = single ? (x.fps >= single.capD - 1e-6 ? "Na trava de fps do jogo" : "") : `Pior caso: ${worst} (${fmt(x.per[x.worst])} fps de ${rec.entries[x.worst].goal} desejados)`;
    return `<li class="row ${isBelow ? "row--below" : ""}"><span class="row__name"><i class="dot dot--${it.brand}" title="${it.brand}"></i><span title="${esc(it.name)}">${esc(name)}</span>${kind === "gpu" ? lapTag(it) : ""}${badge}${warn}</span>${bar(val(x), goal, max)}<span class="row__fps" title="${esc(tip)}">${value}</span></li>`;
  };
  const hidden = ok.length - okShown.length + below.length - belowShown.length;
  return `
    <section class="card list">
      <div class="list__head"><h3>${title}</h3><span>${ok.length} de ${list.length} ${multi ? "atendem a todos" : "chegam lá"}</span></div>
      ${multi ? `<p class="field__hint" style="margin:-4px 0 8px">% da meta no jogo mais difícil para cada ${kind === "gpu" ? "placa" : "processador"}.</p>` : ""}
      <ul class="rows">
        ${ok.length ? `<li class="divider">A partir de</li>` : ""}
        ${okShown.map((x) => row(x, false)).join("")}
        ${belowShown.length ? `<li class="divider">${multi ? "Não atendem a todos" : `Não chegam a ${single.goal} fps`}</li>` : ""}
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
  const gpu2 = E.gpuById.get(s.gpu2 || s.gpu), cpu2 = E.cpuById.get(s.cpu2 || s.cpu);
  const comparing = gpu2 !== gpu || cpu2 !== cpu;
  const opts = { up: s.up, rt: s.rt, fg: s.fg };
  const all = E.games.map((game) => {
    const a = E.estimate({ gpu, cpu, game, res: s.res, q: s.q, opts });
    const b = comparing ? E.estimate({ gpu: gpu2, cpu: cpu2, game, res: s.res, q: s.q, opts }) : null;
    return { game, ...a, b };
  }).sort((x, y) => (comparing ? (y.b?.fps ?? 0) - (x.b?.fps ?? 0) : y.fps - x.fps));
  const rows = all.filter((r) => !r.unsupported);
  const off = all.filter((r) => r.unsupported);
  const good = rows.filter((r) => r.fps >= s.fps).length;
  const byCpu = rows.filter((r) => r.limiter === "cpu");
  const byGpu = rows.filter((r) => r.limiter === "gpu");
  const med = (a) => { const x = [...a].sort((p, q) => p - q); return x.length ? x[Math.floor(x.length / 2)] : 0; };
  const median = med(rows.map((r) => r.fps));
  const max = Math.max(...rows.map((r) => Math.max(r.fps, r.b?.fps ?? 0)), s.fps * 1.5) * 1.02;

  let verdict;
  if (byCpu.length > byGpu.length) verdict = `O <b>processador</b> segura o desempenho em ${byCpu.length} de ${rows.length} jogos. Uma placa melhor quase não ajudaria aqui.`;
  else if (byCpu.length === 0) verdict = `A <b>placa de vídeo</b> é quem define o fps em todos os jogos. Upgrade de processador não mudaria nada nesta configuração.`;
  else verdict = `Na maioria dos jogos quem limita é a <b>placa de vídeo</b>; o processador segura em ${byCpu.length} (${byCpu.slice(0, 3).map((r) => esc(r.game.name)).join(", ")}${byCpu.length > 3 ? "…" : ""}).`;
  if (gpu.laptop) verdict += " Como a placa é de notebook, a margem de erro é maior: o desempenho depende do limite de energia (TGP) do seu modelo.";
  const vramHeavy = rows.filter((r) => r.vramWarning).length;
  const tech = techSummary(opts);

  let cmp = "";
  if (comparing) {
    const both = rows.filter((r) => r.b && !r.b.unsupported);
    const gains = both.map((r) => r.b.fps / r.fps - 1);
    const gm = med(gains);
    const good2 = both.filter((r) => r.b.fps >= s.fps).length;
    cmp = `
      <div class="card summary">
        <div><div class="stat__v num ${gm >= 0 ? "gain--up" : "gain--down"}">${gm >= 0 ? "+" : ""}${Math.round(gm * 100)}%</div><div class="stat__l">ganho típico (mediana) com ${esc([gpu2 !== gpu ? short(gpu2.name) : null, cpu2 !== cpu ? cpu2.name : null].filter(Boolean).join(" + "))}</div></div>
        <div><div class="stat__v num">${good} → ${good2}</div><div class="stat__l">jogos a ${s.fps}+ fps</div></div>
        <div><div class="stat__v num">${psuFor(gpu2, cpu2)} W</div><div class="stat__l">fonte sugerida para a nova configuração${cpu2.socket !== cpu.socket ? ` · troca de plataforma: ${esc(cpu.socket)} → ${esc(cpu2.socket)} (${esc(cpu2.memory)})` : ""}</div></div>
      </div>`;
  }

  const head = comparing
    ? `<div class="tablehead tablehead--cmp" aria-hidden="true"><span>Jogo</span><span>Atual</span><span>Novo</span><span>Ganho</span><span>Quem limita (novo)</span></div>`
    : `<div class="tablehead" aria-hidden="true"><span>Jogo</span><span>FPS vs. sua meta</span><span>FPS</span><span>Quem limita</span></div>`;
  const tagOf = (r) => `<span class="tag tag--${r.limiter}" title="${r.limiter === "cap" ? "O próprio jogo trava o fps" : `Limitado pela ${r.limiter === "gpu" ? "placa de vídeo" : "CPU"} (placa: ${fmt(r.gpuFps)} fps · CPU: ${fmt(r.cpuFps)} fps)`}">${r.limiter === "gpu" ? "placa" : r.limiter === "cpu" ? "processador" : "trava"}</span>`;
  const rowHtml = (r) => {
    if (!comparing) {
      return `<li class="row ${r.fps < s.fps ? "row--below" : ""}">
        <span class="row__name">${esc(r.game.name)}${r.vramWarning ? ` <span class="warn-ico" title="Este jogo pede cerca de ${fmt(r.vramNeed)} GB de memória de vídeo nessas configurações">⚠</span>` : ""}</span>
        ${bar(r.fps, s.fps, max)}
        <span class="row__fps" title="provável entre ${fmtR(r.lo)} e ${fmtR(r.hi)} fps${r.fg ? ` · base ${fmt(r.base)} fps` : ""}">${fmt(r.fps)}<span class="row__range">${fmtR(r.lo)}–${fmtR(r.hi)}</span></span>
        ${tagOf(r)}</li>`;
    }
    const b = r.b;
    if (!b || b.unsupported) return `<li class="row row--below"><span class="row__name">${esc(r.game.name)}</span><span class="row__fps">${fmt(r.fps)}</span><span class="row__fps">—</span><span></span><span class="tag tag--off">${esc(b?.unsupported || "")}</span></li>`;
    const gain = b.fps / r.fps - 1;
    const cls = Math.abs(gain) < 0.02 ? "gain--zero" : gain > 0 ? "gain--up" : "gain--down";
    return `<li class="row ${b.fps < s.fps ? "row--below" : ""}">
      <span class="row__name">${esc(r.game.name)}</span>
      <span class="row__fps">${fmt(r.fps)}</span>
      <span class="row__fps">${fmt(b.fps)}</span>
      <span class="gain ${cls}">${gain >= 0 ? "+" : ""}${Math.round(gain * 100)}%</span>
      ${tagOf(b)}</li>`;
  };

  out.innerHTML = `
    <div class="card headline">
      <h2>${esc(gpuName(gpu))} + ${esc(cpu.name)} em <em>${resLabel(s.res)}</em>, qualidade <em>${qLabel(s.q)}</em></h2>
      <div class="badges">${tech.length ? `<span class="badge">${esc(tech.join(" · "))}</span>` : `<span class="badge">Nativo, sem RT, sem DLSS/FSR</span>`}<span class="badge">${esc(cpu.socket)} · ${esc(cpu.memory)}</span><span class="badge">fonte sugerida ${psuFor(gpu, cpu)} W</span></div>
      <p>${verdict}</p>
    </div>
    ${tech.length ? techInfo(s, []) : ""}
    ${vramHeavy ? `<div class="alert"><strong>Memória de vídeo:</strong> em ${vramHeavy} jogo(s) os ${gpu.vram} GB da placa ficam abaixo do que eles pedem nessas configurações (marcados com ⚠). Pode haver travadas ou texturas piores.</div>` : ""}
    ${cmp || `<div class="card summary">
      <div><div class="stat__v num">${good}/${rows.length}</div><div class="stat__l">jogos a ${s.fps}+ fps</div></div>
      <div><div class="stat__v num">${fmt(median)}</div><div class="stat__l">fps típico (mediana)</div></div>
      <div><div class="stat__v num">${byGpu.length} · ${byCpu.length}</div><div class="stat__l">limitados pela placa · pelo processador</div></div>
    </div>`}
    <div class="card gametable ${comparing ? "gametable--cmp" : ""}">
      ${head}
      <ul class="rows">
        ${rows.map(rowHtml).join("")}
        ${off.map((r) => `<li class="row row--below"><span class="row__name">${esc(r.game.name)}</span><span></span><span class="row__fps">—</span><span class="tag tag--off">${esc(r.unsupported)}</span></li>`).join("")}
      </ul>
    </div>`;
}

// ------------------------------------------------------------------ metodologia
function renderMethod(srcs) {
  const g = E.gpus.filter((x) => !x.laptop).length, nb = E.gpus.filter((x) => x.laptop).length, c = E.cpus.length, j = E.games.length;
  $("#method-body").innerHTML = `
    <p>O fps de um jogo depende de quem chega primeiro no limite: a placa de vídeo ou o processador. O SpecMatch calcula os dois e usa o menor:</p>
    <p><code>fps = mínimo(limite da placa, limite do processador, trava do jogo)</code></p>
    <h3>Limite da placa de vídeo</h3>
    <p>Cada uma das ${g} placas de desktop tem a média de fps medida pelo Tom's Hardware numa suíte de jogos atuais em 1080p, 1440p e 4K. Para cada jogo, guardamos medições reais de uma ou mais placas (Notebookcheck, Adrenaline e TechSpot). Comparar a medição com a média da suíte diz o quanto o jogo é mais leve ou mais pesado. Esse peso é aplicado a todas as outras placas. As mesmas medições dizem quanto o jogo ganha ao baixar a qualidade.</p>
    <h3>Placas de notebook</h3>
    <p>As ${nb} placas de notebook são estimadas pela média do 3DMark Time Spy de cada modelo, comparada com uma placa de desktop. Um mesmo chip pode render bem diferente de um notebook para outro, conforme o limite de energia (TGP) e a refrigeração. Por isso a margem de erro delas é maior.</p>
    <h3>Limite do processador</h3>
    <p>Os ${c} processadores usam o índice de jogos do Tom's Hardware (Ryzen 7 9850X3D = 100). Cada jogo tem um teto de fps com o processador mais rápido; um processador com índice 60 chega a 60% desse teto. Nos jogos com testes de processador (do Adrenaline), o teto vem dessas medições, com um ajuste próprio para os modelos X3D.</p>
    <h3>Quão certo é?</h3>
    <p>Nos testes automáticos, quando escondemos a medição de uma placa e pedimos para o modelo adivinhá-la, o erro típico fica perto de 8% e, em 3 de cada 4 casos, abaixo de 15%. A faixa "provável entre X e Y" usa essa calibração e fica mais larga para jogos com poucas medições, notebooks, ray tracing e geração de quadros. Nos processadores, o erro medido é de cerca de 4% (só em modelos recentes).</p>
    <h3>Ray tracing, upscaling e geração de quadros</h3>
    <p><b>Upscaling</b> (DLSS, FSR, XeSS): o jogo roda numa resolução interna menor (Qualidade = 67% da largura e da altura, Equilibrado = 58%, Desempenho = 50%), com um custo de ~10% para reconstruir a imagem. Só vale quando o jogo e a placa têm uma tecnologia em comum; a lista de tecnologias de cada jogo vem de informações públicas e pode estar desatualizada.</p>
    <p><b>Ray tracing</b>: aplica a perda média de cada placa na suíte de ray tracing do Tom's Hardware. É a parte menos precisa, porque o custo do RT muda muito de um jogo para outro.</p>
    <p><b>Geração de quadros</b>: 2× multiplica os quadros exibidos por ~1,75 e 4× (só RTX 50) por ~3,1, sobre um fps base ~10% menor. A latência continua a do fps base.</p>
    <h3>Memória de vídeo e fonte</h3>
    <p>Cada jogo tem uma estimativa de quanta memória de vídeo pede em 1080p no Ultra, ajustada pela resolução, qualidade e ray tracing. A fonte sugerida soma o consumo da placa e do processador com uma folga para picos e para o resto do PC.</p>
    <h3>Fontes</h3>
    <ul>
      <li><a href="https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html">Tom's Hardware — GPU Benchmarks Hierarchy 2026</a> (raster e ray tracing, e a tabela de 2022–2024 para placas mais antigas)</li>
      <li><a href="https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html">Tom's Hardware — CPU Benchmarks Hierarchy 2026</a> (e as tabelas antigas para processadores mais velhos)</li>
      ${Object.values(srcs).map((x) => `<li><a href="${esc(x.url)}">${esc(x.nome)}</a></li>`).join("")}
    </ul>
    <p>Quer corrigir um número ou incluir um jogo? Veja o <a href="https://github.com/DanielMelloo/SpecMatch/blob/main/CONTRIBUTING.md">guia de contribuição</a>.</p>`;
}

// ------------------------------------------------------------------ tecnologias
const techSyncers = [];
function setupTech(prefix, st, getGames, getGpu) {
  const syncRt = segmented($(`#${prefix}-rt`), [{ id: false, label: "Desligado" }, { id: true, label: "Ligado" }], () => st.rt, (v) => { st.rt = v; render(); });
  const syncUp = segmented($(`#${prefix}-up`), UPSCALING, () => st.up, (v) => { st.up = v; render(); });
  const syncFg = segmented($(`#${prefix}-fg`), FRAMEGEN, () => st.fg, (v) => { st.fg = v; render(); });
  const hint = $(`#${prefix}-tech-hint`);
  techSyncers.push(() => {
    const games = getGames?.() || [];
    const gpu = getGpu?.();
    const allNoRt = games.length && games.every((g) => E.rtMode(g) !== "optional");
    const allNoUp = games.length && games.every((g) => !E.gameTech(g).up.length);
    const allNoFg = games.length && games.every((g) => !E.gameTech(g).fg.length);
    syncRt((v) => v === true && (allNoRt || (gpu && !gpu.features?.rt)));
    syncUp((v) => v !== "off" && allNoUp);
    syncFg((v) => v !== 0 && (allNoFg || (gpu && (gpu.features?.fg ?? 0) < v)));
    const msgs = [];
    if (games.length === 1) {
      const [g] = games;
      if (E.rtMode(g) === "none") msgs.push("Este jogo não tem ray tracing.");
      if (E.rtMode(g) === "always") msgs.push("Neste jogo o ray tracing é obrigatório e já está no cálculo.");
      if (allNoUp) msgs.push("Este jogo não tem DLSS/FSR/XeSS.");
      if (allNoFg) msgs.push("Este jogo não tem geração de quadros.");
    }
    if (gpu && !gpu.features?.rt) msgs.push("Esta placa não tem ray tracing em hardware.");
    if (gpu && (gpu.features?.fg ?? 0) < 4) msgs.push("Geração 4× só existe na RTX série 50.");
    if (gpu && st.up !== "off") msgs.push(`Sua placa usa ${gpu.features.upscaler}${gpu.features.upscalerGood ? " (com IA)" : " (sem IA, imagem mais suave)"} nos jogos que oferecem.`);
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
  const laptop = /laptop|mobile|max-q/i.test(r) || /\bRX\s*\d{4}S\b/i.test(r);
  const m = r.match(/\b(RTX|GTX)\s*(\d{3,4})\s*(Ti)?\s*(SUPER)?/i)
    || r.match(/\bRX\s*(\d{3,4})\s*(XTX|XT|GRE|S)?\b/i)
    || r.match(/\bArc\s*\(?TM\)?\s*([AB]\d{3})/i)
    || r.match(/\bVega\s*(56|64)\b/i);
  if (!m) return { gpu: null, alternatives: [], laptop, renderer };
  const want = norm(m[0].replace(/\(TM\)/i, ""));
  const pool = E.gpus.filter((g) => !!g.laptop === laptop);
  const base = (g) => norm(g.name).replace(/\b\d+gb\b/g, "").replace(/\blaptop\b/g, "").trim();
  const exact = pool.filter((g) => base(g).endsWith(want));
  // Mesmo chip com memórias diferentes (ex.: 4060 Ti 8/16 GB): o navegador não diz; usa a mais comum (menor)
  const list = exact.sort((a, b) => a.vram - b.vram);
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

let syncPlayControls = () => {};
function render() {
  syncPlayControls();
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
    $("#play-results").innerHTML = `<div class="card empty-state"><strong>Não consegui carregar os dados.</strong>Recarregue a página. Se abriu o arquivo direto do computador, use um servidor local.</div>`;
    throw e;
  }
  E = createEngine({ gpus: gpus.gpus, cpus: cpus.cpus, games: [...games.games].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) });
  readHash();

  // ---- Quero jogar
  const sp = state.play;
  const gameById = (id) => E.games.find((g) => g.id === id);
  const gameCombo = combobox($("#game-input"), $("#game-list"), {
    items: E.games, label: (g) => g.name, sub: (g) => `${g.genre} · ${g.year}`,
    getValue: () => gameById(cur().game),
    onPick: (g) => { cur().game = g.id; render(); },
  });
  const quick = $("#quick-games");
  for (const id of QUICK_GAMES) {
    const g = gameById(id);
    if (!g) continue;
    const b = h(`<button type="button" class="chip" aria-pressed="false">${esc(g.name.replace(/ \(.*\)$/, "").replace("Counter-Strike 2", "CS2"))}</button>`);
    b.addEventListener("click", () => { cur().game = id; gameCombo.reset(); render(); });
    b._id = id;
    quick.append(b);
  }
  const syncRes = segmented($("#play-res"), RESOLUTIONS, () => cur().res, (v) => { cur().res = v; render(); });
  const syncQ = segmented($("#play-q"), QUALITIES, () => cur().q, (v) => { cur().q = v; render(); });
  const fpsCustom = $("#fps-custom");
  const syncFps = segmented($("#play-fps"), FPS_TARGETS.map((f) => ({ id: f, label: f })), () => cur().fps, (v) => { cur().fps = v; fpsCustom.value = ""; render(); });
  fpsCustom.addEventListener("input", () => {
    const v = Math.round(+fpsCustom.value);
    if (v >= 20 && v <= 600) { cur().fps = v; render(); }
  });

  // lista de jogos (vários)
  const chips = $("#game-chips");
  const addBtn = $("#add-game");
  addBtn.addEventListener("click", () => {
    if (sp.list.length >= MAX_GAMES) return;
    const used = new Set(sp.list.map((e) => e.game));
    const next = QUICK_GAMES.find((id) => !used.has(id)) || E.games.find((g) => !used.has(g.id)).id;
    sp.list.push(newEntry(next, cur()));
    sp.active = sp.list.length - 1;
    render();
    gameCombo.focus();
  });
  syncPlayControls = () => {
    const e = cur();
    gameCombo.reset();
    syncRes(); syncQ(); syncFps();
    if (!FPS_TARGETS.includes(e.fps)) fpsCustom.value = e.fps; else if (document.activeElement !== fpsCustom) fpsCustom.value = "";
    for (const b of quick.children) b.setAttribute("aria-pressed", String(b._id === e.game));
    const multi = sp.list.length > 1;
    $("#multi").hidden = !multi;
    $("#game-label").textContent = multi ? `Editando o jogo ${sp.active + 1}` : "Jogo";
    addBtn.hidden = sp.list.length >= MAX_GAMES;
    addBtn.textContent = multi ? "+ Adicionar outro jogo" : "+ Adicionar outro jogo (achar um PC que rode todos)";
    chips.innerHTML = "";
    sp.list.forEach((it, i) => {
      const g = gameById(it.game);
      const c = h(`<div class="gchip" role="button" tabindex="0" aria-pressed="${i === sp.active}"><span><b>${esc(g.name)}</b><small>${resLabel(it.res)} · ${qLabel(it.q)} · ${it.fps} fps</small></span><button type="button" class="x" aria-label="Remover ${esc(g.name)}">×</button></div>`);
      c.addEventListener("click", (ev) => {
        if (ev.target.closest(".x")) {
          sp.list.splice(i, 1);
          sp.active = Math.min(sp.active, sp.list.length - 1);
        } else sp.active = i;
        render();
      });
      c.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { sp.active = i; render(); ev.preventDefault(); } });
      chips.append(c);
    });
    // filtros
    for (const box of $("#brand-filters").querySelectorAll("input")) box.checked = sp.brands.has(box.value);
    $("#include-old").checked = sp.old;
    $("#include-laptop").checked = sp.laptop;
  };
  $("#brand-filters").addEventListener("change", (e) => {
    const box = e.target;
    if (box.checked) sp.brands.add(box.value); else sp.brands.delete(box.value);
    if (!sp.brands.size) { box.checked = true; sp.brands.add(box.value); }
    render();
  });
  $("#include-old").addEventListener("change", (e) => { sp.old = e.target.checked; render(); });
  $("#include-laptop").addEventListener("change", (e) => { sp.laptop = e.target.checked; render(); });

  // ---- Meu PC
  const pc = state.pc;
  const gpusSorted = [...E.gpus].sort((a, b) => (a.laptop - b.laptop) || a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  const cpusSorted = [...E.cpus].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  const gpuSub = (g) => `${g.vram} GB · ${g.year}`;
  const cpuSub = (c) => `${c.cores} · ${c.socket}`;
  const gpuCombo = combobox($("#gpu-input"), $("#gpu-list"), {
    items: gpusSorted, label: gpuName, sub: gpuSub,
    getValue: () => E.gpuById.get(pc.gpu), onPick: (g) => { pc.gpu = g.id; render(); },
  });
  combobox($("#cpu-input"), $("#cpu-list"), {
    items: cpusSorted, label: (c) => c.name, sub: cpuSub,
    getValue: () => E.cpuById.get(pc.cpu), onPick: (c) => { pc.cpu = c.id; render(); },
  });
  combobox($("#gpu2-input"), $("#gpu2-list"), {
    items: gpusSorted, label: gpuName, sub: gpuSub,
    getValue: () => E.gpuById.get(pc.gpu2 || pc.gpu), onPick: (g) => { pc.gpu2 = g.id; render(); },
  });
  combobox($("#cpu2-input"), $("#cpu2-list"), {
    items: cpusSorted, label: (c) => c.name, sub: cpuSub,
    getValue: () => E.cpuById.get(pc.cpu2 || pc.cpu), onPick: (c) => { pc.cpu2 = c.id; render(); },
  });
  if ((pc.gpu2 && pc.gpu2 !== pc.gpu) || (pc.cpu2 && pc.cpu2 !== pc.cpu)) $("#compare").open = true;
  segmented($("#pc-res"), RESOLUTIONS, () => pc.res, (v) => { pc.res = v; render(); });
  segmented($("#pc-q"), QUALITIES, () => pc.q, (v) => { pc.q = v; render(); });
  segmented($("#pc-fps"), FPS_TARGETS.map((f) => ({ id: f, label: f })), () => pc.fps, (v) => { pc.fps = v; render(); });
  setupTech("play", sp, () => sp.list.map((e) => gameById(e.game)), null);
  setupTech("pc", pc, null, () => E.gpuById.get(pc.gpu));

  // ---- detectar placa / dica de processador
  $("#detect-gpu").addEventListener("click", () => {
    const msg = $("#detect-gpu-msg");
    const r = readRenderer();
    const found = matchGpu(r);
    msg.hidden = false;
    if (found?.gpu) {
      pc.gpu = found.gpu.id;
      gpuCombo.reset();
      msg.textContent = `Encontrei: ${gpuName(found.gpu)}.`
        + (found.alternatives.length ? ` Se a sua for a ${found.alternatives.map((g) => g.name).join(" / ")}, troque na lista.` : "")
        + (found.laptop ? " Placas de notebook são estimativas: o desempenho varia com o limite de energia (TGP) de cada modelo." : "");
      render();
    } else if (found?.laptop) {
      msg.textContent = `Seu navegador informou uma placa de notebook ("${r.slice(0, 70)}") que ainda não está na base. Escolha a mais parecida na lista (as de notebook aparecem no fim).`;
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
