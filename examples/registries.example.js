/* ============================================================
   Athan213-API / examples/registries.example.js
   ------------------------------------------------------------
   Registries: eventos nativos, loops por tick, componentes
   customizados e ciclo de vida do jogador num só contrato.

   Você usa ids LOCAIS ("contador"); o sistema usa
   "<namespace>:<id>", com o namespace vindo de configure().
   ============================================================ */
import { configure, Registries } from "../index.js";

configure({ addonName: "MeuAddon", namespace: "meuaddon" });

/* ---- Loops -------------------------------------------------
   world:  { world, system, timer }
   player: { player, system, timer, uid }  (um por jogador, por tick)
   O `timer` já vem preso ao alvo (Timers.for) e o `uid` é o de
   Players.identity.ensure — resolvidos uma vez por alvo/tick. */

Registries.of("loop").register("world", "contador.loop", ({ world, timer }) => {
  // Uma vez a cada 200 ticks (10 s).
  if (timer.tryConsume("announce", 200)) world.sendMessage("§7Passaram 10 segundos.");
});

// Mesmo registry, preso a um type — o `type` deixa de ser argumento.
const PlayerLoop = Registries.of("loop", "player");

PlayerLoop.register("regen", ({ player, timer, uid }) => {
  if (!timer.tryConsume("regen", 100)) return;
  player.sendMessage(`§aRegeneração aplicada em ${uid}.`);
});

/* ---- Eventos nativos ---------------------------------------
   type: beforeEvents | afterEvents | systemBeforeEvents | systemAfterEvents
   O callback recebe o dado NATIVO do evento, sem wrapper. */

const Events = Registries.of("event");

Events.register("beforeEvents", "protege.spawn", {
  event: "playerBreakBlock",
  callback(data) {
    if (data.block.typeId === "minecraft:bedrock") data.cancel = true;
  }
});

Events.register("afterEvents", "log.morte", {
  event: "entityDie",
  callback({ deadEntity }) {
    console.warn(`${deadEntity.typeId} morreu`);
  }
});

// Remove o handler (faz o unsubscribe do sinal nativo).
Events.unregister("afterEvents", "log.morte");

/* ---- Componentes customizados ------------------------------
   Só ANTES do startup (depois disso, register/unregister lançam
   TypeError). Os handlers recebem o `event` nativo do Bedrock. */

const BlockComponents = Registries.of("component", "block");

// Devolve o id completo — é ele que vai no JSON do bloco:
//   "minecraft:custom_components": ["meuaddon:indestructible"]
const id = BlockComponents.register("indestructible", {
  onPlayerBreak({ player }) {
    player?.sendMessage("§cEste bloco é indestrutível.");
  }
});
console.warn(id); // "meuaddon:indestructible"

Registries.of("component", "item").register("wand", {
  onUse({ source }) {
    source.sendMessage("§dAbracadabra!");
  }
});

/* ---- Ciclo de vida do jogador ------------------------------
   join:  { player, playerId, uid }       (entrada na sessão)
   leave: { playerId, uid, playerName }   (o Player já não existe)
   `playerId` é o id de SESSÃO (muda a cada entrada); `uid` é o id
   persistente. Jogadores já online quando a entrada é registrada
   (reload de scripts) recebem o `join` no tick seguinte. */

const sessionCache = new Map();

Registries.of("player", "join").register("cache.sessao", ({ player, playerId, uid }) => {
  sessionCache.set(playerId, { uid, name: player.name });
});

Registries.of("player", "leave").register("cache.sessao", ({ playerId }) => {
  sessionCache.delete(playerId);
});

/* ---- Inspeção ----------------------------------------------- */

Registries.kinds(); // ["event", "loop", "component", "player"]
Registries.types("loop"); // ["world", "player"]

PlayerLoop.has("regen"); // true
PlayerLoop.get("regen"); // a própria função registrada
PlayerLoop.keys(); // ["regen"]
PlayerLoop.keys(true); // ["meuaddon:regen"]
Registries.of("loop").keys("player"); // handle geral: o type é obrigatório
BlockComponents.qualify("indestructible"); // "meuaddon:indestructible"

Registries.of("loop").unregister("world", "contador.loop"); // true
