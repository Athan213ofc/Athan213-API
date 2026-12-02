import { state } from "../../config.js";
import Logger from "../core/logger.js";
import { assert, fail, describeType } from "../core/validate.js";
import KINDS from "./kinds/index.js";

/* ============================================================
   Athan213-API / src/registries/registries.js
   ------------------------------------------------------------
   Motor único de registries (eventos nativos, loops por tick,
   componentes customizados, ciclo de vida do jogador).

   O motor NÃO conhece nenhum tipo de registry: cada um é um "kind"
   descrito em `./kinds/` (ver kinds/index.js para a spec). O motor
   cuida do que é comum a todos:

     - validação de kind/type/id;
     - namespace: o consumidor usa ids LOCAIS (`"contador"`); o
       sistema usa `<namespace>:<id>`, com `namespace` vindo de
       `configure({ namespace })`;
     - duplicata = TypeError, entradas isoladas por kind/type;
     - CRUD (`register`/`unregister`/`has`/`get`/`keys`) e `qualify`.

   Uso:
     Registries.of("loop").register("player", "contador", cb)
     Registries.of("loop", "player").register("contador", cb)   // preso a um type

   Entradas ficam indexadas pelo id LOCAL; o id completo é
   calculado no `register` (namespace vigente naquele momento).
   ============================================================ */

/** Id local: sem ":" (o namespace é adicionado pelo sistema) e sem espaços. */
const ID_PATTERN = /^[A-Za-z0-9_.-]+$/;

/** @type {Map<string, object>} kind -> spec */
const specs = new Map();
/** @type {Map<string, Map<string, Map<string, object>>>} kind -> type -> id -> entry */
const stores = new Map();

for (const spec of KINDS) {
  const where = `Registries (kinds/): spec "${spec?.kind}"`;
  if (typeof spec?.kind !== "string" || spec.kind === "") throw new Error(`${where} sem "kind" válido.`);
  if (specs.has(spec.kind)) throw new Error(`${where} duplicada.`);
  if (!Array.isArray(spec.types) || spec.types.length === 0 || !spec.types.every((t) => typeof t === "string" && t !== "")) {
    throw new Error(`${where} precisa de "types" (array de strings não vazio).`);
  }
  for (const hook of ["normalize", "attach", "detach"]) {
    if (typeof spec[hook] !== "function") throw new Error(`${where} sem a função "${hook}".`);
  }
  if (spec.guard !== undefined && typeof spec.guard !== "function") throw new Error(`${where}: "guard" precisa ser função.`);
  specs.set(spec.kind, spec);
  stores.set(spec.kind, new Map(spec.types.map((type) => [type, new Map()])));
}

/* ------------------------------------------------------------
   Validação comum
   ------------------------------------------------------------ */

const ctxOf = (spec, method) => `Registries.${spec.kind}.${method}(): `;

function assertType(spec, type, context) {
  assert(
    spec.types.includes(type),
    "type",
    `precisa ser um de [${spec.types.join(", ")}], recebido: ${typeof type === "string" ? JSON.stringify(type) : describeType(type)}`,
    context
  );
}

function assertLocalId(id, context) {
  assert(typeof id === "string" && id !== "", "id", `precisa ser uma string não vazia, recebido: ${describeType(id)}`, context);
  assert(
    !id.includes(":"),
    "id",
    `não pode conter ":" (recebido: "${id}") — passe só o id local; o namespace vem de configure({ namespace }) e é adicionado pelo sistema`,
    context
  );
  assert(ID_PATTERN.test(id), "id", `só aceita letras, números, "_", "." e "-" (recebido: "${id}")`, context);
}

function assertNamespace(context) {
  assert(
    typeof state.namespace === "string" && state.namespace !== "",
    "namespace",
    'não foi configurado — chame configure({ addonName: "...", namespace: "meuaddon" }) antes de usar Registries',
    context
  );
}

const qualifyId = (id) => `${state.namespace}:${id}`;

/* ------------------------------------------------------------
   Operações (sempre sobre uma spec + type já resolvidos)
   ------------------------------------------------------------ */

const storeOf = (spec, type) => stores.get(spec.kind).get(type);

function register(spec, type, id, definition) {
  const context = ctxOf(spec, "register");
  assertType(spec, type, context);
  assertLocalId(id, context);
  assertNamespace(context);
  spec.guard?.(type, "register", context);
  const store = storeOf(spec, type);
  assert(!store.has(id), "id", `"${id}" já está registrado em ${spec.kind}/${type}`, context);

  const normalized = spec.normalize(type, definition, context);
  const entry = { kind: spec.kind, type, id, fullId: qualifyId(id), definition: normalized, active: true, runtime: undefined };
  // `attach` antes de guardar: se o runtime recusar, nada fica registrado.
  spec.attach(entry);
  store.set(id, entry);
  Logger.debug(`[registries] ${spec.kind}/${type} "${entry.fullId}" registrado.`);
  return entry.fullId;
}

function unregister(spec, type, id) {
  const context = ctxOf(spec, "unregister");
  assertType(spec, type, context);
  assertLocalId(id, context);
  spec.guard?.(type, "unregister", context);
  const store = storeOf(spec, type);
  const entry = store.get(id);
  if (!entry) return false;
  entry.active = false;
  store.delete(id);
  spec.detach(entry);
  Logger.debug(`[registries] ${spec.kind}/${type} "${entry.fullId}" removido.`);
  return true;
}

function has(spec, type, id) {
  const context = ctxOf(spec, "has");
  assertType(spec, type, context);
  assertLocalId(id, context);
  return storeOf(spec, type).has(id);
}

function get(spec, type, id) {
  const context = ctxOf(spec, "get");
  assertType(spec, type, context);
  assertLocalId(id, context);
  return storeOf(spec, type).get(id)?.definition;
}

function keys(spec, type, full = false) {
  const context = ctxOf(spec, "keys");
  assertType(spec, type, context);
  assert(typeof full === "boolean", "full", `precisa ser um boolean, recebido: ${describeType(full)}`, context);
  return [...storeOf(spec, type).values()].map((entry) => (full ? entry.fullId : entry.id));
}

function qualify(spec, id) {
  const context = ctxOf(spec, "qualify");
  assertLocalId(id, context);
  assertNamespace(context);
  return qualifyId(id);
}

/* ------------------------------------------------------------
   Handles públicos
   ------------------------------------------------------------ */

/** @type {Map<string, object>} */
const handles = new Map();

function buildHandle(spec) {
  return Object.freeze({
    kind: spec.kind,
    types: Object.freeze([...spec.types]),
    register: (type, id, definition) => register(spec, type, id, definition),
    unregister: (type, id) => unregister(spec, type, id),
    has: (type, id) => has(spec, type, id),
    get: (type, id) => get(spec, type, id),
    keys: (type, full) => keys(spec, type, full),
    qualify: (id) => qualify(spec, id)
  });
}

function buildScopedHandle(spec, type) {
  return Object.freeze({
    kind: spec.kind,
    type,
    register: (id, definition) => register(spec, type, id, definition),
    unregister: (id) => unregister(spec, type, id),
    has: (id) => has(spec, type, id),
    get: (id) => get(spec, type, id),
    keys: (full) => keys(spec, type, full),
    qualify: (id) => qualify(spec, id)
  });
}

function resolveSpec(kind, context) {
  const spec = specs.get(kind);
  if (!spec) {
    fail("kind", `"${typeof kind === "string" ? kind : describeType(kind)}" não é um registry conhecido (disponíveis: ${[...specs.keys()].join(", ")})`, context);
  }
  return spec;
}

/**
 * Devolve o handle de um registry. Sem `type`, os métodos recebem
 * `type` como primeiro argumento; com `type`, o handle fica preso a ele.
 * O mesmo handle (mesma referência) é devolvido a cada chamada.
 * @param {string} kind - Ver `Registries.kinds()`.
 * @param {string} [type] - Ver `Registries.types(kind)`.
 */
function of(kind, type) {
  const context = "Registries.of(): ";
  const spec = resolveSpec(kind, context);
  if (type === undefined) {
    if (!handles.has(kind)) handles.set(kind, buildHandle(spec));
    return handles.get(kind);
  }
  assertType(spec, type, context);
  const key = `${kind}/${type}`;
  if (!handles.has(key)) handles.set(key, buildScopedHandle(spec, type));
  return handles.get(key);
}

/** @returns {string[]} Nomes dos registries disponíveis. */
function kinds() {
  return [...specs.keys()];
}

/**
 * @param {string} kind
 * @returns {string[]} Types aceitos por `kind`.
 */
function types(kind) {
  return [...resolveSpec(kind, "Registries.types(): ").types];
}

const Registries = Object.freeze({ of, kinds, types });

export { Registries };
export default Registries;
