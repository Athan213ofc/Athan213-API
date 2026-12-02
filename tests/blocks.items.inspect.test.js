/* ============================================================
   Blocks.getComponent / Items.getComponent (v0.9.5)
   ------------------------------------------------------------
   `inspectComponent` (inspeção genérica, componente cru) foi
   removido na v0.9.5 — só resta a extração de
   `customComponentParameters.params`, unificada como `getComponent`
   em ambos os módulos (antes só existia como `Blocks.getOreParameters`).
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import Blocks from "../src/world/blocks.js";
import Items from "../src/items/items.js";
import { ItemStack } from "@minecraft/server";

function makeBlock({ typeId = "mod:ore", params = null, throwOnGet = false } = {}) {
  return {
    typeId,
    getComponent(name) {
      if (throwOnGet) throw new Error("read fail");
      if (name === "mod:ore_loot") {
        return params == null ? undefined : { customComponentParameters: { params } };
      }
      if (name === "mod:other") return { tag: "other" };
      return undefined;
    }
  };
}

describe("Blocks.getComponent", () => {
  test("lê params de minério", () => {
    const params = { item: "mod:raw", quantity: 2 };
    assert.deepEqual(
      Blocks.getComponent(makeBlock({ params }), "mod:ore_loot"),
      params
    );
  });

  test("sem params → objeto vazio", () => {
    assert.deepEqual(Blocks.getComponent(makeBlock({ params: {} }), "mod:ore_loot"), {});
  });

  test("componente ausente → undefined", () => {
    assert.equal(Blocks.getComponent(makeBlock(), "mod:missing"), undefined);
  });

  test("falha de leitura → undefined (não propaga)", () => {
    assert.equal(Blocks.getComponent(makeBlock({ throwOnGet: true }), "mod:ore_loot"), undefined);
  });

  test("nome de componente do consumidor (não hardcoded)", () => {
    const block = {
      getComponent(name) {
        if (name === "anotheraddon:mineral") {
          return { customComponentParameters: { params: { xp: 1 } } };
        }
        return undefined;
      }
    };
    assert.deepEqual(Blocks.getComponent(block, "anotheraddon:mineral"), { xp: 1 });
    assert.equal(Blocks.getComponent(block, "moreores:ore_loot"), undefined);
  });
});

describe("Items.getComponent", () => {
  test("lê params de um custom component do item", () => {
    const item = new ItemStack("moreequipments:hammer", 1);
    item.getComponent = (name) =>
      name === "moreequipments:hammer" ? { customComponentParameters: { params: { plane: true } } } : undefined;
    assert.deepEqual(Items.getComponent(item, "moreequipments:hammer"), { plane: true });
  });

  test("ausente → undefined", () => {
    const item = new ItemStack("minecraft:stone", 1);
    item.getComponent = () => undefined;
    assert.equal(Items.getComponent(item, "minecraft:durability"), undefined);
  });

  test("componente sem customComponentParameters → objeto vazio", () => {
    // Componentes nativos (ex: minecraft:durability) não têm
    // customComponentParameters — getComponent não devolve o cru.
    const item = new ItemStack("minecraft:diamond_pickaxe", 1);
    item.getComponent = (name) => (name === "minecraft:durability" ? { damage: 0, maxDurability: 100 } : undefined);
    assert.deepEqual(Items.getComponent(item, "minecraft:durability"), {});
  });

  test("componentName obrigatório; item inválido", () => {
    const item = new ItemStack("minecraft:stone", 1);
    item.getComponent = () => undefined;
    assert.throws(() => Items.getComponent(item, ""), TypeError);
    assert.throws(() => Items.getComponent(null, "x"), TypeError);
  });
});

describe("Bridge não exporta descoberta de minério", () => {
  test("discoverBlockLootParams removido", async () => {
    const { default: Bridge } = await import("../src/integration/bridge.js");
    assert.equal(Bridge.discoverBlockLootParams, undefined);
    assert.ok(Bridge.channel.broadcast);
    assert.ok(Bridge.channel.register);
  });
});
