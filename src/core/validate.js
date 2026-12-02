/* ============================================================
   Athan213-API / src/core/validate.js
   ------------------------------------------------------------
   Validador de argumento compartilhado, usado por config.js e por
   métodos públicos de outros módulos (ex: OreDrop.System.register,
   Inventory.getInventory(player).clear), pra manter a mesma mensagem de erro em
   toda a API. Dois estilos de uso, ambos terminando em `fail`:

   1) `validateValue`/SCHEMA — valida um objeto inteiro contra um
      schema fixo, recursivamente (usado por config.js).
   2) `assert` — checagem pontual e ad-hoc num método público
      (ex: "amount precisa ser um inteiro positivo").

   `context` (último parâmetro de `fail`/`validateValue`/`assert`)
   é o prefixo que identifica de onde veio o erro, ex:
   `"configure(): "` — inclua o `: ` final, já que `fail` só concatena.
   ============================================================ */

/**
 * @param {*} value
 * @returns {string} O tipo de `value` para mensagens de erro — "null" e
 * "array" em vez do `typeof` genérico "object".
 */
export function describeType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Lança um TypeError padronizado. Nunca retorna.
 * @param {string} path - Nome do campo/parâmetro que falhou (ex: "addonName").
 * @param {string} message - Motivo, na terceira pessoa (ex: "precisa ser uma string").
 * @param {string} [context] - Prefixo de onde veio o erro (ex: "configure(): ").
 * @throws {TypeError}
 */
export function fail(path, message, context = "") {
  throw new TypeError(`${context}"${path}" ${message}`);
}

/**
 * Chama `fail(path, message, context)` se `condition` for falsa.
 * @param {boolean} condition
 * @param {string} path
 * @param {string} message
 * @param {string} [context]
 */
export function assert(condition, path, message, context = "") {
  if (!condition) fail(path, message, context);
}

/**
 * Valida `value` contra `rule` (schema recursivo). Ver tipos suportados
 * abaixo — usado por config.js pra validar `configure(overrides)` inteiro,
 * mas serve pra qualquer objeto de opções que precise da mesma recursão
 * (ex: validar um `options` aninhado de um método público).
 *
 * Tipos de `rule.type` suportados:
 *   "string"    { nonEmpty?, pattern? (RegExp), patternMessage? }
 *   "number"    { integer?, min? }
 *   "boolean"   {}
 *   "function"  {}
 *   "array"     { minLength?, itemType? } — itemType é uma rule aplicada a cada item
 *   "object"    { fields: { [chave]: rule } } — chave fora de `fields` = erro.
 *               `{ freeform: true }` pula essa checagem (aceita qualquer
 *               chave, sem validar o tipo dos valores) — use só quando não
 *               existir ainda um schema fixo real pros valores.
 *   "dictionary"{ valueType?, valueNonEmpty? } — qualquer chave aceita, só o valor é checado
 *   "oneOf"     { values: [...] } — precisa ser um dos valores literais da lista
 * @param {string} path - Nome do campo, usado nas mensagens de erro.
 * @param {*} value - Valor a validar.
 * @param {object} rule - Regra do schema (ver tipos acima).
 * @param {string} [context]
 * @throws {TypeError} Se `value` não bater com `rule`.
 */
export function validateValue(path, value, rule, context = "") {
  switch (rule.type) {
    case "string": {
      if (typeof value !== "string") fail(path, `precisa ser uma string, recebido: ${describeType(value)}`, context);
      if (rule.nonEmpty && value.trim() === "") fail(path, "não pode ser uma string vazia", context);
      if (rule.pattern !== undefined && !rule.pattern.test(value)) {
        fail(path, `${rule.patternMessage ?? `precisa casar com ${rule.pattern}`}, recebido: ${JSON.stringify(value)}`, context);
      }
      return;
    }
    case "number": {
      // Só números FINITOS são válidos — NaN/Infinity tecnicamente passam no
      // `typeof value === "number"`, mas quebram qualquer lógica downstream
      // que espera um número usável (min/max, contagem, delay em ticks...).
      if (typeof value !== "number" || !Number.isFinite(value)) fail(path, `precisa ser um número finito, recebido: ${describeType(value) === "number" ? value : describeType(value)}`, context);
      if (rule.integer && !Number.isInteger(value)) fail(path, `precisa ser um número inteiro, recebido: ${value}`, context);
      if (rule.min !== undefined && value < rule.min) fail(path, `precisa ser >= ${rule.min}, recebido: ${value}`, context);
      return;
    }
    case "boolean": {
      if (typeof value !== "boolean") fail(path, `precisa ser um boolean, recebido: ${describeType(value)}`, context);
      return;
    }
    case "function": {
      if (typeof value !== "function") fail(path, `precisa ser uma função, recebido: ${describeType(value)}`, context);
      return;
    }
    case "array": {
      if (!Array.isArray(value)) fail(path, `precisa ser um array, recebido: ${describeType(value)}`, context);
      if (rule.minLength !== undefined && value.length < rule.minLength) fail(path, `precisa ter pelo menos ${rule.minLength} item(ns), recebido: ${value.length}`, context);
      if (rule.itemType) value.forEach((entry, i) => validateValue(`${path}[${i}]`, entry, rule.itemType, context));
      return;
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, `precisa ser um objeto, recebido: ${describeType(value)}`, context);
      // `freeform`: aceita qualquer conjunto de chaves sem checar `rule.fields`
      // — pra quando ainda não existe um schema fixo pros valores (ex:
      // config.js/state.features, que não tem nenhuma flag conhecida ainda).
      if (rule.freeform) return;
      for (const key in value) {
        const subRule = rule.fields[key];
        if (!subRule) fail(`${path}.${key}`, "não é um campo reconhecido (erro de digitação?)", context);
        validateValue(`${path}.${key}`, value[key], subRule, context);
      }
      return;
    }
    case "dictionary": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, `precisa ser um objeto (dicionário chave -> valor), recebido: ${describeType(value)}`, context);
      for (const key in value) {
        const entryValue = value[key];
        if (rule.valueType === "string" && typeof entryValue !== "string") {
          fail(`${path}.${key}`, `precisa ser uma string, recebido: ${describeType(entryValue)}`, context);
        }
        if (rule.valueNonEmpty && entryValue.trim() === "") {
          fail(`${path}.${key}`, "não pode ser uma string vazia", context);
        }
      }
      return;
    }
    case "oneOf": {
      if (!rule.values.includes(value)) fail(path, `precisa ser um de [${rule.values.join(", ")}], recebido: ${JSON.stringify(value)}`, context);
      return;
    }
  }
}

/** `value` é uma string não vazia? Helper pequeno reaproveitado em vários `assert` pelo código. */
export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

/** `value` é uma string não vazia OU um array não vazio só de strings não vazias? */
export function isStringOrStringArray(value) {
  if (isNonEmptyString(value)) return true;
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}
