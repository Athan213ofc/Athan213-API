/* ============================================================
   Stress — v0.9.0
   Muitos registros, listeners, timers, tasks.
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Bridge from "../src/integration/bridge.js";
import OreDrop from "../src/world/oreDrop.js";
import Queue from "../src/scheduling/taskQueue.js";
import Timers from "../src/scheduling/timers.js";
import { system } from "@minecraft/server";

function clearOre() {
  for (const id of Object.keys(OreDrop.System.all())) OreDrop.System.unregister(id);
}

describe("Stress: OreDrop registry", () => {
  beforeEach(clearOre);

  test("1000 registros + all() + unregister em massa", () => {
    const N = 1000;
    for (let i = 0; i < N; i++) {
      OreDrop.System.register(`stress:ore_${i}`, { item: `stress:raw_${i}`, quantity: 1 });
    }
    assert.equal(Object.keys(OreDrop.System.all()).length, N);
    for (let i = 0; i < N; i++) {
      assert.equal(OreDrop.System.has(`stress:ore_${i}`), true);
    }
    // duplicado deve falhar
    assert.throws(() => OreDrop.System.register("stress:ore_0", { item: "x", quantity: 1 }), TypeError);
    for (let i = 0; i < N; i++) {
      OreDrop.System.unregister(`stress:ore_${i}`);
    }
    assert.equal(Object.keys(OreDrop.System.all()).length, 0);
  });
});

describe("Stress: Bridge many channels / handlers", () => {
  test("200 canais com 1 handler cada — broadcast isolado", () => {
    const counts = new Map();
    const N = 200;
    for (let i = 0; i < N; i++) {
      const ch = `stress:ch_${i}`;
      counts.set(ch, 0);
      Bridge.channel.register(ch, () => { counts.set(ch, counts.get(ch) + 1); });
    }
    for (let i = 0; i < N; i++) {
      Bridge.channel.broadcast(`stress:ch_${i}`, { i });
    }
    for (let i = 0; i < N; i++) {
      assert.equal(counts.get(`stress:ch_${i}`), 1);
    }
  });

  test("50 handlers no mesmo canal todos recebem", () => {
    let n = 0;
    for (let i = 0; i < 50; i++) {
      Bridge.channel.register("stress:multi", () => { n++; });
    }
    Bridge.channel.broadcast("stress:multi", {});
    assert.equal(n, 50);
  });
});

describe("Stress: Queue many tasks", () => {
  test("500 tasks; uma lança; restantes completam", () => {
    const done = [];
    for (let i = 0; i < 500; i++) {
      const idx = i;
      Queue.enqueue(() => {
        if (idx === 100) throw new Error("boom");
        done.push(idx);
      });
    }
    // processar vários "ticks"
    for (let t = 0; t < 40; t++) {
      for (const cb of system._intervalCallbacks) {
        try { cb(); } catch { /* */ }
      }
    }
    assert.equal(done.length, 499);
    assert.equal(Queue.pendingCount(), 0);
  });
});

describe("Stress: Timers many keys", () => {
  test("2000 timers set/clear sem vazar", () => {
    system.currentTick = 1;
    for (let i = 0; i < 2000; i++) {
      Timers.for({ id: `u${i % 50}` }).reset(`k${i}`);
    }
    for (let i = 0; i < 2000; i++) {
      assert.equal(Timers.for({ id: `u${i % 50}` }).has(`k${i}`), true);
    }
    for (let u = 0; u < 50; u++) {
      Timers.for({ id: `u${u}` }).clearAll();
    }
    for (let i = 0; i < 2000; i++) {
      assert.equal(Timers.for({ id: `u${i % 50}` }).has(`k${i}`), false);
    }
  });
});
