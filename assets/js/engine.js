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
// • Ray tracing: aplica a perda média de cada placa na suíte de RT do Tom's.
// • Limite do processador (CPU): fps máximo que o jogo entrega com o CPU mais
//   rápido (cpuCap) × índice de jogos do processador (9850X3D = 100).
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
const Q_ORDER = ["low", "medium", "high", "ultra"];
const UPSCALE_COST = 0.9; // custo de reconstruir a imagem (DLSS/FSR/XeSS)
const FG_COST = 0.9; // a geração de quadros também consome um pouco da placa
const RES_BY_ID = Object.fromEntries(RESOLUTIONS.map((r) => [r.id, r]));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const L = Math.log;
const wGeomean = (xs) => Math.exp(xs.reduce((s, x) => s + L(x.v) * x.w, 0) / xs.reduce((s, x) => s + x.w, 0));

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
    // preenche resoluções sem dado interpolando entre as vizinhas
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
    // 720p: na prática o jogo pesa como em 1080p, a não ser que haja medição
    if (factor["720"] == null) factor["720"] = factor["1080"];

    const p = { game, quality, factor, points: pts, gpusMeasured: new Set(pts.map((x) => x.gpu.id)).size };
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

  /**
   * Limite de fps imposto pela placa. opts: { up: "off"|"q"|"b"|"p", rt: bool }.
   * Retorna null se a placa não suporta o pedido (ex.: ray tracing sem hardware).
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
    // Resolução maior nunca rende mais que a anterior
    const i = RESOLUTIONS.findIndex((r) => r.id === res);
    if (i > 0) {
      const prev = gpuFps(gpu, game, RESOLUTIONS[i - 1].id, q, opts);
      if (prev != null) v = Math.min(v, prev);
    }
    return v;
  }

  function cpuFps(cpu, game) {
    return game.cpuCap * (cpu.score / 100);
  }

  function vramWarning(gpu, res, q, opts = {}) {
    const heavy = q === "high" || q === "ultra" || opts.rt;
    if (gpu.vram <= 4 && (heavy || res === "1440" || res === "2160")) return true;
    if (gpu.vram <= 6 && heavy && (res === "1440" || res === "2160")) return true;
    if (gpu.vram <= 8 && res === "2160" && heavy) return true;
    if (gpu.vram <= 8 && opts.rt && res === "1440" && q === "ultra") return true;
    return false;
  }

  /** Motivo pelo qual a placa não atende às opções pedidas (ou null). */
  function unsupported(gpu, game, opts = {}) {
    if (game.unsupportedGpus?.includes(gpu.id)) return "não roda este jogo";
    if ((opts.rt && rtMode(game) === "optional" || rtMode(game) === "always") && !gpu.features?.rt) return "sem ray tracing";
    if (opts.fg && (gpu.features?.fg ?? 0) < opts.fg) return `sem geração de quadros ${opts.fg}×`;
    return null;
  }

  /** Remove opções que o jogo não oferece (ex.: Valorant não tem geração de quadros). */
  function effectiveOpts(game, opts = {}) {
    return {
      up: game.tech?.up === false ? "off" : (opts.up || "off"),
      rt: !!opts.rt && rtMode(game) === "optional",
      fg: game.tech?.fg === false ? 0 : (opts.fg || 0),
    };
  }

  /** Estimativa completa para um par CPU + GPU. */
  function estimate({ gpu, cpu, game, res, q, opts = {} }) {
    opts = effectiveOpts(game, opts);
    const why = gpu ? unsupported(gpu, game, opts) : null;
    if (why) return { fps: 0, base: 0, gpuFps: 0, cpuFps: cpu ? cpuFps(cpu, game) : Infinity, limiter: "gpu", unsupported: why };
    const fg = FRAMEGEN.find((f) => f.id === (opts.fg || 0));
    let g = gpu ? gpuFps(gpu, game, res, q, opts) : Infinity;
    if (fg.id) g *= FG_COST;
    const c = cpu ? cpuFps(cpu, game) : Infinity;
    const cap = game.fpsCap ?? Infinity;
    const base = Math.min(g, c, cap);
    const limiter = base === cap && cap < Math.min(g, c) ? "cap" : g <= c ? "gpu" : "cpu";
    return {
      fps: base * fg.mult, base, gpuFps: g, cpuFps: c, limiter, fg: fg.id,
      lowBase: fg.id > 0 && base < 50,
      vramWarning: gpu ? vramWarning(gpu, res, q, opts) : false,
    };
  }

  /**
   * Recomenda placas e processadores para atingir `target` fps (exibidos).
   * Devolve as listas completas (da mais fraca para a mais forte) e três
   * combinações: mínima, equilibrada (+20% de folga) e com folga (+50%).
   */
  function recommend({ game, res, q, target, opts = {}, gpuFilter = () => true, cpuFilter = () => true }) {
    opts = effectiveOpts(game, opts);
    const p = prepare(game);
    const fg = FRAMEGEN.find((f) => f.id === (opts.fg || 0));
    const cap = game.fpsCap ?? Infinity;
    const all = gpus.filter(gpuFilter);
    const excluded = all.filter((g) => unsupported(g, game, opts));
    const gList = all.filter((g) => !unsupported(g, game, opts))
      .map((gpu) => {
        const base = gpuFps(gpu, game, res, q, opts) * (fg.id ? FG_COST : 1);
        return { gpu, fps: base * fg.mult, base, vramWarning: vramWarning(gpu, res, q, opts), goodUpscaler: !!gpu.features?.upscalerGood };
      })
      .sort((a, b) => a.fps - b.fps);
    const cList = cpus.filter(cpuFilter)
      .map((cpu) => ({ cpu, fps: cpuFps(cpu, game) * fg.mult, base: cpuFps(cpu, game) }))
      .sort((a, b) => a.fps - b.fps);

    const reachable = Math.min(cap * fg.mult, gList.at(-1)?.fps ?? 0, cList.at(-1)?.fps ?? 0);
    const wantsGoodUp = opts.up && opts.up !== "off";
    const pick = (list, need, strict = true) =>
      list.find((x) => x.fps >= need && !x.vramWarning && (!wantsGoodUp || !strict || x.goodUpscaler !== false)) ??
      list.find((x) => x.fps >= need && !x.vramWarning) ??
      list.find((x) => x.fps >= need) ?? null;

    // pairing: quanto do potencial da placa o processador deve acompanhar
    const tiers = [
      { id: "min", label: "Mínimo", headroom: 1, pairing: 0 },
      { id: "bal", label: "Equilibrado", headroom: 1.2, pairing: 0.85 },
      { id: "top", label: "Com folga", headroom: 1.5, pairing: 1 },
    ].map((t) => {
      const need = target * t.headroom;
      const g = pick(gList, need, t.id !== "min");
      // Acima do mínimo, evita processadores de 4 núcleos: a média de fps até
      // passa, mas as quedas (1% low) costumam incomodar.
      const pool = t.pairing ? cList.filter((x) => parseInt(x.cpu.cores, 10) >= 6) : cList;
      const c = g && (pick(pool, Math.max(need, Math.min(g.fps, cap * fg.mult) * t.pairing)) ?? pick(pool, need) ?? pick(cList, need));
      if (!g || !c) return { ...t, gpu: null, cpu: null };
      return { ...t, gpu: g.gpu, cpu: c.cpu, est: estimate({ gpu: g.gpu, cpu: c.cpu, game, res, q, opts }) };
    });
    const seen = new Set();
    const uniqueTiers = tiers.filter((t) => {
      if (!t.gpu) return t.id === "min";
      const k = t.gpu.id + "|" + t.cpu.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return { opts, prepared: p, target, capped: target > cap * fg.mult, reachable, gpus: gList, cpus: cList, excluded, tiers: uniqueTiers };
  }

  return {
    gpus, cpus, games, gpuById, cpuById,
    suite, suitePx, rtRatio, effectiveOpts, prepare, gpuFps, cpuFps, estimate, recommend, vramWarning, unsupported, rtMode,
  };
}
