/* ============================================================
   Contract audit (v0.9.2) — sentinelas e mutabilidade documentados.
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as Public from "../index.js";
import OreDrop from "../src/world/oreDrop.js";
import Timers from "../src/scheduling/timers.js";
import Items from "../src/items/items.js";
import { system } from "@minecraft/server";

describe("Public exports (index.js)", () => {
  test("superfície esperada, sem state/isConfigured", () => {
    const keys = Object.keys(Public).sort();
    assert.deepEqual(keys, [
      "Blocks", "Bridge", "Conditions", "Durability", "Inventory",
      "Items", "Logger", "OreDrop", "Players", "Queue", "Registries", "Timers", "configure"
    ].sort());
    assert.equal("state" in Public, false);
    assert.equal("isConfigured" in Public, false);
  });
});

describe("Sentinelas deliberados", () => {
  test("OreDrop.System.get inexistente → undefined", () => {
    assert.equal(OreDrop.System.get("no:such"), undefined);
    assert.equal(OreDrop.System.has("no:such"), false);
  });

  test("OreDrop.System.all/get devolvem cópias", () => {
    OreDrop.System.register("contract:ore", { item: "contract:raw", quantity: 1 });
    const a = OreDrop.System.all();
    a["contract:ore"].quantity = 99;
    assert.equal(OreDrop.System.get("contract:ore").quantity, 1);
    const g = OreDrop.System.get("contract:ore");
    g.quantity = 42;
    assert.equal(OreDrop.System.get("contract:ore").quantity, 1);
    OreDrop.System.unregister("contract:ore");
  });

  test("Timers.for(target).get nunca setado → Infinity", () => {
    system.currentTick = 10;
    assert.equal(Timers.for({ id: "contract-t" }).get("never"), Infinity);
  });

  test("Items.silkTouchDrop id inválido → false", () => {
    assert.equal(Items.silkTouchDrop(""), false);
    assert.equal(Items.silkTouchDrop("semdois pontos"), false);
  });
});

describe("OreDrop Status/Reason frozen", () => {
  test("não aceita mutação de chaves", () => {
    assert.throws(() => { OreDrop.Status.SUCCESS_LOOT = "x"; });
    assert.equal(OreDrop.Status.SUCCESS_LOOT, "success_loot");
  });
});

describe("Exports congelados (v0.9.5)", () => {
  test("todo módulo público é Object.freeze, em cada nível de aninhamento", () => {
    for (const [name, mod] of Object.entries(Public)) {
      if (typeof mod !== "object" || mod === null) continue; // configure() é função
      assert.ok(Object.isFrozen(mod), `${name} não está congelado`);
      for (const [key, value] of Object.entries(mod)) {
        if (typeof value === "object" && value !== null) {
          assert.ok(Object.isFrozen(value), `${name}.${key} não está congelado`);
        }
      }
    }
  });

  test("Timers.for(target) devolve uma interface também congelada", () => {
    assert.ok(Object.isFrozen(Timers.for({ id: "contract-frozen" })));
  });
});

describe("Bridge — contrato público (v0.9.7)", () => {
  test("superfície exata: channel + Sync, nada além", async () => {
    const { default: Bridge } = await import("../src/integration/bridge.js");
    assert.deepEqual(Object.keys(Bridge).sort(), ["Sync", "channel"]);
    assert.deepEqual(Object.keys(Bridge.channel).sort(), ["all", "broadcast", "get", "has", "register", "unregister"]);
    assert.deepEqual(Object.keys(Bridge.Sync).sort(), ["publish", "request", "respond", "subscribe", "unrespond"]);
  });

  test("congelado em todos os níveis", async () => {
    const { default: Bridge } = await import("../src/integration/bridge.js");
    assert.equal(Object.isFrozen(Bridge), true);
    assert.equal(Object.isFrozen(Bridge.channel), true);
    assert.equal(Object.isFrozen(Bridge.Sync), true);
    assert.throws(() => { Bridge.channel.broadcast = () => {}; }, TypeError);
  });

  test("nomes removidos na 0.9.7 não existem (sem aliases)", async () => {
    const { default: Bridge } = await import("../src/integration/bridge.js");
    assert.equal(Bridge.OreDrop, undefined);
    assert.equal(Bridge.Items, undefined);
    assert.equal(Bridge.channel.subscribe, undefined);
  });

  test("sentinelas: get inexistente → [], has inexistente → false, unregister inexistente → false", async () => {
    const { default: Bridge } = await import("../src/integration/bridge.js");
    assert.deepEqual(Bridge.channel.get("contract:none"), []);
    assert.equal(Bridge.channel.has("contract:none"), false);
    assert.equal(Bridge.channel.unregister("contract:none", () => {}), false);
    assert.equal(Bridge.Sync.unrespond("contract:none", () => {}), false);
  });
});

describe("Items.name — contrato público (v0.9.7)", () => {
  test("superfície: register, format, all, merge", () => {
    assert.deepEqual(Object.keys(Items.name).sort(), ["all", "format", "merge", "register"]);
  });
});

describe("Registries — contrato público", () => {
  test("superfície exata: of, kinds, types", async () => {
    const { default: Registries } = await import("../src/registries/registries.js");
    assert.deepEqual(Object.keys(Registries).sort(), ["kinds", "of", "types"]);
    assert.equal(Object.isFrozen(Registries), true);
    assert.deepEqual(Registries.kinds().sort(), ["component", "event", "loop", "player"]);
  });

  test("handles congelados e estáveis (mesma referência)", async () => {
    const { default: Registries } = await import("../src/registries/registries.js");
    const handle = Registries.of("loop");
    assert.equal(Registries.of("loop"), handle);
    assert.equal(Object.isFrozen(handle), true);
    assert.deepEqual(Object.keys(handle).sort(), ["get", "has", "keys", "kind", "qualify", "register", "types", "unregister"]);
    const scoped = Registries.of("loop", "player");
    assert.equal(Registries.of("loop", "player"), scoped);
    assert.equal(Object.isFrozen(scoped), true);
    assert.deepEqual(Object.keys(scoped).sort(), ["get", "has", "keys", "kind", "qualify", "register", "type", "unregister"]);
  });
});
