import * as MC from "@minecraft/server";
import { assert } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/scheduling/timers.js
   ------------------------------------------------------------
   Debounce / cooldown baseado em tick, com dois papéis:

   1) Debounce clássico ("não deixa repetir antes de N ticks"):
        const t = Timers.for(player);
        if (t.get("algumaAcao") < N) return;
        t.reset("algumaAcao");
      A PRIMEIRA chamada tem que passar sempre.

   2) "Quanto tempo faz que uma condição passou a ser verdade":
        const t = Timers.for(player);
        if (!t.has(id)) t.reset(id);
        if (t.get(id) >= waitTime) { ... }
      A PRIMEIRA chamada tem que devolver 0 (acabou de começar).

   `get` sozinho resolve o caso 1 (chave nunca vista = Infinity,
   sempre maior que qualquer threshold). Para o caso 2, quem chama
   semeia explicitamente com has+reset antes de checar — o módulo
   nunca inicializa um timer "por baixo dos panos" na primeira
   leitura, pra não bloquear a primeira ação real do jogador sem
   querer.

   `Timers.for(target)` exige um `Player`/`Entity` de verdade (objeto
   com `.id`) ou a string exata `"world"` (pra cooldowns que não são
   de nenhum jogador específico) — não aceita mais qualquer texto
   solto no lugar de `player.id`, pra não deixar passar um id
   inventado por engano (typo de variável, string vazia por acidente,
   etc). O `target` vira o namespace da chave por baixo dos panos; o
   que os métodos (`get`, `reset`, ...) recebem depois é só a `key`.

   Inclui também o sub-namespace `tps` — amostragem contínua de
   ticks/segundo (ideal 20). `Timers.tps.get()` devolve a última
   amostra; `average()` a média da janela; `currentTick()` é atalho
   pra `system.currentTick`; `isHealthy(min?)` checa se está acima
   do piso.
   ============================================================ */

const timerMap = new Map();
const CTX = "Timers.for(): ";

/**
 * `target` só pode ser um `Player`/`Entity` de verdade (com `.id`) ou a
 * string exata `"world"` — nunca um texto qualquer.
 * @param {*} target
 * @returns {boolean}
 */
function isValidTarget(target) {
  if (target === "world") return true;
  return target !== null && typeof target === "object" && typeof target.id === "string" && target.id !== "";
}

/**
 * @param {*} target
 * @returns {string} O id usado como namespace da chave internamente.
 * @throws {TypeError} Se `target` não for um Player/Entity válido nem `"world"`.
 */
function resolveTargetId(target) {
  assert(isValidTarget(target), "target", 'precisa ser um Player/Entity válido (com "id") ou a string "world"', CTX);
  return target === "world" ? "world" : target.id;
}

/**
 * @param {*} key
 * @param {string} context
 */
function assertKey(key, context) {
  assert((typeof key === "string" && key.length > 0) || typeof key === "number", "key", "precisa ser uma string não vazia ou um número", context);
}

/**
 * @param {string} id - Já resolvido por `resolveTargetId` (ou `player.id` cru, no caso do auto-cleanup interno).
 * @param {string|number} key
 * @returns {boolean}
 */
function hasTimerId(id, key) {
  return timerMap.has(`${id}:${key}`);
}

/**
 * @param {string} id
 * @param {string|number} key
 * @returns {number} Ticks desde o último reset. `Infinity` se nunca setado.
 */
function getTimerId(id, key) {
  const timer = timerMap.get(`${id}:${key}`);
  if (timer === undefined) return Infinity;
  return MC.system.currentTick - timer;
}

/**
 * Marca `id`+`key` como "acabou de acontecer agora" (tick atual).
 * @param {string} id
 * @param {string|number} key
 */
function resetTimerId(id, key) {
  timerMap.set(`${id}:${key}`, MC.system.currentTick);
}

/**
 * @param {string} id
 * @param {string|number} key
 * @returns {boolean} `true` se havia um timer pra limpar.
 */
function clearTimerId(id, key) {
  return timerMap.delete(`${id}:${key}`);
}

/**
 * Limpa todos os timers de um id (ex: no playerLeave) pra não vazar memória.
 * @param {string} id
 */
function clearTimersForId(id) {
  const prefix = `${id}:`;
  for (const key of timerMap.keys()) {
    if (key.startsWith(prefix)) timerMap.delete(key);
  }
}

/**
 * Interface de timers presa a UM alvo (`player` ou `"world"`) — chame uma
 * vez e reutilize, em vez de resolver o alvo a cada operação.
 * @param {MC.Player|MC.Entity|"world"} target
 * @returns {{
     has(key: string|number): boolean,
     get(key: string|number): number,
     reset(key: string|number): void,
     tryConsume(key: string|number, thresholdTicks: number): boolean,
     clear(key: string|number): boolean,
     clearAll(): void
   }}
 */
function timersFor(target) {
  const id = resolveTargetId(target);

  /** @param {string|number} key @returns {boolean} Existe um `reset(key)` registrado? */
  function has(key) {
    assertKey(key, "Timers.for(...).has(): ");
    return hasTimerId(id, key);
  }

  /** @param {string|number} key @returns {number} Ticks desde o último `reset(key)`. `Infinity` se nunca setado. */
  function get(key) {
    assertKey(key, "Timers.for(...).get(): ");
    return getTimerId(id, key);
  }

  /** Marca `key` como "acabou de acontecer agora" (tick atual). @param {string|number} key */
  function reset(key) {
    assertKey(key, "Timers.for(...).reset(): ");
    resetTimerId(id, key);
  }

  /**
   * Açúcar sintático pro padrão de debounce mais comum: se já passou
   * `thresholdTicks` desde o último `reset(key)` (ou nunca resetado), reseta
   * de novo e retorna `true`; caso contrário retorna `false` sem resetar.
   * @param {string|number} key
   * @param {number} thresholdTicks
   * @returns {boolean}
   */
  function tryConsume(key, thresholdTicks) {
    assertKey(key, "Timers.for(...).tryConsume(): ");
    assert(typeof thresholdTicks === "number" && Number.isFinite(thresholdTicks), "thresholdTicks", "precisa ser um número finito", "Timers.for(...).tryConsume(): ");
    if (getTimerId(id, key) < thresholdTicks) return false;
    resetTimerId(id, key);
    return true;
  }

  /**
   * Limpa só UM timer específico (`key`), sem afetar os outros timers do
   * mesmo alvo — diferente de `clearAll`, que apaga todos. Útil pra
   * "resetar" manualmente um cooldown específico antes do prazo normal (ex:
   * um item consumível que reseta o cooldown de uma habilidade).
   * @param {string|number} key
   * @returns {boolean} `true` se havia um timer pra limpar, `false` se não existia.
   */
  function clear(key) {
    assertKey(key, "Timers.for(...).clear(): ");
    return clearTimerId(id, key);
  }

  /** Limpa todos os timers deste alvo. */
  function clearAll() {
    clearTimersForId(id);
  }

  return Object.freeze({ has, get, reset, tryConsume, clear, clearAll });
}

/**
 * "setTimeout" em ticks, sobre `system.runTimeout`/`system.clearRun`.
 * @param {() => void} callback
 * @param {number} ticks
 * @returns {() => void} Função de cancelamento.
 */
function setTickTimeout(callback, ticks) {
  assert(typeof callback === "function", "callback", "precisa ser uma função", "Timers.setTickTimeout(): ");
  assert(typeof ticks === "number" && Number.isFinite(ticks), "ticks", "precisa ser um número finito", "Timers.setTickTimeout(): ");
  const runId = MC.system.runTimeout(() => callback(), Math.max(0, ticks));
  return () => MC.system.clearRun(runId);
}

// Auto-limpeza: nenhum sistema precisa lembrar de chamar isso. `playerId`
// já é o id resolvido (o jogador saiu, não dá pra construir um `target`
// válido pra passar por `timersFor`), então usa a versão por id direto.
MC.world.afterEvents.playerLeave.subscribe(({ playerId }) => clearTimersForId(playerId));

/* ---- TPS (ticks por segundo) ---------------------------------
   Amostra a cada SAMPLE_EVERY ticks a razão
   ΔcurrentTick / Δtempo_real. Ideal = 20. Amostragem roda sozinha
   desde o import do módulo (mesmo padrão plug-and-play dos timers). */

const TPS_SAMPLE_EVERY = 20; // ~1 s no ritmo ideal
const TPS_WINDOW = 30; // últimas ~30 amostras (~30 s no ritmo ideal)

/** @type {number[]} */
const tpsSamples = [];
let tpsLastTick = MC.system.currentTick;
let tpsLastMs = Date.now();
let tpsLatest = 20;

MC.system.runInterval(() => {
  const tick = MC.system.currentTick;
  const ms = Date.now();
  const elapsedSec = (ms - tpsLastMs) / 1000;
  if (elapsedSec > 0) {
    const sample = (tick - tpsLastTick) / elapsedSec;
    // Não clampa acima de 20: reporta o valor real (pode passar de 20 em bursts).
    tpsLatest = sample >= 0 && Number.isFinite(sample) ? sample : tpsLatest;
    tpsSamples.push(tpsLatest);
    if (tpsSamples.length > TPS_WINDOW) tpsSamples.shift();
  }
  tpsLastTick = tick;
  tpsLastMs = ms;
}, TPS_SAMPLE_EVERY);

/**
 * @returns {number} Última amostra de TPS (ticks/segundo). Antes da 1ª amostra completa, devolve 20.
 */
function getTps() {
  return tpsLatest;
}

/**
 * Média das últimas amostras (até `TPS_WINDOW`).
 * @param {number} [count] - Quantas amostras usar (do fim da janela); omitido = todas.
 * @returns {number}
 */
function getAverageTps(count) {
  if (count !== undefined) {
    assert(typeof count === "number" && Number.isFinite(count) && count >= 1, "count", "precisa ser um número >= 1", "Timers.tps.average(): ");
  }
  if (tpsSamples.length === 0) return tpsLatest;
  let slice = tpsSamples;
  if (count !== undefined) {
    const n = Math.min(Math.floor(count), tpsSamples.length);
    slice = tpsSamples.slice(-n);
  }
  let sum = 0;
  for (const v of slice) sum += v;
  return sum / slice.length;
}

/**
 * @returns {number} Atalho pra `system.currentTick`.
 */
function getCurrentTick() {
  return MC.system.currentTick;
}

/**
 * `true` se a última amostra de TPS for >= `min`. Útil pra pausar trabalho
 * pesado quando o servidor está lagando.
 * @param {number} [min]
 * @returns {boolean}
 */
function isTpsHealthy(min = 18) {
  assert(typeof min === "number" && Number.isFinite(min), "min", "precisa ser um número finito", "Timers.tps.isHealthy(): ");
  return tpsLatest >= min;
}

const Timers = Object.freeze({
  for: timersFor,
  setTickTimeout,
  tps: Object.freeze({
    get: getTps,
    average: getAverageTps,
    currentTick: getCurrentTick,
    isHealthy: isTpsHealthy
  })
});

export { Timers };
export default Timers;
