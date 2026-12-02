import events from "./events.js";
import loops from "./loops.js";
import components from "./components.js";
import player from "./player.js";

/* ============================================================
   Athan213-API / src/registries/kinds/index.js
   ------------------------------------------------------------
   ÚNICO lugar que lista os kinds de `Registries`. Adicionar um
   registry novo = criar um arquivo nesta pasta com a spec abaixo e
   incluí-lo no array; removê-lo = tirar da lista (e apagar o
   arquivo). O motor (`../registries.js`) não conhece nenhum kind.

   Spec de um kind (objeto congelado, `export default`):

     kind        string     nome público (`Registries.of("<kind>")`)
     types       string[]   subtipos aceitos (o `type` de register/get/...)
     normalize   (type, definition, context) => definition
                 Valida `definition` e devolve a versão que fica no
                 registry. Lança TypeError via `assert`/`fail` (de
                 core/validate.js) usando `context` como prefixo.
     attach      (entry) => void
                 Liga a entrada ao runtime (subscribe, lista de loop,
                 fila de startup...). Roda DEPOIS da validação e ANTES
                 de a entrada entrar no registry; se lançar, nada fica
                 registrado. Pode guardar estado em `entry.runtime`.
     detach      (entry) => void
                 Desfaz o `attach`. Roda depois de `entry.active = false`.
     guard?      (type, action, context) => void
                 Opcional. Lança TypeError se o kind não aceitar
                 `action` ("register" | "unregister") agora (ex.: componentes
                 depois do startup).

   `entry` = { kind, type, id, fullId, definition, active, runtime }.
   ============================================================ */

export default Object.freeze([events, loops, components, player]);
