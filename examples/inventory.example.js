/* ============================================================
   Athan213-API / examples/inventory.example.js
   ------------------------------------------------------------
   Exemplo de uso do módulo Inventory — não precisa registrar
   nada: só de importar a API (direto ou via index.js) o cache
   já fica em dia sozinho a cada mudança de inventário.

   Inventory.getInventory(player) devolve uma interface já presa
   a esse jogador — chame uma vez e reutilize, em vez de recriar
   a cada operação.
   ============================================================ */
import * as MC from "@minecraft/server";
import { Inventory } from "../index.js";

// Checagem simples de "o jogador tem X itens desse tipo",
// sem escanear a mochila toda a cada chamada.
MC.system.runInterval(() => {
  for (const player of MC.world.getAllPlayers()) {
    if (Inventory.getInventory(player).has("moreores:raw_ruby", 5)) {
      player.onScreenDisplay.setActionBar("Você já tem 5+ rubis brutos!");
    }
  }
}, 20);

// Somar mais de um id de item de uma vez (ex: "qualquer minério bruto").
function countRawOres(player) {
  return Inventory.getInventory(player).getCount([
    "moreores:raw_ruby",
    "moreores:raw_sapphire"
  ]);
}

// Acesso ao dado cru por slot — durability é null se o item não tiver
// componente de durabilidade; quando existe, dá pra comparar tanto pela
// fração (0-1, funciona entre itens com durabilidade máxima diferente)
// quanto pelos valores brutos (damage/max/remaining).
function findToolAboveDurability(player, typeId, minFraction) {
  const inv = Inventory.getInventory(player);
  for (const slot of inv.allSlots()) {
    const data = inv.slotData(slot);
    if (data.typeId === typeId && (data.durability?.fraction ?? 1) >= minFraction) {
      return slot;
    }
  }
  return -1;
}

// Renomeia um item direto no inventário, usando o itemStack que já vem no
// slotData (evita escanear o container de novo só pra pegar o item) — e
// escreve de volta com setItem, que atualiza o cache junto.
//
// setItem pode retornar false se o slot mudou entre a leitura acima e esta
// escrita (ex: jogador moveu o item no mesmo tick) — nesse caso a escrita
// foi recusada de propósito (pra não recriar o item no lugar errado) e o
// cache já foi ressincronizado sozinho, então só reporta que não deu pra
// renomear desta vez.
function renameFirstItem(player, typeId, newName) {
  const inv = Inventory.getInventory(player);
  for (const slot of inv.allSlots()) {
    const data = inv.slotData(slot);
    if (data.typeId !== typeId) continue;
    const stack = data.itemStack;
    stack.nameTag = newName;
    return inv.setItem(slot, stack);
  }
  return false;
}
