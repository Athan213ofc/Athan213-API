import * as MC from "@minecraft/server";
import { assert, isNonEmptyString } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/world/blocks.js
   Camada de dimensão, transformação e inspeção de componentes.
   ============================================================ */

const CTX = "Blocks.";

// ---------- layer ----------

/**
 * Limites de altura (`up`) e profundidade (`down`) construíveis de uma dimensão —
 * evita hardcodar -64/320 (overworld), 0/128 (nether) etc. em cada addon.
 * @param {string} dimensionId - Id no formato `namespace:dimension` (ex: "minecraft:overworld").
 * @returns {{up: number, down: number}}
 */
function getLimits(dimensionId) {
  assert(dimensionId && typeof dimensionId === "string", "dimension", "precisa ser uma Dimension válida", CTX + "layer.getLimits(): ");
  const overworld = dimensionId === "minecraft:overworld";
  const nether = dimensionId === "minecraft:nether";
  return {
    down: overworld ? -64 : 0,
    up: overworld ? 320 : nether ? 128 : 256
  };
}

/**
 * Retorna `location` com o eixo `y` limitado aos limites da dimensão (ver `getLimits`),
 * pronta pra usar direto (ex: `dimension.getBlock(clamp(loc, id))`).
 * @param {MC.Vector3} location - `{x, y, z}`.
 * @param {string} dimensionId - Id no formato `namespace:dimension`.
 * @returns {{x: number, y: number, z: number}}
 */
function clamp(location, dimensionId) {
  assert(location && typeof location.x === "number" && typeof location.y === "number" && typeof location.z === "number", "location", "precisa ser um Vector3 { x, y, z }", CTX + "layer.clamp(): ");
  assert(dimensionId && typeof dimensionId === "string", "dimension", "precisa ser uma Dimension válida", CTX + "layer.clamp(): ");
  return {
    x: location.x,
    y: Math.min(getLimits(dimensionId).up, Math.max(getLimits(dimensionId).down, location.y)),
    z: location.z
  };
}

// ---------- transform ----------

/**
 * Substitui o bloco atual por `newTypeId`, copiando pro novo bloco todo estado
 * de permutação que exista em ambos (ex: `minecraft:facing_direction`).
 * @param {MC.Block} block - Bloco físico a substituir.
 * @param {string} newTypeId - Id do bloco novo, no formato `namespace:bloco`.
 */
function preserveState(block, newTypeId) {
  assert(block && block.permutation, "block", "precisa ser um Block válido", CTX + "transform.preserveState(): ");
  assert(typeof newTypeId === "string" && newTypeId.length > 0, "newTypeId", "precisa ser uma string não vazia (id do bloco)", CTX + "transform.preserveState(): ");
  const states = block.permutation.getAllStates();
  const basePerm = MC.BlockPermutation.resolve(newTypeId);
  const valid = {};
  for (const key in states) {
    if (basePerm.getState(key) !== undefined) valid[key] = states[key];
  }
  block.setPermutation(MC.BlockPermutation.resolve(newTypeId, valid));
}

/**
 * O bloco acima deste é ar? `false` se existir um bloco diferente de ar, ou
 * se o bloco acima não puder ser lido (chunk não carregado).
 * @param {MC.Block} block - Bloco físico de referência.
 * @returns {boolean}
 */
function aboveIsAir(block) {
  assert(block && block.dimension && block.location, "block", "precisa ser um Block válido", CTX + "transform.aboveIsAir(): ");
  const above = block.dimension.getBlock({
    x: block.location.x,
    y: block.location.y + 1,
    z: block.location.z
  });
  return !!above && above.isAir;
}

// ---------- CustomComponent ----------

/**
 * Lê os parâmetros (`customComponentParameters.params`) de um custom
 * component de bloco — evita repetir o `getComponent(...).customComponentParameters?.params`
 * manual em cada addon (ex: parâmetros de um minério customizado).
 * @param {MC.Block} block - Bloco físico.
 * @param {string} componentName - Nome no formato `namespace:component`.
 * @returns {object|undefined} Os parâmetros do componente (objeto vazio se não houver nenhum
 * definido), ou `undefined` se o bloco não tiver esse componente ou a leitura falhar.
 * @throws {TypeError} Se `block` não for um Block válido, ou `componentName` estiver vazio/ausente.
 */
function getComponent(block, componentName) {
  assert(block && typeof block.getComponent === "function", "block", "precisa ser um Block válido (com getComponent)", CTX + "getComponent(): ");
  assert(isNonEmptyString(componentName), "componentName", "precisa ser uma string não vazia (sem default — o nome é do addon consumidor)", CTX + "getComponent(): ");
  try {
    const comp = block.getComponent(componentName);
    if (!comp) return undefined;
    const params = comp.customComponentParameters?.params;
    return params ?? {};
  } catch {
    return undefined;
  }
}

const Blocks = Object.freeze({
  layer: Object.freeze({
    getLimits,
    clamp
  }),
  transform: Object.freeze({
    preserveState,
    aboveIsAir
  }),
  getComponent
});

export { Blocks };
export default Blocks;
