/* ============================================================
   Integration — Bridge (v0.9.7)
   Registry de handlers/responders, envelope, resync, isolamento
   de erro, ordem de carregamento, composição com OreDrop.
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Bridge from "../src/integration/bridge.js";
import OreDrop from "../src/world/oreDrop.js";
import { system } from "@minecraft/server";

function clearOreRegistry() {
  for (const id of Object.keys(OreDrop.System.all())) {
    OreDrop.System.unregister(id);
  }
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

beforeEach(() => {
  system._scriptEvents.length = 0;
  clearOreRegistry();
});

describe("Bridge.channel — broadcast/register", () => {
  test("broadcast entrega para handler no mesmo canal", () => {
    const received = [];
    Bridge.channel.register("test:chan_a", (data) => received.push(data));
    Bridge.channel.broadcast("test:chan_a", { hello: 1 });
    assert.deepEqual(received, [{ hello: 1 }]);
  });

  test("broadcast manda um envelope v1 no mesmo id do canal", () => {
    Bridge.channel.broadcast("test:chan_env", { x: 1 });
    const sent = system._scriptEvents.filter(e => e.id === "test:chan_env");
    assert.equal(sent.length, 1);
    assert.deepEqual(JSON.parse(sent[0].message), { v: 1, kind: "data", data: { x: 1 } });
  });

  test("valores falsy/primitivos chegam intactos (0, false, null, string)", () => {
    const got = [];
    Bridge.channel.register("test:chan_prim", (d) => got.push(d));
    for (const v of [0, false, null, "", "txt", [1, 2]]) Bridge.channel.broadcast("test:chan_prim", v);
    assert.deepEqual(got, [0, false, null, "", "txt", [1, 2]]);
  });

  test("canal diferente não recebe mensagem", () => {
    let n = 0;
    Bridge.channel.register("test:chan_x", () => { n++; });
    Bridge.channel.broadcast("test:chan_y", {});
    assert.equal(n, 0);
  });

  test("handlers distintos no mesmo canal rodam todos, na ordem de registro", () => {
    const order = [];
    Bridge.channel.register("test:chan_order", () => order.push("a"));
    Bridge.channel.register("test:chan_order", () => order.push("b"));
    Bridge.channel.register("test:chan_order", () => order.push("c"));
    Bridge.channel.broadcast("test:chan_order", {});
    assert.deepEqual(order, ["a", "b", "c"]);
  });

  test("handler que lança é isolado: loga e não impede os outros", () => {
    const ok = [];
    Bridge.channel.register("test:chan_err", () => { throw new Error("boom"); });
    Bridge.channel.register("test:chan_err", (d) => ok.push(d));
    const cap = captureLogger();
    Bridge.channel.broadcast("test:chan_err", { x: 1 });
    cap.restore();
    assert.deepEqual(ok, [{ x: 1 }]);
    assert.equal(cap.counts().error, 1);
  });

  test("handler pode desregistrar a si mesmo durante a entrega sem afetar os demais", () => {
    const calls = [];
    const once = () => { calls.push("once"); Bridge.channel.unregister("test:chan_self", once); };
    Bridge.channel.register("test:chan_self", once);
    Bridge.channel.register("test:chan_self", () => calls.push("other"));
    Bridge.channel.broadcast("test:chan_self", {});
    Bridge.channel.broadcast("test:chan_self", {});
    assert.deepEqual(calls, ["once", "other", "other"]);
  });
});

describe("Bridge.channel — mensagens que não são do Bridge", () => {
  test("JSON inválido não chama handler", () => {
    let called = 0;
    Bridge.channel.register("test:chan_badjson", () => { called++; });
    system.sendScriptEvent("test:chan_badjson", "not-json{{{");
    system.sendScriptEvent("test:chan_badjson", "");
    assert.equal(called, 0);
  });

  test("JSON válido que não é envelope v1 é ignorado", () => {
    let called = 0;
    Bridge.channel.register("test:chan_noenv", () => { called++; });
    system.sendScriptEvent("test:chan_noenv", JSON.stringify({ hello: 1 }));
    system.sendScriptEvent("test:chan_noenv", JSON.stringify({ v: 2, kind: "data", data: 1 }));
    system.sendScriptEvent("test:chan_noenv", JSON.stringify({ v: 1, kind: "nope" }));
    system.sendScriptEvent("test:chan_noenv", "null");
    system.sendScriptEvent("test:chan_noenv", "42");
    assert.equal(called, 0);
  });

  test("id desconhecido é ignorado sem erro", () => {
    assert.doesNotThrow(() => system.sendScriptEvent("test:nobody_listens", "{}"));
  });
});

describe("Bridge.channel — registry (unregister/has/get/all)", () => {
  test("register duplicado (mesma função, mesmo canal) lança TypeError", () => {
    const h = () => {};
    Bridge.channel.register("test:reg_dup", h);
    assert.throws(() => Bridge.channel.register("test:reg_dup", h), TypeError);
    // a mesma função em OUTRO canal é permitida
    assert.doesNotThrow(() => Bridge.channel.register("test:reg_dup_other", h));
  });

  test("unregister remove, devolve boolean e para a entrega", () => {
    let n = 0;
    const h = () => { n++; };
    Bridge.channel.register("test:reg_un", h);
    Bridge.channel.broadcast("test:reg_un", {});
    assert.equal(Bridge.channel.unregister("test:reg_un", h), true);
    assert.equal(Bridge.channel.unregister("test:reg_un", h), false);
    Bridge.channel.broadcast("test:reg_un", {});
    assert.equal(n, 1);
  });

  test("depois de unregister é possível registrar de novo", () => {
    const h = () => {};
    Bridge.channel.register("test:reg_again", h);
    Bridge.channel.unregister("test:reg_again", h);
    assert.doesNotThrow(() => Bridge.channel.register("test:reg_again", h));
  });

  test("has: por canal e por handler; canal sem handlers some do registry", () => {
    const h = () => {};
    assert.equal(Bridge.channel.has("test:reg_has"), false);
    Bridge.channel.register("test:reg_has", h);
    assert.equal(Bridge.channel.has("test:reg_has"), true);
    assert.equal(Bridge.channel.has("test:reg_has", h), true);
    assert.equal(Bridge.channel.has("test:reg_has", () => {}), false);
    Bridge.channel.unregister("test:reg_has", h);
    assert.equal(Bridge.channel.has("test:reg_has"), false);
    assert.equal(Bridge.channel.all().has("test:reg_has"), false);
  });

  test("get devolve cópia na ordem de registro ([] se não houver)", () => {
    const a = () => {};
    const b = () => {};
    assert.deepEqual(Bridge.channel.get("test:reg_get"), []);
    Bridge.channel.register("test:reg_get", a);
    Bridge.channel.register("test:reg_get", b);
    const copy = Bridge.channel.get("test:reg_get");
    assert.deepEqual(copy, [a, b]);
    copy.length = 0; // mutar a cópia não afeta o registry
    assert.deepEqual(Bridge.channel.get("test:reg_get"), [a, b]);
  });

  test("all devolve cópia do registry inteiro (canal -> handlers)", () => {
    const h = () => {};
    Bridge.channel.register("test:reg_all", h);
    const snapshot = Bridge.channel.all();
    assert.ok(snapshot instanceof Map);
    assert.deepEqual(snapshot.get("test:reg_all"), [h]);
    snapshot.delete("test:reg_all");
    assert.equal(Bridge.channel.has("test:reg_all", h), true);
  });
});

describe("Bridge — validação de argumentos", () => {
  const BAD_CHANNELS = ["", "semdoispontos", "a:b:c", "a: b", ":nome", "ns:", null, undefined, 7, {}];

  test("channel inválido lança TypeError em todos os métodos", () => {
    for (const ch of BAD_CHANNELS) {
      assert.throws(() => Bridge.channel.broadcast(ch, {}), TypeError, `broadcast(${String(ch)})`);
      assert.throws(() => Bridge.channel.register(ch, () => {}), TypeError, `register(${String(ch)})`);
      assert.throws(() => Bridge.channel.unregister(ch, () => {}), TypeError, `unregister(${String(ch)})`);
      assert.throws(() => Bridge.channel.has(ch), TypeError, `has(${String(ch)})`);
      assert.throws(() => Bridge.channel.get(ch), TypeError, `get(${String(ch)})`);
      assert.throws(() => Bridge.Sync.request(ch), TypeError, `request(${String(ch)})`);
      assert.throws(() => Bridge.Sync.respond(ch, () => {}), TypeError, `respond(${String(ch)})`);
      assert.throws(() => Bridge.Sync.unrespond(ch, () => {}), TypeError, `unrespond(${String(ch)})`);
      assert.throws(() => Bridge.Sync.publish(ch, () => ({})), TypeError, `publish(${String(ch)})`);
      assert.throws(() => Bridge.Sync.subscribe(ch, () => {}), TypeError, `subscribe(${String(ch)})`);
    }
  });

  test("função inválida lança TypeError", () => {
    for (const bad of [null, undefined, "x", 1, {}]) {
      assert.throws(() => Bridge.channel.register("test:val", bad), TypeError);
      assert.throws(() => Bridge.channel.unregister("test:val", bad), TypeError);
      assert.throws(() => Bridge.Sync.respond("test:val", bad), TypeError);
      assert.throws(() => Bridge.Sync.unrespond("test:val", bad), TypeError);
      assert.throws(() => Bridge.Sync.publish("test:val", bad), TypeError);
      assert.throws(() => Bridge.Sync.subscribe("test:val", bad), TypeError);
    }
    assert.throws(() => Bridge.channel.has("test:val", "x"), TypeError);
  });

  test("mensagem de erro segue o formato Namespace.metodo(): \"campo\" ...", () => {
    assert.throws(
      () => Bridge.channel.register("sem-dois-pontos", () => {}),
      /^TypeError: Bridge\.channel\.register\(\): "channel" precisa ser uma string no formato "namespace:nome"/
    );
    const h = () => {};
    Bridge.channel.register("test:msg", h);
    assert.throws(
      () => Bridge.Sync.subscribe("test:msg", h),
      /^TypeError: Bridge\.Sync\.subscribe\(\): "handler" já está registrado em "test:msg"/
    );
  });

  test("data não serializável em JSON lança TypeError e nada é enviado", () => {
    const circular = {};
    circular.self = circular;
    assert.throws(() => Bridge.channel.broadcast("test:ser", circular), TypeError);
    assert.throws(() => Bridge.channel.broadcast("test:ser", 10n), TypeError);
    assert.equal(system._scriptEvents.filter(e => e.id === "test:ser").length, 0);
  });
});

describe("Bridge.Sync — resync / ordem de carregamento", () => {
  test("subscriber depois do publish recebe o snapshot via resync", () => {
    const snapshots = [];
    let live = { a: 1 };
    Bridge.Sync.publish("test:reg1", () => live);
    Bridge.Sync.subscribe("test:reg1", (data) => snapshots.push(data));
    assert.deepEqual(snapshots[snapshots.length - 1], { a: 1 });
    live = { a: 2, b: 3 };
    Bridge.Sync.request("test:reg1");
    assert.deepEqual(snapshots[snapshots.length - 1], { a: 2, b: 3 });
  });

  test("subscriber ANTES do publish também recebe", () => {
    const got = [];
    Bridge.Sync.subscribe("test:early_sub", (d) => got.push(d));
    assert.equal(got.length, 0);
    Bridge.Sync.publish("test:early_sub", () => ({ ok: true }));
    assert.deepEqual(got, [{ ok: true }]);
  });

  test("subscribe sem publisher: o pedido de resync não quebra nada", () => {
    const got = [];
    Bridge.Sync.subscribe("test:orphan", (d) => got.push(d));
    assert.equal(got.length, 0);
    const requests = system._scriptEvents.filter(e => e.id === "test:orphan");
    assert.equal(requests.length, 1);
    assert.deepEqual(JSON.parse(requests[0].message), { v: 1, kind: "resync" });
  });

  test("o pedido de resync usa o MESMO id do canal (sem id derivado)", () => {
    Bridge.Sync.request("test:same_id");
    assert.deepEqual(system._scriptEvents.map(e => e.id), ["test:same_id"]);
  });

  test("getSnapshot que lança no resync não derruba outros responders", () => {
    const ok = [];
    Bridge.Sync.respond("test:multi", () => { throw new Error("snap fail"); });
    Bridge.Sync.respond("test:multi", () => ({ ok: true }));
    Bridge.channel.register("test:multi", (d) => ok.push(d));
    const cap = captureLogger();
    Bridge.Sync.request("test:multi");
    cap.restore();
    assert.deepEqual(ok, [{ ok: true }]);
    assert.equal(cap.counts().error, 1);
  });

  test("um canal pode ter handler e responder ao mesmo tempo", () => {
    const got = [];
    Bridge.channel.register("test:both", (d) => got.push(d));
    Bridge.Sync.respond("test:both", () => "snap");
    Bridge.Sync.request("test:both");
    Bridge.channel.broadcast("test:both", "direto");
    assert.deepEqual(got, ["snap", "direto"]);
  });

  test("respond não envia nada agora; publish envia", () => {
    Bridge.Sync.respond("test:resp_only", () => 1);
    assert.equal(system._scriptEvents.filter(e => e.id === "test:resp_only").length, 0);
    Bridge.Sync.publish("test:pub_now", () => 1);
    assert.equal(system._scriptEvents.filter(e => e.id === "test:pub_now").length, 1);
  });

  test("respond/publish duplicados (mesma função) lançam TypeError; unrespond libera", () => {
    const snap = () => 1;
    Bridge.Sync.respond("test:resp_dup", snap);
    assert.throws(() => Bridge.Sync.respond("test:resp_dup", snap), TypeError);
    assert.throws(() => Bridge.Sync.publish("test:resp_dup", snap), TypeError);
    assert.equal(Bridge.Sync.unrespond("test:resp_dup", snap), true);
    assert.equal(Bridge.Sync.unrespond("test:resp_dup", snap), false);
    assert.doesNotThrow(() => Bridge.Sync.respond("test:resp_dup", snap));
  });

  test("unrespond: depois dele, resync não gera mais resposta", () => {
    const snap = () => 1;
    Bridge.Sync.respond("test:unresp", snap);
    Bridge.Sync.unrespond("test:unresp", snap);
    system._scriptEvents.length = 0;
    Bridge.Sync.request("test:unresp");
    assert.equal(system._scriptEvents.length, 1); // só o próprio pedido
  });

  test("publish cujo getSnapshot lança: erro propaga, mas o responder fica registrado", () => {
    let fail = true;
    const snap = () => { if (fail) throw new Error("not ready"); return "ready"; };
    assert.throws(() => Bridge.Sync.publish("test:pub_throw", snap), /not ready/);
    fail = false;
    const got = [];
    Bridge.channel.register("test:pub_throw", (d) => got.push(d));
    Bridge.Sync.request("test:pub_throw");
    assert.deepEqual(got, ["ready"]);
  });

  test("1 pedido de resync gera exatamente 1 resposta por responder", () => {
    Bridge.Sync.respond("test:one_answer", () => 1);
    system._scriptEvents.length = 0;
    Bridge.Sync.request("test:one_answer");
    const data = system._scriptEvents.filter(e => JSON.parse(e.message).kind === "data");
    assert.equal(data.length, 1);
  });
});

describe("Bridge ↔ OreDrop (composição via Bridge.Sync)", () => {
  const CHANNEL = "test:ore_registry";

  // O padrão que substitui o antigo Bridge.OreDrop: a API pública do
  // OreDrop (System.all/register/unregister/has) + Bridge.Sync.
  function applyRemote(data) {
    for (const blockId in data) {
      try {
        if (OreDrop.System.has(blockId)) OreDrop.System.unregister(blockId);
        OreDrop.System.register(blockId, data[blockId]);
      } catch {
        // registro remoto inválido: ignorado, não derruba os demais
      }
    }
  }

  test("publish manda o snapshot vivo de OreDrop.System.all(); resync reflete registros novos", () => {
    OreDrop.System.register("pack_a:ore", { item: "pack_a:raw", quantity: 2 });
    Bridge.Sync.publish(CHANNEL, () => OreDrop.System.all());

    const received = [];
    Bridge.Sync.subscribe(CHANNEL, (data) => received.push(data));
    assert.deepEqual(Object.keys(received[received.length - 1]), ["pack_a:ore"]);

    OreDrop.System.register("pack_a:ore2", { item: "pack_a:raw2", quantity: 1 });
    Bridge.Sync.request(CHANNEL);
    assert.deepEqual(Object.keys(received[received.length - 1]).sort(), ["pack_a:ore", "pack_a:ore2"]);
  });

  test("applyRemote aplica o snapshot recebido no OreDrop (última publicação vence)", () => {
    Bridge.channel.register("test:ore_apply", applyRemote);
    Bridge.channel.broadcast("test:ore_apply", { "pack_c:ore": { item: "pack_c:raw", quantity: 1 } });
    Bridge.channel.broadcast("test:ore_apply", { "pack_c:ore": { item: "pack_c:raw", quantity: 5 } });
    assert.equal(OreDrop.System.get("pack_c:ore").quantity, 5);
    Bridge.channel.unregister("test:ore_apply", applyRemote);
  });

  test("registro remoto inválido é isolado; válido entra", () => {
    Bridge.channel.register("test:ore_remote", applyRemote);
    Bridge.channel.broadcast("test:ore_remote", {
      "pack_b:good": { item: "pack_b:x", quantity: 1 },
      "pack_b:bad": { item: 123, quantity: 1 }
    });
    assert.equal(OreDrop.System.has("pack_b:good"), true);
    assert.equal(OreDrop.System.has("pack_b:bad"), false);
    Bridge.channel.unregister("test:ore_remote", applyRemote);
  });
});
