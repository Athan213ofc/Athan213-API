/* ============================================================
   Athan213-API / index.js — único ponto de entrada público.
   Exporta namespaces + configure. Sem funções soltas, sem state.
   Contrato completo: docs/API.md
   ============================================================ */

export { configure } from "./config.js";

import Timers from "./src/scheduling/timers.js";
import Queue from "./src/scheduling/taskQueue.js";
import Players from "./src/player/identity.js";
import Inventory from "./src/player/inventory.js";
import Items from "./src/items/items.js";
import Durability from "./src/items/durability.js";
import Blocks from "./src/world/blocks.js";
import OreDrop from "./src/world/oreDrop.js";
import Bridge from "./src/integration/bridge.js";
import Registries from "./src/registries/registries.js";
import Conditions from "./src/core/conditions.js";
import Logger from "./src/core/logger.js";

export {
  Timers,
  Queue,
  Players,
  Inventory,
  Items,
  Durability,
  Blocks,
  OreDrop,
  Bridge,
  Registries,
  Conditions,
  Logger
};
