import { assert, isNonEmptyString, isStringOrStringArray } from "./validate.js";

/* ============================================================
   Athan213-API / src/core/conditions.js
   ------------------------------------------------------------
   Módulo genérico de condições, usado tanto internamente pela API
   (ex: OreDrop.drop) quanto pelo projeto que a importa (ex:
   Inventory.getInventory(player).clear). Uma "condição" é só uma função
   `(target) => boolean` — isso permite compor com and/or/not sem o
   módulo precisar saber o tipo de `target`.

   Os matchers concretos exportados aqui (`item.tag`, `item.typeId`, ...)
   são sobre ItemStack, mas o núcleo (`and`/`or`/`not`/`matches`/`custom`,
   soltos no topo) não é acoplado a item — condições sobre Block/Entity/
   outra coisa bastam ser funções no mesmo formato, ou via `custom()`.

   Uma condição que lança ao avaliar (ex: getComponent num objeto
   inesperado) é tratada como "não bateu" (`false`), sem propagar a
   exceção — a maioria dos usos é filtrar candidatos num loop, onde
   um item exótico não deveria derrubar a operação inteira.

   Sempre use `Conditions.and(...)`/`Conditions.item.tag(...)` etc. — o
   módulo é exposto só como namespace em index.js, nunca "achatado" no
   escopo global.
   ============================================================ */

const CTX = "Conditions: ";

/**
 * Roda `condition` contra `target`; erro na avaliação conta como "não bateu".
 * @param {(target: unknown) => boolean | undefined | null} condition - `undefined`/`null` sempre bate.
 * @param {unknown} target
 * @returns {boolean}
 */
function matches(condition, target) {
  if (condition === undefined || condition === null) return true; // sem condição = sempre passa
  assert(typeof condition === "function", "condition", "precisa ser uma condição (função) — veja Conditions.and/or/not/item.tag/etc.", CTX);
  try {
    return !!condition(target);
  } catch {
    return false;
  }
}

/* ---- Composição — funcionam com QUALQUER condição, de qualquer target --- */

/**
 * Todas as condições precisam bater. Lista vazia = sempre bate (elemento neutro do AND).
 * @param {...(target: unknown) => boolean} conditions
 * @returns {(target: unknown) => boolean}
 */
function and(...conditions) {
  conditions.forEach((c, i) => assert(typeof c === "function", `conditions[${i}]`, "precisa ser uma condição (função)", CTX + "and(): "));
  return (target) => conditions.every((c) => matches(c, target));
}

/**
 * Pelo menos uma condição precisa bater. Lista vazia = nunca bate (elemento neutro do OR).
 * @param {...(target: unknown) => boolean} conditions
 * @returns {(target: unknown) => boolean}
 */
function or(...conditions) {
  conditions.forEach((c, i) => assert(typeof c === "function", `conditions[${i}]`, "precisa ser uma condição (função)", CTX + "or(): "));
  return (target) => (conditions.length === 0 ? false : conditions.some((c) => matches(c, target)));
}

/**
 * Inverte uma condição.
 * @param {(target: unknown) => boolean} condition
 * @returns {(target: unknown) => boolean}
 */
function not(condition) {
  assert(typeof condition === "function", "condition", "precisa ser uma condição (função)", CTX + "not(): ");
  return (target) => !matches(condition, target);
}

/**
 * Sempre bate — útil como valor padrão explícito em vez de `undefined`.
 * @returns {(target: unknown) => true}
 */
function always() {
  return () => true;
}

/**
 * Escape hatch: transforma um predicado qualquer numa condição, pra compor com and/or/not.
 * @param {(target: unknown) => boolean} predicate
 * @returns {(target: unknown) => boolean}
 */
function custom(predicate) {
  assert(typeof predicate === "function", "predicate", "precisa ser uma função", CTX + "custom(): ");
  return (target) => !!predicate(target);
}

/* ---- Matchers de ItemStack ------------------------------------------- */

/**
 * O item tem o typeId (ou um dos typeIds) informado?
 * @param {string | string[]} typeIds
 * @returns {(item: unknown) => boolean}
 */
function itemTypeId(typeIds) {
  assert(isStringOrStringArray(typeIds), "typeIds", "precisa ser uma string ou um array de strings não vazias", "Conditions.item.typeId(): ");
  const list = Array.isArray(typeIds) ? typeIds : [typeIds];
  return (item) => !!item && list.includes(item.typeId);
}

/**
 * O item tem a tag (ou alguma/todas as tags) informada?
 * Lista vazia = sempre bate — mesmo comportamento do `condition.tags`
 * original de `oreSystem` ("nenhuma tag exigida = qualquer picareta serve").
 * @param {string | string[]} tags
 * @param {{ mode?: "any" | "all" }} [options] - "any" (padrão): pelo menos uma tag bate. "all": todas precisam bater.
 * @returns {(item: unknown) => boolean}
 */
function itemTag(tags, options = {}) {
  const list = Array.isArray(tags) ? tags : [tags];
  assert(list.every(isNonEmptyString), "tags", "precisa ser uma string ou um array de strings não vazias", "Conditions.item.tag(): ");
  const { mode = "any" } = options;
  assert(mode === "any" || mode === "all", "options.mode", 'precisa ser "any" ou "all"', "Conditions.item.tag(): ");
  return (item) => {
    if (!item || typeof item.hasTag !== "function") return false;
    if (list.length === 0) return true;
    return mode === "all" ? list.every((t) => item.hasTag(t)) : list.some((t) => item.hasTag(t));
  };
}

/**
 * O `nameTag` (nome customizado) do item é exatamente esse valor?
 * @param {string} name
 * @returns {(item: unknown) => boolean}
 */
function itemNameTag(name) {
  assert(isNonEmptyString(name), "name", "precisa ser uma string não vazia", "Conditions.item.nameTag(): ");
  return (item) => !!item && (item.nameTag ?? null) === name;
}

/**
 * A quantidade (`item.amount`) está dentro da faixa `[min, max]`?
 * @param {{ min?: number, max?: number }} [range]
 * @returns {(item: unknown) => boolean}
 */
function itemAmount(range = {}) {
  const { min = 0, max = Infinity } = range;
  assert(typeof min === "number" && typeof max === "number" && min <= max, "range", "precisa ser { min?, max? } com min <= max", "Conditions.item.amount(): ");
  return (item) => !!item && item.amount >= min && item.amount <= max;
}

/**
 * A fração de durabilidade restante (0 a 1, igual `slotData.durability.fraction`
 * de `Inventory`) está dentro de `[min, max]`? Item sem componente de
 * durabilidade nunca bate (não tem fração pra comparar).
 * @param {{ min?: number, max?: number }} [range]
 * @returns {(item: unknown) => boolean}
 */
function itemDurabilityFraction(range = {}) {
  const { min = 0, max = 1 } = range;
  assert(typeof min === "number" && typeof max === "number" && min <= max, "range", "precisa ser { min?, max? } com min <= max", "Conditions.item.durabilityFraction(): ");
  return (item) => {
    if (!item) return false;
    let comp;
    try {
      comp = item.getComponent("minecraft:durability");
    } catch {
      return false;
    }
    if (!comp || comp.maxDurability <= 0) return false;
    const fraction = Math.max(0, Math.min(1, (comp.maxDurability - comp.damage) / comp.maxDurability));
    return fraction >= min && fraction <= max;
  };
}

/**
 * O item tem esse encantamento com nível >= `minLevel`?
 * @param {string} enchantId - ex: "fortune", "silk_touch", "unbreaking"
 * @param {{ minLevel?: number }} [options]
 * @returns {(item: unknown) => boolean}
 */
function itemEnchant(enchantId, options = {}) {
  assert(isNonEmptyString(enchantId), "enchantId", "precisa ser uma string não vazia", "Conditions.item.enchant(): ");
  const { minLevel = 1 } = options;
  assert(typeof minLevel === "number" && minLevel >= 0, "options.minLevel", "precisa ser um número >= 0", "Conditions.item.enchant(): ");
  return (item) => {
    if (!item) return false;
    let comp;
    try {
      comp = item.getComponent("minecraft:enchantable");
    } catch {
      return false;
    }
    const level = comp?.getEnchantment(enchantId)?.level ?? 0;
    return level >= minLevel;
  };
}

const Conditions = Object.freeze({
  matches,
  and,
  or,
  not,
  always,
  custom,
  item: Object.freeze({
    typeId: itemTypeId,
    tag: itemTag,
    nameTag: itemNameTag,
    amount: itemAmount,
    durabilityFraction: itemDurabilityFraction,
    enchant: itemEnchant
  })
});

export { Conditions };
export default Conditions;
