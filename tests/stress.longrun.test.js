/* ============================================================
   Stress & long-run stability (v0.9.3)
   Proxies de estado interno via API pública + stub _handlerCount.
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { system } from "@minecraft/server";
import Bridge from "../src/integration/bridge.js";
import Queue from "../src/scheduling/taskQueue.js";
import Timers from "../src/scheduling/timers.js";
import OreDrop from "../src/world/oreDrop.js";
import Items from "../src/items/items.js";
import Blocks from "../src/world/blocks.js";
import Durability from "../src/items/durability.js";
import Inventory from "../src/player/inventory.js";
import Conditions from "../src/core/conditions.js";
import Logger from "../src/core/logger.js";
import { configure } from "../config.js";

const N = 10000;
const CYCLES = 3;

function drainQueue(maxTicks = 20000) {
  const cb = system._intervalCallbacks.find(fn => fn.toString().includes("pending") || true);
  // Todas as callbacks de runInterval; a do Queue processa até perTick
  let guard = 0;
  while (Queue.pendingCount() > 0 && guard < maxTicks) {
    for (const fn of system._intervalCallbacks) {
      try { fn(); } catch { /* */ }
    }
    guard++;
  }
}

function scriptListeners() {
  return system.afterEvents.scriptEventReceive._handlerCount();
}

function createMutableBag(size = 36) {
  const slots = new Map();
  return {
    size,
    getItem(s) { return slots.has(s) ? slots.get(s) : undefined; },
    setItem(s, item) { if (item == null) slots.delete(s); else slots.set(s, item); }
  };
}

function makePlayer(id, bag) {
  return {
    id,
    dimension: { id: "minecraft:overworld" },
    location: { x: 0, y: 64, z: 0 },
    getGameMode: () => "Survival",
    getComponent(name) {
      if (name.includes("inventory")) return { container: bag };
      if (name.includes("equippable")) return { setEquipment() {}, getEquipment() {} };
      return undefined;
    }
  };
}

function durable(typeId, damage = 0) {
  const d = { damage, maxDurability: 100 };
  return {
    typeId, amount: 1, maxAmount: 1, nameTag: null, keepOnDeath: false, lockMode: "none",
    getComponent(n) {
      if (n.includes("durability")) return d;
      return undefined;
    },
    _d: d
  };
}

describe("Stress: Bridge listeners & handlers", () => {
  test("10k messages, many channels — 1 global listener", () => {
    // instala dispatcher na 1ª subscription
    Bridge.channel.register("stress:warmup", () => {});
    assert.equal(scriptListeners(), 1, "exatamente 1 listener global após install");

    const channels = 100;
    const received = { n: 0 };
    for (let c = 0; c < channels; c++) {
      const ch = `stress:ch_${c}`;
      const h = () => { received.n++; };
      Bridge.channel.register(ch, h);
      assert.throws(() => Bridge.channel.register(ch, h), TypeError); // same ref — rejeitado
      Bridge.channel.register(ch, () => { received.n++; }); // second handler
    }

    for (let i = 0; i < 10000; i++) {
      Bridge.channel.broadcast(`stress:ch_${i % channels}`, { i });
    }
    system.sendScriptEvent("stress:ch_0", "not-json{{{");
    system.sendScriptEvent("stress:ch_0", "");

    assert.equal(scriptListeners(), 1, "sem listeners globais extras");
    // 2 handlers por canal (o duplicado foi rejeitado): 10k broadcasts × 2.
    assert.equal(received.n, 20000);
  });

  test("handler throw isola demais", () => {
    const ok = { n: 0 };
    Bridge.channel.register("stress:iso", () => { throw new Error("boom"); });
    Bridge.channel.register("stress:iso", () => { ok.n++; });
    Bridge.channel.broadcast("stress:iso", { a: 1 });
    assert.equal(ok.n, 1);
  });
});

describe("Stress: Queue 10k × cycles", () => {
  test("enqueue/drain cycles — pending volta a 0", () => {
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      let ran = 0;
      for (let i = 0; i < N; i++) {
        Queue.enqueue(() => { ran++; });
      }
      assert.equal(Queue.pendingCount(), N);
      // force high throughput
      for (let t = 0; t < Math.ceil(N / 1) + 5; t++) {
        for (const fn of system._intervalCallbacks) {
          try { fn(); } catch { /* */ }
        }
        if (Queue.pendingCount() === 0) break;
      }
      // remaining may exist if perTick low — keep draining
      drainQueue();
      assert.equal(Queue.pendingCount(), 0, `cycle ${cycle} residual`);
      assert.equal(ran, N);
      // throwing tasks
      Queue.enqueue(() => { throw new Error("x"); });
      drainQueue();
      assert.equal(Queue.pendingCount(), 0);
    }
  });
});

describe("Stress: Timers create/clear cycles", () => {
  test("10k set/clear — sem residual", () => {
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      const t = Timers.for({ id: `tgt-${cycle}` });
      for (let i = 0; i < N; i++) {
        t.reset(`k-${i}`);
      }
      for (let i = 0; i < N; i++) {
        assert.equal(t.has(`k-${i}`), true);
        t.clear(`k-${i}`);
      }
      for (let i = 0; i < 100; i++) {
        assert.equal(t.has(`k-${i}`), false);
        assert.equal(t.get(`gone-${i}`), Infinity);
      }
      t.clearAll();
    }
  });
});

describe("Stress: OreDrop registry cycles", () => {
  test("register/query/unregister × cycles", () => {
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      for (let i = 0; i < 1000; i++) {
        OreDrop.System.register(`stress:ore_${cycle}_${i}`, {
          item: `stress:raw_${i}`,
          quantity: 1
        });
      }
      for (let i = 0; i < 10000; i++) {
        const id = `stress:ore_${cycle}_${i % 1000}`;
        assert.equal(OreDrop.System.has(id), true);
        assert.ok(OreDrop.System.get(id));
      }
      const all = OreDrop.System.all();
      assert.equal(Object.keys(all).filter(k => k.startsWith(`stress:ore_${cycle}_`)).length, 1000);
      all[`stress:ore_${cycle}_0`].quantity = 999;
      assert.equal(OreDrop.System.get(`stress:ore_${cycle}_0`).quantity, 1);

      for (let i = 0; i < 500; i++) {
        OreDrop.System.unregister(`stress:ore_${cycle}_${i}`);
      }
      assert.equal(OreDrop.System.has(`stress:ore_${cycle}_0`), false);
      assert.equal(OreDrop.System.get(`stress:ore_${cycle}_0`), undefined);

      for (let i = 500; i < 1000; i++) {
        OreDrop.System.unregister(`stress:ore_${cycle}_${i}`);
      }
      assert.equal(
        Object.keys(OreDrop.System.all()).filter(k => k.startsWith(`stress:ore_${cycle}_`)).length,
        0
      );
    }
  });
});

describe("Stress: Items/Blocks inspection", () => {
  test("10k getComponent", () => {
    const block = {
      typeId: "minecraft:iron_ore",
      getComponent(name) {
        if (name === "custom:ore") {
          return { customComponentParameters: { params: { item: "x", quantity: 1 } } };
        }
        return undefined;
      }
    };
    for (let i = 0; i < N; i++) {
      assert.equal(Blocks.getComponent(block, "missing"), undefined);
      const p = Blocks.getComponent(block, "custom:ore");
      assert.equal(p.item, "x");
      const stack = { typeId: "minecraft:stone", getComponent() { return undefined; } };
      assert.equal(Items.getComponent(stack, "minecraft:durability"), undefined);
    }
    // repeated same formatNameId — cache stabilizes
    Items.name.register("stress:", "Stress.");
    for (let i = 0; i < N; i++) {
      Items.name.format("stress:foo");
      Items.name.format("unknown:bar");
    }
  });
});

describe("Stress: Inventory + Durability cycles", () => {
  test("mutation cycles with live revalidation", () => {
    const bag = createMutableBag();
    const player = makePlayer("stress-inv", bag);
    const inv = Inventory.getInventory(player);
    inv.clearCache();

    for (let cycle = 0; cycle < CYCLES; cycle++) {
      for (let s = 0; s < 36; s++) {
        const item = durable(`minecraft:iron_pickaxe`, 0);
        bag.setItem(s, item);
        inv.updateSlot(s, item);
      }
      for (let i = 0; i < 500; i++) {
        const ref = durable("minecraft:iron_pickaxe", 0);
        Durability.damageInInventory(player, ref, 1, { slot: i % 36, sync: true });
      }
      // replace all
      for (let s = 0; s < 36; s++) {
        bag.setItem(s, null);
        inv.updateSlot(s, null);
      }
      assert.equal(
        Durability.damageInInventory(player, durable("minecraft:iron_pickaxe"), 1, { sync: true }),
        false
      );
      inv.clearCache();
    }
  });
});

describe("Stress: Conditions + Logger", () => {
  test("10k condition matches + quiet logger", () => {
    const cond = Conditions.and(
      Conditions.item.typeId("minecraft:diamond"),
      Conditions.or(Conditions.item.amount(1), Conditions.always())
    );
    const item = {
      typeId: "minecraft:diamond",
      amount: 2,
      getComponent() { return undefined; }
    };
    for (let i = 0; i < N; i++) {
      assert.equal(Conditions.matches(cond, item), true);
    }
    for (let i = 0; i < 1000; i++) {
      Logger.debug("noise", i);
    }
  });
});

describe("Stress: full lifecycle cycle ×3", () => {
  test("register → use → clear → repeat", () => {
    const listeners0 = scriptListeners();
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      try {
        configure({ addonName: `StressCycle${cycle}`, taskQueue: { perTick: 50 } }, { reconfigure: true });
      } catch {
        configure({ addonName: `StressCycle${cycle}`, taskQueue: { perTick: 50 } }, { reconfigure: true });
      }

      for (let i = 0; i < 100; i++) {
        OreDrop.System.register(`life:ore_${cycle}_${i}`, { item: `life:raw_${i}`, quantity: 1 });
        Timers.for({ id: `life-${cycle}` }).reset(`t${i}`);
        Queue.enqueue(() => {});
      }
      Bridge.channel.broadcast(`life:ch_${cycle}`, { cycle });
      drainQueue();

      for (let i = 0; i < 100; i++) {
        OreDrop.System.unregister(`life:ore_${cycle}_${i}`);
        Timers.for({ id: `life-${cycle}` }).clear(`t${i}`);
      }
      Timers.for({ id: `life-${cycle}` }).clearAll();
      assert.equal(Queue.pendingCount(), 0);
      assert.equal(
        Object.keys(OreDrop.System.all()).filter(k => k.startsWith(`life:ore_${cycle}_`)).length,
        0
      );
    }
    assert.equal(scriptListeners(), listeners0, "listeners estáveis após ciclos");
  });
});
