import * as MC from "@minecraft/server";
import Logger from "../core/logger.js";
import { assert, fail, describeType } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/integration/bridge.js  (v0.9.7)
   ------------------------------------------------------------
   Comunicação entre behavior packs via `scriptEvent`.

   Modelo: dois REGISTRIES, indexados pelo id do canal, e um único
   listener global de `scriptEventReceive` que despacha para eles.

     handlers   canal -> Set<(data) => void>      quem ESCUTA o canal
     responders canal -> Set<() => unknown>       quem RESPONDE pedidos
                                                  de resync do canal

   Cada registry tem o mesmo CRUD (`register` / `unregister` /
   `has` / `get` / `all`), o mesmo isolamento de erro por entrada
   (uma entrada que lança nunca impede as seguintes) e a mesma regra
   de duplicata (registrar duas vezes a mesma função no mesmo canal é
   erro de uso — `TypeError`, igual a `OreDrop.System.register`).

   Formato de fio (v0.9.7): toda mensagem é um envelope JSON de uma
   única linha, no MESMO id do canal — não existe mais um segundo id
   derivado (`..._resync_request`) para o pedido de reenvio:

     { "v": 1, "kind": "data",   "data": <qualquer JSON> }
     { "v": 1, "kind": "resync" }

   Mensagem de um id registrado que não seja um envelope válido é
   ignorada (com `Logger.debug`) — nunca chega a um handler.

   Load inicial: envio recusado em early execution vai pra uma fila e
   sai no `worldLoad` (ver "Envio seguro durante o load inicial" abaixo
   e docs/SPEC.md → v0.9.7).

   Sem atalhos por domínio: quem quiser sincronizar `OreDrop`,
   `Items.name` etc. compõe `Bridge.Sync` com a API pública do próprio
   módulo (ver docs/API.md → Bridge → Exemplos).
   ============================================================ */

/** Versão do envelope — qualquer outra versão é ignorada. */
const WIRE_VERSION = 1;

/** `sendScriptEvent` exige exatamente `namespace:nome` (um único `:`). */
const CHANNEL_PATTERN = /^[^:\s]+:[^:\s]+$/;

const CTX_BROADCAST = "Bridge.channel.broadcast(): ";
const CTX_REGISTER = "Bridge.channel.register(): ";
const CTX_UNREGISTER = "Bridge.channel.unregister(): ";
const CTX_HAS = "Bridge.channel.has(): ";
const CTX_GET = "Bridge.channel.get(): ";
const CTX_REQUEST = "Bridge.Sync.request(): ";
const CTX_RESPOND = "Bridge.Sync.respond(): ";
const CTX_UNRESPOND = "Bridge.Sync.unrespond(): ";
const CTX_PUBLISH = "Bridge.Sync.publish(): ";
const CTX_SUBSCRIBE = "Bridge.Sync.subscribe(): ";

/* ------------------------------------------------------------
   Registries
   ------------------------------------------------------------ */

/** @type {Map<string, Set<(data: unknown) => void>>} */
const handlers = new Map();
/** @type {Map<string, Set<() => unknown>>} */
const responders = new Map();

/**
 * @param {Map<string, Set<Function>>} registry
 * @param {string} channel
 * @param {Function} fn
 * @returns {boolean} `true` se `fn` já estava registrada nesse canal.
 */
function registryHas(registry, channel, fn) {
  const set = registry.get(channel);
  return set !== undefined && set.has(fn);
}

/**
 * @param {Map<string, Set<Function>>} registry
 * @param {string} channel
 * @param {Function} fn
 */
function registryAdd(registry, channel, fn) {
  let set = registry.get(channel);
  if (!set) {
    set = new Set();
    registry.set(channel, set);
  }
  set.add(fn);
}

/**
 * @param {Map<string, Set<Function>>} registry
 * @param {string} channel
 * @param {Function} fn
 * @returns {boolean} `true` se havia registro e foi removido.
 */
function registryRemove(registry, channel, fn) {
  const set = registry.get(channel);
  if (!set || !set.delete(fn)) return false;
  if (set.size === 0) registry.delete(channel);
  return true;
}

/* ------------------------------------------------------------
   Validação
   ------------------------------------------------------------ */

/**
 * @param {*} channel
 * @param {string} context
 */
function assertChannel(channel, context) {
  assert(
    typeof channel === "string" && CHANNEL_PATTERN.test(channel),
    "channel",
    `precisa ser uma string no formato "namespace:nome" (exatamente um ":", sem espaços), recebido: ${
      typeof channel === "string" ? JSON.stringify(channel) : describeType(channel)
    }`,
    context
  );
}

/**
 * @param {*} fn
 * @param {string} name
 * @param {string} context
 */
function assertFunction(fn, name, context) {
  assert(typeof fn === "function", name, `precisa ser uma função, recebido: ${describeType(fn)}`, context);
}

/* ------------------------------------------------------------
   Fio: envelope + dispatcher global
   ------------------------------------------------------------ */

/**
 * @param {*} message
 * @returns {boolean} `true` se for um envelope reconhecido.
 */
function isEnvelope(message) {
  return (
    message !== null &&
    typeof message === "object" &&
    message.v === WIRE_VERSION &&
    (message.kind === "data" || message.kind === "resync")
  );
}

/**
 * @param {string} channel
 * @param {object} envelope
 * @param {string} context
 */
function send(channel, envelope, context) {
  sendOrQueue(channel, () => serialize(envelope, context));
}

/**
 * @param {object} envelope
 * @param {string} context
 * @returns {string}
 */
function serialize(envelope, context) {
  try {
    return JSON.stringify(envelope);
  } catch (e) {
    fail("data", `não é serializável em JSON (${e instanceof Error ? e.message : String(e)})`, context);
  }
}

/* ------------------------------------------------------------
   Envio seguro durante o load inicial (v0.9.7)
   ------------------------------------------------------------
   No primeiro load do mundo o código top-level dos packs roda em
   "early execution": o runtime do Bedrock restringe APIs que mexem
   no mundo e `system.sendScriptEvent` lança por falta de privilégio
   (o mesmo vale pro `subscribe` de `scriptEventReceive`). Um
   `Sync.subscribe()`/`Sync.publish()` chamado no topo do módulo
   falhava ali; no `/reload` o mundo já está carregado, então a mesma
   chamada funcionava.

   Agora: tenta enviar na hora; se o runtime recusar ANTES do mundo
   estar pronto, a mensagem entra numa fila (em ordem) e sai no
   `worldLoad` — ou no próximo tick que funcionar, o que vier
   primeiro. Mensagens de dados são montadas de novo no momento do
   envio, então um snapshot publicado no load sai com o estado
   ATUAL, não congelado na chamada. Depois que o mundo está pronto,
   falha de envio volta a lançar normalmente (nunca é engolida).
   ------------------------------------------------------------ */

const FLUSH_RETRY_TICKS = 5;
const FLUSH_MAX_RETRIES = 40;

/** @type {Array<{ channel: string, build: () => string }>} */
const pendingSends = [];
let worldReady = false;
let hooked = false;
let hookWanted = false;
let flushScheduled = false;
let flushRetries = 0;

/**
 * Valida/serializa AGORA (erro de uso é síncrono) e envia, ou enfileira
 * se o runtime ainda recusa (load inicial).
 * @param {string} channel
 * @param {() => string} build
 */
function sendOrQueue(channel, build) {
  const message = build();
  if (pendingSends.length === 0) {
    try {
      MC.system.sendScriptEvent(channel, message);
      return;
    } catch (e) {
      if (worldReady) throw e;
    }
  }
  pendingSends.push({ channel, build });
  scheduleFlush();
}

/** @returns {boolean} `true` se não sobrou nada pendente (fila vazia e listener ligado). */
function processPending() {
  if (hookWanted && !hooked) ensureHook();
  while (pendingSends.length > 0) {
    const { channel, build } = pendingSends[0];
    let message;
    try {
      message = build();
    } catch (e) {
      pendingSends.shift();
      Logger.error(`[bridge] Falha ao montar a mensagem de "${channel}", descartada:`, e);
      continue;
    }
    try {
      MC.system.sendScriptEvent(channel, message);
      pendingSends.shift();
    } catch (e) {
      if (!worldReady) return false; // ainda restrito: mantém a fila
      pendingSends.shift();
      Logger.error(`[bridge] Falha ao enviar "${channel}", descartada:`, e);
    }
  }
  return !(hookWanted && !hooked);
}

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  const attempt = () => {
    flushScheduled = false;
    const done = processPending();
    if (done || worldReady) {
      flushRetries = 0;
      if (!done && hookWanted && !hooked) {
        Logger.error("[bridge] Não foi possível registrar o listener de scriptEventReceive.");
      }
      return;
    }
    if (++flushRetries > FLUSH_MAX_RETRIES) {
      if (pendingSends.length > 0) {
        Logger.error(`[bridge] ${pendingSends.length} mensagem(ns) nunca puderam ser enviadas, descartadas.`);
        pendingSends.length = 0;
      }
      flushRetries = 0;
      return;
    }
    flushScheduled = true;
    MC.system.runTimeout(attempt, FLUSH_RETRY_TICKS);
  };
  try {
    MC.system.run(attempt);
  } catch {
    flushScheduled = false; // `run` recusado no load: o worldLoad cobre
  }
}

try {
  MC.world.afterEvents.worldLoad?.subscribe(() => {
    worldReady = true;
    processPending();
  });
} catch {
  // Sem `worldLoad` disponível: o flush por tick (scheduleFlush) cobre.
}

/**
 * Entrega `data` a cada handler do canal. Itera sobre uma cópia, então
 * um handler pode chamar `unregister` (nele mesmo ou em outro) sem
 * afetar a entrega em curso. Erro de um handler é logado e isolado.
 * @param {string} channel
 * @param {unknown} data
 */
function dispatchData(channel, data) {
  const set = handlers.get(channel);
  if (!set) return;
  for (const handler of [...set]) {
    try {
      handler(data);
    } catch (e) {
      Logger.error(`[bridge] Handler de "${channel}" lançou um erro:`, e);
    }
  }
}

/**
 * Responde um pedido de resync: cada responder manda o snapshot ATUAL
 * (`getSnapshot()` roda de novo a cada pedido). Erro de um responder é
 * logado e isolado.
 * @param {string} channel
 */
function dispatchResync(channel) {
  const set = responders.get(channel);
  if (!set) return;
  for (const getSnapshot of [...set]) {
    try {
      send(channel, { v: WIRE_VERSION, kind: "data", data: getSnapshot() }, CTX_PUBLISH);
    } catch (e) {
      Logger.error(`[bridge] Falha ao responder resync de "${channel}":`, e);
    }
  }
}

/**
 * @param {{ id: string, message: string }} event
 */
function onScriptEvent(event) {
  // Filtro barato: ids que nenhum registry conhece nunca são parseados.
  if (!handlers.has(event.id) && !responders.has(event.id)) return;

  let message;
  try {
    message = JSON.parse(event.message);
  } catch {
    Logger.debug(`[bridge] Mensagem em "${event.id}" ignorada: não é JSON.`);
    return;
  }
  if (!isEnvelope(message)) {
    Logger.debug(`[bridge] Mensagem em "${event.id}" ignorada: não é um envelope v${WIRE_VERSION} reconhecido.`);
    return;
  }

  if (message.kind === "data") dispatchData(event.id, message.data);
  else dispatchResync(event.id);
}

/** Liga (uma vez só) o listener global de `scriptEventReceive`. */
function ensureHook() {
  if (hooked) return true;
  hookWanted = true;
  try {
    MC.system.afterEvents.scriptEventReceive.subscribe(onScriptEvent);
    hooked = true; // só depois do subscribe dar certo (no load ele pode ser recusado)
  } catch {
    // Não reagenda aqui: quem chama decide (evita laço dentro do próprio flush).
  }
  return hooked;
}

/** Garante o listener; se o runtime recusar (load), agenda nova tentativa. */
function ensureHookOrRetryLater() {
  if (!ensureHook()) scheduleFlush();
}

/* ------------------------------------------------------------
   Bridge.channel — registry de handlers
   ------------------------------------------------------------ */

/**
 * Manda `data` (serializado em JSON, dentro de um envelope) para quem
 * escuta `channel`.
 * @param {string} channel - id de scriptEvent, ex: `"meuaddon:receitas"`.
 * @param {unknown} data - qualquer valor serializável em JSON.
 * @throws {TypeError} Se `channel` for inválido ou `data` não for serializável.
 */
function broadcast(channel, data) {
  assertChannel(channel, CTX_BROADCAST);
  send(channel, { v: WIRE_VERSION, kind: "data", data }, CTX_BROADCAST);
}

/**
 * Núcleo de `register` (e de `Sync.subscribe`) — `context` mantém a
 * mensagem de erro apontando pro método público que o usuário chamou.
 * @param {string} channel
 * @param {(data: unknown) => void} handler
 * @param {string} context
 */
function addHandler(channel, handler, context) {
  assertChannel(channel, context);
  assertFunction(handler, "handler", context);
  assert(
    !registryHas(handlers, channel, handler),
    "handler",
    `já está registrado em "${channel}" — use unregister() antes de registrar de novo`,
    context
  );
  registryAdd(handlers, channel, handler);
  ensureHookOrRetryLater();
}

/**
 * Registra `handler` em `channel`; ele roda uma vez por mensagem
 * recebida, já desserializada. Vários handlers no mesmo canal rodam
 * todos, na ordem de registro.
 * @param {string} channel
 * @param {(data: unknown) => void} handler
 * @throws {TypeError} Se `channel`/`handler` forem inválidos, ou se esse
 * mesmo `handler` já estiver registrado nesse canal.
 */
function register(channel, handler) {
  addHandler(channel, handler, CTX_REGISTER);
}

/**
 * Remove `handler` de `channel`.
 * @param {string} channel
 * @param {(data: unknown) => void} handler
 * @returns {boolean} `true` se havia registro e foi removido.
 */
function unregister(channel, handler) {
  assertChannel(channel, CTX_UNREGISTER);
  assertFunction(handler, "handler", CTX_UNREGISTER);
  return registryRemove(handlers, channel, handler);
}

/**
 * Consulta somente.
 * @param {string} channel
 * @param {(data: unknown) => void} [handler] - se informado, pergunta por esse handler específico.
 * @returns {boolean} Sem `handler`: há algum handler em `channel`? Com `handler`: ele está registrado?
 */
function has(channel, handler) {
  assertChannel(channel, CTX_HAS);
  if (handler === undefined) return handlers.has(channel);
  assertFunction(handler, "handler", CTX_HAS);
  return registryHas(handlers, channel, handler);
}

/**
 * @param {string} channel
 * @returns {Array<(data: unknown) => void>} Cópia dos handlers de `channel`, na ordem de registro (`[]` se não houver).
 */
function get(channel) {
  assertChannel(channel, CTX_GET);
  return [...(handlers.get(channel) ?? [])];
}

/**
 * @returns {Map<string, Array<(data: unknown) => void>>} Cópia do registry inteiro (canal → handlers).
 */
function all() {
  const copy = new Map();
  for (const [channel, set] of handlers) copy.set(channel, [...set]);
  return copy;
}

/* ------------------------------------------------------------
   Bridge.Sync — registry de responders + composições
   ------------------------------------------------------------ */

/**
 * Pede a quem responde `channel` (via `respond`/`publish`) que reenvie
 * o estado atual agora. Resolve a corrida clássica de pub/sub:
 * `scriptEvent` não guarda histórico, então quem assina DEPOIS de um
 * broadcast único nunca recebe aquela mensagem.
 * @param {string} channel
 */
function request(channel) {
  assertChannel(channel, CTX_REQUEST);
  send(channel, { v: WIRE_VERSION, kind: "resync" }, CTX_REQUEST);
}

/**
 * Núcleo de `respond` (e de `publish`) — `context` mantém a mensagem
 * de erro apontando pro método público que o usuário chamou.
 * @param {string} channel
 * @param {() => unknown} getSnapshot
 * @param {string} context
 */
function addResponder(channel, getSnapshot, context) {
  assertChannel(channel, context);
  assertFunction(getSnapshot, "getSnapshot", context);
  assert(
    !registryHas(responders, channel, getSnapshot),
    "getSnapshot",
    `já responde "${channel}" — use unrespond() antes de registrar de novo`,
    context
  );
  registryAdd(responders, channel, getSnapshot);
  ensureHookOrRetryLater();
}

/**
 * Registra `getSnapshot` como responder de `channel`: a cada pedido de
 * resync, `getSnapshot()` roda de novo (sempre o estado mais recente)
 * e o resultado é mandado via `broadcast`. Não manda nada agora — pra
 * isso use `publish`.
 * @param {string} channel
 * @param {() => unknown} getSnapshot
 * @throws {TypeError} Se algum argumento for inválido, ou se essa mesma
 * `getSnapshot` já responder esse canal.
 */
function respond(channel, getSnapshot) {
  addResponder(channel, getSnapshot, CTX_RESPOND);
}

/**
 * Remove `getSnapshot` dos responders de `channel`.
 * @param {string} channel
 * @param {() => unknown} getSnapshot
 * @returns {boolean} `true` se havia registro e foi removido.
 */
function unrespond(channel, getSnapshot) {
  assertChannel(channel, CTX_UNRESPOND);
  assertFunction(getSnapshot, "getSnapshot", CTX_UNRESPOND);
  return registryRemove(responders, channel, getSnapshot);
}

/**
 * Lado publicador: `respond` + `broadcast` imediato do snapshot atual.
 * Se `getSnapshot()` lançar no anúncio inicial, o erro propaga, mas o
 * responder já ficou registrado (resyncs futuros funcionam se o
 * snapshot voltar a ser válido). O inverso é `unrespond`.
 * @param {string} channel
 * @param {() => unknown} getSnapshot
 */
function publish(channel, getSnapshot) {
  addResponder(channel, getSnapshot, CTX_PUBLISH);
  send(channel, { v: WIRE_VERSION, kind: "data", data: getSnapshot() }, CTX_PUBLISH);
}

/**
 * Lado assinante: `channel.register` + `request` imediato — se algum
 * publicador já estiver carregado, o estado atual chega na hora,
 * independente da ordem de carregamento dos addons. O inverso é
 * `channel.unregister`.
 * @param {string} channel
 * @param {(data: unknown) => void} onData
 */
function subscribe(channel, onData) {
  addHandler(channel, onData, CTX_SUBSCRIBE);
  request(channel);
}

const Bridge = Object.freeze({
  channel: Object.freeze({ broadcast, register, unregister, has, get, all }),
  Sync: Object.freeze({ request, respond, unrespond, publish, subscribe })
});

export { Bridge };
export default Bridge;
