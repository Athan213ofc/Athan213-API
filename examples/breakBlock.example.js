/* ============================================================
   Athan213-API / examples/breakBlock.example.js
   ------------------------------------------------------------
   Handler de quebra com OreDrop 2.0 + Durability.
   ============================================================ */
import * as MC from "@minecraft/server";
import { Timers, OreDrop, Durability } from "../index.js";

OreDrop.System.register("moreores:ruby_ore", {
  item: "moreores:raw_ruby",
  condition: { tags: ["moreores:tier_iron_or_above"] },
  quantity: [1, 3],
  xp_reward: { min: 1, max: 4 },
  fortune_use: true
});

MC.world.beforeEvents.playerBreakBlock.subscribe((event) => {
  const { block, player } = event;
  if (block.typeId !== "moreores:ruby_ore") return;

  if (!Timers.for(player).tryConsume("breakRubyOre", 1)) return;

  const result = OreDrop.drop(player, block);
  if (!result.ok || result.status !== OreDrop.Status.SUCCESS_LOOT) return;

  const equipment = player.getComponent("minecraft:equippable");
  const tool = equipment?.getEquipment("Mainhand");
  if (tool) Durability.damageInInventory(player, tool, 1);
});
