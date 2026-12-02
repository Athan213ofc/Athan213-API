/* ============================================================
   tests/mocks/node_modules/@minecraft/server/index.js
   ------------------------------------------------------------
   Stub MÍNIMO de "@minecraft/server", só pra permitir que os
   módulos da API (que importam esse pacote no topo do arquivo,
   ex: taskQueue.js, timers.js, identity.js) sejam importáveis sob
   Node puro nos testes de contrato — sem depender de rodar dentro
   do runtime de script do Bedrock de verdade.

   NÃO é um mock de comportamento de jogo — só o suficiente pra
   resolver os imports e não lançar quando os módulos chamam essas
   funções no top-level (subscribe em afterEvents, runInterval).
   Testes que precisem de um comportamento específico de algum
   desses (ex: avançar currentTick) devem sobrescrever o campo
   relevante em `system`/`world` diretamente a partir do teste.

   v0.9.0: sendScriptEvent registra e reemite em scriptEventReceive
   no mesmo processo — permite testar Bridge pub/sub sem runtime.
   ============================================================ */

function makeEventSignal() {
  const handlers = new Set();
  return {
    subscribe(handler) {
      handlers.add(handler);
      return handler;
    },
    unsubscribe(handler) {
      handlers.delete(handler);
    },
    // uso interno de teste, não faz parte da API real do Bedrock
    _emit(event) {
      for (const h of handlers) h(event);
    },
    _handlerCount() {
      return handlers.size;
    }
  };
}

// sinal cujo subscribe/unsubscribe lança enquanto `system._restrictEvents`
// for true — simula chamar subscribe de dentro de um callback read-only
// (before event) ou em early execution.
function makeRestrictableSignal() {
  const signal = makeEventSignal();
  const subscribe = signal.subscribe;
  const unsubscribe = signal.unsubscribe;
  signal.subscribe = (handler) => {
    if (system._restrictEvents) throw new Error("Native function [subscribe] does not have required privileges.");
    return subscribe(handler);
  };
  signal.unsubscribe = (handler) => {
    if (system._restrictEvents) throw new Error("Native function [unsubscribe] does not have required privileges.");
    unsubscribe(handler);
  };
  return signal;
}

export const system = {
  currentTick: 0,
  _intervalCallbacks: [],
  _scriptEvents: [],
  runInterval(callback) {
    // não agenda de verdade em Node — guarda a callback pra quem escreveu o
    // teste poder "simular um tick" chamando-a manualmente
    // (ex: system._intervalCallbacks[0]()).
    system._intervalCallbacks.push(callback);
    return { callback, cancel() {} };
  },
  runTimeout(callback) {
    return 1;
  },
  run(callback) {
    callback();
  },
  clearRun() {},
  // Flags de teste (v0.9.7): simulam o "early execution" do primeiro load do mundo.
  _restricted: false,   // sendScriptEvent lança por falta de privilégio
  _restrictHook: false, // scriptEventReceive.subscribe lança por falta de privilégio
  _restrictEvents: false, // subscribe/unsubscribe dos sinais "restrictable" lançam
  sendScriptEvent(id, message) {
    if (system._restricted) {
      throw new Error("Native function [System::sendScriptEvent] does not have required privileges.");
    }
    system._scriptEvents.push({ id, message: String(message ?? "") });
    // Simula entrega no mesmo processo (Bedrock real entrega entre packs).
    system.afterEvents.scriptEventReceive._emit({ id, message: String(message ?? "") });
  },
  // `startup` é emitido pelo teste com { blockComponentRegistry, itemComponentRegistry }.
  beforeEvents: {
    startup: makeEventSignal()
  },
  afterEvents: {
    scriptEventReceive: (() => {
      const signal = makeEventSignal();
      const subscribe = signal.subscribe;
      signal.subscribe = (handler) => {
        if (system._restrictHook) {
          throw new Error("Native function [ScriptEventReceive::subscribe] does not have required privileges.");
        }
        return subscribe(handler);
      };
      return signal;
    })()
  }
};

export const world = {
  afterEvents: {
    worldLoad: makeEventSignal(),
    playerLeave: makeEventSignal(),
    playerSpawn: makeEventSignal(),
    playerInventoryItemChange: makeEventSignal(),
    playerBreakBlock: makeEventSignal(),
    entityDie: makeRestrictableSignal()
  },
  beforeEvents: {
    playerBreakBlock: makeEventSignal(),
    itemUse: makeEventSignal()
  },
  getAllPlayers() {
    return [];
  },
  getDimension() {
    return null;
  }
};

export class ItemStack {
  constructor(typeId, amount = 1) {
    this.typeId = typeId;
    this.amount = amount;
    this.localizationKey = typeId;
    this._tags = [];
  }
  clone() {
    const c = new ItemStack(this.typeId, this.amount);
    c.localizationKey = this.localizationKey;
    c._tags = [...this._tags];
    return c;
  }
  getTags() {
    return this._tags;
  }
  hasTag(tag) {
    return this._tags.includes(tag);
  }
}

export class BlockPermutation {
  static resolve(typeId) {
    return { typeId, getState: () => undefined };
  }
}
