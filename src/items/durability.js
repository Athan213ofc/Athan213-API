import * as MC from "@minecraft/server";
import Inventory from "../player/inventory.js";
import { assert, describeType } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/items/durability.js
   ------------------------------------------------------------
   Aplica dano de durabilidade em ferramentas/armas/armaduras,
   respeitando Unbreaking e tocando o som de quebra quando o item
   se esgota.

   `damage` (deferido, padrão) agenda a aplicação via MC.system.run(),
   enquanto `damageNow` aplica na hora (síncrono). Use `damageNow` só
   quando já tiver certeza de que o contexto é seguro: chamar `damage`
   de dentro de uma task já enfileirada (taskQueue.js) soma dois
   atrasos, não um — e se o jogador trocar de item/slot nesse
   intervalo, o dano pode cair no item errado ou num slot que já não
   tem mais aquela ferramenta.

   Escrita de volta: um `itemSlot` numérico (índice do container de
   inventário) passa por `Inventory.getInventory(user).setItem`, que recusa a
   escrita se o slot mudou nesse meio-tempo — fecha a mesma janela de
   corrida que faria o dano cair no lugar errado. Um `itemSlot` string
   (slot de equipamento — mainhand/offhand/armadura) não passa pelo
   cache de Inventory (documentado), então escreve direto via
   `equipment.setEquipment`.

   `damageInInventory` acha o item certo na mochila (por slot
   explícito ou por critérios de correspondência) e delega pra
   `damage`/`damageNow` — ver o docblock da função pra critérios.
   ============================================================ */

const CONTEXT_DAMAGE = "Durability.damage(): ";
const CONTEXT_DAMAGE_NOW = "Durability.damageNow(): ";
const CONTEXT_INVENTORY = "Durability.damageInInventory(): ";

/**
 * @param {*} value - Deve ter `getComponent` e `id` (Player ou Entity).
 * @param {string} path
 * @param {string} context
 */
function assertPlayerLike(value, path, context) {
  assert(
    value && typeof value.getComponent === "function" && typeof value.id !== "undefined",
    path,
    "precisa ser um Player válido",
    context
  );
}

/**
 * @param {*} value
 * @param {string} path
 * @param {string} context
 */
function assertItemStack(value, path, context) {
  assert(
    value && typeof value === "object" && typeof value.typeId === "string",
    path,
    `precisa ser um ItemStack válido (com typeId), recebido: ${describeType(value)}`,
    context
  );
}

/**
 * Contrato de `damage` em todas as funções públicas de Durability:
 * inteiro finito >= 1. Negativo poderia "reparar" via `durability.damage += n`;
 * zero é operação sem sentido; não-finitos quebram a lógica de Unbreaking.
 */
/**
 * @param {number} value - Quantidade de dano proposta.
 * @param {string} path
 * @param {string} context
 */
function assertDamageAmount(value, path, context) {
  assert(
    typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 1,
    path,
    `precisa ser um inteiro >= 1, recebido: ${describeType(value) === "number" ? value : describeType(value)}`,
    context
  );
}

/**
 * itemSlot em damage/damageNow: índice numérico do inventário OU string de
 * slot de equipamento (ex: "Mainhand"). Validação leve — o runtime do
 * Bedrock rejeita slots inválidos no setEquipment/setItem.
 * @param {number|string} value
 * @param {string} path
 * @param {string} context
 */
function assertItemSlot(value, path, context) {
  const isNumber = typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
  const isString = typeof value === "string" && value.length > 0;
  assert(
    isNumber || isString,
    path,
    `precisa ser um inteiro (slot de inventário) ou string não vazia (slot de equipamento), recebido: ${describeType(value) === "number" ? value : describeType(value)}`,
    context
  );
}

/**
 * Escreve o item (ou `null`, se quebrou) de volta no slot de origem.
 * @param {MC.Player} user
 * @param {number|string} itemSlot - Índice de inventário, ou nome do slot de equipamento.
 * @param {MC.ItemStack|null} itemOrNull
 * @param {MC.EntityEquippableComponent} [equipment]
 * @returns {boolean} `false` se a escrita no inventário foi recusada (slot mudou nesse meio-tempo).
 */
function writeToolBack(user, itemSlot, itemOrNull, equipment) {
  if (typeof itemSlot === "number") {
    // Cache-aware: recusa a escrita (e ressincroniza o cache sozinho)
    // se o slot não tiver mais o que o cache achava que tinha.
    return Inventory.getInventory(user).setItem(itemSlot, itemOrNull);
  }
  // Equipamento não passa pelo cache de Inventory — sem checagem de
  // staleness possível aqui, escreve direto como sempre fez.
  equipment?.setEquipment(itemSlot, itemOrNull);
  return true;
}

/**
 * Aplica de fato o dano de durabilidade — respeitando Unbreaking e
 * game mode (só afeta itens em Survival). Quebra o item (e toca o som)
 * se o dano exceder a durabilidade restante.
 * @param {MC.Player} user
 * @param {MC.ItemStack} item
 * @param {number|string} itemSlot
 * @param {number} damage
 */
function applyDurabilityDamage(user, item, itemSlot, damage) {
  if (user.getGameMode() !== "Survival") return;
  const equipment = user.getComponent("equippable");
  const enchant = item.getComponent("enchantable");
  const durability = item.getComponent("durability");
  if (!durability) return;
  const currentDim = MC.world.getDimension(user.dimension.id);
  const unbreakingLevel = enchant?.getEnchantment("unbreaking")?.level ?? 0;
  const breakChance = 100 / (unbreakingLevel + 1);
  if (breakChance < Math.random() * 100) return;
  const currentDurability = durability.maxDurability - durability.damage;
  if (durability.damage >= durability.maxDurability || currentDurability < damage) {
    // Só toca o som de quebra se a escrita realmente aconteceu — se foi
    // recusada (item já não estava mais lá), não há nada pra quebrar.
    if (writeToolBack(user, itemSlot, null, equipment)) {
      currentDim.playSound("random.break", user.location);
    }
  } else {
    durability.damage += damage;
    writeToolBack(user, itemSlot, item, equipment);
  }
}

/**
 * Aplica dano de durabilidade em `item` — versão DEFERIDA (padrão): agenda
 * a aplicação via `MC.system.run()` em vez de aplicar na hora, igual ao
 * comportamento dos addons originais. Use `damageNow` quando já tiver
 * certeza de que o contexto é seguro (ver aviso de risco de contexto no
 * topo do arquivo — dano deferido enfileirado dentro de uma task já
 * enfileirada soma dois atrasos, não um).
 *
 * `damage` deve ser um inteiro >= 1.
 *
 * @returns {void} — a operação é assíncrona por natureza. Não informa se a
 *   aplicação foi bem-sucedida; use `damageNow` quando precisar de feedback
 *   imediato no mesmo tick.
 */
function damage(user, item, itemSlot, damageAmount = 1) {
  assertPlayerLike(user, "user", CONTEXT_DAMAGE);
  assertItemStack(item, "item", CONTEXT_DAMAGE);
  assertItemSlot(itemSlot, "itemSlot", CONTEXT_DAMAGE);
  assertDamageAmount(damageAmount, "damage", CONTEXT_DAMAGE);
  MC.system.run(() => applyDurabilityDamage(user, item, itemSlot, damageAmount));
}

/**
 * Aplica dano de durabilidade em `item` IMEDIATAMENTE (síncrono) — use
 * quando já tiver certeza de que o contexto é seguro (ver aviso de risco
 * de contexto no topo do arquivo).
 *
 * `damage` deve ser um inteiro >= 1.
 *
 * @returns {void}
 */
function damageNow(user, item, itemSlot, damageAmount = 1) {
  assertPlayerLike(user, "user", CONTEXT_DAMAGE_NOW);
  assertItemStack(item, "item", CONTEXT_DAMAGE_NOW);
  assertItemSlot(itemSlot, "itemSlot", CONTEXT_DAMAGE_NOW);
  assertDamageAmount(damageAmount, "damage", CONTEXT_DAMAGE_NOW);
  applyDurabilityDamage(user, item, itemSlot, damageAmount);
}

/**
 * @param {MC.ItemStack} item
 * @returns {string[]|null} IDs dos encantamentos do item, ou `null` se não for encantável.
 */
function readItemEnchantIds(item) {
  try {
    const ench = item.getComponent("minecraft:enchantable");
    return ench ? ench.getEnchantments().map(e => e.type.id) : null;
  } catch {
    return null;
  }
}

/**
 * @param {string[]|null} a
 * @param {string[]|null} b
 * @returns {boolean} `true` se `a` e `b` tiverem exatamente o mesmo conjunto de IDs (níveis ignorados).
 */
function sameEnchantSet(a, b) {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  return listA.every(id => listB.includes(id));
}

/**
 * Verifica se um slotData (do cache de Inventory) corresponde aos critérios
 * solicitados em relação ao ItemStack de referência. Não é exportada.
 *
 * Regras: `typeId` sempre precisa bater; `nameTag`, se fornecido, é filtro
 * obrigatório; `matchEnchants` exige o mesmo conjunto de IDs de
 * encantamento (níveis ignorados); `matchDurability` exige o mesmo `damage`
 * atual de durabilidade.
 * @param {object|null} data - slotData candidato.
 * @param {MC.ItemStack} item - Item de referência.
 * @param {{nameTag?: string, matchEnchants?: boolean, matchDurability?: boolean, itemEnchantIds?: string[]|null, itemDamage?: number}} criteria
 * @returns {boolean}
 */
function slotDataMatchesCriteria(data, item, { nameTag, matchEnchants, matchDurability, itemEnchantIds, itemDamage }) {
  if (!data || data.typeId !== item.typeId) return false;
  if (nameTag !== undefined && data.nameTag !== nameTag) return false;
  if (matchEnchants && !sameEnchantSet(itemEnchantIds, data.enchantIds)) return false;
  if (matchDurability) {
    const candDamage = data.durability?.damage;
    if (itemDamage === undefined || candDamage === undefined || candDamage !== itemDamage) return false;
  }
  return true;
}

/**
 * Acha o item na mochila e aplica dano de durabilidade nele.
 *
 * Critérios de correspondência (em `options`):
 * - `slot` (number): se informado, olha somente esse slot — os demais
 *   filtros abaixo continuam valendo.
 * - `nameTag`: filtro obrigatório.
 * - `matchEnchants` (default false): exige o mesmo conjunto de IDs de
 *   encantamento que `item` (níveis ignorados).
 * - `matchDurability` (default false): exige o mesmo `damage` atual que `item`.
 * - `sync` (default false): `true` usa `damageNow` (imediato); caso contrário, `damage` (deferido).
 *
 * Sem nenhum critério extra, comportamento padrão: primeiro slot cujo
 * `typeId` bate com o de `item`.
 *
 * @param {MC.Player} player
 * @param {MC.ItemStack} item - Item de referência a procurar.
 * @param {number} [dmg] - Inteiro >= 1.
 * @param {{slot?: number, nameTag?: string, matchEnchants?: boolean, matchDurability?: boolean, sync?: boolean}} [options]
 * @returns {boolean} `true` se um item correspondente foi encontrado e a aplicação
 * de dano foi enfileirada (ou executada, com `sync: true`); `false` se nenhum item
 * satisfez os critérios. Não indica se o dano de fato reduziu a durabilidade
 * (Unbreaking pode ignorar o dano, ou o item pode quebrar — detalhe interno
 * de `applyDurabilityDamage`).
 */
function damageInInventory(player, item, dmg = 1, options = {}) {
  // --- validação de argumentos (falha imediata, antes de qualquer efeito) ---
  assertPlayerLike(player, "player", CONTEXT_INVENTORY);
  assertItemStack(item, "item", CONTEXT_INVENTORY);
  assertDamageAmount(dmg, "damage", CONTEXT_INVENTORY);
  assert(
    typeof options === "object" && options !== null && !Array.isArray(options),
    "options",
    `precisa ser um objeto, recebido: ${describeType(options)}`,
    CONTEXT_INVENTORY
  );

  const { slot, nameTag, matchEnchants = false, matchDurability = false, sync = false } = options;

  if (slot !== undefined) {
    assert(
      typeof slot === "number" && Number.isFinite(slot) && Number.isInteger(slot),
      "options.slot",
      `precisa ser um inteiro finito, recebido: ${describeType(slot) === "number" ? slot : describeType(slot)}`,
      CONTEXT_INVENTORY
    );
  }
  if (nameTag !== undefined) {
    assert(
      typeof nameTag === "string",
      "options.nameTag",
      `precisa ser uma string, recebido: ${describeType(nameTag)}`,
      CONTEXT_INVENTORY
    );
  }
  assert(typeof matchEnchants === "boolean", "options.matchEnchants", `precisa ser um boolean, recebido: ${describeType(matchEnchants)}`, CONTEXT_INVENTORY);
  assert(typeof matchDurability === "boolean", "options.matchDurability", `precisa ser um boolean, recebido: ${describeType(matchDurability)}`, CONTEXT_INVENTORY);
  assert(typeof sync === "boolean", "options.sync", `precisa ser um boolean, recebido: ${describeType(sync)}`, CONTEXT_INVENTORY);

  const apply = sync ? damageNow : damage;
  const itemEnchantIds = matchEnchants ? readItemEnchantIds(item) : null;
  const itemDamage = matchDurability ? item.getComponent("minecraft:durability")?.damage : undefined;
  const criteria = { nameTag, matchEnchants, matchDurability, itemEnchantIds, itemDamage };

  /** Snapshot mínimo do ItemStack vivo pra revalidar critérios (cache pode estar stale). */
  function liveSlotData(liveItem) {
    if (!liveItem) return null;
    let dur = null;
    try {
      const c = liveItem.getComponent("minecraft:durability");
      if (c) dur = { damage: c.damage };
    } catch { /* ignore */ }
    return {
      typeId: liveItem.typeId,
      nameTag: liveItem.nameTag ?? null,
      enchantIds: readItemEnchantIds(liveItem),
      durability: dur
    };
  }

  /** @param {number} slotIndex @returns {MC.ItemStack|null} */
  function getLiveItem(slotIndex) {
    const inv = player.getComponent("minecraft:inventory")?.container
      ?? player.getComponent("inventory")?.container;
    if (!inv) return null;
    return inv.getItem(slotIndex) ?? null;
  }

  /**
   * Aplica só se o slot vivo ainda satisfaz os critérios.
   * Usa o ItemStack do container (não a referência do caller) pra mutação
   * refletir o inventário real e o setItem (Inventory) não recusar por identidade.
   */
  function applyToLiveSlot(slotIndex) {
    const live = getLiveItem(slotIndex);
    if (!slotDataMatchesCriteria(liveSlotData(live), item, criteria)) return false;
    apply(player, live, slotIndex, dmg);
    return true;
  }

  // --- caminho com slot explícito ---
  if (slot !== undefined) {
    const data = Inventory.getInventory(player).slotData(slot);
    if (!slotDataMatchesCriteria(data, item, criteria)) return false;
    return applyToLiveSlot(slot);
  }

  // --- busca pelo inventário (cache pra candidatos; revalidação no vivo) ---
  const preferEnchants = !matchEnchants;
  const preferDurability = !matchDurability;
  const refEnchantIds = preferEnchants ? readItemEnchantIds(item) : null;
  const refDamage = preferDurability ? item.getComponent("minecraft:durability")?.damage : undefined;

  const inv = Inventory.getInventory(player);
  let bestSlot = -1;
  let bestScore = -1;
  for (const candidateSlot of inv.allSlots()) {
    const data = inv.slotData(candidateSlot);
    if (!slotDataMatchesCriteria(data, item, criteria)) continue;

    let score = 0;
    if (preferEnchants && sameEnchantSet(refEnchantIds, data.enchantIds)) score += 2;
    if (preferDurability && data.durability && refDamage !== undefined && data.durability.damage === refDamage) {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSlot = candidateSlot;
    }
  }

  if (bestSlot === -1) return false;
  return applyToLiveSlot(bestSlot);
}

const Durability = Object.freeze({
  damage,
  damageNow,
  damageInInventory
});

export { Durability };
export default Durability;
