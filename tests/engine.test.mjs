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
      assert.equal(r.fps.length, 6, `${game.id}/${r.gpu}: esperava 6 valores`);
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
          assert.ok(Number.isFinite(v) && v > 0, `${game.id} ${gpu.id} ${res} ${q}: ${v}`);
          assert.ok(v <= prevQ + 1e-9, `${game.id} ${gpu.id} ${res}: qualidade maior deu mais fps`);
          prevQ = v;
        }
        const ultra = engine.gpuFps(gpu, game, res, "ultra");
        assert.ok(ultra <= prevRes * 1.02, `${game.id} ${gpu.id}: resolução maior deu mais fps (${res})`);
        prevRes = ultra;
      }
    }
  }
});

test("reproduz as próprias medições (erro médio < 12%)", () => {
  const errs = [];
  for (const game of data.games) {
    for (const r of game.refs) {
      const gpu = engine.gpuById.get(r.gpu);
      const pairs = [["1080", "ultra", r.fps[3]], ["1440", "ultra", r.fps[4]], ["2160", "ultra", r.fps[5]]];
      for (const [res, q, real] of pairs) {
        if (real == null) continue;
        const est = Math.min(engine.gpuFps(gpu, game, res, q), game.fpsCap ?? Infinity);
        errs.push(Math.abs(est - real) / real);
      }
    }
  }
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  console.log(`  erro médio nas medições: ${(mean * 100).toFixed(1)}% (${errs.length} pontos)`);
  assert.ok(mean < 0.12, `erro médio alto: ${(mean * 100).toFixed(1)}%`);
});

test("validação cruzada: prevê uma placa sem usar a medição dela (erro médio < 20%)", () => {
  // Para jogos com 3+ placas medidas, tira uma de cada vez e tenta prever.
  const errs = [];
  for (const game of data.games.filter((g) => g.refs.length >= 3)) {
    for (let i = 0; i < game.refs.length; i++) {
      const left = game.refs[i];
      const sub = createEngine({ ...data, games: [{ ...game, refs: game.refs.filter((_, j) => j !== i) }] });
      const g = sub.games[0];
      const gpu = sub.gpuById.get(left.gpu);
      const pairs = [["1080", "ultra", left.fps[3]], ["1440", "ultra", left.fps[4]], ["2160", "ultra", left.fps[5]]];
      for (const [res, q, real] of pairs) {
        if (real == null) continue;
        errs.push(Math.abs(sub.gpuFps(gpu, g, res, q) - real) / real);
      }
    }
  }
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  console.log(`  erro médio fora da amostra: ${(mean * 100).toFixed(1)}% (${errs.length} pontos)`);
  assert.ok(mean < 0.2, `erro fora da amostra alto: ${(mean * 100).toFixed(1)}%`);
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
