/* ============================================================
   Athan213-API / tests/players.test.js
   ------------------------------------------------------------
   Contrato de Players (v0.9.5) — identity, online, status.
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Players from "../src/player/identity.js";
import { world, system } from "@minecraft/server";

function makePlayer(id, name) {
  const dynamicProps = new Map();
  return {
    id,
    name,
    getDynamicProperty(key) {
      return dynamicProps.get(key);
    },
    setDynamicProperty(key, value) {
      dynamicProps.set(key, value);
    }
  };
}

function spawn(player) {
  const previous = world.getAllPlayers;
  world.getAllPlayers = () => [player];
  world.afterEvents.playerSpawn._emit({ player });
  world.getAllPlayers = previous;
}

function leave(player) {
  world.afterEvents.playerLeave._emit({ playerId: player.id, playerName: player.name });
}

beforeEach(() => {
  system.currentTick = 0;
});

describe("Players.identity", () => {
  test("ensure cria um UID na primeira vez e reutiliza depois", () => {
    const player = makePlayer("id-1", "Steve");
    assert.equal(Players.identity.get(player), undefined);

    const uid = Players.identity.ensure(player);
    assert.equal(typeof uid, "string");
    assert.ok(uid.length > 0);
    assert.equal(Players.identity.get(player), uid);
    assert.equal(Players.identity.ensure(player), uid); // idempotente

    leave(player);
  });

  test("argumento inválido lança TypeError", () => {
    assert.throws(() => Players.identity.get(null), TypeError);
    assert.throws(() => Players.identity.ensure({}), TypeError);
  });
});

describe("Players.online", () => {
  test("get/has/all/count refletem quem está online agora", () => {
    const a = makePlayer("id-a", "Alice");
    const b = makePlayer("id-b", "Bob");

    assert.equal(Players.online.count(), 0);

    spawn(a);
    const uidA = Players.identity.ensure(a);
    spawn(b);
    const uidB = Players.identity.ensure(b);

    assert.equal(Players.online.count(), 2);
    assert.deepEqual(new Set(Players.online.all()), new Set([uidA, uidB]));
    assert.equal(Players.online.has(uidA), true);
    assert.equal(Players.online.get(uidA), a);

    leave(a);
    assert.equal(Players.online.has(uidA), false);
    assert.equal(Players.online.get(uidA), null);
    assert.equal(Players.online.count(), 1);

    leave(b);
    assert.equal(Players.online.count(), 0);
  });

  test("getByName usa o cache atualizado no spawn/leave", () => {
    const player = makePlayer("id-name", "Carol");
    spawn(player);
    Players.identity.ensure(player);
    assert.equal(Players.online.getByName("Carol"), player);

    leave(player);
    assert.equal(Players.online.getByName("Carol"), null);
  });

  test("uid desconhecido: get → null, has → false", () => {
    assert.equal(Players.online.get("uid-que-nao-existe"), null);
    assert.equal(Players.online.has("uid-que-nao-existe"), false);
  });
});

describe("Players.status", () => {
  test("uid nunca visto → undefined", () => {
    assert.equal(Players.status.get("uid-fantasma"), undefined);
  });

  test("online enquanto conectado, offline com lastSeenTick após sair — nome preservado", () => {
    const player = makePlayer("id-status", "Dave");
    system.currentTick = 100;
    spawn(player);
    const uid = Players.identity.ensure(player);

    const whileOnline = Players.status.get(uid);
    assert.equal(whileOnline.online, true);
    assert.equal(whileOnline.lastSeenTick, 100);
    assert.equal(whileOnline.name, "Dave");

    system.currentTick = 250;
    leave(player);

    const afterLeave = Players.status.get(uid);
    assert.equal(afterLeave.online, false);
    assert.equal(afterLeave.lastSeenTick, 250);
    assert.equal(afterLeave.name, "Dave"); // preservado mesmo offline
  });

  test("o objeto devolvido é congelado (não é a entrada interna mutável)", () => {
    const player = makePlayer("id-frozen", "Erin");
    spawn(player);
    const uid = Players.identity.ensure(player);
    const status = Players.status.get(uid);
    assert.ok(Object.isFrozen(status));
    leave(player);
  });

  test("argumento inválido lança TypeError", () => {
    assert.throws(() => Players.status.get(""), TypeError);
    assert.throws(() => Players.status.get(42), TypeError);
  });
});
