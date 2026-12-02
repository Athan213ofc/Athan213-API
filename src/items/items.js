import * as MC from "@minecraft/server";
import Logger from "../core/logger.js";
import { assert, isNonEmptyString } from "../core/validate.js";

/* ============================================================
   Athan213-API / src/items/items.js
   Existência, formatação, tags e inspeção de ItemStack.
   ============================================================ */

/* ---- Existência / cache de ItemStack ------------------------ */
const itemExistCache = new Map();

/**
 * Verifica (com cache) se um item id existe no jogo, sem lançar exceção.
 * @param {string} [id] - Id no formato `namespace:item`.
 * @returns {boolean}
 */
function hasItemInGame(id = "") {
  if (typeof id !== "string" || !id.includes(":")) return false;
  if (itemExistCache.has(id)) return itemExistCache.get(id);
  try {
    new MC.ItemStack(id, 1);
    itemExistCache.set(id, true);
    return true;
  } catch {
    itemExistCache.set(id, false);
    return false;
  }
}

const silkTouchCache = new Map();

/**
 * Cria um ItemStack de 1 unidade para o `id` informado, a partir de um molde
 * cacheado — sempre devolve `.clone()`, então mutar o retorno não corrompe o cache.
 * @param {string} [id] - Id no formato `namespace:item`.
 * @returns {MC.ItemStack|false} `false` se `id` não for uma string válida.
 */
function silkTouchDrop(id = "") {
  if (typeof id !== "string" || !id.includes(":")) return false;
  if (!silkTouchCache.has(id)) silkTouchCache.set(id, new MC.ItemStack(id, 1));
  return silkTouchCache.get(id).clone();
}

/* ---- Nome / namespace formatado ---- */
const registeredNameSpaces = new Map(); // "the_ultimate:" -> "TheUltimate.tile."

/**
 * Registra como um namespace de tile deve ser traduzido em `formatNameId`
 * (ex: "the_ultimate:" -> "TheUltimate.tile."). Namespace não registrado cai
 * no fallback humanizado, com um `Logger.warn` avisando — nunca finge saber formatar.
 * @param {string} prefix - Namespace de origem, incluindo os dois-pontos (ex: "the_ultimate:").
 * @param {string} replacement - Prefixo de lang key a usar no lugar.
 */
function registerNameSpace(prefix, replacement) {
  if (typeof prefix !== "string" || prefix === "") throw new TypeError('Items.name.register(): "prefix" precisa ser uma string não vazia');
  if (typeof replacement !== "string" || replacement === "") throw new TypeError('Items.name.register(): "replacement" precisa ser uma string não vazia');
  registeredNameSpaces.set(prefix, replacement);
  itemLangCacheClear(); // resultados já cacheados podem ter usado o fallback antigo pra este namespace
}

/**
 * Snapshot serializável do registro atual, ordenado por prefixo
 * (determinístico — mesma entrada, mesma ordem, toda vez). Devolve uma
 * cópia como array de pares `[prefix, replacement]`, nunca o `Map` interno.
 * Referência estável (nível de módulo): serve direto como `getSnapshot`
 * de `Bridge.Sync.publish`.
 * @returns {[string, string][]}
 */
function allNameSpaces() {
  return Array.from(registeredNameSpaces.entries()).sort(([a], [b]) => a.localeCompare(b));
}

/**
 * @param {*} entry
 * @returns {boolean} `true` se for um par `[prefix, replacement]` de strings não vazias.
 */
function isValidNameSpaceEntry(entry) {
  return Array.isArray(entry) && entry.length === 2 && isNonEmptyString(entry[0]) && isNonEmptyString(entry[1]);
}

/**
 * Aplica um lote de namespaces vindos de fora (ex: de outro addon, via
 * `Bridge.Sync.subscribe`) no registro local — sem nunca sobrescrever um
 * valor local já existente que seja diferente. Regras por entrada:
 * - prefixo novo → registra.
 * - prefixo já existe com o MESMO valor → nada a fazer (idempotente).
 * - prefixo já existe com valor DIFERENTE → mantém o valor local, avisa.
 *
 * `entries` precisa ser um array (senão `TypeError`, como em qualquer
 * método público). Dentro dele, os dados vêm de OUTRO addon: uma entrada
 * malformada é logada (`Logger.error`) e descartada sozinha, sem impedir
 * as válidas ao lado. Referência estável (nível de módulo): serve direto
 * como `onData` de `Bridge.Sync.subscribe`.
 *
 * Não confunda com `register`, que é a forma do addon registrar os
 * PRÓPRIOS namespaces (e sobrescreve).
 * @param {[string, string][]} entries
 * @throws {TypeError} Se `entries` não for um array.
 */
function mergeNameSpaces(entries) {
  assert(Array.isArray(entries), "entries", "precisa ser um array de pares [prefix, replacement]", "Items.name.merge(): ");
  let changed = false;
  for (const entry of entries) {
    if (!isValidNameSpaceEntry(entry)) {
      Logger.error("[items] Items.name.merge(): entrada inválida, ignorada:", entry);
      continue;
    }
    const [prefix, replacement] = entry;
    const existing = registeredNameSpaces.get(prefix);
    if (existing === undefined) {
      registeredNameSpaces.set(prefix, replacement);
      changed = true;
    } else if (existing !== replacement) {
      Logger.warn(`[items] Items.name: namespace "${prefix}" recebido de outro addon ("${replacement}") diverge do valor local ("${existing}") — mantendo o valor local.`);
    }
    // existing === replacement: já sincronizado, nada a fazer.
  }
  if (changed) itemLangCacheClear();
}

/**
 * Transforma um item id em nome legível (ex: "raw_iron" -> "Raw Iron").
 * @param {string} id - Id no formato `namespace:item`.
 * @returns {string}
 */
function humanizeId(id) {
  return id
    .split(":")[1]
    .replace(/_/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
}

const itemLangCache = new Map();
function itemLangCacheClear() {
  itemLangCache.clear();
}

/**
 * Nome legível de um item, lido da lang key do jogo (com cache) e traduzido
 * pelos namespaces registrados via `registerNameSpace`. Cai no fallback
 * humanizado se o item não existir ou o namespace não for reconhecido.
 * @param {string} [id] - Id no formato `namespace:item`.
 * @returns {string}
 */
function formatNameId(id = "") {
  if (typeof id !== "string" || !id.includes(":")) return id;
  const cached = itemLangCache.get(id);
  if (cached) return cached;
  let result;
  try {
    const item = new MC.ItemStack(id, 1);
    let langKey = item.localizationKey ?? id;
    langKey = "%" + langKey
      .split("\n")[0]
      .replace(/§./g, "")
      .replace(/%/g, "")
      .trim();

    const nsMatch = langKey.match(/tile\.([a-zA-Z0-9_]+:)/);
    if (nsMatch) {
      const ns = nsMatch[1];
      if (registeredNameSpaces.has(ns)) {
        langKey = langKey.replace("tile." + ns, registeredNameSpaces.get(ns));
        result = langKey;
      } else {
        // Namespace desconhecido: nunca finge saber formatar — loga e cai
        // no mesmo fallback seguro do catch abaixo.
        Logger.warn(`[items] Items.name.format(): namespace "${ns}" não registrado (ver Items.name.register) — usando fallback para "${id}".`);
        result = humanizeId(id);
      }
    } else {
      result = langKey;
    }
  } catch {
    result = humanizeId(id);
  }
  itemLangCache.set(id, result);
  return result;
}

/* ---- Tags ----------------------------------------------------- */

/**
 * O item tem alguma tag que contenha `tag` como substring?
 * @param {MC.ItemStack} item
 * @param {string} tag
 * @returns {boolean}
 */
const tagIncludes = (item, tag) => item.getTags()?.some(t => t.includes(tag)) ?? false;

const paramsCache = new Map();

/**
 * Extrai os parâmetros embutidos numa tag do tipo
 * "namespace:is_hammer.plane.1.1.true" (tudo depois do namespace, separado por ".").
 * @param {MC.ItemStack} item
 * @param {string} prefix - Trecho que identifica a tag entre as demais do item (ex: "is_hammer").
 * @returns {string[]} Os segmentos da tag após o namespace, ou `[]` se nenhuma tag bater.
 */
function tagFromParams(item, prefix) {
  if (typeof prefix !== "string" || prefix === "") return [];
  const key = item.typeId + "." + prefix;
  if (paramsCache.has(key)) return paramsCache.get(key);
  let tag = "";
  item.getTags()?.forEach(t => {
    if (t.includes(prefix)) tag = t;
  });
  const cleanTag = tag.replace(/^[^:]+:/, ""); // remove qualquer namespace, não só um fixo
  const result = tag ? cleanTag.split(".") : [];
  paramsCache.set(key, result);
  return result;
}

/**
 * Normaliza uma linha de lore (string simples, `translate` ou `rawtext`)
 * pra texto puro, já sem formatação `§`.
 * @param {string|object} line
 * @returns {string}
 */
function loreLineText(line) {
  let text = "";
  if (typeof line === "string") text = line;
  else if (line.translate) text = line.translate;
  else if (line.rawtext) text = line.rawtext.map(t => t.translate ?? t.text ?? "").join("");
  return text.replace(/§./g, "");
}

/**
 * Lê o valor de uma linha de lore no formato "chave: valor".
 * @param {MC.ItemStack} item
 * @param {string} key - A "chave" a procurar na lore.
 * @returns {string|null} O valor após a chave, ou `null` se não encontrar.
 */
function loreValue(item, key) {
  if (!key) return null;
  const lore = item.getRawLore() ?? [];
  const cleanKey = String(key).trim();
  for (const line of lore) {
    const text = loreLineText(line);
    if (!text || !text.includes(cleanKey)) continue;
    return text.replace(cleanKey, "").trim();
  }
  return null;
}

/**
 * Lista todos os pares "chave: valor" da lore do item, na ordem em que
 * aparecem. Linhas sem `:` são ignoradas (não são um par chave/valor).
 * @param {MC.ItemStack} item
 * @returns {{key: string, value: string}[]}
 */
function loreKeys(item) {
  const lore = item.getRawLore() ?? [];
  const result = [];
  for (const line of lore) {
    const text = loreLineText(line);
    const idx = text.indexOf(":");
    if (idx === -1) continue;
    const key = text.slice(0, idx).trim();
    const value = text.slice(idx + 1).trim();
    if (key) result.push({ key, value });
  }
  return result;
}

/**
 * Interface de leitura da lore de UM item — chame uma vez e reutilize.
 * @param {MC.ItemStack} item
 * @returns {{ value(key: string): string|null, keys(): {key: string, value: string}[] }}
 */
function getLore(item) {
  assert(item && typeof item.getRawLore === "function", "item", "precisa ser um ItemStack válido (com getRawLore)", "Items.lore(): ");
  return Object.freeze({
    value: (key) => loreValue(item, key),
    keys: () => loreKeys(item)
  });
}

/**
 * ID curto aleatório (não garante unicidade; para UID de jogador use Players.identity.ensure).
 * @returns {string}
 */
function generateShortId() {
  return Math.random().toString(36).substring(2, 12);
}

/**
 * Lê os parâmetros (`customComponentParameters.params`) de um custom
 * component de item — evita repetir o `getComponent(...).customComponentParameters?.params`
 * manual em cada addon.
 * @param {MC.ItemStack} item - Item já existente.
 * @param {string} componentName - Nome no formato `namespace:component`.
 * @returns {object|undefined} Os parâmetros do componente (objeto vazio se não houver nenhum
 * definido), ou `undefined` se o item não tiver esse componente ou a leitura falhar.
 * @throws {TypeError} Se `item` não for um ItemStack válido, ou `componentName` estiver vazio/ausente.
 */
function getComponent(item, componentName) {
  assert(item && typeof item.getComponent === "function", "item", "precisa ser um ItemStack válido (com getComponent)", "Items.getComponent(): ");
  assert(isNonEmptyString(componentName), "componentName", "precisa ser uma string não vazia (sem default)", "Items.getComponent(): ");
  try {
    const comp = item.getComponent(componentName);
    if (!comp) return undefined;
    const params = comp.customComponentParameters?.params;
    return params ?? {};
  } catch {
    return undefined;
  }
}

const Items = Object.freeze({
  hasItemInGame,
  silkTouchDrop,
  generateShortId,
  getComponent,
  lore: getLore,
  name: Object.freeze({
    register: registerNameSpace,
    format: formatNameId,
    all: allNameSpaces,
    merge: mergeNameSpaces
  }),
  tag: Object.freeze({
    includes: tagIncludes,
    fromParams: tagFromParams
  })
});

export { Items };
export default Items;

