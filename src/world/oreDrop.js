import * as MC from "@minecraft/server";
import Queue from "../scheduling/taskQueue.js";
import Conditions from "../core/conditions.js";
import { assert, isNonEmptyString, describeType } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/world/oreDrop.js
   ------------------------------------------------------------
   Sistema de drop de minério, com separação clara de responsabilidades:

     OreDrop.System   → registry de definições (só CRUD)
     OreDrop.drop()   → execução real (efeitos no mundo)
     OreDrop.preview() → mesma avaliação, sem efeitos

   Avaliação compartilhada em `evaluateDrop()` — drop e preview não
   duplicam a lógica de decisão.

   Silk Touch: só entra na lógica do OreDrop quando
   `options.silkTouchDrop === true` (padrão: false). Em quebras
   normais o vanilla já cuida de Silk Touch; o addon só assume essa
   responsabilidade quando pede explicitamente.

   Resultados discriminados por `ok` + Status/Reason — sem
   undefined/null/false/strings mágicas no caminho operacional.
   ============================================================ */

/** @type {Map<string, object>} */
const registry = new Map();

const CTX_REGISTER = "OreDrop.System.register(): ";
const CTX_UNREGISTER = "OreDrop.System.unregister(): ";
const CTX_GET = "OreDrop.System.get(): ";
const CTX_HAS = "OreDrop.System.has(): ";
const CTX_DROP = "OreDrop.drop(): ";
const CTX_PREVIEW = "OreDrop.preview(): ";

/**
 * Status de sucesso operacional (result.ok === true).
 * Congelado — consumidor deve usar as constantes, não strings soltas.
 */
const Status = Object.freeze({
  SUCCESS_LOOT: "success_loot",
  SILK_TOUCH: "silk_touch"
});

/**
 * Motivos de falha operacional (result.ok === false).
 * Congelado — consumidor deve usar as constantes, não strings soltas.
 */
const Reason = Object.freeze({
  CREATIVE_MODE: "creative_mode",
  NO_PICKAXE: "no_pickaxe",
  NO_REGISTRY: "no_registry"
});

/** Campos públicos permitidos em uma definição de OreDrop. Qualquer outra chave é rejeitada. */
const DEFINITION_KEYS = new Set(["item", "quantity", "condition", "xp_reward", "fortune_use"]);

/**
 * @param {number} value
 * @param {string} path
 * @param {number} minValue
 * @param {string} context
 */
function assertNonNegInt(value, path, minValue, context) {
  assert(
    typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= minValue,
    path,
    `precisa ser um inteiro >= ${minValue}, recebido: ${describeType(value) === "number" ? value : describeType(value)}`,
    context
  );
}

/**
 * `quantity` precisa ser um inteiro >= 1, ou `[min, max]` com ambos inteiros
 * >= 1 e min <= max. Não "corrige" valores inválidos — falha no registro.
 * @param {number|[number, number]} quantity
 * @param {string} context
 */
function validateQuantity(quantity, context) {
  if (typeof quantity === "number") {
    assertNonNegInt(quantity, "definition.quantity", 1, context);
    return;
  }
  if (Array.isArray(quantity)) {
    assert(
      quantity.length === 2,
      "definition.quantity",
      `intervalo precisa ter exatamente 2 elementos [min, max], recebido length ${quantity.length}`,
      context
    );
    assertNonNegInt(quantity[0], "definition.quantity[0]", 1, context);
    assertNonNegInt(quantity[1], "definition.quantity[1]", 1, context);
    assert(
      quantity[0] <= quantity[1],
      "definition.quantity",
      `min deve ser <= max (recebido [${quantity[0]}, ${quantity[1]}])`,
      context
    );
    return;
  }
  assert(
    false,
    "definition.quantity",
    `precisa ser um inteiro >= 1 ou um array [min, max] de inteiros >= 1, recebido: ${describeType(quantity)}`,
    context
  );
}

/**
 * `xp_reward` precisa ser `null`, ou `{ min?, max? }` com cada campo presente
 * sendo inteiro >= 0; se ambos presentes, max >= min.
 * @param {null|{min?: number, max?: number}} xpReward
 * @param {string} context
 */
function validateXpReward(xpReward, context) {
  if (xpReward === null) return;
  assert(
    typeof xpReward === "object" && !Array.isArray(xpReward),
    "definition.xp_reward",
    `precisa ser um objeto { min?, max? } ou null, recebido: ${describeType(xpReward)}`,
    context
  );
  for (const key of Object.keys(xpReward)) {
    if (key !== "min" && key !== "max") {
      assert(false, `definition.xp_reward.${key}`, "não é um campo reconhecido (use min e/ou max)", context);
    }
  }
  const { min, max } = xpReward;
  if (min !== undefined) assertNonNegInt(min, "definition.xp_reward.min", 0, context);
  if (max !== undefined) assertNonNegInt(max, "definition.xp_reward.max", 0, context);
  if (min !== undefined && max !== undefined) {
    assert(
      max >= min,
      "definition.xp_reward",
      `max deve ser >= min (recebido min=${min}, max=${max})`,
      context
    );
  }
}

/**
 * Valida uma definição inteira de OreDrop (todos os campos, contrato fechado
 * — chave desconhecida sempre falha).
 * @param {object} definition
 * @param {string} context
 */
function validateDefinition(definition, context) {
  assert(
    definition && typeof definition === "object" && !Array.isArray(definition),
    "definition",
    `precisa ser um objeto, recebido: ${describeType(definition)}`,
    context
  );

  // Contrato fechado: propriedades desconhecidas falham (ex: fortuneUse vs fortune_use).
  for (const key of Object.keys(definition)) {
    if (!DEFINITION_KEYS.has(key)) {
      assert(
        false,
        `definition.${key}`,
        `não é um campo reconhecido da definição de OreDrop (campos válidos: ${[...DEFINITION_KEYS].join(", ")})`,
        context
      );
    }
  }

  assert(
    definition.item === undefined || definition.item === null || isNonEmptyString(definition.item),
    "definition.item",
    "precisa ser uma string não vazia (item id) ou null",
    context
  );

  if (definition.quantity !== undefined) {
    validateQuantity(definition.quantity, context);
  }

  if (definition.condition !== undefined) {
    assert(
      definition.condition &&
        typeof definition.condition === "object" &&
        !Array.isArray(definition.condition),
      "definition.condition",
      `precisa ser um objeto { tags: string[] }, recebido: ${describeType(definition.condition)}`,
      context
    );
    for (const key of Object.keys(definition.condition)) {
      if (key !== "tags") {
        assert(false, `definition.condition.${key}`, "não é um campo reconhecido (use apenas tags)", context);
      }
    }
    assert(
      Array.isArray(definition.condition.tags),
      "definition.condition.tags",
      `precisa ser um array de strings, recebido: ${describeType(definition.condition.tags)}`,
      context
    );
    definition.condition.tags.forEach((tag, i) => {
      assert(
        typeof tag === "string" && tag.trim() !== "",
        `definition.condition.tags[${i}]`,
        `precisa ser uma string não vazia, recebido: ${describeType(tag)}`,
        context
      );
    });
  }

  if (definition.xp_reward !== undefined) {
    validateXpReward(definition.xp_reward, context);
  }

  assert(
    definition.fortune_use === undefined || typeof definition.fortune_use === "boolean",
    "definition.fortune_use",
    "precisa ser um boolean",
    context
  );
}

/**
 * Cópia profunda o suficiente pra registry/all() nunca vazar uma referência
 * mutável de volta pro chamador.
 * @param {object} definition
 * @returns {object}
 */
function cloneDefinition(definition) {
  const out = { ...definition };
  if (definition.condition) {
    out.condition = {
      ...definition.condition,
      tags: Array.isArray(definition.condition.tags) ? [...definition.condition.tags] : definition.condition.tags
    };
  }
  if (definition.quantity && Array.isArray(definition.quantity)) {
    out.quantity = [...definition.quantity];
  }
  if (definition.xp_reward && typeof definition.xp_reward === "object") {
    out.xp_reward = { ...definition.xp_reward };
  }
  return out;
}

/**
 * Registry público — exclusivo de definições. Não executa drops.
 */
const System = Object.freeze({
  /**
   * Registra uma definição para `blockId`.
   * Registro duplicado lança TypeError — não sobrescreve.
   * Para substituir: unregister(id) + register(id, definition).
   * @param {string} blockId
   * @param {object} definition
   */
  register(blockId, definition) {
    assert(isNonEmptyString(blockId), "blockId", "precisa ser uma string não vazia (id do bloco)", CTX_REGISTER);
    validateDefinition(definition, CTX_REGISTER);
    if (registry.has(blockId)) {
      assert(false, "blockId", `já está registrado ("${blockId}") — use unregister() antes de registrar de novo`, CTX_REGISTER);
    }
    registry.set(blockId, cloneDefinition(definition));
  },

  /**
   * Remove a definição de `blockId`.
   * @param {string} blockId
   * @returns {boolean} true se havia registro e foi removido; false se não existia.
   */
  unregister(blockId) {
    assert(isNonEmptyString(blockId), "blockId", "precisa ser uma string não vazia (id do bloco)", CTX_UNREGISTER);
    return registry.delete(blockId);
  },

  /**
   * Consulta somente. Nunca cria registro.
   * @param {string} blockId
   * @returns {object|undefined} cópia rasa da definição, ou undefined se não registrado.
   */
  get(blockId) {
    assert(isNonEmptyString(blockId), "blockId", "precisa ser uma string não vazia (id do bloco)", CTX_GET);
    const def = registry.get(blockId);
    return def === undefined ? undefined : cloneDefinition(def);
  },

  /**
   * @param {string} blockId
   * @returns {boolean}
   */
  has(blockId) {
    assert(isNonEmptyString(blockId), "blockId", "precisa ser uma string não vazia (id do bloco)", CTX_HAS);
    return registry.has(blockId);
  },

  /**
   * Snapshot de todas as definições. Mutar o objeto/arrays retornados
   * não altera o registry interno (cópias por entrada).
   * @returns {Record<string, object>}
   */
  all() {
    const out = {};
    for (const [id, def] of registry) {
      out[id] = cloneDefinition(def);
    }
    return out;
  }
});

/* ---- spawn helpers (utilitários; usados por drop()) ---------- */

/**
 * Espalha partículas ao redor de `target` (ex: bloco quebrado).
 * @param {MC.Dimension} dimension
 * @param {string} particle - Id de partícula, ex: "minecraft:crop_growth_emitter".
 * @param {{location: MC.Vector3}} target
 * @param {number} height - Altura máxima acima de `target.location.y` onde partículas podem aparecer.
 * @param {number} intensity - Controla a quantidade de partículas (aprox. intensity a 1.5×intensity).
 */
function spawnParticles(dimension, particle, target, height, intensity) {
  MC.system.run(() => {
    const count = Math.floor(Math.random() * (intensity / 2)) + intensity;
    for (let p = 1; p <= count; p++) {
      dimension.spawnParticle(particle, {
        x: target.location.x + Math.random(),
        y: target.location.y + Math.random() * height,
        z: target.location.z + Math.random()
      });
    }
  });
}

/**
 * Spawna um item no mundo com um pequeno impulso aleatório, dando o efeito
 * de "flutuar" pra fora do bloco em vez de cair reto.
 * @param {MC.Dimension} dimension
 * @param {MC.ItemStack} itemStack
 * @param {MC.Vector3} center
 * @param {number} [force] - Intensidade do impulso horizontal aleatório.
 * @returns {MC.Entity} A entidade de item spawnada.
 */
function spawnFloatingItem(dimension, itemStack, center, force = 0.05) {
  const dropped = dimension.spawnItem(itemStack, center);
  dropped.clearVelocity();
  dropped.applyImpulse({
    x: (Math.random() - 0.5) * force,
    y: 0.2,
    z: (Math.random() - 0.5) * force
  });
  return dropped;
}

/**
 * Spawna um xp_orb com o mesmo efeito de impulso aleatório de `spawnFloatingItem`.
 * @param {MC.Dimension} dimension
 * @param {MC.Vector3} center
 * @param {number} [force]
 * @returns {MC.Entity}
 */
function spawnFloatingXp(dimension, center, force = 0.2) {
  const xp = dimension.spawnEntity("minecraft:xp_orb", center);
  xp.clearVelocity();
  xp.applyImpulse({
    x: (Math.random() - 0.5) * force,
    y: (Math.random() - 0.5) * force,
    z: (Math.random() - 0.5) * force
  });
  return xp;
}

/**
 * Avaliação compartilhada (sem efeitos no mundo).
 *
 * @returns {{
 *   ok: true, status: string, items: import("@minecraft/server").ItemStack[], xp: number
 * } | {
 *   ok: true, status: string
 * } | {
 *   ok: false, reason: string
 * }}
 */
function evaluateDrop(player, definition, { silkTouchDrop = false } = {}) {
  const {
    condition = { tags: [] },
    quantity = 1,
    item = null,
    xp_reward = null,
    fortune_use = false
  } = definition;

  const isPlayer = player?.typeId === "minecraft:player";
  let bonus = 0;

  if (isPlayer) {
    const equipment = player?.getComponent("minecraft:equippable");
    if (!equipment) {
      return { ok: false, reason: Reason.NO_PICKAXE };
    }
    if (player.getGameMode() === "Creative") {
      return { ok: false, reason: Reason.CREATIVE_MODE };
    }
    const tool = equipment.getEquipment("Mainhand");
    if (!tool || !tool.hasTag("minecraft:is_tool") || !tool.hasTag("minecraft:is_pickaxe")) {
      return { ok: false, reason: Reason.NO_PICKAXE };
    }
    if (!Conditions.matches(Conditions.item.tag(condition.tags), tool)) {
      return { ok: false, reason: Reason.NO_PICKAXE };
    }

    const enchantable = tool.getComponent("minecraft:enchantable");
    // Silk Touch especial do OreDrop: só quando explicitamente solicitado.
    if (silkTouchDrop === true && enchantable?.getEnchantment("silk_touch")) {
      return { ok: true, status: Status.SILK_TOUCH };
    }

    let fortuneLevel = enchantable?.getEnchantment("fortune")?.level ?? 0;
    fortuneLevel = Math.max(0, Math.floor(fortuneLevel));
    // Se silkTouchDrop é false, Silk Touch na ferramenta é ignorado aqui —
    // Fortune ainda pode aplicar (o vanilla cuidaria do silk em quebra normal).
    bonus = fortune_use ? Math.floor(Math.random() * (fortuneLevel + 1)) : 0;
  }

  const media =
    typeof quantity === "object"
      ? quantity[0] + Math.random() * (quantity[1] - quantity[0])
      : quantity;
  const totalDrop = Math.ceil(media + bonus);

  /** @type {import("@minecraft/server").ItemStack[]} */
  const items = [];
  if (item !== null && media > 0 && totalDrop > 0) {
    for (let i = 0; i < totalDrop; i++) {
      items.push(new MC.ItemStack(item, 1));
    }
  }

  let xp = 0;
  if (xp_reward !== null && xp_reward !== undefined) {
    const { max = 3, min = 0 } = xp_reward;
    // Definição já validada no register: min/max inteiros >= 0 com max >= min.
    xp = Math.floor(Math.random() * (max - min + 1)) + min;
  }

  return {
    ok: true,
    status: Status.SUCCESS_LOOT,
    items,
    xp
  };
}

/** @param {MC.Entity} player @param {string} context */
function assertPlayerLike(player, context) {
  assert(
    player && typeof player === "object",
    "player",
    `precisa ser uma entidade/jogador, recebido: ${describeType(player)}`,
    context
  );
}

/** @param {MC.Block} block @param {string} context */
function assertBlock(block, context) {
  assert(
    block && typeof block === "object" && typeof block.typeId === "string",
    "block",
    `precisa ser um Block válido (com typeId), recebido: ${describeType(block)}`,
    context
  );
}

/**
 * Valida e preenche defaults de `options` para `drop`/`preview`.
 * @param {{silkTouchDrop?: boolean}|undefined} options
 * @param {string} context
 * @returns {{silkTouchDrop: boolean}}
 */
function normalizeOptions(options, context) {
  assert(
    options === undefined || (typeof options === "object" && options !== null && !Array.isArray(options)),
    "options",
    `precisa ser um objeto, recebido: ${describeType(options)}`,
    context
  );
  const opts = options ?? {};
  const silkTouchDrop = opts.silkTouchDrop === undefined ? false : opts.silkTouchDrop;
  assert(typeof silkTouchDrop === "boolean", "options.silkTouchDrop", `precisa ser um boolean, recebido: ${describeType(silkTouchDrop)}`, context);
  return { silkTouchDrop };
}

/**
 * Execução real: avalia + aplica spawns de item/XP no mundo (via Queue).
 *
 * @param {object} player
 * @param {object} block
 * @param {{ silkTouchDrop?: boolean }} [options]
 * @returns {{ ok: boolean, status?: string, reason?: string, items?: object[], xp?: number }}
 */
function drop(player, block, options) {
  assertPlayerLike(player, CTX_DROP);
  assertBlock(block, CTX_DROP);
  const opts = normalizeOptions(options, CTX_DROP);

  const definition = registry.get(block.typeId);
  if (!definition) {
    return { ok: false, reason: Reason.NO_REGISTRY };
  }

  const result = evaluateDrop(player, definition, opts);

  if (!result.ok) return result;
  if (result.status === Status.SILK_TOUCH) return result;

  const center = {
    x: block.location.x + 0.5,
    y: block.location.y + 0.5,
    z: block.location.z + 0.5
  };

  for (const stack of result.items) {
    Queue.enqueue(() => spawnFloatingItem(block.dimension, stack, center));
  }
  for (let i = 0; i < result.xp; i++) {
    Queue.enqueue(() => spawnFloatingXp(block.dimension, center));
  }

  // Retorna cópia dos items para o consumidor não mutar o que já foi enfileirado
  // (os ItemStacks enfileirados são as mesmas referências — clone se o runtime suportar).
  return {
    ok: true,
    status: Status.SUCCESS_LOOT,
    items: result.items.map((s) => (typeof s.clone === "function" ? s.clone() : s)),
    xp: result.xp
  };
}

/**
 * Mesma avaliação de `drop()`, sem efeitos no mundo.
 * Não spawna itens, não altera XP/inventário/blocos, não enfileira tasks.
 *
 * `options.silkTouchDrop` é aceito por consistência de interface, mas a
 * lógica especial de Silk Touch **não** é aplicada no preview (ignorada).
 *
 * @param {object} player
 * @param {object} block
 * @param {{ silkTouchDrop?: boolean }} [options]
 * @returns {{ ok: boolean, status?: string, reason?: string, items?: object[], xp?: number }}
 */
function preview(player, block, options) {
  assertPlayerLike(player, CTX_PREVIEW);
  assertBlock(block, CTX_PREVIEW);
  // Aceita options (incl. silkTouchDrop) só para validar a forma; silk Touch especial é ignorado.
  normalizeOptions(options, CTX_PREVIEW);

  const definition = registry.get(block.typeId);
  if (!definition) {
    return { ok: false, reason: Reason.NO_REGISTRY };
  }

  // Preview nunca ativa o ramo especial de Silk Touch.
  return evaluateDrop(player, definition, { silkTouchDrop: false });
}

const OreDrop = Object.freeze({
  Status,
  Reason,
  System,
  drop,
  preview,
  effects: Object.freeze({
    particles: spawnParticles,
    floatingItem: spawnFloatingItem,
    floatingXp: spawnFloatingXp
  })
});

export { OreDrop };
export default OreDrop;
