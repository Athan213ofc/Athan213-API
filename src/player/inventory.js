import * as MC from "@minecraft/server";
import Conditions from "../core/conditions.js";
import { assert, isStringOrStringArray } from "../core/validate.js";

/**
 * @param {MC.Player} player
 * @param {string} context - Prefixo pra mensagem de erro (ex: "Inventory.getItemCount(): ").
 */
function assertPlayer(player, context) {
  assert(player && typeof player.getComponent === "function" && typeof player.id !== "undefined", "player", "precisa ser um Player válido", context);
}

/* ============================================================
   Athan213-API / src/player/inventory.js
   ------------------------------------------------------------
   Cache de inventário por jogador — Map<slot, slotData> mantido
   incrementalmente via world.afterEvents.playerInventoryItemChange,
   em vez de re-escaneado do zero a cada tick.

   slotData = {
     typeId, amount, maxAmount, nameTag, keepOnDeath, lockMode,
     durability, enchantIds, itemStack
   }
   - durability: null se o item não tiver componente de durabilidade.
     Quando existe: { damage, max, remaining, fraction }, onde
     fraction = remaining / max (0 a 1, 1 = sem dano) — o jeito mais
     fácil de comparar durabilidade entre itens com máximos diferentes.
   - enchantIds: array de ids de encantamento no item, ou null se o
     item não for encantável.
   - itemStack: o ItemStack em si — é uma CÓPIA (igual qualquer
     retorno de container.getItem()), então mudar uma propriedade
     dela não altera o item de verdade nem o resto do cache; escreva
     de volta com setInventorySlot (ou o `.setItem` de getInventory).

   Este módulo se inscreve sozinho em playerInventoryItemChange
   (mantém o cache em dia), playerLeave (libera memória) e
   playerSpawn (re-scan defensivo pós-respawn, já que uma remoção em
   massa por morte pode não disparar um evento por slot) — nenhum
   projeto precisa registrar isso no próprio main.js.
   ============================================================ */

const slotCaches = new Map(); // playerId -> Map<slot, slotData>
const initializedPlayers = new Set(); // playerIds cujo cache já teve o primeiro scan completo

/**
 * Lê o componente de durabilidade de um item, já convertido pro formato
 * `durability` do slotData (ver cabeçalho deste arquivo).
 * @param {MC.ItemStack} item
 * @returns {{damage: number, max: number, remaining: number, fraction: number}|null}
 */
function readDurability(item) {
  try {
    const durComp = item.getComponent("minecraft:durability");
    if (!durComp || durComp.maxDurability <= 0) return null;
    const damage = durComp.damage;
    const max = durComp.maxDurability;
    const remaining = max - damage;
    return {
      damage,
      max,
      remaining,
      fraction: Math.max(0, Math.min(1, remaining / max))
    };
  } catch {
    return null;
  }
}

/**
 * Converte um ItemStack no formato de slotData (ver cabeçalho deste arquivo).
 * @param {MC.ItemStack|undefined|null} item
 * @returns {object|null} `null` se `item` for vazio.
 */
function readSlotData(item) {
  if (!item) return null;
  let enchantIds = null;
  try {
    const enchComp = item.getComponent("minecraft:enchantable");
    if (enchComp) enchantIds = enchComp.getEnchantments().map(e => e.type.id);
  } catch { /* mantém enchantIds como null */ }
  return {
    typeId: item.typeId,
    amount: item.amount,
    maxAmount: item.maxAmount,
    nameTag: item.nameTag ?? null,
    keepOnDeath: item.keepOnDeath,
    lockMode: item.lockMode,
    durability: readDurability(item),
    enchantIds,
    itemStack: item
  };
}

/**
 * @param {string} playerId
 * @returns {Map<number, object>} O cache do jogador, criando um vazio se ainda não existir.
 */
function getOrCreateSlotCache(playerId) {
  let cache = slotCaches.get(playerId);
  if (!cache) {
    cache = new Map();
    slotCaches.set(playerId, cache);
  }
  return cache;
}

/**
 * Re-scan completo do inventário — usado só pra semear o cache na primeira
 * vez que um jogador é visto. Toda atualização depois disso é incremental,
 * via `updateInventorySlot`.
 * @param {MC.Player} player
 * @returns {Map<number, object>} O cache já preenchido.
 */
function rescanInventory(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const cache = getOrCreateSlotCache(player.id);
  cache.clear();
  if (!inv) return cache;
  for (let slot = 0; slot < inv.size; slot++) {
    const data = readSlotData(inv.getItem(slot));
    if (data) cache.set(slot, data);
  }
  initializedPlayers.add(player.id);
  return cache;
}

/**
 * Garante que o cache do jogador já teve seu primeiro scan completo,
 * rodando `rescanInventory` se ainda não.
 * @param {MC.Player} player
 * @returns {Map<number, object>}
 */
function ensureInitialized(player) {
  if (!initializedPlayers.has(player.id)) rescanInventory(player);
  return getOrCreateSlotCache(player.id);
}

/**
 * Atualiza a entrada de UM slot no cache. Chamada automaticamente pelo
 * listener de playerInventoryItemChange no fim deste arquivo, e também por
 * `setInventorySlot` logo após escrever no container de verdade.
 * @param {MC.Player} player
 * @param {number} slot
 * @param {MC.ItemStack|null|undefined} itemStack - O item atual do slot (`null`/`undefined` = slot vazio).
 */
function updateInventorySlot(player, slot, itemStack) {
  const cache = ensureInitialized(player);
  const data = readSlotData(itemStack);
  if (data) cache.set(slot, data);
  else cache.delete(slot);
}

/**
 * `cached` e `live` são o mesmo item físico? Usado por `setInventorySlot`
 * pra detectar se o slot mudou entre o momento em que o cache foi lido e a
 * escrita de fato acontecer. typeId/amount cobre a maioria dos casos;
 * nameTag/durability.damage/enchantIds cobre o caso mais raro de dois
 * stacks com mesmo typeId+amount trocarem de lugar no mesmo slot (ex: duas
 * picaretas de diamante com desgaste diferente).
 * @param {object|null} cached - slotData que estava no cache.
 * @param {object|null} live - slotData lido agora, direto do container.
 * @returns {boolean}
 */
function sameSlotIdentity(cached, live) {
  if (!cached && !live) return true;
  if (!cached || !live) return false;
  if (cached.typeId !== live.typeId) return false;
  if (cached.amount !== live.amount) return false;
  if (cached.nameTag !== live.nameTag) return false;
  if ((cached.durability?.damage ?? null) !== (live.durability?.damage ?? null)) return false;
  const cachedEnch = cached.enchantIds ? [...cached.enchantIds].sort().join(",") : null;
  const liveEnch = live.enchantIds ? [...live.enchantIds].sort().join(",") : null;
  return cachedEnch === liveEnch;
}

/**
 * Escreve `itemStack` no slot do inventário de verdade E atualiza o cache na
 * mesma chamada — evita a janela em que o container já mudou mas o cache
 * ainda não (o evento playerInventoryItemChange só chega depois). Passe
 * `null`/`undefined` pra esvaziar o slot.
 *
 * Antes de escrever, confere se o item que está de fato nesse slot agora
 * ainda bate com o que o cache tinha quando foi lido (`sameSlotIdentity`).
 * Isso fecha uma janela de corrida: se o jogador mover um item de/para este
 * slot no mesmo tick em que algum sistema já leu o cache e decidiu mutar o
 * item com base nesse snapshot, escrever por cima recriaria/duplicaria
 * item. Quando isso é detectado, a escrita é recusada, o cache é
 * ressincronizado com o item ao vivo, e quem chamou recebe `false`.
 *
 * Cobre só slots do container de inventário (mochila + hotbar) — pra
 * slots de equipamento use o componente `equippable` diretamente.
 *
 * @param {MC.Player} player
 * @param {number} slot
 * @param {MC.ItemStack|null|undefined} itemStack - `null`/`undefined` esvazia o slot.
 * @returns {boolean} `false` se o jogador não tiver componente de inventário,
 * ou se a escrita foi recusada por slot desatualizado (ver acima).
 */
function setInventorySlot(player, slot, itemStack) {
  assertPlayer(player, "Inventory.setInventorySlot(): ");
  assert(Number.isInteger(slot) && slot >= 0, "slot", "precisa ser um número inteiro >= 0", "Inventory.setInventorySlot(): ");
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;

  const cache = ensureInitialized(player);
  const liveItem = inv.getItem(slot);

  if (!sameSlotIdentity(cache.get(slot) ?? null, readSlotData(liveItem))) {
    // Cache desatualizado pra este slot — provavelmente o item se moveu no
    // mesmo tick, entre a leitura que gerou `itemStack` e esta chamada.
    // Não escreve por cima do que está lá de verdade; só resincroniza o
    // cache com a realidade e devolve o controle pra quem chamou.
    updateInventorySlot(player, slot, liveItem ?? null);
    return false;
  }

  inv.setItem(slot, itemStack ?? undefined);
  updateInventorySlot(player, slot, itemStack ?? null);
  return true;
}

/**
 * Libera o cache de um jogador. Chamado automaticamente no playerLeave.
 * @param {string} playerId
 */
function clearInventoryCache(playerId) {
  slotCaches.delete(playerId);
  initializedPlayers.delete(playerId);
}

/**
 * Retorna `{ typeId: quantidadeTotal }` somando todos os slots cacheados.
 * Derivado do cache por slot — só é reconstruído quando o inventário
 * realmente muda, não a cada chamada.
 * @param {MC.Player} player
 * @returns {Record<string, number>}
 */
function buildInventorySnapshot(player) {
  assertPlayer(player, "Inventory.buildInventorySnapshot(): ");
  const cache = ensureInitialized(player);
  const map = {};
  for (const data of cache.values()) {
    map[data.typeId] = (map[data.typeId] ?? 0) + data.amount;
  }
  return map;
}

/**
 * Retorna o Map<slot, slotData> cru do cache — ver o formato completo de
 * slotData no cabeçalho deste arquivo. Use quando precisar de mais do que a
 * contagem total (durabilidade, encantamentos, o ItemStack em si...).
 *
 * O Map retornado é a instância INTERNA do cache, não uma cópia — trate
 * como somente-leitura: escrever nela diretamente (`cache.set(...)`, mudar
 * um slotData na mão) corrompe o cache sem refletir no inventário de
 * verdade. Pra escrever um item modificado de volta, use `setInventorySlot`.
 * @param {MC.Player} player
 * @returns {Map<number, object>}
 */
function getInventorySlotData(player) {
  assertPlayer(player, "Inventory.getInventorySlotData(): ");
  return ensureInitialized(player);
}

/**
 * Quantos itens desse(s) id(s) o jogador tem no total, somando slots.
 * @param {MC.Player} player
 * @param {string | string[]} itemId - Um id, ou um array de ids (soma todos).
 * @returns {number}
 */
function getItemCount(player, itemId) {
  assertPlayer(player, "Inventory.getItemCount(): ");
  assert(isStringOrStringArray(itemId), "itemId", "precisa ser uma string (item id) ou um array de strings não vazias", "Inventory.getItemCount(): ");
  const invMap = buildInventorySnapshot(player);
  const ids = Array.isArray(itemId) ? itemId : [itemId];
  let total = 0;
  for (const id of ids) total += invMap[id] ?? 0;
  return total;
}

/**
 * O jogador tem pelo menos `min` unidades desse item (ou conjunto de ids)?
 * Açúcar sintático sobre `getItemCount` pro caso mais comum.
 * @param {MC.Player} player
 * @param {string | string[]} itemId
 * @param {number} [min]
 * @returns {boolean}
 */
function hasItems(player, itemId, min = 1) {
  assert(typeof min === "number" && Number.isFinite(min), "min", "precisa ser um número finito", "Inventory.hasItems(): ");
  return getItemCount(player, itemId) >= min;
}

/**
 * Remove itens do inventário — o equivalente do `/clear` vanilla, mas
 * chamável de dentro de um sistema, com suporte a múltiplos ids de item de
 * uma vez e a um filtro adicional via `Conditions` (ex: só remover itens
 * sem encantamento, ou abaixo de uma certa durabilidade).
 *
 * Lê e escreve direto no `container`, item por item, no mesmo loop — não
 * há janela de corrida entre ler e escrever aqui (diferente de
 * `setInventorySlot`, que escreve uma leitura antiga guardada de outro
 * momento). No fim, um único `rescanInventory` resincroniza o cache com o
 * resultado final, mais barato que resincronizar slot a slot.
 *
 * @param {MC.Player} player
 * @param {string | string[]} itemId - Um id, ou um array (remove qualquer um deles, somando pro total).
 * @param {{
 *   amount?: number,   // quantidade total a remover, somando slots/stacks. Omitido = remove TUDO que bater.
 *   conditions?: (item: MC.ItemStack) => boolean  // filtro adicional — use Conditions.and/or/not e Conditions.item.tag/nameTag/etc.
 * }} [options]
 * @returns {number} Quantidade efetivamente removida (pode ser menor que `amount` se não houver o suficiente).
 */
function clearItems(player, itemId, options = {}) {
  assertPlayer(player, "Inventory.clearItems(): ");
  assert(isStringOrStringArray(itemId), "itemId", "precisa ser uma string (item id) ou um array de strings não vazias", "Inventory.clearItems(): ");
  const { amount, conditions } = options;
  assert(amount === undefined || (typeof amount === "number" && Number.isInteger(amount) && amount > 0), "options.amount", "precisa ser um número inteiro positivo, se informado", "Inventory.clearItems(): ");
  assert(conditions === undefined || typeof conditions === "function", "options.conditions", "precisa ser uma condição (função) do módulo Conditions, se informado", "Inventory.clearItems(): ");

  const ids = Array.isArray(itemId) ? itemId : [itemId];
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return 0;

  const target = amount ?? Infinity;
  let removed = 0;

  for (let slot = 0; slot < inv.size && removed < target; slot++) {
    const item = inv.getItem(slot);
    if (!item) continue;
    if (!ids.includes(item.typeId)) continue;
    if (!Conditions.matches(conditions, item)) continue;

    const remainingNeeded = target - removed;
    if (item.amount <= remainingNeeded) {
      inv.setItem(slot, undefined);
      removed += item.amount;
    } else {
      const partial = item.clone();
      partial.amount = item.amount - remainingNeeded;
      inv.setItem(slot, partial);
      removed += remainingNeeded;
    }
  }

  if (removed > 0) rescanInventory(player);
  return removed;
}

/* ---- Plug-and-play: sem precisar registrar nada no seu main.js ---- */

// Mantém o cache em dia a cada mudança real no inventário do jogador.
MC.world.afterEvents.playerInventoryItemChange.subscribe((event) => {
  updateInventorySlot(event.player, event.slot, event.itemStack);
});

// Libera o cache do jogador que saiu.
MC.world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  clearInventoryCache(playerId);
});
// Re-scan defensivo no respawn: a documentação oficial só garante que
// playerInventoryItemChange dispara quando um item é adicionado/removido do
// inventário, sem detalhar o caso de remoção em massa por morte (itens
// dropados de uma vez, não um setItem isolado por slot). Pra não depender
// de confiar nisso justamente no cenário em que o inventário muda mais —
// e onde um cache desatualizado seria mais visível — força um re-scan
// completo (barato: mochila costuma estar vazia/quase vazia logo após
// respawn) sempre que o jogador reaparece.
MC.world.afterEvents.playerSpawn.subscribe(({ player }) => {
  rescanInventory(player);
});

const InventoryMethods = {
  /**
   * Cria a interface de inventário de UM jogador — todos os métodos abaixo
   * já operam sobre esse `player`, sem precisar passá-lo de novo a cada chamada.
   * @param {MC.Player} player
   * @returns {{
      slotData(slot: number): object|undefined,
      setItem(slot: number, itemStack: MC.ItemStack|null|undefined): boolean,
      buildSnapshot(): Record<string, number>,
      getCount(itemId: string|string[]): number,
      has(itemId: string|string[], min?: number): boolean,
      clear(itemId: string|string[], options?: object): number,
      allSlots(): number[],
      updateSlot(slot: number, itemStack: MC.ItemStack|null|undefined): void,
      clearCache(): void,
    }}
   */
  getInventory(player) {
    /**
     * @param {number} slot
     * @returns {object|undefined} O slotData daquele slot (ver cabeçalho do arquivo), ou `undefined` se vazio.
     */
    function slotData(slot) {
      return getInventorySlotData(player).get(slot) ?? undefined;
    }

    /**
     * Escreve `itemStack` no slot de verdade e atualiza o cache na mesma
     * chamada (ver `setInventorySlot`). Passe `null`/`undefined` pra esvaziar o slot.
     * @param {number} slot
     * @param {MC.ItemStack|null|undefined} itemStack
     * @returns {boolean} `false` se a escrita foi recusada (ver `setInventorySlot`).
     */
    function setItem(slot, itemStack) {
      return setInventorySlot(player, slot, itemStack);
    }

    /**
     * @returns {Record<string, number>} `{ typeId: quantidadeTotal }` somando todos os slots.
     */
    function buildSnapshot() {
      return buildInventorySnapshot(player);
    }

    /**
     * @param {string|string[]} itemId
     * @returns {number} Quantidade total desse(s) item(ns) no inventário.
     */
    function getCount(itemId) {
      return getItemCount(player, itemId);
    }

    /**
     * O jogador tem pelo menos `min` unidades desse item (ou conjunto de ids)?
     * @param {string|string[]} itemId
     * @param {number} [min]
     * @returns {boolean}
     */
    function has(itemId, min = 1) {
      return hasItems(player, itemId, min);
    }

    /**
     * Remove itens do inventário (ver `clearItems`).
     * @param {string|string[]} itemId
     * @param {{ amount?: number, conditions?: (item: MC.ItemStack) => boolean }} [options]
     * @returns {number} Quantidade efetivamente removida.
     */
    function clear(itemId, options = {}) {
      return clearItems(player, itemId, options);
    }

    /**
     * @returns {number[]} Os números de slot ocupados no cache deste jogador.
     */
    function allSlots() {
      return Array.from(getInventorySlotData(player).keys());
    }

    /**
     * Atualiza a entrada de UM slot no cache — não costuma precisar ser
     * chamado direto, já é feito automaticamente pelo listener de
     * `playerInventoryItemChange` e por `setItem`.
     * @param {number} slot
     * @param {MC.ItemStack|null|undefined} itemStack
     */
    function updateSlot(slot, itemStack) {
      return updateInventorySlot(player, slot, itemStack);
    }

    /**
     * Limpa o cache deste jogador. Chamado automaticamente no playerLeave.
     */
    function clearCache() {
      return clearInventoryCache(player.id);
    }

    return Object.freeze({
      slotData,
      setItem,
      buildSnapshot,
      getCount,
      has,
      clear,
      allSlots,
      updateSlot,
      clearCache
    });
  }
};

const Inventory = Object.freeze({ getInventory: InventoryMethods.getInventory });

export { Inventory };
export default Inventory;
