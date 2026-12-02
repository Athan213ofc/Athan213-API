/* ============================================================
   Athan213-API / examples/oreRegistry.example.js
   ------------------------------------------------------------
   OreDrop + Bridge.Sync — registro e publicação cross-addon.
   (Até a v0.9.6 isso era `Bridge.OreDrop.*`; desde a v0.9.7 o
   Bridge não tem atalhos por domínio: você compõe `Bridge.Sync`
   com a API pública do OreDrop.)
   ============================================================ */
import * as MC from "@minecraft/server";
import { configure, OreDrop, Bridge, Logger } from "../index.js";

configure({ addonName: "ExampleOreRegistry" });

const ORE_CHANNEL = "athan213:ore_registry";

/* ---------- Lado PRODUTOR ---------- */

OreDrop.System.register("addonA:ruby_ore", {
  item: "addonA:raw_ruby",
  quantity: [1, 3],
  fortune_use: true,
  xp_reward: { min: 1, max: 3 },
  condition: { tags: [] }
});

// Chame UMA vez: publica agora e responde resyncs dali em diante.
// Registrar mais minérios depois é refletido nos próximos resyncs
// (o snapshot é lido na hora do pedido, não congelado aqui).
// Duas chamadas com a mesma função lançam TypeError — use `unrespond` antes.
const snapshotOres = () => OreDrop.System.all();
Bridge.Sync.publish(ORE_CHANNEL, snapshotOres);

OreDrop.System.register("addonB:mithril_ore", {
  item: "addonB:raw_mithril",
  quantity: 1,
  condition: { tags: ["minecraft:is_pickaxe"] }
});

/* ---------- Lado CONSUMIDOR ---------- */

// Referência estável: é ela que `Bridge.channel.unregister` usa depois.
function applyRemoteOres(data) {
  for (const blockId in data) {
    try {
      // Última publicação vence: OreDrop.System.register rejeita duplicata,
      // então o unregister é explícito.
      if (OreDrop.System.has(blockId)) OreDrop.System.unregister(blockId);
      OreDrop.System.register(blockId, data[blockId]);
    } catch (e) {
      // Um registro remoto inválido não derruba os demais da mensagem.
      Logger.error(`Registro remoto inválido para "${blockId}", ignorado:`, e);
    }
  }
}

// Registra o handler E pede resync imediato — funciona independente
// de qual addon carregou primeiro.
Bridge.Sync.subscribe(ORE_CHANNEL, applyRemoteOres);

// Se precisar parar de escutar:
// Bridge.channel.unregister(ORE_CHANNEL, applyRemoteOres);

MC.world.beforeEvents.playerBreakBlock.subscribe((event) => {
  const { block, player } = event;
  if (!OreDrop.System.has(block.typeId)) return;

  const result = OreDrop.drop(player, block);
  if (!result.ok) return;
  if (result.status === OreDrop.Status.SUCCESS_LOOT) {
    // loot já spawnado pelo OreDrop.drop via Queue
  }
});
