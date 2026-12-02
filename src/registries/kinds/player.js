import * as MC from "@minecraft/server";
import Logger from "../../core/logger.js";
import { assert, describeType } from "../../core/validate.js";
import Players from "../../player/identity.js";
import { runOrDefer } from "../runtime.js";

/* ============================================================
   Kind "player" — ciclo de vida de sessão do jogador.

   `type`:
     join   -> jogador entrou (playerSpawn com initialSpawn)
     leave  -> jogador saiu (afterEvents.playerLeave)

   Definição: a própria função `callback(event)`.
   `event`:
     join:  { player, playerId, uid }
     leave: { playerId, uid, playerName }

   `playerId` é o id de SESSÃO (muda a cada entrada); `uid` é o id
   persistente de `Players.identity`. No `leave` o Player já não
   existe, e `uid` é `null` se a sessão nunca foi vista pelo kind.

   O kind mantém o próprio mapa playerId -> uid (preenchido no
   join), por isso o `uid` do `leave` não depende da ordem dos
   listeners de outros módulos.

   Jogadores já online quando uma entrada é registrada (reload de
   scripts, registro tardio) são tratados no tick seguinte: o mapa
   de uid é preenchido e cada entrada `join` roda uma vez para cada
   um deles. Cada entrada `join` roda no máximo uma vez por sessão.

   Os listeners nativos só são criados no primeiro registro.
   ============================================================ */

/** @type {{ join: Set<object>, leave: Set<object> }} */
const active = { join: new Set(), leave: new Set() };
/** playerId (sessão) -> uid. */
const sessionUid = new Map();
let hooksStarted = false;
let scanQueued = false;

function resolveUid(player) {
  try {
    return Players.identity.ensure(player);
  } catch (e) {
    Logger.error(`[registries] Não foi possível resolver o uid de "${player?.id}":`, e);
    return null;
  }
}

function runJoin(entry, player, playerId, uid) {
  const served = entry.runtime.served;
  if (served.has(playerId)) return;
  served.add(playerId);
  try {
    entry.definition({ player, playerId, uid });
  } catch (e) {
    Logger.error(`[registries] Falha no callback join "${entry.fullId}":`, e);
  }
}

function handleJoin(player) {
  const playerId = player.id;
  const uid = sessionUid.has(playerId) ? sessionUid.get(playerId) : resolveUid(player);
  sessionUid.set(playerId, uid);
  for (const entry of active.join) {
    if (entry.active) runJoin(entry, player, playerId, uid);
  }
}

function handleLeave({ playerId, playerName }) {
  const uid = sessionUid.get(playerId) ?? null;
  sessionUid.delete(playerId);
  for (const entry of active.join) entry.runtime.served.delete(playerId);
  for (const entry of active.leave) {
    if (!entry.active) continue;
    try {
      entry.definition({ playerId, uid, playerName });
    } catch (e) {
      Logger.error(`[registries] Falha no callback leave "${entry.fullId}":`, e);
    }
  }
}

function scan() {
  scanQueued = false;
  try {
    for (const player of MC.world.getAllPlayers()) handleJoin(player);
  } catch (e) {
    Logger.error("[registries] Falha ao tratar os jogadores já online:", e);
  }
}

function queueScan() {
  if (scanQueued) return;
  scanQueued = true;
  try {
    MC.system.run(scan);
  } catch (e) {
    scanQueued = false;
    Logger.error("[registries] system.run recusado ao agendar a varredura de jogadores:", e);
  }
}

function startHooks() {
  if (hooksStarted) return;
  hooksStarted = true;
  runOrDefer(
    () => MC.world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
      if (initialSpawn) handleJoin(player);
    }),
    "inscrever playerSpawn (kind player)"
  );
  runOrDefer(() => MC.world.afterEvents.playerLeave.subscribe(handleLeave), "inscrever playerLeave (kind player)");
}

export default Object.freeze({
  kind: "player",
  types: Object.freeze(["join", "leave"]),

  normalize(type, definition, context) {
    assert(typeof definition === "function", "callback", `precisa ser uma função, recebido: ${describeType(definition)}`, context);
    return definition;
  },

  attach(entry) {
    entry.runtime = { served: new Set() };
    active[entry.type].add(entry);
    startHooks();
    queueScan();
  },

  detach(entry) {
    active[entry.type].delete(entry);
  }
});
