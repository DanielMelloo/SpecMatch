// SpecMatch — motor de estimativa de FPS
//
// Ideia central:
//   fps renderizado = mínimo( limite da placa , limite do processador , trava do jogo )
//   fps exibido     = fps renderizado × multiplicador da geração de quadros (se ligada)
//
// • Limite da placa (GPU): média de fps da placa na suíte do Tom's Hardware
//   × "peso" do jogo × multiplicador da qualidade gráfica.
//   O peso do jogo vem de medições reais (data/games.json). Se uma RTX 4070
//   faz 157 fps num jogo e 111 fps na média da suíte, o jogo pesa 1,41×.
// • Upscaling (DLSS/FSR/XeSS): o jogo renderiza numa resolução interna menor
//   (Qualidade = 66,7% por eixo) e paga um pequeno custo para reconstruir a imagem.
//   Só vale quando o jogo E a placa têm uma tecnologia em comum.
// • Ray tracing: aplica a perda média de cada placa na suíte de RT do Tom's.
// • Limite do processador (CPU): fps máximo do jogo com o CPU mais rápido
//   × índice de jogos do processador (9850X3D = 100). Quando há medições de
//   processador para o jogo, o teto e o ajuste para X3D vêm delas.
//
// Funções puras, sem DOM: rodam no navegador e no Node (testes).

export const RESOLUTIONS = [
  { id: "720", label: "720p", px: 1280 * 720 },
  { id: "1080", label: "1080p", px: 1920 * 1080 },
  { id: "1440", label: "1440p", px: 2560 * 1440 },
  { id: "2160", label: "4K", px: 3840 * 2160 },
];
export const QUALITIES = [
  { id: "low", label: "Baixa" },
  { id: "medium", label: "Média" },
  { id: "high", label: "Alta" },
  { id: "ultra", label: "Ultra" },
];
export const UPSCALING = [
  { id: "off", label: "Nativo", scale: 1 },
  { id: "q", label: "Qualidade", scale: 2 / 3 },
  { id: "b", label: "Equilibrado", scale: 0.58 },
  { id: "p", label: "Desempenho", scale: 0.5 },
];
export const FRAMEGEN = [
  { id: 0, label: "Desligada", mult: 1 },
  { id: 2, label: "2×", mult: 1.75 },
  { id: 4, label: "4× (RTX 50)", mult: 3.1 },
];
export const DEFAULT_QUALITY = { low: 2.0, medium: 1.55, high: 1.25, ultra: 1 };
// Margem de erro típica (fração) por nível de confiança, calibrada pela validação cruzada
// em tests/engine.test.mjs. "medida" = a placa foi medida neste jogo.
// Valores = percentil 75 do erro: a faixa cobre cerca de 3 em cada 4 casos.
export const ERROR_BAND = { medida: 0.11, alta: 0.15, "média": 0.18, baixa: 0.25 };
const Q_ORDER = ["low", "medium", "high", "ultra"];
const UPSCALE_COST = 0.9; // custo de reconstruir a imagem (DLSS/FSR/XeSS)
const FG_COST = 0.9; // a geração de quadros também consome um pouco da placa
const RT_CPU_COST = 0.85; // ray tracing também pesa no processador
const RES_BY_ID = Object.fromEntries(RESOLUTIONS.map((r) => [r.id, r]));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const L = Math.log;
const wGeomean = (xs) => Math.exp(xs.reduce((s, x) => s + L(x.v) * x.w, 0) / xs.reduce((s, x) => s + x.w, 0));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Interpola em log-log uma curva fps×pixels a partir de pontos conhecidos. */
function curveAt(points, px) {
  if (px <= points[0].px) {
    const [a, b] = points;
    const k = clamp(L(a.fps / b.fps) / L(b.px / a.px), 0.25, 1);
    return a.fps * Math.pow(a.px / px, k);
  }
  for (let i = 1; i < points.length; i++) {
    if (px <= points[i].px) {
      const a = points[i - 1], b = points[i];
      const t = L(px / a.px) / L(b.px / a.px);
      return Math.exp(L(a.fps) + t * (L(b.fps) - L(a.fps)));
    }
  }
  const a = points.at(-2), b = points.at(-1);
  const k = clamp(L(a.fps / b.fps) / L(b.px / a.px), 0.25, 1.2);
  return b.fps * Math.pow(b.px / px, k);
}

/** Tecnologias que o jogo oferece. Sem informação, usa o padrão da época de lançamento. */
export function gameTech(game) {
  const t = game.tech || {};
  const y = game.year;
  return {
    up: t.up === false ? [] : (t.up ?? (y >= 2020 ? ["dlss", "fsr", "xess"] : ["fsr"])),
    fg: t.fg === false ? [] : (t.fg ?? (y >= 2023 ? ["dlss", "fsr"] : [])),
    fsr4: t.fsr4 ?? y >= 2024, // FSR 4 entra em jogos com FSR 3.1 (mais comuns a partir de 2024)
  };
}

/** Upscaler que uma placa usa num jogo (a melhor tecnologia em comum), ou null. */
export function upscalerFor(gpu, game) {
  const t = gameTech(game);
  const n = gpu.name;
  if (/RTX/.test(n) && t.up.includes("dlss")) return { name: "DLSS 4", good: true };
  if (/RX 90/.test(n) && t.up.includes("fsr") && t.fsr4) return { name: "FSR 4", good: true };
  if (/Arc/.test(n) && t.up.includes("xess")) return { name: "XeSS", good: true };
  if (t.up.includes("fsr")) return { name: "FSR 3", good: false };
  if (t.up.includes("xess")) return { name: "XeSS (DP4a)", good: false };
  return null;
}

/** Geração de quadros que uma placa usa num jogo no nível pedido (2 ou 4), ou null. */
export function framegenFor(gpu, game, level) {
  if (!level) return null;
  const t = gameTech(game);
  const n = gpu.name;
  if (level === 4) return /RTX 50/.test(n) && t.fg.includes("dlss") ? { name: "DLSS Multi Frame Generation" } : null;
  if (/RTX (40|50)/.test(n) && t.fg.includes("dlss")) return { name: "DLSS Frame Generation" };
  if (/Arc/.test(n) && t.fg.includes("xess")) return { name: "XeSS Frame Generation" };
  if (t.fg.includes("fsr") && (gpu.features?.fg ?? 0) >= 2) return { name: /RX 90/.test(n) ? "FSR Frame Generation" : "FSR 3 Frame Generation" };
  return null;
}

export function createEngine({ gpus, cpus, games }) {
  const gpuById = new Map(gpus.map((g) => [g.id, g]));
  const cpuById = new Map(cpus.map((c) => [c.id, c]));
  const prepared = new Map();
  const curves = new Map();

  function curve(gpu, kind = "fps") {
    const key = gpu.id + kind;
    if (!curves.has(key)) {
      const src = gpu[kind];
      curves.set(key, src ? ["1080", "1440", "2160"].map((r) => ({ px: RES_BY_ID[r].px, fps: src[r] })) : null);
    }
    return curves.get(key);
  }
  /** fps médio da placa na suíte de referência (Ultra, nativo) para um número de pixels. */
  const suitePx = (gpu, px) => curveAt(curve(gpu), px);
  const suite = (gpu, res) => suitePx(gpu, RES_BY_ID[res].px);
  /** Fração do desempenho que sobra com ray tracing ligado (média da suíte de RT). */
  const rtRatio = (gpu, px) => (curve(gpu, "rt") ? Math.min(1, curveAt(curve(gpu, "rt"), px) / suitePx(gpu, px)) : null);

  const nearestRes = (px) => RESOLUTIONS.reduce((best, r) => (Math.abs(L(r.px / px)) < Math.abs(L(best.px / px)) ? r : best));

  /** Converte as medições de um jogo para uma lista única de pontos. */
  function pointsOf(game) {
    const pts = [];
    for (const r of game.refs) {
      const gpu = gpuById.get(r.gpu);
      if (!gpu) throw new Error(`Jogo ${game.id}: placa de referência desconhecida "${r.gpu}"`);
      const w = r.w ?? 1;
      if (r.fps) {
        r.fps.slice(0, 4).forEach((v, i) => v != null && pts.push({ gpu, res: "1080", q: Q_ORDER[i], fps: v, w }));
        if (r.fps[4] != null) pts.push({ gpu, res: "1440", q: "ultra", fps: r.fps[4], w });
        if (r.fps[5] != null) pts.push({ gpu, res: "2160", q: "ultra", fps: r.fps[5], w });
      }
      for (const p of r.points || []) {
        if (!RES_BY_ID[p.res] || !Q_ORDER.includes(p.q) || !(p.fps > 0)) throw new Error(`Jogo ${game.id}/${r.gpu}: ponto inválido ${JSON.stringify(p)}`);
        pts.push({ gpu, res: p.res, q: p.q, fps: p.fps, up: p.up, rt: !!p.rt, w: p.w ?? w });
      }
    }
    return pts;
  }

  /**
   * Teto de fps do processador. Com medições de CPU no jogo (cpuRefs), usa a
   * mediana de fps ÷ índice e calcula à parte o ganho dos X3D (cache extra).
   */
  function fitCpu(game, refs = game.cpuRefs || []) {
    const fit = (list) => {
      const rows = list.map((r) => {
        const cpu = cpuById.get(r.cpu);
        if (!cpu) throw new Error(`Jogo ${game.id}: processador desconhecido "${r.cpu}"`);
        return { cpu, k: r.fps / (cpu.score / 100) };
      });
      const plain = rows.filter((r) => !r.cpu.x3d).map((r) => r.k);
      const x3d = rows.filter((r) => r.cpu.x3d).map((r) => r.k);
      if (!rows.length) return null;
      const cap = plain.length >= 2 ? median(plain) : median(rows.map((r) => r.k));
      const bonus = plain.length >= 2 && x3d.length ? median(x3d) / cap : null;
      return { cap, x3d: bonus };
    };
    const raster = fit(refs.filter((r) => !r.rt));
    const rt = fit(refs.filter((r) => r.rt));
    return {
      cap: raster?.cap ?? game.cpuCap,
      capRt: rt?.cap ?? (raster?.cap ?? game.cpuCap) * RT_CPU_COST,
      x3d: raster?.x3d ?? rt?.x3d ?? game.cpuX3D ?? 1,
      measured: !!(raster || rt),
    };
  }

  function prepare(game) {
    if (prepared.has(game.id)) return prepared.get(game.id);
    const pts = pointsOf(game);
    if (!pts.length) throw new Error(`Jogo ${game.id} sem medições`);

    // 1) Multiplicadores de qualidade: pares (mesma placa, resolução e modo) com e sem Ultra.
    //    Usa a placa mais fraca, que é a menos limitada pelo processador nos presets leves.
    const quality = { ultra: 1 };
    const plain = pts.filter((p) => !p.up && !p.rt);
    for (const q of ["high", "medium", "low"]) {
      const pairs = plain.filter((p) => p.q === q)
        .map((p) => ({ p, u: plain.find((x) => x.gpu === p.gpu && x.res === p.res && x.q === "ultra") }))
        .filter((x) => x.u)
        .sort((a, b) => suite(a.p.gpu, a.p.res) - suite(b.p.gpu, b.p.res));
      quality[q] = pairs.length ? pairs[0].p.fps / pairs[0].u.fps : (game.quality?.[q] ?? DEFAULT_QUALITY[q]);
    }
    quality.high = Math.max(1, quality.high);
    quality.medium = Math.max(quality.high, quality.medium);
    quality.low = Math.max(quality.medium, quality.low);

    // 2) Peso do jogo por resolução (com upscaling, conta na resolução interna)
    const buckets = Object.fromEntries(RESOLUTIONS.map((r) => [r.id, []]));
    for (const p of pts) {
      let px = RES_BY_ID[p.res].px;
      let v = p.fps / quality[p.q];
      if (p.up) {
        const s = UPSCALING.find((u) => u.id === p.up)?.scale ?? 1;
        px *= s * s;
        v /= UPSCALE_COST;
      }
      if (p.rt) {
        const k = rtRatio(p.gpu, px);
        if (!k) continue;
        v /= k;
      }
      buckets[nearestRes(px).id].push({ v: v / suitePx(p.gpu, px), w: p.w });
    }
    const factor = {};
    for (const r of RESOLUTIONS) if (buckets[r.id].length) factor[r.id] = wGeomean(buckets[r.id]);
    const ids = RESOLUTIONS.map((r) => r.id);
    for (let i = 1; i < ids.length; i++) {
      if (factor[ids[i]] != null) continue;
      let lo = i - 1; while (lo >= 0 && factor[ids[lo]] == null) lo--;
      let hi = i + 1; while (hi < ids.length && factor[ids[hi]] == null) hi++;
      if (lo >= 0 && hi < ids.length) {
        const t = L(RES_BY_ID[ids[i]].px / RES_BY_ID[ids[lo]].px) / L(RES_BY_ID[ids[hi]].px / RES_BY_ID[ids[lo]].px);
        factor[ids[i]] = Math.exp(L(factor[ids[lo]]) + t * (L(factor[ids[hi]]) - L(factor[ids[lo]])));
      } else factor[ids[i]] = factor[ids[lo >= 0 ? lo : hi]];
    }
    if (factor["720"] == null) factor["720"] = factor["1080"];

    const p = {
      game, quality, factor, points: pts, cpu: fitCpu(game),
      measuredGpus: new Set(pts.map((x) => x.gpu.id)),
    };
    prepared.set(game.id, p);
    return p;
  }

  function factorAt(p, px) {
    const pts = RESOLUTIONS.map((r) => ({ px: r.px, fps: p.factor[r.id] }));
    if (px <= pts[0].px) return pts[0].fps;
    if (px >= pts.at(-1).px) return pts.at(-1).fps;
    return curveAt(pts, px);
  }

  const rtMode = (game) => game.rt ?? "optional"; // "optional" | "always" (já embutido nas medições) | "none"

  /** Remove opções que o jogo não oferece (ex.: Valorant não tem geração de quadros). */
  function effectiveOpts(game, opts = {}) {
    const t = gameTech(game);
    return {
      up: t.up.length ? (opts.up || "off") : "off",
      rt: !!opts.rt && rtMode(game) === "optional",
      fg: t.fg.length ? (opts.fg || 0) : 0,
    };
  }

  /**
   * Limite de fps imposto pela placa (sem geração de quadros). opts: { up, rt }.
   * Retorna null se a placa não suporta o pedido.
   */
  function gpuFps(gpu, game, res, q, opts = {}) {
    const p = prepare(game);
    const up = UPSCALING.find((u) => u.id === (opts.up || "off"));
    const px = RES_BY_ID[res].px * up.scale * up.scale;
    let v = suitePx(gpu, px) * factorAt(p, px) * p.quality[q];
    if (up.id !== "off") v *= UPSCALE_COST;
    if (opts.rt && rtMode(game) === "optional") {
      const k = rtRatio(gpu, px);
      if (k == null) return null;
      v *= k;
    } else if (rtMode(game) === "always" && !gpu.features?.rt) return null;
    const i = RESOLUTIONS.findIndex((r) => r.id === res);
    if (i > 0) {
      const prev = gpuFps(gpu, game, RESOLUTIONS[i - 1].id, q, opts);
      if (prev != null) v = Math.min(v, prev);
    }
    return v;
  }

  function cpuFps(cpu, game, opts = {}) {
    const c = prepare(game).cpu;
    const cap = opts.rt && rtMode(game) === "optional" ? c.capRt : c.cap;
    return cap * (cpu.score / 100) * (cpu.x3d ? c.x3d : 1);
  }

  /** Memória de vídeo que o jogo pede (GB) nessas condições. Aproximação. */
  function vramNeed(game, res, q, opts = {}) {
    const base = game.vram ?? (game.esports ? 3 : game.year >= 2023 ? 6.5 : game.year >= 2020 ? 5 : 4);
    const byRes = { 720: -1, 1080: 0, 1440: 1, 2160: 2.5 }[res];
    const byQ = { low: -2.5, medium: -1.5, high: -0.7, ultra: 0 }[q];
    const up = opts.up && opts.up !== "off" ? -0.5 : 0;
    const rt = opts.rt ? 1.2 : 0;
    return Math.max(2, base + byRes + byQ + up + rt);
  }
  function vramWarning(gpu, res, q, opts = {}, game = null) {
    // tolerância de 0,25 GB: o jogo costuma se ajustar a pouca falta de memória
    if (game) return gpu.vram < vramNeed(game, res, q, opts) - 0.25;
    // sem jogo: regra genérica (jogo AAA atual)
    return gpu.vram < vramNeed({ year: 2025 }, res, q, opts);
  }

  /** Motivo pelo qual a placa não atende às opções pedidas neste jogo (ou null). */
  function unsupported(gpu, game, opts = {}) {
    opts = effectiveOpts(game, opts);
    if (game.unsupportedGpus?.includes(gpu.id)) return "não roda este jogo";
    if ((opts.rt || rtMode(game) === "always") && !gpu.features?.rt) return "sem ray tracing";
    if (opts.up !== "off" && !upscalerFor(gpu, game)) return "sem upscaling neste jogo";
    if (opts.fg && !framegenFor(gpu, game, opts.fg)) return opts.fg === 4 ? "sem geração 4× neste jogo" : "sem geração de quadros neste jogo";
    return null;
  }

  /** Margem de erro (fração) da estimativa. */
  function errorBand(gpu, game, opts = {}) {
    const p = prepare(game);
    let e = gpu && p.measuredGpus.has(gpu.id) ? ERROR_BAND.medida : (ERROR_BAND[game.confidence] ?? ERROR_BAND.baixa);
    if (gpu?.laptop) e += 0.12; // notebooks variam muito com o TGP
    if (opts.rt) e += 0.1;
    if (opts.up && opts.up !== "off") e += 0.03;
    if (opts.fg) e += 0.05;
    return e;
  }

  /** Estimativa completa para um par CPU + GPU. */
  function estimate({ gpu, cpu, game, res, q, opts = {} }) {
    opts = effectiveOpts(game, opts);
    const why = gpu ? unsupported(gpu, game, opts) : null;
    if (why) return { fps: 0, base: 0, gpuFps: 0, cpuFps: cpu ? cpuFps(cpu, game, opts) : Infinity, limiter: "gpu", unsupported: why, lo: 0, hi: 0 };
    const fg = FRAMEGEN.find((f) => f.id === opts.fg);
    let g = gpu ? gpuFps(gpu, game, res, q, opts) : Infinity;
    if (fg.id) g *= FG_COST;
    const c = cpu ? cpuFps(cpu, game, opts) : Infinity;
    const cap = game.fpsCap ?? Infinity;
    const base = Math.min(g, c, cap);
    const limiter = base === cap && cap < Math.min(g, c) ? "cap" : g <= c ? "gpu" : "cpu";
    const e = limiter === "cap" ? 0 : errorBand(gpu, game, opts);
    const fps = base * fg.mult;
    return {
      fps, base, gpuFps: g, cpuFps: c, limiter, fg: fg.id, opts,
      lo: fps * (1 - e), hi: Math.min(fps * (1 + e), cap * fg.mult),
      upscaler: gpu && opts.up !== "off" ? upscalerFor(gpu, game) : null,
      framegen: gpu && fg.id ? framegenFor(gpu, game, fg.id) : null,
      lowBase: fg.id > 0 && base < 50,
      vramWarning: gpu ? vramWarning(gpu, res, q, opts, game) : false,
      vramNeed: vramNeed(game, res, q, opts),
    };
  }

  /**
   * Recomenda placas e processadores para vários jogos ao mesmo tempo
   * (entries = [{ game, res, q, target }]); serve também para um jogo só.
   * Para cada componente calcula a "folga": o menor (fps ÷ meta) entre os jogos,
   * já respeitando a trava de fps de cada jogo.
   */
  function recommendMulti({ entries, opts: rawOpts = {}, gpuFilter = () => true, cpuFilter = () => true }) {
    const E = entries.map((e) => {
      const opts = effectiveOpts(e.game, rawOpts);
      const mult = FRAMEGEN.find((f) => f.id === opts.fg).mult;
      const capD = (e.game.fpsCap ?? Infinity) * mult; // trava em fps exibidos
      return { ...e, opts, mult, capD, goal: Math.min(e.target, capD) };
    });
    // Meta efetiva com folga h, sem passar da trava do jogo
    const need = (e, h) => Math.min(e.target * h, e.capD);

    const all = gpus.filter(gpuFilter);
    const excluded = all.filter((g) => E.some((e) => unsupported(g, e.game, e.opts)));
    const gList = all.filter((g) => !excluded.includes(g)).map((gpu) => {
      const raw = E.map((e) => gpuFps(gpu, e.game, e.res, e.q, e.opts) * (e.opts.fg ? FG_COST : 1) * e.mult);
      const per = raw.map((v, i) => Math.min(v, E[i].capD));
      return {
        gpu, per, rawRatio: Math.min(...raw.map((v, i) => v / E[i].goal)),
        fps: per[0], // um jogo só: fps exibido
        ratio: Math.min(...per.map((v, i) => v / E[i].goal)),
        worst: per.reduce((w, v, i) => (v / E[i].goal < per[w] / E[w].goal ? i : w), 0),
        vramWarning: E.some((e) => vramWarning(gpu, e.res, e.q, e.opts, e.game)),
        goodUpscaler: E.every((e) => e.opts.up === "off" || upscalerFor(gpu, e.game)?.good),
      };
    }).sort((a, b) => a.ratio - b.ratio || a.rawRatio - b.rawRatio); // empate (trava do jogo): o mais fraco primeiro
    const cList = cpus.filter(cpuFilter).map((cpu) => {
      const raw = E.map((e) => cpuFps(cpu, e.game, e.opts) * e.mult);
      const per = raw.map((v, i) => Math.min(v, E[i].capD));
      return {
        cpu, per, fps: per[0], rawRatio: Math.min(...raw.map((v, i) => v / E[i].goal)),
        ratio: Math.min(...per.map((v, i) => v / E[i].goal)),
        worst: per.reduce((w, v, i) => (v / E[i].goal < per[w] / E[w].goal ? i : w), 0),
      };
    }).sort((a, b) => a.ratio - b.ratio || a.rawRatio - b.rawRatio);

    const meets = (x, h) => x.per.every((v, i) => v >= need(E[i], h) * 0.999);
    const wantsGoodUp = E.some((e) => e.opts.up !== "off");
    const pick = (list, ok, strict = true) =>
      list.find((x) => ok(x) && !x.vramWarning && (!wantsGoodUp || !strict || x.goodUpscaler)) ??
      list.find((x) => ok(x) && !x.vramWarning) ??
      list.find((x) => ok(x)) ?? null;

    const tiers = [
      { id: "min", label: "Mínimo", headroom: 1, pairing: 0 },
      { id: "bal", label: "Equilibrado", headroom: 1.2, pairing: 0.85 },
      { id: "top", label: "Com folga", headroom: 1.5, pairing: 1 },
    ].map((t) => {
      const g = pick(gList, (x) => meets(x, t.headroom), t.id !== "min");
      if (!g) return { ...t, gpu: null, cpu: null };
      // Acima do mínimo, evita processadores de 4 núcleos (quedas de fps incomodam)
      const pool = t.pairing ? cList.filter((x) => parseInt(x.cpu.cores, 10) >= 6) : cList;
      // o processador deve acompanhar (pairing ×) o que a placa entrega, sem passar da trava
      const okC = (x) => x.per.every((v, i) => v >= Math.max(need(E[i], t.headroom), Math.min(g.per[i], E[i].capD) * t.pairing) * 0.999);
      const c = pick(pool, okC) ?? pick(pool, (x) => meets(x, t.headroom)) ?? pick(cList, (x) => meets(x, t.headroom));
      if (!c) return { ...t, gpu: null, cpu: null };
      const est = E.map((e) => estimate({ gpu: g.gpu, cpu: c.cpu, game: e.game, res: e.res, q: e.q, opts: e.opts }));
      return { ...t, gpu: g.gpu, cpu: c.cpu, est: est[0], ests: est };
    });
    const seen = new Set();
    const uniqueTiers = tiers.filter((t) => {
      if (!t.gpu) return t.id === "min";
      const k = t.gpu.id + "|" + t.cpu.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const bestG = gList.at(-1), bestC = cList.at(-1);
    return {
      entries: E, opts: E[0]?.opts,
      capped: E.some((e) => e.target > e.capD),
      reachable: E.map((e, i) => Math.min(e.capD, bestG?.per[i] ?? 0, bestC?.per[i] ?? 0)),
      gpus: gList, cpus: cList, excluded, tiers: uniqueTiers,
    };
  }

  /** Atalho para um jogo só (mantém o formato antigo: reachable é número). */
  function recommend({ game, res, q, target, opts = {}, gpuFilter, cpuFilter }) {
    const r = recommendMulti({ entries: [{ game, res, q, target }], opts, gpuFilter, cpuFilter });
    return { ...r, target, reachable: r.reachable[0], prepared: prepare(game) };
  }

  return {
    gpus, cpus, games, gpuById, cpuById,
    suite, suitePx, rtRatio, effectiveOpts, prepare, fitCpu, gpuFps, cpuFps, estimate, recommend, recommendMulti,
    vramWarning, vramNeed, unsupported, rtMode, errorBand,
    upscalerFor, framegenFor, gameTech,
  };
}
