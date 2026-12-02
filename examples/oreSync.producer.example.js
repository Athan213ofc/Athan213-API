/* ============================================================
   Athan213-API / examples/oreSync.producer.example.js
   ------------------------------------------------------------
   ADDON A (MoreOres) — PRODUZ definições de OreDrop e as publica
   para outros addons. Par deste arquivo: oreSync.consumer.example.js
   ============================================================ */
import * as MC from "@minecraft/server";
import { configure, OreDrop, Bridge } from "../index.js";

configure({ addonName: "MoreOres" });

// Os DOIS addons precisam usar exatamente o mesmo id de canal.
const ORE_CHANNEL = "athan213:ore_registry";
const OWN_NAMESPACE = "moreores:";

OreDrop.System.register("moreores:ruby_ore", {
  item: "moreores:raw_ruby",
  quantity: [1, 3],
  fortune_use: true,
  condition: { tags: [] }
});

// Publica só os minérios DESTE addon. OreDrop.System.all() também
// inclui o que este addon recebeu de outros (se ele também assinar) —
// sem o filtro, ele reenviaria o minério alheio de volta.
// É lido na hora de cada resync, então minérios registrados depois
// continuam aparecendo (não é uma cópia congelada).
function snapshotOwnOres() {
  const own = {};
  const all = OreDrop.System.all();
  for (const blockId in all) {
    if (blockId.startsWith(OWN_NAMESPACE)) own[blockId] = all[blockId];
  }
  return own;
}

MC.world.afterEvents.worldLoad.subscribe(() => {
  // Manda agora E passa a responder pedidos de resync — cobre o addon
  // consumidor que carregar antes OU depois deste.
  Bridge.Sync.publish(ORE_CHANNEL, snapshotOwnOres);
});
