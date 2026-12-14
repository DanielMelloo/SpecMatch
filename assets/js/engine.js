// SpecMatch — motor de estimativa de FPS
//
// Ideia central:
//   fps = mínimo( limite da placa de vídeo , limite do processador , trava do jogo )
//
// • Limite da placa (GPU): média de fps da placa na suíte do Tom's Hardware
//   × "peso" do jogo naquela resolução × multiplicador da qualidade gráfica.
//   O peso do jogo vem de medições reais (data/games.json): se uma RTX 4070
//   faz 157 fps num jogo e 111 fps na média da suíte, o jogo pesa 1,41×.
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
const Q_INDEX = { low: 0, medium: 1, high: 2, ultra: 3 };
// Multiplicadores padrão em relação ao Ultra (usados só quando o jogo não tem medição)
export const DEFAULT_QUALITY = { low: 2.0, medium: 1.55, high: 1.25, ultra: 1 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const geomean = (xs) => Math.exp(xs.reduce((s, x) => s + Math.log(x), 0) / xs.length);

export function createEngine({ gpus, cpus, games }) {
  const gpuById = new Map(gpus.map((g) => [g.id, g]));
  const cpuById = new Map(cpus.map((c) => [c.id, c]));
  const prepared = new Map();

  /** fps médio da placa na suíte de referência, na resolução pedida (Ultra). */
  function suite(gpu, res) {
    if (res === "720") {
      // Extrapola pelo próprio comportamento da placa entre 1080p e 1440p
      const k = Math.log(gpu.fps["1080"] / gpu.fps["1440"]) / Math.log(RESOLUTIONS[2].px / RESOLUTIONS[1].px);
      const a = clamp(k, 0.25, 1);
      return gpu.fps["1080"] * Math.pow(RESOLUTIONS[1].px / RESOLUTIONS[0].px, a);
    }
    return gpu.fps[res];
  }

  function prepare(game) {
    if (prepared.has(game.id)) return prepared.get(game.id);
    const refs = game.refs.map((r) => {
      const gpu = gpuById.get(r.gpu);
      if (!gpu) throw new Error(`Jogo ${game.id}: placa de referência desconhecida "${r.gpu}"`);
      return { gpu, fps: r.fps };
    });

    // 1) Multiplicadores de qualidade, medidos na placa mais fraca que tenha
    //    o dado (é a menos limitada pelo processador nos presets leves).
    const quality = { ultra: 1 };
    for (const q of ["high", "medium", "low"]) {
      const i = Q_INDEX[q];
      const cands = refs.filter((r) => r.fps[i] != null && r.fps[3] != null).sort((a, b) => suite(a.gpu, "1080") - suite(b.gpu, "1080"));
      quality[q] = cands.length ? cands[0].fps[i] / cands[0].fps[3] : (game.quality?.[q] ?? DEFAULT_QUALITY[q]);
    }
    // Garante ordem coerente: baixa ≥ média ≥ alta ≥ ultra
    quality.high = Math.max(1, quality.high);
    quality.medium = Math.max(quality.high, quality.medium);
    quality.low = Math.max(quality.medium, quality.low);

    // 2) Peso do jogo por resolução
    const factor = {};
    const f1080 = [];
    for (const r of refs) {
      // usa o Ultra; se não houver, converte o preset mais alto disponível
      let ultraEq = null;
      for (const q of ["ultra", "high", "medium", "low"]) {
        const v = r.fps[Q_INDEX[q]];
        if (v != null) { ultraEq = v / quality[q]; break; }
      }
      if (ultraEq != null) f1080.push(ultraEq / suite(r.gpu, "1080"));
    }
    factor["1080"] = f1080.length ? geomean(f1080) : 1;
    const f1440 = refs.filter((r) => r.fps[4] != null).map((r) => r.fps[4] / suite(r.gpu, "1440"));
    const f2160 = refs.filter((r) => r.fps[5] != null).map((r) => r.fps[5] / suite(r.gpu, "2160"));
    factor["1440"] = f1440.length ? geomean(f1440)
      : f2160.length ? Math.sqrt(factor["1080"] * geomean(f2160)) // interpola entre 1080p e 4K
      : factor["1080"];
    factor["2160"] = f2160.length ? geomean(f2160) : factor["1440"];
    factor["720"] = factor["1080"];

    const p = { game, quality, factor, refs };
    prepared.set(game.id, p);
    return p;
  }

  function gpuFps(gpu, game, res, q) {
    const p = prepare(game);
    const v = suite(gpu, res) * p.factor[res] * p.quality[q];
    // Resolução maior nunca pode render mais que a anterior
    const i = RESOLUTIONS.findIndex((r) => r.id === res);
    return i > 0 ? Math.min(v, gpuFps(gpu, game, RESOLUTIONS[i - 1].id, q)) : v;
  }

  function cpuFps(cpu, game) {
    return game.cpuCap * (cpu.score / 100);
  }

  function vramWarning(gpu, res, q) {
    const heavy = q === "high" || q === "ultra";
    if (gpu.vram <= 4 && (heavy || res === "1440" || res === "2160")) return true;
    if (gpu.vram <= 6 && heavy && (res === "1440" || res === "2160")) return true;
    if (gpu.vram <= 8 && res === "2160" && heavy) return true;
    return false;
  }

  /** Estimativa completa para um par CPU + GPU. */
  function estimate({ gpu, cpu, game, res, q }) {
    const g = gpu ? gpuFps(gpu, game, res, q) : Infinity;
    const c = cpu ? cpuFps(cpu, game) : Infinity;
    const cap = game.fpsCap ?? Infinity;
    const fps = Math.min(g, c, cap);
    const limiter = fps === cap && cap < Math.min(g, c) ? "cap" : g <= c ? "gpu" : "cpu";
    return { fps, gpuFps: g, cpuFps: c, limiter, vramWarning: gpu ? vramWarning(gpu, res, q) : false };
  }

  /**
   * Recomenda placas e processadores para atingir `target` fps.
   * Devolve as listas completas (ordenadas da mais fraca para a mais forte)
   * e três combinações: mínima, equilibrada (+20% de folga) e com folga (+50%).
   */
  function recommend({ game, res, q, target, gpuFilter = () => true, cpuFilter = () => true }) {
    const p = prepare(game);
    const gList = gpus.filter(gpuFilter)
      .map((gpu) => ({ gpu, fps: gpuFps(gpu, game, res, q), vramWarning: vramWarning(gpu, res, q) }))
      .sort((a, b) => a.fps - b.fps);
    const cList = cpus.filter(cpuFilter)
      .map((cpu) => ({ cpu, fps: cpuFps(cpu, game) }))
      .sort((a, b) => a.fps - b.fps);

    const cap = game.fpsCap ?? Infinity;
    const reachable = Math.min(cap, gList.at(-1)?.fps ?? 0, cList.at(-1)?.fps ?? 0);
    const pick = (list, need) => list.find((x) => x.fps >= need && !x.vramWarning) ?? list.find((x) => x.fps >= need) ?? null;

    // pairing: quanto do potencial da placa o processador deve conseguir acompanhar
    const tiers = [
      { id: "min", label: "Mínimo", headroom: 1, pairing: 0 },
      { id: "bal", label: "Equilibrado", headroom: 1.2, pairing: 0.85 },
      { id: "top", label: "Com folga", headroom: 1.5, pairing: 1 },
    ].map((t) => {
      const need = target * t.headroom;
      const g = pick(gList, need);
      // Nos níveis acima do mínimo, evita processadores de 4 núcleos: a média
      // de fps até passa, mas as quedas (1% low) costumam incomodar.
      const pool = t.pairing ? cList.filter((x) => parseInt(x.cpu.cores, 10) >= 6) : cList;
      const c = g && (pick(pool, Math.max(need, Math.min(g.fps, cap) * t.pairing)) ?? pick(pool, need) ?? pick(cList, need));
      if (!g || !c) return { ...t, gpu: null, cpu: null };
      const est = estimate({ gpu: g.gpu, cpu: c.cpu, game, res, q });
      return { ...t, gpu: g.gpu, cpu: c.cpu, est };
    });
    // remove níveis repetidos (quando a mesma combinação serve para vários)
    const seen = new Set();
    const uniqueTiers = tiers.filter((t) => {
      if (!t.gpu) return t.id === "min";
      const k = t.gpu.id + "|" + t.cpu.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return {
      prepared: p,
      target,
      capped: target > cap,
      reachable,
      gpus: gList,
      cpus: cList,
      tiers: uniqueTiers,
    };
  }

  return {
    gpus, cpus, games, gpuById, cpuById,
    suite, prepare, gpuFps, cpuFps, estimate, recommend, vramWarning,
  };
}
