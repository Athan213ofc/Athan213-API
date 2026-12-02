import { state, DEBUG_COLORS } from "../../config.js";

/* ============================================================
   Athan213-API / src/core/logger.js
   ------------------------------------------------------------
   Ponto único de log da API, controlável por projeto via:

     configure({ debug: { enabled: true, level: "info" } });

   Níveis, do mais verboso pro mais silencioso: debug < info < warn
   < error. Uma chamada só imprime se seu nível for >= `debug.level`
   configurado; além disso, `debug`/`info` só imprimem se
   `debug.enabled` for `true`. `warn`/`error` ignoram `enabled` (só
   respeitam `level`) — avisos e erros de verdade continuam visíveis
   mesmo com o modo debug desligado.

   Formato de saída: `[source][NÍVEL] - mensagem`. `source` é o
   `addonName` configurado em `configure()`, ou "Athan213-API" antes
   de `configure()` ter rodado — não existe uma segunda configuração
   de nome, é sempre o mesmo `addonName` usado em todo o resto da API.

   TAGS (`debug.tags`, padrão ligado):

     configure({ debug: { tags: { enabled: true } } });

   `tags.enabled` (padrão `true`) só liga/desliga o PAR
   `[source][NÍVEL]` em si — nunca o filtro de `enabled`/`level`
   acima, nunca a formatação da mensagem (ver abaixo). Só quando o
   consumidor quer remover a tag visualmente é que precisa passar
   `tags.enabled: false`.

   CORES — sempre por NOME, nunca por código `§` cru:

     configure({
       debug: {
         tags: {
           source: { color: "aqua" },
           level: { debug: "gray", info: "white", warn: "yellow", error: "red" }
         }
       }
     });

   Os nomes acima já são os defaults — só precisa informar o que
   quiser customizar. `source` colore o `[source]`; `level.<nível>`
   colore o `[NÍVEL]` correspondente E (pra warn/error) a mensagem
   depois do hífen. Nomes são resolvidos pro código `§` internamente
   (`DEBUG_COLORS`, em config.js) — não existe um jeito público de
   passar um código `§` direto; um nome desconhecido é erro de
   configuração (`configure()` lança), nunca um fallback silencioso.

   FORMATAÇÃO DA MENSAGEM (independente de `tags.enabled` — só o par
   `[source][NÍVEL]` some se `tags.enabled: false`, a formatação da
   mensagem abaixo continua valendo):
   - `debug`/`info`: mensagem em itálico (`§o`) por padrão — formatação
     pura, não depende de nenhuma cor configurada.
   - `warn`/`error`: mensagem usa a cor do nível (mesma de
     `tags.level.<nível>`), sem itálico.

   Todo código `§` inserido pelo Logger termina em `§r` (reset), pra
   não vazar formatação pro que vier depois. Os argumentos que o
   consumidor passa pro Logger nunca são tocados/sanitizados — só a
   tag e a abertura de formatação da mensagem são construídas pelo
   Logger; qualquer `§` que o próprio consumidor já tenha posto no
   argumento continua exatamente como veio.
   ============================================================ */

const LEVELS = ["debug", "info", "warn", "error"];
const NAME = "Athan213-API";

/**
 * @param {string} level - Um de LEVELS.
 * @returns {number} Posição de `level` em LEVELS, ou a posição de "warn" se `level` for inválido/ausente.
 */
function levelIndex(level) {
  const idx = LEVELS.indexOf(level);
  return idx === -1 ? LEVELS.indexOf("warn") : idx;
}

/**
 * @param {string} level
 * @returns {boolean} `true` se essa chamada deve de fato imprimir, considerando `debug.level`/`debug.enabled`.
 */
function shouldLog(level) {
  const threshold = levelIndex(state.debug?.level ?? "warn");
  if (levelIndex(level) < threshold) return false;
  if ((level === "debug" || level === "info") && !state.debug?.enabled) return false;
  return true;
}

/**
 * @returns {string} `addonName` configurado, ou "Athan213-API" se `configure()`
 * ainda não tiver rodado (ou `addonName` estiver vazio/inválido por algum motivo anormal).
 */
function sourceName() {
  return typeof state.addonName === "string" && state.addonName !== "" ? state.addonName : NAME;
}

/**
 * @param {string} colorName - Nome de cor, já validado por `configure()` (ver DEBUG_COLORS).
 * @returns {string} Código `§` correspondente, ou string vazia se o nome não for reconhecido
 * (defensivo — não deveria acontecer, já que `configure()` valida contra o mesmo mapa).
 */
function colorCode(colorName) {
  return DEBUG_COLORS[colorName] ?? "";
}

/**
 * @param {string} colorName
 * @param {string} text
 * @returns {string} `text` entre colchetes, colorido e já resetado (`§r`) — não vaza pro colchete seguinte.
 */
function coloredBracket(colorName, text) {
  return `${colorCode(colorName)}[${text}]§r`;
}

/**
 * Monta o par `[source][NÍVEL]`, ou string vazia se `debug.tags.enabled`
 * for `false` — nesse caso a formatação da mensagem (ver `messageOpen`)
 * continua se aplicando normalmente, só a tag em si desaparece.
 * @param {string} level
 * @returns {string}
 */
function tagFor(level) {
  const tags = state.debug?.tags;
  if (!tags || tags.enabled === false) return "";
  const source = coloredBracket(tags.source?.color, sourceName());
  const levelTag = coloredBracket(tags.level?.[level], level.toUpperCase());
  return `${source}${levelTag}`;
}

/**
 * Código de abertura de formatação pra mensagem (depois do hífen):
 * itálico fixo em debug/info (não depende de cor nenhuma), cor do
 * nível em warn/error. Independente de `tags.enabled`.
 * @param {string} level
 * @returns {string}
 */
function messageOpen(level) {
  if (level === "debug" || level === "info") return "§o";
  return colorCode(state.debug?.tags?.level?.[level]);
}

/**
 * Imprime `args` com a tag/formatação de `level`, se `shouldLog(level)` permitir.
 * @param {string} level
 * @param {unknown[]} args
 */
function write(level, args) {
  if (!shouldLog(level)) return;
  const tag = tagFor(level);
  const prefix = `${tag ? `${tag} - ` : ""}${messageOpen(level)}`;
  const line = [prefix, ...args, "§r"];
  if (level === "error") console.error(...line);
  else if (level === "warn") console.warn(...line);
  else console.log(...line); // debug/info: sem console.debug/info garantido no runtime do Bedrock
}

function debug(...args) { write("debug", args); }
function info(...args) { write("info", args); }
function warn(...args) { write("warn", args); }
function error(...args) { write("error", args); }

const Logger = Object.freeze({ debug, info, warn, error });

export { Logger };
export default Logger;
