/* ============================================================
   Items.name.all / Items.name.merge — registro de namespaces (v0.9.7)
   ------------------------------------------------------------
   `all()` é o snapshot serializável; `merge(entries)` aplica um lote
   vindo de outro addon sem sobrescrever valor local divergente. O
   transporte entre addons é `Bridge.Sync` (testado no final).

   Inspeciona o registro por `Items.name.all()` — `Items.name.format()`
   depende de `localizationKey` no formato `"tile.namespace:..."`, que
   o stub de ItemStack deste ambiente de teste não gera.
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import Bridge from "../src/integration/bridge.js";
import Items from "../src/items/items.js";

function entryFor(prefix) {
  return Items.name.all().find(([k]) => k === prefix);
}

function captureLogger() {
  const original = { warn: console.warn, error: console.error, log: console.log };
  let warn = 0;
  let error = 0;
  console.warn = () => { warn++; };
  console.error = () => { error++; };
  console.log = () => {};
  return {
    counts: () => ({ warn, error }),
    restore() {
      console.warn = original.warn;
      console.error = original.error;
      console.log = original.log;
    }
  };
}

describe("Items.name.all", () => {
  test("devolve pares [prefix, replacement] ordenados por prefixo", () => {
    Items.name.register("zzz-snap:", "Zzz.tile.");
    Items.name.register("aaa-snap:", "Aaa.tile.");
    const pairs = Items.name.all().filter(([k]) => k === "zzz-snap:" || k === "aaa-snap:");
    assert.deepEqual(pairs, [["aaa-snap:", "Aaa.tile."], ["zzz-snap:", "Zzz.tile."]]);
  });

  test("é serializável e é uma cópia (mutar o retorno não afeta o registro)", () => {
    Items.name.register("serial-test:", "Serial.tile.");
    const snap = Items.name.all();
    assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap);
    snap.length = 0;
    assert.ok(entryFor("serial-test:"));
  });

  test("é uma referência estável (serve de getSnapshot do Bridge.Sync)", () => {
    assert.equal(Items.name.all, Items.name.all);
    assert.equal(Object.isFrozen(Items.name), true);
  });
});

describe("Items.name.merge", () => {
  test("prefixo novo é registrado", () => {
    Items.name.merge([["merge-new:", "MergeNew.tile."]]);
    assert.deepEqual(entryFor("merge-new:"), ["merge-new:", "MergeNew.tile."]);
  });

  test("mesmo prefixo, mesmo valor: idempotente, sem warning", () => {
    Items.name.register("same-val:", "Same.tile.");
    const cap = captureLogger();
    Items.name.merge([["same-val:", "Same.tile."]]);
    cap.restore();
    assert.equal(cap.counts().warn, 0);
    assert.deepEqual(entryFor("same-val:"), ["same-val:", "Same.tile."]);
  });

  test("mesmo prefixo, valor diferente: mantém o local, emite 1 warning", () => {
    Items.name.register("diff-val:", "Local.tile.");
    const cap = captureLogger();
    Items.name.merge([["diff-val:", "Remote.tile."]]);
    cap.restore();
    assert.equal(cap.counts().warn, 1);
    assert.deepEqual(entryFor("diff-val:"), ["diff-val:", "Local.tile."]);
  });

  test("múltiplas entradas válidas de uma vez são todas aplicadas", () => {
    Items.name.merge([["multi-a:", "MultiA.tile."], ["multi-b:", "MultiB.tile."], ["multi-c:", "MultiC.tile."]]);
    for (const [k, v] of [["multi-a:", "MultiA.tile."], ["multi-b:", "MultiB.tile."], ["multi-c:", "MultiC.tile."]]) {
      assert.deepEqual(entryFor(k), [k, v]);
    }
  });

  test("argumento que não é array lança TypeError", () => {
    for (const bad of [null, undefined, {}, "x", 1]) {
      assert.throws(() => Items.name.merge(bad), /^TypeError: Items\.name\.merge\(\): "entries"/);
    }
  });

  test("entrada inválida é isolada: logada e descartada, as válidas entram", () => {
    const cap = captureLogger();
    Items.name.merge([
      ["valid-1:", "Valid1.tile."],
      ["sem-replacement:"],
      [123, "tipo-errado:"],
      ["", "prefixo-vazio"],
      ["valid-2:", "Valid2.tile."],
      null
    ]);
    cap.restore();
    assert.equal(cap.counts().error, 4);
    assert.deepEqual(entryFor("valid-1:"), ["valid-1:", "Valid1.tile."]);
    assert.deepEqual(entryFor("valid-2:"), ["valid-2:", "Valid2.tile."]);
    assert.equal(entryFor("sem-replacement:"), undefined);
  });
});

describe("Items.name ↔ Bridge.Sync (composição)", () => {
  const CHANNEL = "test:item_namespaces";

  test("publish(all) + subscribe(merge): estado chega e é aplicado", () => {
    Items.name.register("sync-a:", "SyncA.tile.");
    Bridge.Sync.publish(CHANNEL, Items.name.all);

    // Simula o outro addon: remove o que ele ainda não conhece não é
    // possível no mesmo processo, então verificamos o payload recebido
    // e a aplicação de um lote remoto novo.
    const received = [];
    Bridge.Sync.subscribe(CHANNEL, (data) => { received.push(data); Items.name.merge(data); });
    assert.ok(received[received.length - 1].some(([k, v]) => k === "sync-a:" && v === "SyncA.tile."));

    Bridge.channel.broadcast(CHANNEL, [["sync-remote:", "SyncRemote.tile."]]);
    assert.deepEqual(entryFor("sync-remote:"), ["sync-remote:", "SyncRemote.tile."]);
  });

  test("Items.name.merge direto como handler: payload inválido não derruba o listener", () => {
    const ch = "test:item_namespaces_direct";
    Bridge.channel.register(ch, Items.name.merge);
    const cap = captureLogger();
    Bridge.channel.broadcast(ch, { not: "an array" }); // TypeError dentro do handler → logado pelo Bridge
    cap.restore();
    assert.equal(cap.counts().error, 1);
    Bridge.channel.broadcast(ch, [["direct-ok:", "Direct.tile."]]);
    assert.deepEqual(entryFor("direct-ok:"), ["direct-ok:", "Direct.tile."]);
    Bridge.channel.unregister(ch, Items.name.merge);
  });
});
