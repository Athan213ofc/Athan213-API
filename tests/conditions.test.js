/* ============================================================
   Athan213-API / tests/conditions.test.js
   ------------------------------------------------------------
   Testes básicos dos comportamentos já existentes de Conditions
   (v0.7.0, item 19 do plano — "não fazer redesign, só confirmar
   que o comportamento oficial está coberto por teste").
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import Conditions from "../src/core/conditions.js";

function fakeItem({ typeId = "minecraft:diamond_pickaxe", tags = [], nameTag = null, amount = 1 } = {}) {
  return {
    typeId,
    amount,
    nameTag,
    hasTag: (t) => tags.includes(t)
  };
}

describe("Conditions.matches", () => {
  test("sem condição (undefined/null) sempre bate", () => {
    assert.equal(Conditions.matches(undefined, fakeItem()), true);
    assert.equal(Conditions.matches(null, fakeItem()), true);
  });
  test("condição que lança ao avaliar conta como falha, não propaga", () => {
    const throwing = () => {
      throw new Error("boom");
    };
    assert.equal(Conditions.matches(throwing, fakeItem()), false);
  });
  test("condição não-função lança", () => {
    assert.throws(() => Conditions.matches("nao-e-funcao", fakeItem()), TypeError);
  });
});

describe("Conditions.and/or/not", () => {
  const yes = () => true;
  const no = () => false;

  test("and: lista vazia sempre bate", () => {
    assert.equal(Conditions.and()(fakeItem()), true);
  });
  test("and: todas precisam bater", () => {
    assert.equal(Conditions.and(yes, yes)(fakeItem()), true);
    assert.equal(Conditions.and(yes, no)(fakeItem()), false);
  });
  test("or: lista vazia nunca bate", () => {
    assert.equal(Conditions.or()(fakeItem()), false);
  });
  test("or: pelo menos uma precisa bater", () => {
    assert.equal(Conditions.or(no, yes)(fakeItem()), true);
    assert.equal(Conditions.or(no, no)(fakeItem()), false);
  });
  test("not: inverte", () => {
    assert.equal(Conditions.not(yes)(fakeItem()), false);
    assert.equal(Conditions.not(no)(fakeItem()), true);
  });
});

describe("Conditions.item.tag", () => {
  test("lista vazia sempre bate", () => {
    const cond = Conditions.item.tag([]);
    assert.equal(cond(fakeItem({ tags: [] })), true);
  });
  test("mode any (padrão): pelo menos uma tag bate", () => {
    const cond = Conditions.item.tag(["a", "b"]);
    assert.equal(cond(fakeItem({ tags: ["b"] })), true);
    assert.equal(cond(fakeItem({ tags: ["c"] })), false);
  });
  test("mode all: todas as tags precisam bater", () => {
    const cond = Conditions.item.tag(["a", "b"], { mode: "all" });
    assert.equal(cond(fakeItem({ tags: ["a", "b"] })), true);
    assert.equal(cond(fakeItem({ tags: ["a"] })), false);
  });
});

describe("Conditions.item.typeId", () => {
  test("bate por string única ou array", () => {
    assert.equal(Conditions.item.typeId("minecraft:diamond_pickaxe")(fakeItem()), true);
    assert.equal(Conditions.item.typeId(["minecraft:iron_pickaxe", "minecraft:diamond_pickaxe"])(fakeItem()), true);
    assert.equal(Conditions.item.typeId("minecraft:iron_pickaxe")(fakeItem()), false);
  });
});
