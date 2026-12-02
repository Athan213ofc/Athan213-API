/* ============================================================
   Athan213-API / tests/oreDrop.test.js
   ------------------------------------------------------------
   OreDrop 2.0 (v0.8.0) — registry, drop/preview, resultados,
   Silk Touch opt-in, imutabilidade.
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import OreDrop from "../src/world/oreDrop.js";
import { system } from "@minecraft/server";

function clearRegistry() {
  for (const id of Object.keys(OreDrop.System.all())) {
    OreDrop.System.unregister(id);
  }
}

function makePlayer({ gameMode = "Survival", tool = null } = {}) {
  return {
    typeId: "minecraft:player",
    id: "p1",
    getGameMode() {
      return gameMode;
    },
    getComponent(name) {
      if (name === "minecraft:equippable" || name === "equippable") {
        return {
          getEquipment(slot) {
            if (slot === "Mainhand") return tool;
            return undefined;
          }
        };
      }
      return undefined;
    }
  };
}

function makePickaxe({ tags = ["minecraft:is_tool", "minecraft:is_pickaxe"], enchants = {} } = {}) {
  return {
    typeId: "minecraft:diamond_pickaxe",
    hasTag(tag) {
      return tags.includes(tag);
    },
    getComponent(name) {
      if (name === "minecraft:enchantable" || name === "enchantable") {
        return {
          getEnchantment(id) {
            if (enchants[id] !== undefined) {
              return { level: enchants[id] };
            }
            return undefined;
          }
        };
      }
      return undefined;
    }
  };
}

function makeBlock(typeId = "minecraft:diamond_ore") {
  return {
    typeId,
    location: { x: 0, y: 64, z: 0 },
    dimension: {
      spawnItem() {
        return { clearVelocity() {}, applyImpulse() {} };
      },
      spawnEntity() {
        return { clearVelocity() {}, applyImpulse() {} };
      }
    }
  };
}

const basicDef = {
  item: "minecraft:diamond",
  quantity: 1,
  xp_reward: { min: 0, max: 0 },
  fortune_use: false,
  condition: { tags: [] }
};

describe("OreDrop.System — registry", () => {
  beforeEach(clearRegistry);

  test("register + get + has", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    assert.equal(OreDrop.System.has("minecraft:diamond_ore"), true);
    const def = OreDrop.System.get("minecraft:diamond_ore");
    assert.equal(def.item, "minecraft:diamond");
    assert.equal(OreDrop.System.get("minecraft:nope"), undefined);
    assert.equal(OreDrop.System.has("minecraft:nope"), false);
  });

  test("get() nunca cria registro", () => {
    assert.equal(OreDrop.System.get("minecraft:ghost"), undefined);
    assert.equal(OreDrop.System.has("minecraft:ghost"), false);
  });

  test("registro duplicado lança", () => {
    OreDrop.System.register("minecraft:iron_ore", basicDef);
    assert.throws(() => OreDrop.System.register("minecraft:iron_ore", basicDef), TypeError);
  });

  test("register rejeita blockId inválido e definition inválida", () => {
    assert.throws(() => OreDrop.System.register("", basicDef), TypeError);
    assert.throws(() => OreDrop.System.register("id", null), TypeError);
    assert.throws(() => OreDrop.System.register("id", { quantity: NaN }), TypeError);
  });

  test("unregister remove; inexistente retorna false", () => {
    OreDrop.System.register("minecraft:gold_ore", basicDef);
    assert.equal(OreDrop.System.unregister("minecraft:gold_ore"), true);
    assert.equal(OreDrop.System.has("minecraft:gold_ore"), false);
    assert.equal(OreDrop.System.unregister("minecraft:gold_ore"), false);
  });

  test("all() retorna snapshot; mutar não corrompe registry", () => {
    OreDrop.System.register("minecraft:coal_ore", basicDef);
    const all = OreDrop.System.all();
    all["minecraft:coal_ore"].item = "HACKED";
    all["minecraft:injected"] = { item: "nope" };
    assert.equal(OreDrop.System.get("minecraft:coal_ore").item, "minecraft:diamond");
    assert.equal(OreDrop.System.has("minecraft:injected"), false);
  });

  test("get() retorna cópia — mutar não altera registry", () => {
    OreDrop.System.register("minecraft:redstone_ore", { ...basicDef, condition: { tags: ["a"] } });
    const def = OreDrop.System.get("minecraft:redstone_ore");
    def.item = "HACKED";
    def.condition.tags.push("b");
    const again = OreDrop.System.get("minecraft:redstone_ore");
    assert.equal(again.item, "minecraft:diamond");
    assert.deepEqual(again.condition.tags, ["a"]);
  });
});

describe("OreDrop.Status / Reason", () => {
  test("constantes públicas congeladas", () => {
    assert.equal(OreDrop.Status.SUCCESS_LOOT, "success_loot");
    assert.equal(OreDrop.Status.SILK_TOUCH, "silk_touch");
    assert.equal(OreDrop.Reason.CREATIVE_MODE, "creative_mode");
    assert.equal(OreDrop.Reason.NO_PICKAXE, "no_pickaxe");
    assert.equal(OreDrop.Reason.NO_REGISTRY, "no_registry");
    assert.throws(() => {
      OreDrop.Status.SUCCESS_LOOT = "x";
    });
  });
});

describe("OreDrop.drop / preview — resultados", () => {
  beforeEach(clearRegistry);

  test("sem registro → NO_REGISTRY", () => {
    const player = makePlayer({ tool: makePickaxe() });
    const block = makeBlock("minecraft:unknown_ore");
    const r = OreDrop.drop(player, block);
    assert.equal(r.ok, false);
    assert.equal(r.reason, OreDrop.Reason.NO_REGISTRY);
    assert.equal(OreDrop.preview(player, block).reason, OreDrop.Reason.NO_REGISTRY);
  });

  test("Creative → CREATIVE_MODE", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ gameMode: "Creative", tool: makePickaxe() });
    const r = OreDrop.drop(player, makeBlock());
    assert.equal(r.ok, false);
    assert.equal(r.reason, OreDrop.Reason.CREATIVE_MODE);
  });

  test("sem picareta → NO_PICKAXE", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ tool: null });
    const r = OreDrop.drop(player, makeBlock());
    assert.equal(r.ok, false);
    assert.equal(r.reason, OreDrop.Reason.NO_PICKAXE);
  });

  test("loot normal → SUCCESS_LOOT com items e xp", () => {
    OreDrop.System.register("minecraft:diamond_ore", {
      item: "minecraft:diamond",
      quantity: 1,
      xp_reward: { min: 2, max: 2 },
      condition: { tags: [] }
    });
    const player = makePlayer({ tool: makePickaxe() });
    const r = OreDrop.drop(player, makeBlock());
    assert.equal(r.ok, true);
    assert.equal(r.status, OreDrop.Status.SUCCESS_LOOT);
    assert.ok(Array.isArray(r.items));
    assert.equal(r.items.length, 1);
    assert.equal(r.items[0].typeId, "minecraft:diamond");
    assert.equal(r.xp, 2);
  });

  test("drop/preview nunca retornam undefined/null/false", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ tool: makePickaxe() });
    for (const r of [OreDrop.drop(player, makeBlock()), OreDrop.preview(player, makeBlock())]) {
      assert.equal(typeof r, "object");
      assert.notEqual(r, null);
      assert.equal(typeof r.ok, "boolean");
    }
  });

  test("silkTouchDrop false (padrão): Silk Touch na tool NÃO ativa status SILK_TOUCH", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ tool: makePickaxe({ enchants: { silk_touch: 1 } }) });
    const r = OreDrop.drop(player, makeBlock()); // default silkTouchDrop: false
    assert.equal(r.ok, true);
    assert.equal(r.status, OreDrop.Status.SUCCESS_LOOT);
  });

  test("silkTouchDrop true + tool com Silk Touch → SILK_TOUCH", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ tool: makePickaxe({ enchants: { silk_touch: 1 } }) });
    const r = OreDrop.drop(player, makeBlock(), { silkTouchDrop: true });
    assert.equal(r.ok, true);
    assert.equal(r.status, OreDrop.Status.SILK_TOUCH);
    assert.equal(r.items, undefined);
  });

  test("preview ignora silkTouchDrop especial", () => {
    OreDrop.System.register("minecraft:diamond_ore", basicDef);
    const player = makePlayer({ tool: makePickaxe({ enchants: { silk_touch: 1 } }) });
    const r = OreDrop.preview(player, makeBlock(), { silkTouchDrop: true });
    // preview força silkTouchDrop: false internamente → loot path
    assert.equal(r.ok, true);
    assert.equal(r.status, OreDrop.Status.SUCCESS_LOOT);
  });

  test("preview não enfileira tasks na Queue", () => {
    OreDrop.System.register("minecraft:diamond_ore", {
      item: "minecraft:diamond",
      quantity: 3,
      xp_reward: { min: 5, max: 5 },
      condition: { tags: [] }
    });
    const player = makePlayer({ tool: makePickaxe() });
    // Import Queue pendingCount if available
    return import("../src/scheduling/taskQueue.js").then((mod) => {
    const Queue = mod.default || mod.Queue;
      const before = Queue.pendingCount();
      OreDrop.preview(player, makeBlock());
      assert.equal(Queue.pendingCount(), before);
    });
  });

  test("argumentos inválidos lançam TypeError", () => {
    assert.throws(() => OreDrop.drop(null, makeBlock()), TypeError);
    assert.throws(() => OreDrop.drop(makePlayer(), null), TypeError);
    assert.throws(() => OreDrop.drop(makePlayer(), makeBlock(), { silkTouchDrop: "yes" }), TypeError);
  });
});

describe("OreDrop — API antiga removida", () => {
  test("sem aliases da API antiga", () => {
    assert.equal(OreDrop.registerOreDrop, undefined);
    assert.equal(OreDrop.oreSystem, undefined);
    assert.equal(OreDrop.getOreDropPreview, undefined);
    assert.equal(OreDrop.getOreDrop, undefined);
    assert.equal(OreDrop.getAllOreDrops, undefined);
    assert.equal(OreDrop.hasOreDrop, undefined);
    assert.equal(typeof OreDrop.System.register, "function");
    assert.equal(typeof OreDrop.drop, "function");
    assert.equal(typeof OreDrop.preview, "function");
  });
});

describe("OreDrop.System.register — validação endurecida (v0.8.1)", () => {
  beforeEach(clearRegistry);

  test("quantity inteiro >= 1 aceito", () => {
    assert.doesNotThrow(() => OreDrop.System.register("t:q1", { quantity: 1 }));
    assert.doesNotThrow(() => OreDrop.System.register("t:q64", { quantity: 64 }));
  });

  test("quantity inválido rejeitado", () => {
    assert.throws(() => OreDrop.System.register("t:q0", { quantity: 0 }), TypeError);
    assert.throws(() => OreDrop.System.register("t:qneg", { quantity: -1 }), TypeError);
    assert.throws(() => OreDrop.System.register("t:qdec", { quantity: 1.5 }), TypeError);
    assert.throws(() => OreDrop.System.register("t:qnan", { quantity: NaN }), TypeError);
    assert.throws(() => OreDrop.System.register("t:qinf", { quantity: Infinity }), TypeError);
    assert.throws(() => OreDrop.System.register("t:qstr", { quantity: "1" }), TypeError);
  });

  test("quantity intervalo válido", () => {
    assert.doesNotThrow(() => OreDrop.System.register("t:r1", { quantity: [1, 3] }));
    assert.doesNotThrow(() => OreDrop.System.register("t:r2", { quantity: [4, 4] }));
  });

  test("quantity intervalo inválido rejeitado", () => {
    assert.throws(() => OreDrop.System.register("t:r0", { quantity: [0, 3] }), TypeError);
    assert.throws(() => OreDrop.System.register("t:rneg", { quantity: [-1, 3] }), TypeError);
    assert.throws(() => OreDrop.System.register("t:rdec", { quantity: [1.5, 3] }), TypeError);
    assert.throws(() => OreDrop.System.register("t:rord", { quantity: [3, 1] }), TypeError);
  });

  test("xp_reward válido aceito", () => {
    assert.doesNotThrow(() => OreDrop.System.register("t:xp1", { xp_reward: { min: 1, max: 4 } }));
    assert.doesNotThrow(() => OreDrop.System.register("t:xp0", { xp_reward: { min: 0, max: 0 } }));
    assert.doesNotThrow(() => OreDrop.System.register("t:xpnull", { xp_reward: null }));
  });

  test("xp_reward inválido rejeitado", () => {
    assert.throws(() => OreDrop.System.register("t:xpneg", { xp_reward: { min: -1, max: 4 } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:xpord", { xp_reward: { min: 5, max: 2 } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:xpdec", { xp_reward: { min: 1.5, max: 4 } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:xpnan", { xp_reward: { min: NaN, max: 4 } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:xpinf", { xp_reward: { max: Infinity } }), TypeError);
  });

  test("condition.tags deve ser array de strings não vazias", () => {
    assert.doesNotThrow(() =>
      OreDrop.System.register("t:tagsok", { condition: { tags: ["minecraft:is_pickaxe"] } })
    );
    assert.throws(() => OreDrop.System.register("t:tnum", { condition: { tags: [123] } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:tnull", { condition: { tags: [null] } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:tobj", { condition: { tags: [{}] } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:tmix", { condition: { tags: ["ok", 123] } }), TypeError);
    assert.throws(() => OreDrop.System.register("t:tstr", { condition: { tags: "minecraft:is_pickaxe" } }), TypeError);
  });

  test("propriedades desconhecidas rejeitadas", () => {
    assert.throws(
      () => OreDrop.System.register("t:unk", { item: "minecraft:diamond", quantity: 1, unknown: true }),
      TypeError
    );
    assert.throws(
      () => OreDrop.System.register("t:typo", { item: "minecraft:diamond", fortuneUse: true }),
      TypeError
    );
  });
});
