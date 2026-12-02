/* ============================================================
   Athan213-API / examples/bridge.example.js
   ------------------------------------------------------------
   Bridge (v0.9.7) — canais genéricos entre behavior packs.
   Um canal é só um id de scriptEvent no formato "namespace:nome".
   ============================================================ */
import * as MC from "@minecraft/server";
import { configure, Bridge } from "../index.js";

configure({ addonName: "ExampleBridge" });

/* ---------- 1) Mensagem avulsa (sem estado) ---------- */

const onPing = (data) => {
  // `data` já vem desserializado. É compartilhado entre os handlers do
  // canal — não mute; copie se precisar alterar.
};
Bridge.channel.register("exemplo:ping", onPing);

MC.world.afterEvents.worldLoad.subscribe(() => {
  Bridge.channel.broadcast("exemplo:ping", { from: "ExampleBridge" });
});

/* ---------- 2) Estado sincronizado (publicador x assinante) ---------- */

const recipes = new Map();

// Publicador: manda o snapshot agora e responde resyncs depois.
// (publish só precisa ser chamado uma vez por função.)
MC.world.afterEvents.worldLoad.subscribe(() => {
  Bridge.Sync.publish("exemplo:receitas", () => [...recipes]);
});

// Assinante (pode ser outro addon): registra o handler e pede resync.
Bridge.Sync.subscribe("exemplo:receitas", (entries) => {
  // aplique `entries` no seu próprio estado
});

/* ---------- 3) Inspeção e remoção ---------- */

Bridge.channel.has("exemplo:ping");           // true
Bridge.channel.has("exemplo:ping", onPing);   // true
Bridge.channel.get("exemplo:ping");           // [onPing] (cópia)
Bridge.channel.all();                         // Map { "exemplo:ping" => [...], ... } (cópia)

Bridge.channel.unregister("exemplo:ping", onPing); // true
