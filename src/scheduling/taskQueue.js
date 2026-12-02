import * as MC from "@minecraft/server";
import { state } from "../../config.js";
import Logger from "../core/logger.js";
import { assert } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/scheduling/taskQueue.js
   ------------------------------------------------------------
   Espalha trabalho pesado (quebrar vários blocos, plantar
   estruturas) ao longo de vários ticks pra não travar o servidor.
   O limite por tick é lido de config.js — ajuste com
   `configure({ taskQueue: { perTick: N } })` no seu main.js.

   A fila usa um índice de leitura (`head`) que só avança —
   dequeue é `queue[head++]`, O(1) — em vez de `queue.shift()`
   (que é O(n), pois reindexa o array inteiro a cada chamada). O
   espaço "morto" à esquerda de `head` é descartado de uma vez via
   `slice()` só quando cresce além de `COMPACT_THRESHOLD`, em vez
   de a cada dequeue, amortizando esse custo ao longo de milhares
   de dequeues.
   ============================================================ */

let queue = [];
let head = 0; // índice do próximo job a rodar; tudo antes disso já foi consumido

// Só compacta (descarta o espaço morto à esquerda de `head`) quando ele
// cresce além disso — evita pagar o custo de slice() a cada dequeue.
const COMPACT_THRESHOLD = 1000;

MC.system.runInterval(() => {
  let count = 0;
  while (head < queue.length && count < state.taskQueue.perTick) {
    const job = queue[head];
    queue[head] = undefined; // solta a referência antes de rodar (job pode demorar ou lançar)
    head++;
    try {
      job();
    } catch (e) {
      Logger.warn("[taskQueue] Erro ao executar task:", e);
    }
    count++;
  }
  if (head >= COMPACT_THRESHOLD) {
    queue = queue.slice(head);
    head = 0;
  }
}, 1);

/**
 * Enfileira `task` (função sem argumentos) pra rodar num tick futuro,
 * respeitando `state.taskQueue.perTick`. Rejeita imediatamente (lança
 * TypeError) se `task` não for uma função — nunca deixa uma task inválida
 * entrar na fila pra falhar só quando um tick tentar rodá-la.
 * @param {() => void} task
 */
function enqueue(task) {
  assert(typeof task === "function", "task", "precisa ser uma função", "Queue.enqueue(): ");
  queue.push(task);
}

/**
 * @returns {number} Quantas tasks estão esperando na fila agora (útil pra debug/HUD).
 */
function pendingCount() {
  return queue.length - head;
}

const Queue = Object.freeze({ enqueue, pendingCount });

export { Queue };
export default Queue;
