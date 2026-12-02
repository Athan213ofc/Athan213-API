import * as MC from "@minecraft/server";
import Logger from "../core/logger.js";

/* ============================================================
   Athan213-API / src/registries/runtime.js
   ------------------------------------------------------------
   Auxiliar interno dos kinds de `Registries` (não exportado por
   index.js).

   `runOrDefer(action, description)` executa `action` na hora. Se
   o runtime recusar (ex.: `subscribe`/`unsubscribe` chamado de
   dentro de um callback de `beforeEvents`, que roda em read-only),
   tenta UMA vez de novo no próximo tick via `system.run`
   (disponível em early-execution e fora do read-only). Uma segunda
   falha é logada com `Logger.error` e não lança — quem chamou já
   retornou.
   ============================================================ */

/**
 * @param {() => void} action
 * @param {string} description - Verbo + objeto, usado só nas mensagens de log (ex.: "inscrever o evento X").
 */
export function runOrDefer(action, description) {
  try {
    action();
    return;
  } catch (first) {
    Logger.debug(`[registries] Recusado ao ${description}; nova tentativa no próximo tick:`, first);
  }
  try {
    MC.system.run(() => {
      try {
        action();
      } catch (e) {
        Logger.error(`[registries] Falha ao ${description}:`, e);
      }
    });
  } catch (e) {
    Logger.error(`[registries] Falha ao ${description} (system.run recusado):`, e);
  }
}
