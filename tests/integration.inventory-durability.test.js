/* ============================================================
   Integration — Inventory ↔ Durability (v0.9.1)
   Container mutável real (setItem/getItem), não snapshots estáticos.
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Inventory from "../src/player/inventory.js";
import Durability from "../src/items/durability.js";
import { system } from "@minecraft/server";

/** Container mutável estilo Bedrock: slots Map + size. */
function createContainer(size = 36) {
  const slots = new Map();
  return {
    size,
    getItem(slot) {
      return slots.has(slot) ? slots.get(slot) : undefined;
    },
    setItem(slot, item) {
      if (item === undefined || item === null) slots.delete(slot);
      else slots.set(slot, item);
    },
    /** helper de teste */
    _slots: slots
  };
}

function createDurableItem(typeId, { damage = 0, maxDurability = 100, nameTag = null, enchantIds = null, amount = 1 } = {}) {
  const durability = { damage, maxDurability };
  const item = {
    typeId,
    amount,
    maxAmount: 64,
    nameTag,
    keepOnDeath: false,
    lockMode: "none",
    getComponent(name) {
      if (name === "minecraft:durability" || name === "durability") return durability;
      if (name === "minecraft:enchantable" || name === "enchantable") {
        if (!enchantIds) return undefined;
        return {
          getEnchantments: () => enchantIds.map(id => ({ type: { id }, level: 1 })),
          getEnchantment: (id) => (enchantIds.includes(id) ? { level: 1 } : undefined)
        };
      }
      return undefined;
    }
  };
  item._durability = durability;
  return item;
}

function createPlayer(id, container) {
  return {
    id,
    dimension: { id: "minecraft:overworld" },
    location: { x: 0, y: 64, z: 0 },
    getGameMode: () => "Survival",
    getComponent(name) {
      if (name === "minecraft:inventory" || name === "inventory") {
        return { container };
      }
      if (name === "equippable" || name === "minecraft:equippable") {
        return { setEquipment() {}, getEquipment() { return undefined; } };
      }
      return undefined;
    }
  };
}

function flushDeferred() {
  // damage() usa system.run — no stub, run executa na hora
  for (const cb of system._intervalCallbacks || []) {
    try { cb(); } catch { /* */ }
  }
}

beforeEach(() => {
  // limpa caches entre testes via player ids únicos + clear
});

describe("Integration: Inventory ↔ Durability — inventário vazio", () => {
  test("damageInInventory em inventário vazio → false, sem throw", () => {
    const bag = createContainer();
    const player = createPlayer("empty-1", bag);
    Inventory.getInventory(player).clearCache();
    const tool = createDurableItem("minecraft:iron_pickaxe");
    assert.equal(Durability.damageInInventory(player, tool, 1, { sync: true }), false);
    assert.equal(bag.getItem(0), undefined);
  });
});

describe("Integration: Inventory ↔ Durability — inventário cheio", () => {
  test("encontra e danifica o item correto com todos os slots ocupados", () => {
    const bag = createContainer(9);
    const player = createPlayer("full-1", bag);
    Inventory.getInventory(player).clearCache();
    for (let i = 0; i < 9; i++) {
      const filler = createDurableItem(i === 4 ? "minecraft:diamond_pickaxe" : "minecraft:dirt", {
        damage: 0,
        maxDurability: i === 4 ? 50 : 1
      });
      if (i !== 4) {
        // dirt may not have durability meaningfully — use stone pick for fillers
        bag.setItem(i, createDurableItem("minecraft:wooden_pickaxe", { damage: 0, maxDurability: 10 }));
      } else {
        bag.setItem(i, filler);
      }
    }
    // seed cache via rescan
    Inventory.getInventory(player).allSlots();
    const target = createDurableItem("minecraft:diamond_pickaxe", { damage: 0, maxDurability: 50 });
    const ok = Durability.damageInInventory(player, target, 1, { sync: true });
    assert.equal(ok, true);
    assert.equal(bag.getItem(4)._durability.damage, 1);
    // outros slots intocados
    assert.equal(bag.getItem(0)._durability.damage, 0);
  });
});

describe("Integration: substituição de ItemStack", () => {
  test("cache viu A; inventário vira B; dano opera em B (ou false se critérios não batem)", () => {
    const bag = createContainer();
    const player = createPlayer("swap-1", bag);
    Inventory.getInventory(player).clearCache();
    const A = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 100 });
    bag.setItem(5, A);
    Inventory.getInventory(player).updateSlot(5, A);
    assert.equal(Inventory.getInventory(player).slotData(5).typeId, "minecraft:iron_pickaxe");

    const B = createDurableItem("minecraft:diamond_pickaxe", { damage: 0, maxDurability: 50 });
    bag.setItem(5, B); // mutação externa sem evento
    // cache ainda aponta A
    assert.equal(Inventory.getInventory(player).slotData(5).typeId, "minecraft:iron_pickaxe");

    // pede dano em iron (A) — live é diamond → false
    const refA = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 100 });
    assert.equal(Durability.damageInInventory(player, refA, 1, { slot: 5, sync: true }), false);
    assert.equal(B._durability.damage, 0);
    assert.equal(A._durability.damage, 0);

    // pede dano em diamond (B) com busca — cache stale pode não listar B
    // Após clear+rescan ou update, encontra B
    Inventory.getInventory(player).updateSlot(5, B);
    const refB = createDurableItem("minecraft:diamond_pickaxe", { damage: 0, maxDurability: 50 });
    assert.equal(Durability.damageInInventory(player, refB, 1, { sync: true }), true);
    assert.equal(B._durability.damage, 1);
    assert.equal(A._durability.damage, 0);
  });
});

describe("Integration: ItemStack removido", () => {
  test("item removido do container → damageInInventory false", () => {
    const bag = createContainer();
    const player = createPlayer("rm-1", bag);
    Inventory.getInventory(player).clearCache();
    const A = createDurableItem("minecraft:iron_pickaxe", { damage: 5, maxDurability: 100 });
    bag.setItem(2, A);
    Inventory.getInventory(player).updateSlot(2, A);
    bag.setItem(2, null);
    const ok = Durability.damageInInventory(player, A, 1, { slot: 2, sync: true });
    assert.equal(ok, false);
    assert.equal(A._durability.damage, 5); // não mutado
  });
});

describe("Integration: quantidade e múltiplos danos", () => {
  test("amount alterado no vivo; dano ainda aplica no stack vivo", () => {
    const bag = createContainer();
    const player = createPlayer("qty-1", bag);
    Inventory.getInventory(player).clearCache();
    const tool = createDurableItem("minecraft:stone_pickaxe", { damage: 0, maxDurability: 20, amount: 1 });
    bag.setItem(0, tool);
    Inventory.getInventory(player).updateSlot(0, tool);
    tool.amount = 1; // tools typically amount 1
    assert.equal(Durability.damageInInventory(player, tool, 1, { sync: true }), true);
    assert.equal(tool._durability.damage, 1);
    assert.equal(Durability.damageInInventory(player, tool, 1, { sync: true }), true);
    assert.equal(tool._durability.damage, 2);
  });

  test("dois slots typeId igual — dano no melhor match", () => {
    const bag = createContainer();
    const player = createPlayer("multi-1", bag);
    Inventory.getInventory(player).clearCache();
    const low = createDurableItem("minecraft:iron_pickaxe", { damage: 10, maxDurability: 100 });
    const high = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 100 });
    bag.setItem(1, low);
    bag.setItem(2, high);
    Inventory.getInventory(player).updateSlot(1, low);
    Inventory.getInventory(player).updateSlot(2, high);
    const ref = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 100 });
    assert.equal(Durability.damageInInventory(player, ref, 1, { sync: true }), true);
    // preferência de matchDurability soft favorece damage 0
    assert.equal(high._durability.damage, 1);
    assert.equal(low._durability.damage, 10);
  });
});

describe("Integration: slot e filtros", () => {
  test("slot específico vazio → false", () => {
    const bag = createContainer();
    const player = createPlayer("slot-e", bag);
    Inventory.getInventory(player).clearCache();
    Inventory.getInventory(player).allSlots();
    const tool = createDurableItem("minecraft:iron_pickaxe");
    assert.equal(Durability.damageInInventory(player, tool, 1, { slot: 3, sync: true }), false);
  });

  test("slot com item errado → false", () => {
    const bag = createContainer();
    const player = createPlayer("slot-w", bag);
    Inventory.getInventory(player).clearCache();
    bag.setItem(3, createDurableItem("minecraft:wooden_sword", { maxDurability: 30 }));
    Inventory.getInventory(player).updateSlot(3, bag.getItem(3));
    const tool = createDurableItem("minecraft:iron_pickaxe");
    assert.equal(Durability.damageInInventory(player, tool, 1, { slot: 3, sync: true }), false);
  });

  test("nameTag + matchEnchants + matchDurability combinados", () => {
    const bag = createContainer();
    const player = createPlayer("filt-1", bag);
    Inventory.getInventory(player).clearCache();
    const match = createDurableItem("minecraft:diamond_pickaxe", {
      damage: 3,
      maxDurability: 50,
      nameTag: "Lendaria",
      enchantIds: ["minecraft:efficiency", "minecraft:unbreaking"]
    });
    const other = createDurableItem("minecraft:diamond_pickaxe", {
      damage: 3,
      maxDurability: 50,
      nameTag: "Outra",
      enchantIds: ["minecraft:efficiency", "minecraft:unbreaking"]
    });
    bag.setItem(0, other);
    bag.setItem(1, match);
    Inventory.getInventory(player).updateSlot(0, other);
    Inventory.getInventory(player).updateSlot(1, match);
    const ref = createDurableItem("minecraft:diamond_pickaxe", {
      damage: 3,
      maxDurability: 50,
      nameTag: "Lendaria",
      enchantIds: ["minecraft:efficiency", "minecraft:unbreaking"]
    });
    assert.equal(
      Durability.damageInInventory(player, ref, 1, {
        nameTag: "Lendaria",
        matchEnchants: true,
        matchDurability: true,
        sync: true
      }),
      true
    );
    assert.equal(match._durability.damage, 4);
    assert.equal(other._durability.damage, 3);
  });
});

describe("Integration: sync true vs false", () => {
  test("sync true aplica no mesmo tick no container", () => {
    const bag = createContainer();
    const player = createPlayer("sync-t", bag);
    Inventory.getInventory(player).clearCache();
    const tool = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 40 });
    bag.setItem(0, tool);
    Inventory.getInventory(player).updateSlot(0, tool);
    Durability.damageInInventory(player, tool, 1, { sync: true });
    assert.equal(tool._durability.damage, 1);
  });

  test("sync false enfileira via system.run (stub executa imediato)", () => {
    const bag = createContainer();
    const player = createPlayer("sync-f", bag);
    Inventory.getInventory(player).clearCache();
    const tool = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 40 });
    bag.setItem(0, tool);
    Inventory.getInventory(player).updateSlot(0, tool);
    const ok = Durability.damageInInventory(player, tool, 1, { sync: false });
    assert.equal(ok, true);
    // stub system.run is sync
    assert.equal(tool._durability.damage, 1);
  });
});

describe("Integration: setItem stale guard", () => {
  test("setItem recusa escrita se live divergiu do cache", () => {
    const bag = createContainer();
    const player = createPlayer("stale-1", bag);
    Inventory.getInventory(player).clearCache();
    const A = createDurableItem("minecraft:iron_pickaxe", { damage: 0, maxDurability: 100 });
    bag.setItem(0, A);
    Inventory.getInventory(player).updateSlot(0, A);
    const B = createDurableItem("minecraft:gold_pickaxe", { damage: 0, maxDurability: 30 });
    bag.setItem(0, B); // divergência
    const written = Inventory.getInventory(player).setItem(0, A);
    assert.equal(written, false);
    assert.equal(bag.getItem(0).typeId, "minecraft:gold_pickaxe");
    // cache resync com live
    assert.equal(Inventory.getInventory(player).slotData(0).typeId, "minecraft:gold_pickaxe");
  });
});
