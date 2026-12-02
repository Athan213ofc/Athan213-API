/* ============================================================
   Athan213-API / tests/queue.test.js
   ------------------------------------------------------------
   Testes de contrato de Queue (v0.7.0, item 19 do plano): função
   válida, tarefa inválida rejeitada NA HORA, execução, pendingCount.

   Depende do stub de "@minecraft/server" em node_modules/ (ver
   node_modules/@minecraft/server/index.js) pra poder importar
   taskQueue.js fora do runtime de script do Bedrock. `system` do
   stub guarda as callbacks passadas pra `runInterval` em
   `system._intervalCallbacks`, pra o teste poder "simular um tick"
   chamando-a manualmente.
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import Queue from "../src/scheduling/taskQueue.js";
import { system } from "@minecraft/server";

function tick() {
  // taskQueue.js só registra UM runInterval, no top-level do módulo.
  system._intervalCallbacks[0]();
}

describe("Queue.enqueue", () => {
  test("rejeita tarefa inválida IMEDIATAMENTE (não entra na fila)", () => {
    const before = Queue.pendingCount();
    assert.throws(() => Queue.enqueue("banana"), TypeError);
    assert.throws(() => Queue.enqueue(123), TypeError);
    assert.throws(() => Queue.enqueue(null), TypeError);
    assert.equal(Queue.pendingCount(), before); // nada foi enfileirado
  });

  test("aceita função válida e incrementa pendingCount", () => {
    const before = Queue.pendingCount();
    Queue.enqueue(() => {});
    assert.equal(Queue.pendingCount(), before + 1);
  });

  test("task enfileirada roda de fato num tick simulado", () => {
    // Um tick processa até `perTick` tasks (padrão: 20) — não necessariamente
    // só uma. O que importa pro contrato é: a task enfileirada RODA, e sai
    // da fila (pendingCount não fica preso pra sempre).
    let ran = false;
    Queue.enqueue(() => {
      ran = true;
    });
    tick();
    assert.equal(ran, true);
    assert.equal(Queue.pendingCount(), 0);
  });

  test("erro dentro de uma task não impede as próximas de rodar no mesmo tick", () => {
    let secondRan = false;
    Queue.enqueue(() => {
      throw new Error("task quebrada");
    });
    Queue.enqueue(() => {
      secondRan = true;
    });
    assert.doesNotThrow(() => tick());
    assert.equal(secondRan, true);
  });
});
