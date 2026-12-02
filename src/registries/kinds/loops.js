import * as MC from "@minecraft/server";
import Logger from "../../core/logger.js";
import { assert, describeType } from "../../core/validate.js";
import Timers from "../../scheduling/timers.js";
import Players from "../../player/identity.js";

/* ============================================================
   Kind "loop" — callbacks por tick.

   `type`:
     world   -> roda uma vez por tick
     player  -> roda uma vez por tick, para cada jogador online

   Definição: a própria função `callback(event)`.
   `event`:
     world:   { world, system, timer }
     player:  { player, system, timer, uid }
   `timer` é `Timers.for(...)` já preso ao alvo e `uid` é
   `Players.identity.ensure(player)`; ambos são resolvidos UMA vez
   por alvo/tick, não por callback. Um erro num callback é logado e
   isolado; o `event` é um objeto novo por callback.

   O `runInterval` (1 tick) só é criado no primeiro registro de
   loop, e a iteração de jogadores só acontece se existir loop
   "player" ativo.
   ============================================================ */

/** @type {{ world: Set<object>, player: Set<object> }} */
const active = { world: new Set(), player: new Set() };
let intervalStarted = false;

function runTarget(type, target) {
  let timer;
  let uid;
  try {
    timer = Timers.for(type === "player" ? target : "world");
    if (type === "player") uid = Players.identity.ensure(target);
  } catch (e) {
    Logger.error(`[registries] Alvo inválido no loop de ${type}:`, e);
    return;
  }
  for (const entry of active[type]) {
    if (!entry.active) continue;
    try {
      const event = { [type]: target, system: MC.system, timer };
      if (type === "player") event.uid = uid;
      entry.definition(event);
    } catch (e) {
      Logger.error(`[registries] Falha ao executar o loop de ${type} "${entry.fullId}":`, e);
    }
  }
}

function tick() {
  if (active.world.size > 0) runTarget("world", MC.world);
  if (active.player.size > 0) {
    for (const player of MC.world.getAllPlayers()) runTarget("player", player);
  }
}

export default Object.freeze({
  kind: "loop",
  types: Object.freeze(["world", "player"]),

  normalize(type, definition, context) {
    assert(typeof definition === "function", "callback", `precisa ser uma função, recebido: ${describeType(definition)}`, context);
    return definition;
  },

  attach(entry) {
    if (!intervalStarted) {
      MC.system.runInterval(tick, 1);
      intervalStarted = true;
    }
    active[entry.type].add(entry);
  },

  detach(entry) {
    active[entry.type].delete(entry);
  }
});
