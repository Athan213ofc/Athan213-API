import * as MC from "@minecraft/server";
import Logger from "../../core/logger.js";
import { assert, describeType } from "../../core/validate.js";
import { runOrDefer } from "../runtime.js";

/* ============================================================
   Kind "event" — eventos nativos.

   `type` escolhe ONDE o sinal nativo mora:
     beforeEvents        -> world.beforeEvents
     afterEvents         -> world.afterEvents
     systemBeforeEvents  -> system.beforeEvents
     systemAfterEvents   -> system.afterEvents

   Definição: `{ event: "playerBreakBlock", callback(data) }`.
   `callback` recebe o dado NATIVO do evento, sem wrapper (o mesmo
   objeto que `signal.subscribe` entregaria). Um erro no callback é
   logado e nunca derruba o sinal nem os outros handlers.
   ============================================================ */

const SIGNAL_HOLDERS = Object.freeze({
  beforeEvents: () => MC.world.beforeEvents,
  afterEvents: () => MC.world.afterEvents,
  systemBeforeEvents: () => MC.system.beforeEvents,
  systemAfterEvents: () => MC.system.afterEvents
});

const FIELDS = ["event", "callback"];

function resolveSignal(type, eventName) {
  const signal = SIGNAL_HOLDERS[type]()?.[eventName];
  return signal && typeof signal.subscribe === "function" && typeof signal.unsubscribe === "function" ? signal : undefined;
}

export default Object.freeze({
  kind: "event",
  types: Object.freeze(Object.keys(SIGNAL_HOLDERS)),

  normalize(type, definition, context) {
    assert(
      typeof definition === "object" && definition !== null && !Array.isArray(definition),
      "definition",
      `precisa ser um objeto { event, callback }, recebido: ${describeType(definition)}`,
      context
    );
    for (const key in definition) {
      assert(FIELDS.includes(key), `definition.${key}`, "não é um campo reconhecido (esperado: event, callback)", context);
    }
    assert(typeof definition.event === "string" && definition.event !== "", "definition.event", `precisa ser o nome de um evento nativo (string), recebido: ${describeType(definition.event)}`, context);
    assert(typeof definition.callback === "function", "definition.callback", `precisa ser uma função, recebido: ${describeType(definition.callback)}`, context);
    assert(
      resolveSignal(type, definition.event) !== undefined,
      "definition.event",
      `"${definition.event}" não é um evento nativo de "${type}" nesta versão da Script API`,
      context
    );
    return Object.freeze({ event: definition.event, callback: definition.callback });
  },

  attach(entry) {
    const { event, callback } = entry.definition;
    const signal = resolveSignal(entry.type, event);
    // `active` é lido no disparo: entre um `unregister` e o `unsubscribe`
    // efetivo (que pode ser adiado) o callback nunca roda.
    const listener = (data) => {
      if (!entry.active) return;
      try {
        callback(data);
      } catch (e) {
        Logger.error(`[registries] Falha no handler de evento "${entry.fullId}":`, e);
      }
    };
    entry.runtime = { signal, listener };
    runOrDefer(() => {
      if (entry.active) signal.subscribe(listener);
    }, `inscrever o evento "${event}" (${entry.type}) de "${entry.fullId}"`);
  },

  detach(entry) {
    const { signal, listener } = entry.runtime;
    runOrDefer(() => signal.unsubscribe(listener), `cancelar a inscrição do evento "${entry.definition.event}" de "${entry.fullId}"`);
  }
});
