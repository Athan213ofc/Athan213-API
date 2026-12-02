import { describeType, fail, validateValue } from "./src/core/validate.js";

/* ============================================================
   Athan213-API / config.js
   ------------------------------------------------------------
   Configuração global da API. `configure({...})` deve ser chamado
   UMA vez no main.js de cada projeto, antes de qualquer outro uso —
   os módulos leem os valores de `state` em tempo de chamada (não
   guardam uma cópia no import), então é seguro chamar configure()
   antes de qualquer import ter efeito colateral.

   `addonName` é obrigatório em toda chamada, e uma segunda chamada
   de configure() lança erro a menos que `{ reconfigure: true }` seja
   passado explicitamente — reconfiguração nunca acontece em silêncio.

   configure() valida o objeto `overrides` INTEIRO contra o SCHEMA
   abaixo antes de aplicar qualquer coisa: um erro em qualquer campo
   (tipo errado, campo desconhecido, `addonName` ausente) lança
   TypeError e nada é aplicado — tudo ou nada, nunca uma configuração
   parcialmente inválida entra em vigor. O validador (`validateValue`
   /`fail`) mora em src/core/validate.js e é reaproveitado por outros
   métodos públicos da API.

   `state` é exportado aqui só pra uso interno dos outros módulos
   (leem `state.taskQueue.perTick`, `state.debug`, etc.) — não é
   reexportado por index.js, então o consumidor da API não tem uma
   referência mutável pra escrever nele por fora de configure().
   ============================================================ */

/**
 * Nomes de cor aceitos pela API (`debug.tags.source.color`/`.level.*`),
 * resolvidos internamente pro código `§` do Minecraft correspondente.
 * Uso interno (config.js valida contra isso, logger.js resolve pra
 * imprimir) — não existe um sistema público genérico de cores; o
 * consumidor sempre configura por nome, nunca por código `§`.
 */
export const DEBUG_COLORS = Object.freeze({
  black: "§0",
  dark_blue: "§1",
  dark_green: "§2",
  dark_aqua: "§3",
  dark_red: "§4",
  dark_purple: "§5",
  gold: "§6",
  gray: "§7",
  dark_gray: "§8",
  blue: "§9",
  green: "§a",
  aqua: "§b",
  red: "§c",
  light_purple: "§d",
  yellow: "§e",
  white: "§f"
});
const COLOR_NAMES = Object.keys(DEBUG_COLORS);

export const state = {
  addonName: undefined,

  /**
   * Namespace usado pelo `Registries` (`<namespace>:<id>`). Opcional em
   * configure(), mas obrigatório pra registrar qualquer coisa em
   * `Registries` (não há valor padrão).
   */
  namespace: undefined,

  taskQueue: {
    perTick: 20
  },

  /** Flags internas da API — nenhuma existe ainda nesta versão; reservado pra quando for realmente necessário. */
  features: {},

  /** namespace usado no UID persistente do jogador (Players.identity.ensure). */
  playerUidNamespace: "Athan213Creator",

  /**
   * Controle do Logger centralizado (src/core/logger.js). `enabled` liga
   * os níveis "debug"/"info" (avisos e erros continuam visíveis de
   * qualquer forma). `level` é o piso: log abaixo dele não aparece,
   * independente de `enabled`.
   *
   * `tags` controla a tag `[source][NÍVEL]` prefixada a cada linha
   * (`source` é o `addonName` configurado, ou "Athan213-API" antes de
   * `configure()` rodar). `tags.enabled` (padrão `true`) só liga/desliga
   * a TAG em si — nunca o filtro de `enabled`/`level` acima. As cores
   * (por nome, resolvidas via `DEBUG_COLORS`) e a formatação por nível
   * (itálico em debug/info, cor do nível na mensagem em warn/error)
   * continuam se aplicando à mensagem mesmo com `tags.enabled: false`
   * — só o par `[source][NÍVEL]` desaparece.
   */
  debug: {
    enabled: false,
    level: "warn",
    tags: {
      enabled: true,
      source: {
        color: "aqua"
      },
      level: {
        debug: "gray",
        info: "white",
        warn: "yellow",
        error: "red"
      }
    }
  }
};

// Schema de validação — um campo por chave de `state`. Ver validateValue()
// (src/core/validate.js) pra semântica de cada `type`.
const SCHEMA = {
  addonName: { type: "string", nonEmpty: true },
  namespace: {
    type: "string",
    nonEmpty: true,
    pattern: /^[a-z0-9_]+$/,
    patternMessage: 'precisa ter só letras minúsculas, números e "_" (ex: "meuaddon")'
  },
  taskQueue: {
    type: "object",
    fields: {
      perTick: { type: "number", integer: true, min: 1 }
    }
  },
  // `freeform`: aceita qualquer conjunto de chaves sem validar o tipo de
  // cada valor — não existe ainda nenhuma flag conhecida pra descrever
  // aqui (ver `state.features` acima), então não há schema fixo possível.
  features: { type: "object", freeform: true },
  playerUidNamespace: { type: "string", nonEmpty: true },
  debug: {
    type: "object",
    fields: {
      enabled: { type: "boolean" },
      level: { type: "oneOf", values: ["debug", "info", "warn", "error"] },
      // Cor por NOME (nunca código `§` cru) — rejeitado pelo `oneOf` se
      // não for um dos nomes de DEBUG_COLORS.
      tags: {
        type: "object",
        fields: {
          enabled: { type: "boolean" },
          source: {
            type: "object",
            fields: {
              color: { type: "oneOf", values: COLOR_NAMES }
            }
          },
          level: {
            type: "object",
            fields: {
              debug: { type: "oneOf", values: COLOR_NAMES },
              info: { type: "oneOf", values: COLOR_NAMES },
              warn: { type: "oneOf", values: COLOR_NAMES },
              error: { type: "oneOf", values: COLOR_NAMES }
            }
          }
        }
      }
    }
  }
};

const CONTEXT = "configure(): ";

/**
 * Valida o objeto `overrides` inteiro contra o SCHEMA antes de qualquer
 * aplicação — lança TypeError no primeiro campo inválido encontrado.
 * @param {object} overrides - Objeto passado a `configure()`.
 */
function validateConfigOverrides(overrides) {
  if (typeof overrides !== "object" || overrides === null || Array.isArray(overrides)) {
    fail("configure(overrides)", `precisa ser um objeto, recebido: ${describeType(overrides)}`, CONTEXT);
  }
  if (!("addonName" in overrides)) {
    fail("addonName", 'é obrigatório em toda chamada de configure() — ex: configure({ addonName: "SeuAddon" })', CONTEXT);
  }
  for (const key in overrides) {
    const rule = SCHEMA[key];
    if (!rule) fail(key, "não é um campo reconhecido pela API (erro de digitação? veja config.js/docs/API.md para os campos válidos)", CONTEXT);
    validateValue(key, overrides[key], rule, CONTEXT);
  }
}

/**
 * @param {*} value
 * @returns {boolean} `true` se for um objeto simples (não array, não null).
 */
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Merge recursivo (in-place) — como Object.assign, mas descendo em objetos
 * aninhados. Necessário pra que configurar só `debug.tags.enabled` não
 * apague as cores default que já estavam em `state.debug.tags`.
 * @param {object} target - Objeto alvo, mutado in-place.
 * @param {object} source - Valores a mesclar em `target`.
 */
function deepMergeInto(target, source) {
  for (const key in source) {
    const value = source[key];
    if (isPlainObject(value) && isPlainObject(target[key])) {
      deepMergeInto(target[key], value);
    } else {
      target[key] = value;
    }
  }
}

/**
 * Aplica `overrides` já validado em `state`, mesclando objetos aninhados
 * (via `deepMergeInto`) em vez de sobrescrevê-los inteiros.
 * @param {object} overrides - Objeto já validado por `validateConfigOverrides`.
 */
function applyOverrides(overrides) {
  for (const key in overrides) {
    const value = overrides[key];
    if (isPlainObject(value) && isPlainObject(state[key])) {
      deepMergeInto(state[key], value);
    } else {
      state[key] = value;
    }
  }
}

// true depois da primeira chamada de configure() bem-sucedida — controla o
// "só pode ser chamado uma vez" abaixo.
let configured = false;

/**
 * Valida e aplica a configuração global da API. Chame uma vez no main.js de
 * cada projeto, antes de qualquer outro uso:
 * ```
 * configure({ addonName: "MoreOres", taskQueue: { perTick: 9 } });
 * ```
 * Uma segunda chamada lança erro a menos que `{ reconfigure: true }` seja
 * passado explicitamente como segundo argumento.
 * @param {object} overrides - `addonName` é obrigatório; demais campos, ver SCHEMA.
 * @param {{ reconfigure?: boolean }} [options] - `reconfigure: true` permite chamar de novo.
 * @throws {TypeError} Se `overrides` tiver campo inválido/desconhecido, `addonName`
 * faltando, ou configure() já tiver sido chamado sem `reconfigure: true`. Nesse caso
 * nada é aplicado — nem os campos válidos da mesma chamada, nem o estado atual.
 */
export function configure(overrides = {}, options = {}) {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    fail("options", `precisa ser um objeto, se informado, recebido: ${describeType(options)}`, CONTEXT);
  }
  const { reconfigure = false } = options;
  if (typeof reconfigure !== "boolean") {
    fail("options.reconfigure", `precisa ser um boolean, recebido: ${describeType(reconfigure)}`, CONTEXT);
  }

  if (configured && !reconfigure) {
    fail(
      "configure()",
      "já foi chamado antes nesta sessão — configure() só pode rodar uma vez por padrão. " +
        'Se você realmente precisa reconfigurar, chame configure(overrides, { reconfigure: true }) explicitamente.',
      CONTEXT
    );
  }

  // Valida TUDO antes de tocar em `state` — configuração parcialmente
  // inválida nunca deve alterar o estado atual.
  validateConfigOverrides(overrides);

  applyOverrides(overrides);
  configured = true;
}

/** Já houve uma chamada de configure() bem-sucedida nesta sessão? Uso interno/testes. */
export function isConfigured() {
  return configured;
}
