/* ============================================================
   Athan213-API / tests/integration.bridge-load.test.js
   ------------------------------------------------------------
   Bridge no load inicial do mundo (v0.9.7).

   No primeiro load, o código top-level roda em "early execution":
   `system.sendScriptEvent` (e o `subscribe` de scriptEventReceive)
   lançam por falta de privilégio. O stub simula isso com
   `system._restricted` / `system._restrictHook`. `worldReady` é
   estado do módulo (o worldLoad real dispara uma vez por sessão),
   então cada teste importa uma instância NOVA do bridge.js
   (query string quebra o cache de ESM).
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { system, world } from "@minecraft/server";

let instance = 0;
async function freshBridge() {
  const mod = await import(`../src/integration/bridge.js?fresh=${++instance}`);
  return mod.default;
}

beforeEach(() => {
  system._scriptEvents.length = 0;
  system._restricted = false;
  system._restrictHook = false;
});

describe("Bridge no load inicial (early execution)", () => {
  test("Sync.publish/subscribe no topo do módulo não lançam e entregam no worldLoad", async () => {
    const Bridge = await freshBridge();
    system._restricted = true;
    const got = [];
    let live = { a: 1 };

    assert.doesNotThrow(() => {
      Bridge.Sync.publish("test:early1", () => live);
      Bridge.Sync.subscribe("test:early1", (d) => got.push(d));
    });
    assert.equal(system._scriptEvents.length, 0, "nada enviado enquanto restrito");

    live = { a: 2 }; // snapshot refeito no envio, não congelado na chamada
    system._restricted = false;
    world.afterEvents.worldLoad._emit({});

    assert.ok(got.length >= 1);
    assert.deepEqual(got[got.length - 1], { a: 2 });
  });

  test("a fila preserva a ordem de envio", async () => {
    const Bridge = await freshBridge();
    system._restricted = true;
    for (const n of [1, 2, 3]) Bridge.channel.broadcast("test:early_order", { n });
    system._restricted = false;
    world.afterEvents.worldLoad._emit({});
    const sent = system._scriptEvents
      .filter((e) => e.id === "test:early_order")
      .map((e) => JSON.parse(e.message).data.n);
    assert.deepEqual(sent, [1, 2, 3]);
  });

  test("publicador e assinante em packs diferentes (ordem de carga qualquer) sincronizam após o worldLoad", async () => {
    const Bridge = await freshBridge();
    system._restricted = true;
    const got = [];
    Bridge.Sync.subscribe("test:early_xpack", (d) => got.push(d)); // assinante carregou primeiro
    Bridge.Sync.publish("test:early_xpack", () => ({ ores: 1 }));  // publicador depois
    system._restricted = false;
    world.afterEvents.worldLoad._emit({});
    assert.deepEqual(got.at(-1), { ores: 1 });
  });

  test("listener de scriptEventReceive recusado no load é refeito no worldLoad", async () => {
    const Bridge = await freshBridge();
    system._restrictHook = true;
    const got = [];
    assert.doesNotThrow(() => Bridge.channel.register("test:early_hook", (d) => got.push(d)));
    system._restrictHook = false;
    world.afterEvents.worldLoad._emit({});
    Bridge.channel.broadcast("test:early_hook", { ok: true });
    assert.deepEqual(got, [{ ok: true }]);
  });

  test("erro de uso continua síncrono mesmo durante o load", async () => {
    const Bridge = await freshBridge();
    system._restricted = true;
    const circular = {};
    circular.self = circular;
    assert.throws(() => Bridge.channel.broadcast("test:early_bad", circular), TypeError);
    assert.throws(() => Bridge.Sync.publish("test:early_bad", () => circular), TypeError);
    assert.throws(() => Bridge.channel.broadcast("semcanal", {}), TypeError);
    system._restricted = false;
    world.afterEvents.worldLoad._emit({});
    assert.equal(system._scriptEvents.filter((e) => e.id === "test:early_bad").length, 0);
  });
});

describe("Bridge depois do mundo pronto", () => {
  test("falha de envio com o mundo pronto não é engolida", async () => {
    const Bridge = await freshBridge();
    world.afterEvents.worldLoad._emit({});
    system._restricted = true;
    assert.throws(() => Bridge.channel.broadcast("test:late", { x: 1 }), /privileges/);
  });

  test("com o mundo pronto, envio é imediato (sem fila)", async () => {
    const Bridge = await freshBridge();
    world.afterEvents.worldLoad._emit({});
    Bridge.channel.broadcast("test:now", { n: 1 });
    assert.equal(system._scriptEvents.filter((e) => e.id === "test:now").length, 1);
  });
});
