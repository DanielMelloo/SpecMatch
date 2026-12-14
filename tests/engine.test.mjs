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
