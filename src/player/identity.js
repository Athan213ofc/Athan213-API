import * as MC from "@minecraft/server";
import { state } from "../../config.js";
import { assert, isNonEmptyString } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/player/identity.js
   ------------------------------------------------------------
   Identidade persistente de jogador — sobrevive a reconexões e
   (diferente de Player#id, que é só um handle da sessão atual)
   continua a mesma entre sessões, guardada como dynamic property.

   Existe também um cache por NOME (`playerFromName`), útil pra UI
   que mostra o nome pro usuário escolher — mas nome de jogador pode
   mudar (rename de conta), então qualquer dado que você PERSISTE
   (economia, clã, progresso...) deve usar o UID, nunca o nome.

   O cache uid -> Player é limpo no playerLeave, então
   playerFromUID() de alguém offline sempre retorna `null` em vez de
   devolver uma referência de Player já desconectada.

   `statusMap` (uid -> { online, lastSeenTick, name }) é um cache leve
   e só em memória (reseta com o mundo, não é persistente) — ao
   contrário do cache uid -> Player, uma entrada aqui NUNCA é apagada
   no playerLeave, só marcada como offline. É o que permite responder
   "quem é esse UID" e "quando foi visto por último" mesmo pra um
   jogador que já saiu, útil pra UI (ex: lista de membros de um clã
   mostrando quem está online agora e quando cada offline foi visto).
   ============================================================ */

/**
 * @returns {string} Um UUID v4 aleatório (não relacionado ao UID do jogador — ver `createUID`).
 */
function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.random() * 16 | 0;
    const val = char === "x" ? rand : (rand & 0x3 | 0x8);
    return val.toString(16);
  });
}

/**
 * @returns {string} Novo UID no formato `{namespace}.{uuid}`, usando o
 * namespace configurado em `state.playerUidNamespace`.
 */
function createUID() {
  return `${state.playerUidNamespace}.${generateUUID()}`;
}

const DP_KEY = "uid";

/**
 * Lê o UID persistente do jogador (dynamic property), sem criar um se não
 * existir.
 *
 * ⚠️ Este UID é um identificador PERSISTENTE de gameplay (sobrevive a
 * reconexões, é a chave certa pra qualquer dado que você salva a longo
 * prazo) — NÃO é um mecanismo criptográfico. Não use pra autenticação,
 * assinatura, ou qualquer coisa que dependa de ser imprevisível/seguro
 * contra adulteração; é gerado com `Math.random()` (ver `generateUUID`
 * acima), suficiente pra evitar colisão entre jogadores, insuficiente pra
 * qualquer garantia de segurança.
 * @param {MC.Player} player
 * @returns {string|undefined} O UID já salvo, ou `undefined` se o jogador ainda não tiver um.
 */
function getUID(player) {
  assert(player && typeof player.getDynamicProperty === "function", "player", "precisa ser um Player válido", "Players.identity.get(): ");
  return player.getDynamicProperty(DP_KEY);
}

/**
 * Grava `uid` na dynamic property persistente do jogador.
 * @param {MC.Player} player
 * @param {string} uid
 */
function setUID(player, uid) {
  player.setDynamicProperty(DP_KEY, uid);
}

// uid -> Player (só em memória, só da sessão atual — não é um
// índice reverso persistente; é reconstruído por ensureUID()
// conforme os jogadores entram).
const uidToPlayer = new Map();
const playerIdToUid = new Map(); // player.id (sessão) -> uid, pra limpar rápido no playerLeave
const statusMap = new Map(); // uid -> { online, lastSeenTick, name } — ver cabeçalho

/**
 * Atualiza (ou cria) a entrada de status de um uid. `name` ausente preserva
 * o último nome conhecido (ex: no playerLeave, se o evento não trouxer um).
 * @param {string} uid
 * @param {{online: boolean, name?: string}} data
 */
function setStatus(uid, { online, name }) {
  const previous = statusMap.get(uid);
  statusMap.set(uid, {
    online,
    lastSeenTick: MC.system.currentTick,
    name: name ?? previous?.name ?? null
  });
}

/**
 * @param {string} uid - UID persistente (ver `getUID`/`ensureUID`).
 * @returns {MC.Player|null} O jogador, ou `null` se não estiver online agora.
 */
function playerFromUID(uid) {
  assert(isNonEmptyString(uid), "uid", "precisa ser uma string não vazia", "Players.online.get(): ");
  return uidToPlayer.get(uid) ?? null;
}

/**
 * @param {string} uid
 * @returns {boolean} `true` se esse uid está online agora.
 */
function isOnline(uid) {
  assert(isNonEmptyString(uid), "uid", "precisa ser uma string não vazia", "Players.online.has(): ");
  return uidToPlayer.has(uid);
}

/**
 * @returns {string[]} UIDs de todos os jogadores online agora.
 */
function onlineUIDs() {
  return Array.from(uidToPlayer.keys());
}

/**
 * @returns {number} Quantos jogadores estão online agora.
 */
function onlineCount() {
  return uidToPlayer.size;
}

/**
 * @param {string} uid
 * @returns {{online: boolean, lastSeenTick: number, name: string|null}|undefined}
 * Status conhecido desse uid (inclusive offline), ou `undefined` se esse uid
 * nunca foi visto nesta sessão. `name` é o último nome conhecido — pode ser
 * `null` na janela rara entre criar o uid e o primeiro nome ser registrado.
 */
function getStatus(uid) {
  assert(isNonEmptyString(uid), "uid", "precisa ser uma string não vazia", "Players.status.get(): ");
  const entry = statusMap.get(uid);
  return entry ? Object.freeze({ ...entry }) : undefined;
}

/**
 * Registra `player` nos índices em memória (uid -> Player, player.id -> uid,
 * status) e marca online.
 * @param {string} uid
 * @param {MC.Player} player
 */
function cachePlayerUID(uid, player) {
  uidToPlayer.set(uid, player);
  playerIdToUid.set(player.id, uid);
  setStatus(uid, { online: true, name: player.name });
}

/**
 * Garante que o jogador tenha um UID persistente, criando um na primeira vez
 * que ele é visto (ou confie no listener de playerSpawn abaixo, que já chama isso).
 * @param {MC.Player} player
 * @returns {string} O UID do jogador (existente ou recém-criado).
 */
function ensureUID(player) {
  assert(player && typeof player.getDynamicProperty === "function" && typeof player.setDynamicProperty === "function", "player", "precisa ser um Player válido", "Players.identity.ensure(): ");
  let uid = getUID(player);
  if (typeof uid === "string" && uid.length > 0) {
    cachePlayerUID(uid, player);
    return uid;
  }
  // Guarda contra a chance astronomicamente improvável de colisão
  // com um UID já usado nesta sessão.
  do {
    uid = createUID();
  } while (uidToPlayer.has(uid));
  setUID(player, uid);
  cachePlayerUID(uid, player);
  return uid;
}

/* ---- Cache por nome (secundário — ver aviso de uso acima) ---- */
const nameToPlayer = new Map();

/** Reconstrói o cache nome -> Player a partir dos jogadores online agora. */
function refreshNameCache() {
  nameToPlayer.clear();
  for (const p of MC.world.getAllPlayers()) nameToPlayer.set(p.name, p);
}

/**
 * @param {string} name - Nome exibido do jogador (sensível a maiúsculas/minúsculas).
 * @returns {MC.Player|null}
 */
function playerFromName(name) {
  assert(isNonEmptyString(name), "name", "precisa ser uma string não vazia", "Players.online.getByName(): ");
  return nameToPlayer.get(name) ?? null;
}

/* ---- Plug-and-play: sem precisar registrar nada no seu main.js ---- */

// Garante UID e mantém o cache por nome atualizado assim que um jogador entra.
MC.world.afterEvents.playerSpawn.subscribe(({ player }) => {
  ensureUID(player);
  refreshNameCache();
});

// Limpa os caches "de sessão" (uid -> Player, player.id -> uid) quando
// alguém sai, mas marca o status como offline em vez de apagar — ver
// cabeçalho do arquivo.
MC.world.afterEvents.playerLeave.subscribe(({ playerId, playerName }) => {
  const uid = playerIdToUid.get(playerId);
  if (uid) {
    uidToPlayer.delete(uid);
    playerIdToUid.delete(playerId);
    setStatus(uid, { online: false, name: playerName });
  }
  refreshNameCache();
});

const Players = Object.freeze({
  identity: Object.freeze({
    get: getUID,
    ensure: ensureUID
  }),
  online: Object.freeze({
    get: playerFromUID,
    getByName: playerFromName,
    has: isOnline,
    all: onlineUIDs,
    count: onlineCount
  }),
  status: Object.freeze({
    get: getStatus
  })
});

export { Players };
export default Players;
