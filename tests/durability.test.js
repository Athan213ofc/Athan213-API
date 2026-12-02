/* ============================================================
   Athan213-API / tests/durability.test.js
   ------------------------------------------------------------
   Testes de contrato de Durability (v0.7.1):
   - validação de argumentos de damageInInventory
   - seleção por slot respeitando todos os filtros
   - nameTag / matchEnchants / matchDurability
   - combinação de critérios
   - critérios incompatíveis
   - comportamento deferred vs sync (apenas a escolha do caminho)
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Durability from "../src/items/durability.js";
import Inventory from "../src/player/inventory.js";

function makePlayer(id = "player-1") {
  const slots = new Map();
  return {
    id,
    getComponent(name) {
      if (name === "inventory" || name === "minecraft:inventory") {
        return {
          container: {
            size: 36,
            getItem(slot) {
              return slots.has(slot) ? slots.get(slot) : undefined;
            },
            setItem(slot, item) {
              if (item == null) slots.delete(slot);
              else slots.set(slot, item);
            }
          }
        };
      }
      if (name === "equippable" || name === "minecraft:equippable") {
        return { setEquipment() {}, getEquipment() { return undefined; } };
      }
      return undefined;
    },
    getGameMode() {
      return "Survival";
    },
    dimension: { id: "overworld" },
    location: { x: 0, y: 64, z: 0 }
  };
}

function makeItem(typeId, { nameTag = null, enchantIds = null, damage = 0, maxDurability = 100 } = {}) {
  const item = {
    typeId,
    nameTag,
    amount: 1,
    maxAmount: 1,
    keepOnDeath: false,
    lockMode: "none",
    getComponent(name) {
      if (name === "minecraft:enchantable" || name === "enchantable") {
        if (!enchantIds) return undefined;
        return {
          getEnchantments() {
            return enchantIds.map(id => ({ type: { id } }));
          },
          getEnchantment() {
            return undefined;
          }
        };
      }
      if (name === "minecraft:durability" || name === "durability") {
        return { damage, maxDurability };
      }
      return undefined;
    }
  };
  return item;
}

/** Semear container mutável + cache de Inventory. */
function seedSlot(player, slot, item) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (inv) inv.setItem(slot, item);
  updateInventorySlot(player, slot, item);
}

function updateInventorySlot(player, slot, item) {
  Inventory.getInventory(player).updateSlot(slot, item);
}

function clearInventoryCache(player) {
  Inventory.getInventory(player).clearCache();
}

describe("Durability.damageInInventory — validação de argumentos", () => {
  test("rejeita player inválido", () => {
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(null, item), TypeError);
    assert.throws(() => Durability.damageInInventory({}, item), TypeError);
    assert.throws(() => Durability.damageInInventory("player", item), TypeError);
  });

  test("rejeita item inválido", () => {
    const player = makePlayer();
    assert.throws(() => Durability.damageInInventory(player, null), TypeError);
    assert.throws(() => Durability.damageInInventory(player, {}), TypeError);
    assert.throws(() => Durability.damageInInventory(player, "minecraft:stone"), TypeError);
  });

  test("rejeita damage inválido (não-inteiro, <= 0, não-finito)", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(player, item, NaN), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, Infinity), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, -Infinity), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, "1"), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 0), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, -1), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1.5), TypeError);
  });

  test("rejeita options que não é objeto", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(player, item, 1, null), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, "opts"), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, []), TypeError);
  });

  test("rejeita options.slot inválido", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(player, item, 1, { slot: 1.5 }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { slot: "5" }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { slot: NaN }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { slot: Infinity }), TypeError);
  });

  test("rejeita options.nameTag que não é string", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(player, item, 1, { nameTag: 123 }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { nameTag: true }), TypeError);
  });

  test("rejeita flags que não são boolean", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageInInventory(player, item, 1, { matchEnchants: "yes" }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { matchDurability: 1 }), TypeError);
    assert.throws(() => Durability.damageInInventory(player, item, 1, { sync: "true" }), TypeError);
  });
});

describe("Durability.damageInInventory — matching com slot explícito", () => {
  let player;

  beforeEach(() => {
    player = makePlayer();
    clearInventoryCache(player);
  });

  test("slot com typeId correto retorna true", () => {
    const item = makeItem("minecraft:diamond_pickaxe");
    seedSlot(player, 5, item);
    assert.equal(Durability.damageInInventory(player, item, 1, { slot: 5 }), true);
  });

  test("slot com typeId diferente retorna false", () => {
    const item = makeItem("minecraft:diamond_pickaxe");
    const other = makeItem("minecraft:iron_pickaxe");
    seedSlot(player, 5, other);
    assert.equal(Durability.damageInInventory(player, item, 1, { slot: 5 }), false);
  });

  test("slot vazio retorna false", () => {
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.equal(Durability.damageInInventory(player, item, 1, { slot: 5 }), false);
  });

  test("slot + nameTag: só aceita se nameTag bater", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { nameTag: "Minha Picareta" });
    const wrongName = makeItem("minecraft:diamond_pickaxe", { nameTag: "Outra" });
    seedSlot(player, 5, wrongName);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, nameTag: "Minha Picareta" }),
      false
    );

    seedSlot(player, 5, item);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, nameTag: "Minha Picareta" }),
      true
    );
  });

  test("slot + matchEnchants: só aceita se conjunto de encants for idêntico", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { enchantIds: ["minecraft:efficiency", "minecraft:unbreaking"] });
    const different = makeItem("minecraft:diamond_pickaxe", { enchantIds: ["minecraft:efficiency"] });
    seedSlot(player, 5, different);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, matchEnchants: true }),
      false
    );

    seedSlot(player, 5, item);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, matchEnchants: true }),
      true
    );
  });

  test("slot + matchDurability: só aceita se damage atual for idêntico", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { damage: 12 });
    const different = makeItem("minecraft:diamond_pickaxe", { damage: 40 });
    seedSlot(player, 5, different);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, matchDurability: true }),
      false
    );

    seedSlot(player, 5, item);
    assert.equal(
      Durability.damageInInventory(player, item, 1, { slot: 5, matchDurability: true }),
      true
    );
  });

  test("slot + combinação de critérios: todos precisam passar", () => {
    const item = makeItem("minecraft:diamond_pickaxe", {
      nameTag: "Lendária",
      enchantIds: ["minecraft:fortune"],
      damage: 7
    });
    // typeId ok, nameTag errado
    seedSlot(player, 5, makeItem("minecraft:diamond_pickaxe", { nameTag: "Comum", enchantIds: ["minecraft:fortune"], damage: 7 }));
    assert.equal(
      Durability.damageInInventory(player, item, 1, {
        slot: 5,
        nameTag: "Lendária",
        matchEnchants: true,
        matchDurability: true
      }),
      false
    );

    // tudo ok
    seedSlot(player, 5, item);
    assert.equal(
      Durability.damageInInventory(player, item, 1, {
        slot: 5,
        nameTag: "Lendária",
        matchEnchants: true,
        matchDurability: true
      }),
      true
    );
  });
});

describe("Durability.damageInInventory — busca sem slot", () => {
  let player;

  beforeEach(() => {
    player = makePlayer();
    clearInventoryCache(player);
  });

  test("encontra por typeId (primeiro slot)", () => {
    const item = makeItem("minecraft:diamond_pickaxe");
    seedSlot(player, 3, item);
    assert.equal(Durability.damageInInventory(player, item, 1), true);
  });

  test("nameTag filtra obrigatoriamente", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { nameTag: "Especial" });
    seedSlot(player, 2, makeItem("minecraft:diamond_pickaxe", { nameTag: "Normal" }));
    assert.equal(Durability.damageInInventory(player, item, 1, { nameTag: "Especial" }), false);

    seedSlot(player, 4, item);
    assert.equal(Durability.damageInInventory(player, item, 1, { nameTag: "Especial" }), true);
  });

  test("matchEnchants como filtro hard", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { enchantIds: ["minecraft:silk_touch"] });
    seedSlot(player, 1, makeItem("minecraft:diamond_pickaxe", { enchantIds: ["minecraft:fortune"] }));
    assert.equal(Durability.damageInInventory(player, item, 1, { matchEnchants: true }), false);

    seedSlot(player, 2, item);
    assert.equal(Durability.damageInInventory(player, item, 1, { matchEnchants: true }), true);
  });

  test("matchDurability como filtro hard", () => {
    const item = makeItem("minecraft:diamond_pickaxe", { damage: 3 });
    seedSlot(player, 1, makeItem("minecraft:diamond_pickaxe", { damage: 50 }));
    assert.equal(Durability.damageInInventory(player, item, 1, { matchDurability: true }), false);

    seedSlot(player, 2, item);
    assert.equal(Durability.damageInInventory(player, item, 1, { matchDurability: true }), true);
  });

  test("critérios incompatíveis (nada no inventário bate) retorna false", () => {
    const item = makeItem("minecraft:netherite_pickaxe", {
      nameTag: "Unica",
      enchantIds: ["minecraft:mending"],
      damage: 1
    });
    seedSlot(player, 0, makeItem("minecraft:netherite_pickaxe", { nameTag: "Outra", damage: 1 }));
    seedSlot(player, 1, makeItem("minecraft:diamond_pickaxe", { nameTag: "Unica", damage: 1 }));
    assert.equal(
      Durability.damageInInventory(player, item, 1, {
        nameTag: "Unica",
        matchEnchants: true,
        matchDurability: true
      }),
      false
    );
  });
});

describe("Durability.damage / damageNow — validação e contrato", () => {
  test("existem e são funções", () => {
    assert.equal(typeof Durability.damage, "function");
    assert.equal(typeof Durability.damageNow, "function");
    assert.equal(typeof Durability.damageInInventory, "function");
  });

  test("damage() rejeita argumentos inválidos", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damage(null, item, 0, 1), TypeError);
    assert.throws(() => Durability.damage(player, null, 0, 1), TypeError);
    assert.throws(() => Durability.damage(player, item, null, 1), TypeError);
    assert.throws(() => Durability.damage(player, item, 0, 0), TypeError);
    assert.throws(() => Durability.damage(player, item, 0, -5), TypeError);
    assert.throws(() => Durability.damage(player, item, 0, NaN), TypeError);
    assert.throws(() => Durability.damage(player, item, 0, 1.5), TypeError);
  });

  test("damageNow() rejeita argumentos inválidos", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    assert.throws(() => Durability.damageNow(null, item, 0, 1), TypeError);
    assert.throws(() => Durability.damageNow(player, null, 0, 1), TypeError);
    assert.throws(() => Durability.damageNow(player, item, null, 1), TypeError);
    assert.throws(() => Durability.damageNow(player, item, 0, 0), TypeError);
    assert.throws(() => Durability.damageNow(player, item, 0, -5), TypeError);
    assert.throws(() => Durability.damageNow(player, item, 0, Infinity), TypeError);
  });

  test("damage() e damageNow() aceitam argumentos válidos sem lançar", () => {
    const player = makePlayer();
    const item = makeItem("minecraft:diamond_pickaxe");
    // applyDurabilityDamage pode no-op (sem componente durability real no stub),
    // o que importa é que a validação passe e a chamada não lance.
    assert.doesNotThrow(() => Durability.damage(player, item, 0, 1));
    assert.doesNotThrow(() => Durability.damageNow(player, item, "Mainhand", 2));
  });
});
