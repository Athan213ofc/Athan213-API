/* ============================================================
   Athan213-API / tests/validate.test.js
   ------------------------------------------------------------
   Testes de contrato do sistema central de validação (v0.7.0,
   item 19 do plano da versão). Roda com `node --test tests/`
   (Node 18+, runner nativo — sem dependência externa).
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { validateValue, fail, describeType, isNonEmptyString, isStringOrStringArray } from "../src/core/validate.js";

function expectFail(fn) {
  assert.throws(fn, TypeError);
}

describe("validate: string", () => {
  test("aceita string não vazia", () => {
    assert.doesNotThrow(() => validateValue("x", "abc", { type: "string" }));
  });
  test("rejeita não-string", () => {
    expectFail(() => validateValue("x", 123, { type: "string" }));
  });
  test("nonEmpty rejeita string vazia/só espaço", () => {
    expectFail(() => validateValue("x", "", { type: "string", nonEmpty: true }));
    expectFail(() => validateValue("x", "   ", { type: "string", nonEmpty: true }));
  });
});

describe("validate: number (finito)", () => {
  test("aceita número finito", () => {
    assert.doesNotThrow(() => validateValue("x", 42, { type: "number" }));
    assert.doesNotThrow(() => validateValue("x", -3.5, { type: "number" }));
  });
  test("rejeita NaN", () => {
    expectFail(() => validateValue("x", NaN, { type: "number" }));
  });
  test("rejeita Infinity e -Infinity", () => {
    expectFail(() => validateValue("x", Infinity, { type: "number" }));
    expectFail(() => validateValue("x", -Infinity, { type: "number" }));
  });
  test("rejeita não-número", () => {
    expectFail(() => validateValue("x", "42", { type: "number" }));
  });
  test("integer rejeita fracionário", () => {
    expectFail(() => validateValue("x", 1.5, { type: "number", integer: true }));
  });
  test("min rejeita abaixo do limite", () => {
    expectFail(() => validateValue("x", 0, { type: "number", min: 1 }));
    assert.doesNotThrow(() => validateValue("x", 1, { type: "number", min: 1 }));
  });
});

describe("validate: boolean", () => {
  test("aceita boolean", () => {
    assert.doesNotThrow(() => validateValue("x", true, { type: "boolean" }));
  });
  test("rejeita não-boolean", () => {
    expectFail(() => validateValue("x", "true", { type: "boolean" }));
  });
});

describe("validate: array", () => {
  test("aceita array", () => {
    assert.doesNotThrow(() => validateValue("x", [1, 2], { type: "array" }));
  });
  test("rejeita não-array", () => {
    expectFail(() => validateValue("x", { 0: 1 }, { type: "array" }));
  });
  test("minLength", () => {
    expectFail(() => validateValue("x", [1], { type: "array", minLength: 2 }));
  });
  test("itemType valida cada item com o caminho certo", () => {
    expectFail(() => validateValue("quantity", [1, "a"], { type: "array", itemType: { type: "number" } }));
    try {
      validateValue("quantity", [1, "a"], { type: "array", itemType: { type: "number" } });
      assert.fail("deveria ter lançado");
    } catch (e) {
      assert.match(e.message, /quantity\[1\]/);
    }
  });
});

describe("validate: object", () => {
  test("aceita objeto com campos conhecidos", () => {
    assert.doesNotThrow(() => validateValue("x", { a: 1 }, { type: "object", fields: { a: { type: "number" } } }));
  });
  test("rejeita chave desconhecida", () => {
    expectFail(() => validateValue("x", { z: 1 }, { type: "object", fields: { a: { type: "number" } } }));
  });
  test("freeform aceita qualquer chave sem checar valores", () => {
    assert.doesNotThrow(() => validateValue("x", { qualquer: "coisa", outro: 123 }, { type: "object", freeform: true }));
  });
  test("rejeita array/null como objeto", () => {
    expectFail(() => validateValue("x", [1, 2], { type: "object", fields: {} }));
    expectFail(() => validateValue("x", null, { type: "object", fields: {} }));
  });
});

describe("validate: dictionary", () => {
  test("aceita qualquer chave, valida só o valor", () => {
    assert.doesNotThrow(() => validateValue("x", { a: "1", b: "2" }, { type: "dictionary", valueType: "string" }));
  });
  test("rejeita valor de tipo errado", () => {
    expectFail(() => validateValue("x", { a: 1 }, { type: "dictionary", valueType: "string" }));
  });
});

describe("validate: oneOf", () => {
  test("aceita valor da lista", () => {
    assert.doesNotThrow(() => validateValue("x", "warn", { type: "oneOf", values: ["debug", "warn"] }));
  });
  test("rejeita valor fora da lista", () => {
    expectFail(() => validateValue("x", "loud", { type: "oneOf", values: ["debug", "warn"] }));
  });
});

describe("validate: helpers", () => {
  test("describeType", () => {
    assert.equal(describeType(null), "null");
    assert.equal(describeType([1]), "array");
    assert.equal(describeType(1), "number");
  });
  test("isNonEmptyString", () => {
    assert.equal(isNonEmptyString("a"), true);
    assert.equal(isNonEmptyString(""), false);
    assert.equal(isNonEmptyString(1), false);
  });
  test("isStringOrStringArray", () => {
    assert.equal(isStringOrStringArray("a"), true);
    assert.equal(isStringOrStringArray(["a", "b"]), true);
    assert.equal(isStringOrStringArray([]), false);
    assert.equal(isStringOrStringArray(["a", ""]), false);
  });
  test("fail sempre lança TypeError com contexto+caminho", () => {
    try {
      fail("campo", "motivo", "Ctx(): ");
      assert.fail("deveria ter lançado");
    } catch (e) {
      assert.ok(e instanceof TypeError);
      assert.equal(e.message, 'Ctx(): "campo" motivo');
    }
  });
});

describe("validateValue — string.pattern", () => {
  test("pattern rejeita o que não casa, com patternMessage opcional", async () => {
    const { validateValue } = await import("../src/core/validate.js");
    const rule = { type: "string", pattern: /^[a-z]+$/ };
    assert.doesNotThrow(() => validateValue("x", "abc", rule));
    assert.throws(() => validateValue("x", "ABC", rule), (e) => e instanceof TypeError && /casar/.test(e.message));
    assert.throws(() => validateValue("x", "ABC", { ...rule, patternMessage: "só minúsculas" }), /só minúsculas/);
  });
});
