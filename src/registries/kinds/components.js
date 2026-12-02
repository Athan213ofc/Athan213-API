import * as MC from "@minecraft/server";
import Logger from "../../core/logger.js";
import { assert, fail, describeType } from "../../core/validate.js";

/* ============================================================
   Kind "component" — componentes customizados de bloco e item.

   `type`:
     block -> startup.blockComponentRegistry
     item  -> startup.itemComponentRegistry

   Definição: o objeto de handlers do componente customizado
   (`{ onStepOn(event, params) {...}, onTick(...) {...} }`), com
   pelo menos um handler e todos os valores funções. Os handlers
   recebem o `event` NATIVO do Bedrock, sem nenhuma camada da API.

   Registro nativo acontece no `system.beforeEvents.startup`, com o
   id COMPLETO (`<namespace>:<id>`). Depois do startup o Bedrock
   não aceita componentes novos, então `register`/`unregister`
   passam a lançar TypeError.
   ============================================================ */

const NATIVE_REGISTRY = Object.freeze({
  block: "blockComponentRegistry",
  item: "itemComponentRegistry"
});

/** @type {{ block: Set<object>, item: Set<object> }} */
const pending = { block: new Set(), item: new Set() };
let started = false;

MC.system.beforeEvents.startup.subscribe((startup) => {
  started = true;
  for (const type of Object.keys(NATIVE_REGISTRY)) {
    const nativeRegistry = startup[NATIVE_REGISTRY[type]];
    if (!nativeRegistry) {
      if (pending[type].size > 0) Logger.error(`[registries] O startup não expõe ${NATIVE_REGISTRY[type]}; componentes "${type}" não foram registrados.`);
      continue;
    }
    for (const entry of pending[type]) {
      try {
        nativeRegistry.registerCustomComponent(entry.fullId, entry.definition);
        Logger.debug(`[registries] Componente ${type} "${entry.fullId}" registrado.`);
      } catch (e) {
        Logger.error(`[registries] Falha ao registrar o componente ${type} "${entry.fullId}":`, e);
      }
    }
  }
});

export default Object.freeze({
  kind: "component",
  types: Object.freeze(Object.keys(NATIVE_REGISTRY)),

  guard(type, action, context) {
    if (started) {
      fail("Registries.component", `não aceita ${action} depois do startup (o Bedrock só permite registrar componentes customizados antes dele)`, context);
    }
  },

  normalize(type, definition, context) {
    assert(
      typeof definition === "object" && definition !== null && !Array.isArray(definition),
      "definition",
      `precisa ser um objeto de handlers, recebido: ${describeType(definition)}`,
      context
    );
    const names = Object.keys(definition);
    assert(names.length > 0, "definition", "precisa ter pelo menos um handler (ex.: onStepOn, onTick)", context);
    for (const name of names) {
      assert(typeof definition[name] === "function", `definition.${name}`, `precisa ser uma função, recebido: ${describeType(definition[name])}`, context);
    }
    return definition;
  },

  attach(entry) {
    pending[entry.type].add(entry);
  },

  detach(entry) {
    pending[entry.type].delete(entry);
  }
});
