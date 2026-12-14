// Rode com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine, RESOLUTIONS, QUALITIES } from "../assets/js/engine.js";

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const data = { gpus: load("gpus.json").gpus, cpus: load("cpus.json").cpus, games: load("games.json").games };
const engine = createEngine(data);

test("ids únicos e referências válidas", () => {
  for (const key of ["gpus", "cpus", "games"]) {
    const ids = data[key].map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length, `ids repetidos em ${key}`);
  }
  for (const game of data.games) {
    assert.ok(game.refs.length > 0, `${game.id} sem medições`);
    assert.ok(game.cpuCap > 0, `${game.id} sem cpuCap`);
    for (const r of game.refs) {
      assert.ok(engine.gpuById.has(r.gpu), `${game.id}: placa ${r.gpu} não existe em gpus.json`);
      assert.ok(r.fps || r.points, `${game.id}/${r.gpu}: sem fps nem points`);
      if (r.fps) assert.equal(r.fps.length, 6, `${game.id}/${r.gpu}: esperava 6 valores`);
    }
    engine.prepare(game); // não pode lançar erro
  }
});

test("estimativas são números positivos e coerentes", () => {
  for (const game of data.games) {
    for (const gpu of data.gpus) {
      let prevRes = Infinity;
      for (const { id: res } of RESOLUTIONS) {
        let prevQ = Infinity;
        for (const { id: q } of QUALITIES) {
          const v = engine.gpuFps(gpu, game, res, q);
          if (v === null && engine.unsupported(gpu, game)) continue;
          assert.ok(Number.isFinite(v) && v > 0, `${game.id} ${gpu.id} ${res} ${q}: ${v}`);
          assert.ok(v <= prevQ + 1e-9, `${game.id} ${gpu.id} ${res}: qualidade maior deu mais fps`);
          prevQ = v;
        }
        const ultra = engine.gpuFps(gpu, game, res, "ultra");
        if (ultra === null) continue;
        assert.ok(ultra <= prevRes * 1.02, `${game.id} ${gpu.id}: resolução maior deu mais fps (${res})`);
        prevRes = ultra;
      }
    }
  }
});

// Erro de um ponto medido: compara o que o motor estima nas mesmas condições
function pointError(eng, game, p) {
  const est = Math.min(eng.gpuFps(p.gpu, game, p.res, p.q, { up: p.up, rt: p.rt }), game.fpsCap ?? Infinity);
  return Math.abs(est - p.fps) / p.fps;
}

test("reproduz as próprias medições (erro médio < 12%)", () => {
  const errs = [];
  for (const game of data.games) {
    for (const p of engine.prepare(game).points) {
      if (p.q !== "ultra") continue;
      errs.push(pointError(engine, game, p));
    }
  }
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  console.log(`  erro médio nas medições: ${(mean * 100).toFixed(1)}% (${errs.length} pontos)`);
  assert.ok(mean < 0.12, `erro médio alto: ${(mean * 100).toFixed(1)}%`);
});

test("validação cruzada: prevê uma placa sem usar a medição dela (erro médio < 20%)", () => {
  // Para jogos com 3+ placas medidas, tira uma placa de cada vez e tenta prever os pontos dela.
  const errs = [];
  for (const game of data.games) {
    const gpusIn = [...new Set(game.refs.map((r) => r.gpu))];
    if (gpusIn.length < 3) continue;
    for (const left of gpusIn) {
      const sub = createEngine({ ...data, games: [{ ...game, refs: game.refs.filter((r) => r.gpu !== left) }] });
      const g = sub.games[0];
      const leftPts = engine.prepare(game).points.filter((p) => p.gpu.id === left && p.q === "ultra");
      for (const p of leftPts) errs.push(pointError(sub, g, { ...p, gpu: sub.gpuById.get(left) }));
    }
  }
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  console.log(`  erro médio fora da amostra: ${(mean * 100).toFixed(1)}% (${errs.length} pontos)`);
  assert.ok(mean < 0.2, `erro fora da amostra alto: ${(mean * 100).toFixed(1)}%`);
});

test("opções: upscaling aumenta fps, ray tracing reduz, geração de quadros multiplica", () => {
  const game = data.games.find((g) => g.id === "cyberpunk-2077");
  const gpu = engine.gpuById.get("rtx-5070"), cpu = engine.cpuById.get("ryzen-7-9800x3d");
  const nat = engine.estimate({ gpu, cpu, game, res: "1440", q: "ultra" });
  const up = engine.estimate({ gpu, cpu, game, res: "1440", q: "ultra", opts: { up: "q" } });
  const rt = engine.estimate({ gpu, cpu, game, res: "1440", q: "ultra", opts: { rt: true } });
  const fg = engine.estimate({ gpu, cpu, game, res: "1440", q: "ultra", opts: { fg: 4 } });
  assert.ok(up.fps > nat.fps * 1.2, "upscaling deveria render mais");
  assert.ok(rt.fps < nat.fps * 0.8, "ray tracing deveria custar");
  assert.ok(fg.fps > nat.fps * 2.5, "4× deveria multiplicar");
  const gtx = engine.gpuById.get("gtx-1660-super");
  assert.ok(engine.estimate({ gpu: gtx, cpu, game, res: "1080", q: "high", opts: { rt: true } }).unsupported);
  assert.ok(engine.estimate({ gpu: engine.gpuById.get("rtx-4070"), cpu, game, res: "1080", q: "high", opts: { fg: 4 } }).unsupported);
});

test("recomendação atinge a meta pedida", () => {
  const game = data.games.find((g) => g.id === "cyberpunk-2077");
  const r = engine.recommend({ game, res: "1440", q: "high", target: 60 });
  const min = r.tiers[0];
  assert.ok(min.gpu && min.cpu);
  assert.ok(min.est.fps >= 60, `combinação mínima entrega ${min.est.fps}`);
  // a placa mínima deve ser a mais fraca que atinge a meta
  const weaker = r.gpus.filter((x) => x.fps < min.est.gpuFps && x.fps >= 60 && !x.vramWarning);
  assert.equal(weaker.length, 0);
});

test("trava de fps do jogo é respeitada", () => {
  const game = data.games.find((g) => g.id === "gta-v");
  const top = data.gpus[0], cpu = data.cpus[0];
  const e = engine.estimate({ gpu: top, cpu, game, res: "1080", q: "low" });
  assert.ok(e.fps <= 187.5);
  assert.equal(e.limiter, "cap");
});

test("processador: prevê medições de CPU sem usá-las (erro médio < 12%)", () => {
  // Para cada jogo com medições de processador, tira uma CPU de cada vez,
  // recalcula o teto com as outras e compara a previsão com o medido.
  const errs = [];
  const idx = [];
  for (const game of data.games.filter((g) => g.cpuRefs?.length >= 4)) {
    for (const rt of [false, true]) {
      const refs = game.cpuRefs.filter((r) => !!r.rt === rt);
      for (const left of refs) {
        const fit = engine.fitCpu(game, refs.filter((r) => r !== left));
        const cpu = engine.cpuById.get(left.cpu);
        const pred = (rt ? fit.capRt : fit.cap) * (cpu.score / 100) * (cpu.x3d ? fit.x3d : 1);
        errs.push(Math.abs(pred - left.fps) / left.fps);
        // referência: só o índice geral, sem ajuste por jogo
        const plain = median(refs.filter((r) => r !== left).map((r) => r.fps / (engine.cpuById.get(r.cpu).score / 100)));
        idx.push(Math.abs(plain * (cpu.score / 100) - left.fps) / left.fps);
      }
    }
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`  CPU: erro médio ${(mean(errs) * 100).toFixed(1)}% com ajuste por jogo, ${(mean(idx) * 100).toFixed(1)}% só com o índice (${errs.length} pontos)`);
  assert.ok(errs.length >= 30);
  assert.ok(mean(errs) < 0.12);
});
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

test("trava de fps: nenhuma lista ou nível passa da trava do jogo", () => {
  const game = data.games.find((g) => g.id === "apex-legends");
  const r = engine.recommend({ game, res: "1080", q: "low", target: 240 });
  for (const x of [...r.gpus, ...r.cpus]) assert.ok(x.fps <= game.fpsCap + 1e-6, `${x.fps} > trava`);
  for (const t of r.tiers.filter((t) => t.gpu)) assert.ok(t.est.fps <= game.fpsCap + 1e-6);
  // com várias placas empatadas na trava, o "mínimo" é a mais fraca delas
  const capped = engine.recommend({ game, res: "1080", q: "low", target: 300 });
  const t0 = capped.tiers[0].gpu;
  assert.ok(engine.gpuFps(t0, game, "1080", "low") < engine.gpuFps(engine.gpuById.get("rtx-5090"), game, "1080", "low"), `mínimo: ${t0.name}`);
  // meta acima da trava: avisa
  assert.ok(engine.recommend({ game, res: "1080", q: "low", target: 400 }).capped);
});

test("compatibilidade: tecnologia precisa existir no jogo E na placa", () => {
  const cp = data.games.find((g) => g.id === "cyberpunk-2077");
  const val = data.games.find((g) => g.id === "valorant");
  const re4 = data.games.find((g) => g.id === "resident-evil-4");
  const rtx = engine.gpuById.get("rtx-4060"), rx9 = engine.gpuById.get("rx-9070-xt"), rx7 = engine.gpuById.get("rx-7800-xt");
  assert.equal(engine.upscalerFor(rtx, cp).name, "DLSS 4");
  assert.equal(engine.upscalerFor(rx9, cp).name, "FSR 4");
  assert.equal(engine.upscalerFor(rx7, cp).name, "FSR 3");
  assert.equal(engine.upscalerFor(rtx, re4).name, "FSR 3"); // RE4 só tem FSR
  assert.equal(engine.effectiveOpts(val, { fg: 2, up: "q" }).fg, 0);
  assert.equal(engine.effectiveOpts(val, { fg: 2, up: "q" }).up, "off");
  // RTX 30 não tem DLSS FG; só gera quadros se o jogo tiver FSR FG
  const fh5 = data.games.find((g) => g.id === "forza-horizon-5"); // só DLSS FG
  assert.ok(engine.unsupported(engine.gpuById.get("rtx-3070"), fh5, { fg: 2 }));
  assert.ok(!engine.unsupported(engine.gpuById.get("rtx-4070"), fh5, { fg: 2 }));
});

test("vários jogos: a recomendação atende a todos", () => {
  const g = (id) => data.games.find((x) => x.id === id);
  const entries = [
    { game: g("counter-strike-2"), res: "1080", q: "high", target: 240 },
    { game: g("cyberpunk-2077"), res: "1440", q: "high", target: 60 },
  ];
  const r = engine.recommendMulti({ entries });
  const t = r.tiers[0];
  assert.ok(t.gpu && t.cpu);
  t.ests.forEach((e, i) => assert.ok(e.fps >= entries[i].target * 0.999, `${entries[i].game.id}: ${e.fps}`));
});

test("notebook: estimativa existe, é mais fraca que o desktop e tem margem maior", () => {
  const game = data.games.find((x) => x.id === "cyberpunk-2077");
  const lap = engine.gpuById.get("rtx-4060-laptop"), desk = engine.gpuById.get("rtx-4060");
  assert.ok(lap?.laptop);
  assert.ok(engine.gpuFps(lap, game, "1080", "high") < engine.gpuFps(desk, game, "1080", "high"));
  assert.ok(engine.errorBand(lap, game) > engine.errorBand(desk, game));
});
