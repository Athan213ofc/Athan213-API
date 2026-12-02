/* ============================================================
   Athan213-API / examples/oreSync.consumer.example.js
   ------------------------------------------------------------
   ADDON B (MoreMagic) — ESCUTA os minérios publicados por outros
   addons e os registra no próprio OreDrop, pra o `OreDrop.drop`
   daqui tratar a quebra deles. Par de: oreSync.producer.example.js
   ============================================================ */
import * as MC from "@minecraft/server";
import { configure, OreDrop, Bridge, Logger } from "../index.js";

configure({ addonName: "MoreMagic" });

const ORE_CHANNEL = "athan213:ore_registry";
const OWN_NAMESPACE = "moremagic:";

// Referência estável: é ela que `Bridge.channel.unregister` usa depois.
function applyRemoteOres(data) {
  for (const blockId in data) {
    // Nunca deixa um addon de fora redefinir um minério SEU.
    if (blockId.startsWith(OWN_NAMESPACE)) continue;
    try {
      // Última publicação vence. OreDrop.System.register rejeita
      // duplicata, então a substituição é explícita.
      if (OreDrop.System.has(blockId)) OreDrop.System.unregister(blockId);
      OreDrop.System.register(blockId, data[blockId]);
    } catch (e) {
      // Definição remota inválida: logada e ignorada, as outras entram.
      Logger.error(`Minério remoto "${blockId}" ignorado:`, e);
    }
  }
}

// Registra o handler E já pede resync — funciona independente de qual
// addon carregou primeiro. Chame no load do script (uma vez).
Bridge.Sync.subscribe(ORE_CHANNEL, applyRemoteOres);

// Quem usa o minério: a quebra é tratada pelo OreDrop local.
MC.world.beforeEvents.playerBreakBlock.subscribe(({ block, player }) => {
  if (!OreDrop.System.has(block.typeId)) return;
  OreDrop.drop(player, block);
});

// Parar de escutar, se um dia precisar:
// Bridge.channel.unregister(ORE_CHANNEL, applyRemoteOres);
