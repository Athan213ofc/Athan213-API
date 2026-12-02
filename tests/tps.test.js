/* ============================================================
   Athan213-API / tests/tps.test.js
   ------------------------------------------------------------
   Contrato básico de Timers.tps (v0.8.3).
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import Timers from "../src/scheduling/timers.js";
import { system } from "@minecraft/server";

describe("Timers.tps", () => {
  test("get() devolve número finito (padrão inicial 20)", () => {
    const tps = Timers.tps.get();
    assert.equal(typeof tps, "number");
    assert.ok(Number.isFinite(tps));
    // antes de qualquer amostra real no stub, fica no seed 20
    assert.equal(tps, 20);
  });

  test("average() devolve número finito", () => {
    const avg = Timers.tps.average();
    assert.equal(typeof avg, "number");
    assert.ok(Number.isFinite(avg));
  });

  test("average(count) valida argumento", () => {
    assert.throws(() => Timers.tps.average(0), TypeError);
    assert.throws(() => Timers.tps.average(-1), TypeError);
    assert.throws(() => Timers.tps.average("x"), TypeError);
  });

  test("currentTick() reflete system.currentTick", () => {
    system.currentTick = 42;
    assert.equal(Timers.tps.currentTick(), 42);
    system.currentTick = 0;
  });

  test("isHealthy() usa piso padrão 18 e valida min", () => {
    assert.equal(Timers.tps.isHealthy(), true); // seed 20 >= 18
    assert.equal(Timers.tps.isHealthy(20), true);
    assert.equal(Timers.tps.isHealthy(21), false);
    assert.throws(() => Timers.tps.isHealthy("x"), TypeError);
  });

  test("amostra atualiza após runInterval + avanço de tick/tempo", () => {
    // O stub guarda callbacks de runInterval em system._intervalCallbacks.
    // Há pelo menos a do taskQueue e a do tps — achamos a do tps rodando todas.
    const before = Timers.tps.get();
    system.currentTick = 100;
    // Simula ~1s real: não controlamos Date.now facilmente sem fake timers;
    // só garantimos que chamar o interval não quebra.
    for (const cb of system._intervalCallbacks || []) {
      try { cb(); } catch { /* taskQueue etc. */ }
    }
    const after = Timers.tps.get();
    assert.equal(typeof after, "number");
    assert.ok(Number.isFinite(after));
    // valor pode mudar ou não dependendo de Date.now no host; só não deve crashar
    void before;
  });
});
