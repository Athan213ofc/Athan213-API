# Athan213-API

Biblioteca proprietária para addons Minecraft Bedrock: uma pasta só, um
`configure()` por projeto, e módulos compartilhados prontos para importar.

**Licença:** código-fonte público para consulta; utilização restrita ao autor
e a projetos expressamente autorizados. Consulte [`LICENSE.md`](LICENSE.md).

**Versão:** `0.9.9`
**Alvo:** `@minecraft/server` **2.1.0**, `min_engine_version` **1.21.100**.

---

## Índice de Navegação

- [O que tem aqui dentro](#o-que-tem-aqui-dentro)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Instalação](#instalação)
- [Uso rápido](#uso-rápido)
- [Testes](#testes)
- [Onde ler mais](#onde-ler-mais)

---

## O que tem aqui dentro

12 namespaces públicos, todos importados de um único `index.js`:

| Namespace | Pra quê |
|---|---|
| `Logger` | Log centralizado (debug/info/warn/error), controlado por `configure()`. |
| `Conditions` | Condições compostas (`and`/`or`/`not`) + matchers de `ItemStack`. |
| `Timers` | Debounce/cooldown por tick, timeout, amostragem de TPS. |
| `Queue` | Fila de tasks espalhadas por tick (não trava o servidor). |
| `Players` | UID persistente de jogador (sobrevive a reconexão/rename), jogadores online e status. |
| `Inventory` | Cache de inventário por slot, mantido incrementalmente. |
| `Items` | Existência, nome formatado, tags e lore de `ItemStack`. |
| `Durability` | Dano de durabilidade (deferido, imediato, ou por busca no inventário). |
| `Blocks` | Camada de dimensão, transformação e inspeção de `Block`. |
| `OreDrop` | Sistema de drop de minério — registry + execução, resultado discriminado. |
| `Bridge` | Comunicação entre addons via `scriptEvent` — canais (`channel`) + estado sincronizado (`Sync`). |
| `Registries` | Registries unificados: eventos nativos, loops por tick, componentes customizados e ciclo de vida do jogador, com namespace vindo de `configure({ namespace })`. |

Referência completa de cada função (assinatura, comportamento, erros)
em [`docs/API.md`](docs/API.md).

[↑ Voltar ao índice](#índice-de-navegação)

---

## Estrutura de pastas

```
Athan213-API/
├── .gitignore
├── LICENSE.md
├── index.js                    # ponto de entrada único — importe daqui (só namespaces + configure)
├── config.js                   # configure() + valores padrão
├── manifest.json
├── package.json                 # só pra rodar os testes (node --test)
├── README.md
├── CHANGELOG.md
├── src/
│   ├── core/
│   │   ├── validate.js          # validador de argumento compartilhado
│   │   ├── logger.js            # log centralizado
│   │   └── conditions.js        # condições compostas + matchers de item
│   ├── scheduling/
│   │   ├── timers.js            # debounce/cooldown por tick + TPS
│   │   └── taskQueue.js         # fila de tarefas espalhadas por tick
│   ├── player/
│   │   ├── identity.js          # UID persistente de jogador (plug-and-play)
│   │   └── inventory.js         # cache de inventário por slot (plug-and-play)
│   ├── items/
│   │   ├── items.js             # ItemStack: existência, nome, tags, lore
│   │   └── durability.js        # dano de durabilidade
│   ├── world/
│   │   ├── blocks.js            # dimensão, transformação e inspeção de bloco
│   │   └── oreDrop.js           # sistema de drop de minério
│   ├── integration/
│   │   └── bridge.js            # comunicação entre addons via scriptEvent
│   └── registries/
│       ├── registries.js        # motor único de registries (CRUD, namespace, duplicata)
│       ├── runtime.js           # auxiliar interno (retry no próximo tick)
│       └── kinds/               # um arquivo por tipo de registry (+ index.js com a lista)
│           ├── events.js        # eventos nativos (before/after, world/system)
│           ├── loops.js         # loops por tick (world/player)
│           ├── components.js    # componentes customizados (block/item)
│           └── player.js        # ciclo de vida do jogador (join/leave)
├── examples/
│   ├── main.example.js
│   ├── breakBlock.example.js
│   ├── inventory.example.js
│   ├── oreRegistry.example.js
│   ├── oreSync.producer.example.js
│   ├── oreSync.consumer.example.js
│   ├── bridge.example.js
│   └── registries.example.js
├── tests/
│   └── *.test.js                # testes de contrato (node --test tests/*.test.js)
└── docs/
    ├── API.md                   # referência completa (com índice de navegação)
    └── SPEC.md                  # decisões de design / sentinelas deliberados
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Instalação

> **Atenção:** as instruções abaixo são destinadas somente ao autor e a
> projetos que tenham autorização expressa para utilizar a biblioteca.
> Consulte [`LICENSE.md`](LICENSE.md) antes de integrar a API.

1. Copie a pasta `Athan213-API/` para um lugar acessível pelos seus
   projetos:
   - **Por projeto:** dentro de cada `scripts/`, ex:
     `MoreOres/scripts/Athan213-API/`.
   - **Compartilhada:** um nível acima dos projetos, com cada
     `scripts/main.js` importando `../../Athan213-API/index.js` (ou via
     link simbólico / passo de build que copia antes de empacotar).
2. No `main.js` de cada projeto, configure **uma vez** (`addonName` é
   obrigatório) e importe o que for usar:
   ```js
   import { configure, Timers, OreDrop, Durability } from "./Athan213-API/index.js";
   configure({ addonName: "MoreOres", taskQueue: { perTick: 9 } });
   ```
3. `Players` (UID persistente), `Timers` (limpeza no `playerLeave`) e
   `Inventory` (cache de inventário) ficam ativos só de serem importados.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Uso rápido

```js
import { configure, OreDrop, Bridge, Registries } from "./Athan213-API/index.js";

configure({ addonName: "MoreOres", namespace: "moreores", taskQueue: { perTick: 9 } });

// Registro de um drop de minério + publicação para outros addons:
OreDrop.System.register("moreores:ruby_ore", {
  item: "moreores:raw_ruby",
  quantity: [1, 3]
});
Bridge.Sync.publish("moreores:ore_registry", () => OreDrop.System.all());

// Loop por tick, por jogador (id completo: "moreores:regen"):
Registries.of("loop", "player").register("regen", ({ player, timer }) => {
  if (timer.tryConsume("regen", 100)) { /* ... */ }
});

// Cache por jogador, limpo quando a sessão termina:
const cache = new Map();
Registries.of("player", "join").register("cache", ({ player, playerId }) => cache.set(playerId, {}));
Registries.of("player", "leave").register("cache", ({ playerId }) => cache.delete(playerId));
```

Referência completa em [`docs/API.md`](docs/API.md); fluxos compostos em
`examples/`.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Testes

Testes de contrato, integração e stress. Rodam fora do runtime de script
do Bedrock, com um stub de `@minecraft/server` em
`tests/stubs/minecraft-server` (referenciado via `file:` no
`package.json`). O stub não simula comportamento de jogo: só permite
importar os módulos sob Node puro. Não há testes dentro do Minecraft.

```
npm install --no-save
npm test
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Onde ler mais

- [`docs/API.md`](docs/API.md) — referência completa de cada função, com
  índice por módulo e exemplos.
- [`docs/SPEC.md`](docs/SPEC.md) — decisões de design, sentinelas e limites
  técnicos conhecidos de cada módulo.
- [`CHANGELOG.md`](CHANGELOG.md) — histórico de versões.
- [`LICENSE.md`](LICENSE.md) — licença proprietária e condições de autorização.
- `examples/` — fluxos compostos (quebra de bloco com drop + durabilidade,
  inventário, registro de minérios entre addons, canais do `Bridge`,
  `Registries`).

[↑ Voltar ao índice](#índice-de-navegação)
