/* ============================================================
   Integration — OreDrop + Conditions + Items + Queue (v0.9.0)
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import OreDrop from "../src/world/oreDrop.js";
import Conditions from "../src/core/conditions.js";
import Items from "../src/items/items.js";
import Queue from "../src/scheduling/taskQueue.js";
import { system, ItemStack } from "@minecraft/server";

function clearOre() {
  for (const id of Object.keys(OreDrop.System.all())) OreDrop.System.unregister(id);
}

function makePickaxe({ tags = ["minecraft:is_tool", "minecraft:is_pickaxe"], silk = false } = {}) {
  const stack = new ItemStack("minecraft:diamond_pickaxe", 1);
  stack._tags = tags;
  stack.getComponent = (name) => {
    if (name === "minecraft:enchantable" || name === "enchantable") {
      return {
        getEnchantment(id) {
          if (silk && id === "silk_touch") return { level: 1 };
          return undefined;
        }
      };
    }
    return undefined;
  };
  return stack;
}

function makePlayer(tool) {
  return {
    typeId: "minecraft:player",
    getGameMode: () => "Survival",
    getComponent(name) {
      if (name === "minecraft:equippable") {
        return { getEquipment: (slot) => (slot === "Mainhand" ? tool : undefined) };
      }
      return undefined;
    }
  };
}

function makeBlock(typeId) {
  return {
    typeId,
    location: { x: 1, y: 64, z: 1 },
    dimension: {
      spawnItem() { throw new Error("não deve spawnar em preview"); },
      spawnEntity() { throw new Error("não deve spawnar em preview"); },
      spawnParticle() { throw new Error("não deve spawnar"); }
    }
  };
}

beforeEach(clearOre);

describe("Integration: OreDrop.preview / drop", () => {
  test("preview sucesso não enfileira Queue e não spawna", () => {
    OreDrop.System.register("mod:ore", { item: "mod:raw", quantity: 2, condition: { tags: [] } });
    const before = Queue.pendingCount();
    const player = makePlayer(makePickaxe());
    const result = OreDrop.preview(player, makeBlock("mod:ore"));
    assert.equal(result.ok, true);
    assert.equal(result.status, OreDrop.Status.SUCCESS_LOOT);
    assert.equal(result.items.length, 2);
    assert.equal(Queue.pendingCount(), before);
  });

  test("preview sem registry → NO_REGISTRY", () => {
    const r = OreDrop.preview(makePlayer(makePickaxe()), makeBlock("mod:missing"));
    assert.equal(r.ok, false);
    assert.equal(r.reason, OreDrop.Reason.NO_REGISTRY);
  });

  test("preview sem picareta → NO_PICKAXE", () => {
    OreDrop.System.register("mod:ore2", { item: "mod:raw", quantity: 1, condition: { tags: [] } });
    const r = OreDrop.preview(makePlayer(null), makeBlock("mod:ore2"));
    assert.equal(r.ok, false);
    assert.equal(r.reason, OreDrop.Reason.NO_PICKAXE);
  });

  test("condition.tags exige tag na ferramenta", () => {
    OreDrop.System.register("mod:ore3", {
      item: "mod:raw",
      quantity: 1,
      condition: { tags: ["custom:need"] }
    });
    const no = OreDrop.preview(makePlayer(makePickaxe()), makeBlock("mod:ore3"));
    assert.equal(no.ok, false);
    const tool = makePickaxe();
    tool._tags.push("custom:need");
    const yes = OreDrop.preview(makePlayer(tool), makeBlock("mod:ore3"));
    assert.equal(yes.ok, true);
  });

  test("drop enfileira tasks; preview não", () => {
    OreDrop.System.register("mod:ore4", {
      item: "minecraft:coal",
      quantity: 1,
      xp_reward: { min: 1, max: 1 },
      condition: { tags: [] }
    });
    const block = makeBlock("mod:ore4");
    // drop spawns via Queue — dimension methods only called when tasks run
    block.dimension.spawnItem = () => ({ clearVelocity() {}, applyImpulse() {} });
    block.dimension.spawnEntity = () => ({ clearVelocity() {}, applyImpulse() {} });
    const before = Queue.pendingCount();
    const r = OreDrop.drop(makePlayer(makePickaxe()), block);
    assert.equal(r.ok, true);
    assert.ok(Queue.pendingCount() > before);
    // preview isolado
    const before2 = Queue.pendingCount();
    OreDrop.preview(makePlayer(makePickaxe()), block);
    assert.equal(Queue.pendingCount(), before2);
  });
});

describe("Integration: OreDrop ↔ Items", () => {
  test("Items.hasItemInGame / silkTouchDrop não quebram com ids de registro", () => {
    OreDrop.System.register("mod:gem_ore", { item: "mod:gem", quantity: 1, condition: { tags: [] } });
    assert.equal(typeof Items.hasItemInGame("mod:gem"), "boolean");
    const silk = Items.silkTouchDrop("minecraft:diamond_ore");
    if (silk) {
      assert.equal(typeof silk.clone, "function");
    }
  });
});

describe("Integration: Conditions edge", () => {
  test("condição que lança → matches false", () => {
    assert.equal(Conditions.matches(() => { throw new Error("x"); }, {}), false);
  });
  test("null/undefined condition → true", () => {
    assert.equal(Conditions.matches(null, {}), true);
    assert.equal(Conditions.matches(undefined, {}), true);
  });
});
