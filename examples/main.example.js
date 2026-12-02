/* ============================================================
   Athan213-API / examples/main.example.js
   ============================================================ */
import { configure, Queue, Bridge, Blocks, OreDrop } from "../index.js";
import * as MC from "@minecraft/server";

configure({
  addonName: "MoreOres",
  taskQueue: { perTick: 9 }
});

// Canal do registro de minérios — "namespace:nome", escolhido por você.
const ORE_CHANNEL = "moreores:ore_registry";

// Produz drops: o registro de "moreores:ruby_ore" está em breakBlock.example.js
// (importado no fim deste arquivo) — registrar o mesmo blockId de novo lançaria
// TypeError. Aqui só publicamos o snapshot pelo Bridge.
MC.world.afterEvents.worldLoad.subscribe(() => {
  // Publica agora e passa a responder pedidos de resync com o snapshot VIVO.
  Bridge.Sync.publish(ORE_CHANNEL, () => OreDrop.System.all());

  // Inspeção de um Block vivo (componentName obrigatório, sem default):
  // const params = Blocks.getComponent(someBlock, "moreores:ore_loot");
});

import "./breakBlock.example.js";
