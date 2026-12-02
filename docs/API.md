# Athan213-API — Referência completa

Biblioteca proprietária, com uso restrito ao autor e a projetos expressamente
autorizados. O código-fonte é público para consulta, mas sua disponibilidade
não concede permissão de uso. Consulte [`LICENSE.md`](../LICENSE.md).

Alvo: `@minecraft/server` **2.1.0**, `min_engine_version` **1.21.100**.

Reúne a lógica compartilhada entre addons Bedrock (timers, fila,
inventário, drops de minério, comunicação entre addons, registries) num
só lugar, importado por um único `index.js`.

Decisões de design e limites técnicos: `SPEC.md`. Histórico de versões:
`../CHANGELOG.md`.

---

## Índice de Navegação

- [Estrutura de pastas](#estrutura-de-pastas)
- [Instalação / import](#instalação--import)
- [configure()](#configure)
  - [Campos aceitos](#campos-aceitos)
  - [Erros](#erros-de-configure)
- [Convenções gerais da API](#convenções-gerais-da-api)
- **Módulos**
  - [`Logger`](#logger) — log centralizado (debug/info/warn/error)
  - [`Conditions`](#conditions) — condições compostas (and/or/not) + matchers de item
  - [`Timers`](#timers) — debounce/cooldown por tick, timeout, TPS
  - [`Queue`](#queue) — fila de tarefas espalhadas por tick
  - [`Players`](#players) — UID persistente de jogador
  - [`Inventory`](#inventory) — cache de inventário por slot
  - [`Items`](#items) — ItemStack: existência, nome, tags, lore
  - [`Durability`](#durability) — dano de durabilidade
  - [`Blocks`](#blocks) — dimensão, transformação e inspeção de bloco
  - [`OreDrop`](#oredrop) — sistema de drop de minério (registry + execução)
  - [`Bridge`](#bridge) — comunicação entre addons via `scriptEvent`
  - [`Registries`](#registries) — eventos nativos, loops por tick, componentes customizados e ciclo de vida do jogador
- [Erros — convenção geral](#erros--convenção-geral)
- [Exemplos](#exemplos)

---

## Estrutura de pastas

```
Athan213-API/
├── index.js                    # ponto de entrada único — importe daqui (só namespaces + configure)
├── config.js                   # configure() + valores padrão
├── package.json                 # só pra rodar os testes (node --test)
├── manifest.json
├── README.md
├── CHANGELOG.md
├── src/
│   ├── core/
│   │   ├── validate.js          # validador de argumento compartilhado (usado por config.js e outros módulos)
│   │   ├── logger.js            # log centralizado (debug/info/warn/error)
│   │   └── conditions.js        # condições compostas (and/or/not) + matchers de item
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
│   │   ├── blocks.js            # camada de dimensão, transformação e inspeção de bloco
│   │   └── oreDrop.js           # sistema de drop de minério (registry + execução)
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
    ├── API.md                   # este arquivo
    └── SPEC.md                  # decisões de design / sentinelas deliberados
```

`src/` agrupa os módulos por domínio (agendamento, jogador, item, mundo,
integração) em vez de tudo solto numa pasta só — cada subpasta tem um
dono claro. `src/core/` é a exceção deliberada: não é "mais um
domínio", é infraestrutura transversal (validação de argumento, log,
condições) que os módulos de domínio consomem — sem lugar natural em
`scheduling/`, `player/`, `items/`, `world/` ou `integration/`. Nada
muda pra quem só importa de `index.js`; a organização em `src/` é
puramente interna.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Instalação / import

> **Atenção:** esta seção é destinada somente ao autor e a projetos com
> autorização expressa para utilizar a biblioteca. A disponibilidade pública
> do código-fonte não concede permissão de uso. Consulte [`LICENSE.md`](../LICENSE.md).

Copie a pasta `Athan213-API/` inteira pra dentro do seu `scripts/` (ou
uma pasta acima, compartilhada entre projetos):

- **Por projeto:** dentro de cada `scripts/`, ex:
  `MoreOres/scripts/Athan213-API/`. Simples, mas duplica a pasta entre
  projetos.
- **Compartilhada:** um nível acima de todos os projetos, e cada
  `scripts/main.js` importa com `../../Athan213-API/index.js`.

Só existe **um** ponto de entrada público:

```js
import { configure, Timers, Queue, Players, Inventory, Items,
         Durability, Blocks, OreDrop, Bridge, Conditions, Logger } from "./Athan213-API/index.js";
```

Não há exports soltos — cada nome acima é um namespace (objeto). Importar
direto de um arquivo dentro de `src/` (em vez de `index.js`) funciona
(cada módulo também tem seu próprio `export default`), mas não é o
caminho suportado — use sempre `index.js`.

[↑ Voltar ao índice](#índice-de-navegação)

---

## configure()

Configuração **global** da API. Chame **uma vez**, no `main.js` de cada
projeto, **antes** de qualquer outro uso — os módulos leem os valores em
tempo de chamada (não capturam uma cópia no import), então é seguro
chamar `configure()` antes de qualquer import ter efeito colateral.

```js
import { configure } from "./Athan213-API/index.js";

configure({ addonName: "MoreOres", taskQueue: { perTick: 9 } });
```

- `addonName` é **obrigatório** em toda chamada — não existe valor
  padrão. A API nunca assume o nome do addon que a está consumindo.
- Só pode ser chamado **uma vez** por padrão. Uma segunda chamada lança
  erro, a menos que você passe `{ reconfigure: true }` explicitamente
  como segundo argumento:

  ```js
  configure({ addonName: "MoreOres" }, { reconfigure: true });
  ```

  Reconfiguração nunca acontece silenciosamente.
- **Validação tudo-ou-nada:** `configure()` valida o objeto inteiro
  contra o schema abaixo antes de aplicar qualquer coisa. Um erro em
  qualquer campo (tipo errado, campo desconhecido, valor fora do
  intervalo, `addonName` ausente) lança `TypeError` descrevendo o campo
  e o motivo exatos, e **nada** é aplicado — nem os campos válidos da
  mesma chamada, nem o estado atual é alterado.

### Campos aceitos

| Campo | Tipo | Obrigatório | Padrão | Descrição |
|---|---|---|---|---|
| `addonName` | `string` não vazia | **sim** | — | Nome do addon consumidor. |
| `namespace` | `string` `[a-z0-9_]+` | não | — | Namespace do `Registries` (`<namespace>:<id>`). Sem valor padrão; só é exigido por `Registries`. |
| `taskQueue.perTick` | `number` inteiro >= 1 | não | `20` | Quantas tasks da `Queue` rodam por tick. |
| `features` | `object` (livre) | não | `{}` | Reservado — nenhuma flag conhecida ainda; aceita qualquer chave, sem validar tipo dos valores. |
| `playerUidNamespace` | `string` não vazia | não | `"Athan213Creator"` | Prefixo usado no UID persistente gerado por `Players.identity.ensure`. |
| `debug.enabled` | `boolean` | não | `false` | Liga os níveis `debug`/`info` do `Logger`. |
| `debug.level` | `"debug" \| "info" \| "warn" \| "error"` | não | `"warn"` | Piso do `Logger` — nível abaixo dele nunca aparece. |
| `debug.tags.enabled` | `boolean` | não | `true` | Liga/desliga o par `[source][NÍVEL]` da tag do `Logger` |
| `debug.tags.source.color` | nome de cor | não | `"aqua"` | Cor do `[source]` (`[Athan213-API]`/`[addonName]`). |
| `debug.tags.level.debug` / `.info` / `.warn` / `.error` | nome de cor | não | `"gray"` / `"white"` / `"yellow"` / `"red"` | Cor do `[NÍVEL]` — e, em warn/error, também da mensagem. |

Passar um campo que não existe no schema (erro de digitação) lança
`TypeError` apontando o nome exato do campo — vale também pra chaves
desconhecidas dentro de `debug.tags`. Uma cor precisa ser um dos nomes
aceitos (ver seção `Logger`) — um código `§` cru, ou um nome
desconhecido, também lança `TypeError`.

`debug.tags` faz **merge**, não substituição: `configure({ debug: {
tags: { enabled: false } } })` desliga a tag sem apagar as cores
default — cada sub-campo omitido mantém o valor que já estava lá
(default de fábrica, ou o que uma chamada anterior já tinha configurado).

### Erros de configure()

- `configure({})` → `TypeError` (`addonName` ausente).
- Segunda chamada sem `{ reconfigure: true }` → `TypeError`.
- Qualquer campo com tipo errado ou fora do schema → `TypeError`, nada
  é aplicado.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Convenções gerais da API

Pra não repetir o mesmo aviso em cada seção de módulo abaixo:

- **Validação de argumento é imediata.** Um argumento de tipo errado, ou
  faltando, lança `TypeError` na hora da chamada — nunca falha
  silenciosamente ou só ticks depois. A mensagem sempre segue o formato
  `Namespace.metodo(): "campo" <motivo>, recebido: <tipo>`.
- **Erro ao avaliar uma `condition` (`Conditions`) conta como "não
  bateu"** (`false`), nunca propaga — a maioria dos usos é filtrar
  candidatos num loop, onde um item exótico não deveria derrubar a
  operação inteira.
- **Nenhum módulo público expõe estado mutável por referência solta.**
  Onde algo parece uma exceção (`Inventory.getInventory(player).slotData`
  reflete o cache interno de verdade), isso é documentado
  explicitamente na seção do módulo.
- **Módulos "plug-and-play"** (`Players`, `Inventory`, `Timers`) se
  inscrevem sozinhos nos eventos de ciclo de vida (`playerSpawn`,
  `playerLeave`, etc.) só de serem importados — nenhum projeto precisa
  registrar isso manualmente no `main.js`.
- **Sem aliases.** Cada função tem um único nome público.
- **Todo módulo é exportado com `Object.freeze`**, em cada nível de
  aninhamento (incluindo a interface devolvida por fábricas como
  `Inventory.getInventory(player)` e `Timers.for(target)`) — mutar o
  namespace de um módulo (`Bridge.channel.broadcast = ...`) lança
  silenciosamente em modo não-estrito ou `TypeError` em módulos ES
  (que é o caso desta API).

[↑ Voltar ao índice](#índice-de-navegação)

---

## Logger

`src/core/logger.js` — ponto único de log da API.

```js
Logger.debug(...args);
Logger.info(...args);
Logger.warn(...args);
Logger.error(...args);
```

### Filtro (`enabled`/`level`)

- Níveis, do mais verboso pro mais silencioso: `debug < info < warn < error`.
- Uma chamada só imprime se seu nível for `>=` `debug.level` configurado
  (padrão `"warn"`).
- Além disso, `debug`/`info` só imprimem se `debug.enabled` for `true`
  (padrão `false`) — liga/desliga log de desenvolvimento com um switch
  só, sem mexer no `level`.
- `warn`/`error` **ignoram** `debug.enabled` — respeitam só `level`.
  Avisos e erros de verdade continuam visíveis mesmo com o modo debug
  desligado.
- Padrão de fábrica (`debug: { enabled: false, level: "warn" }`): só
  `warn`/`error` aparecem.

### Formato de saída e tags (`debug.tags`)

```text
[source][NÍVEL] - mensagem
```

`source` é o `addonName` passado em `configure()` — não existe uma
segunda configuração de nome, é sempre o mesmo `addonName` usado no
resto da API. Antes de `configure()` ter rodado, `source` é
`"Athan213-API"`.

```js
configure({
  addonName: "MoreOres",
  debug: {
    enabled: true,
    level: "debug",
    tags: {
      enabled: true,               // default — só precisa passar false pra remover a tag
      source: { color: "aqua" },   // default
      level: {                     // defaults já são estes
        debug: "gray",
        info: "white",
        warn: "yellow",
        error: "red"
      }
    }
  }
});
```

- `tags.enabled` (padrão `true`) liga/desliga só o par `[source][NÍVEL]`
  em si — **nunca** o filtro de `enabled`/`level` acima, e **nunca** a
  formatação da mensagem (próxima seção). `tags.enabled: false` produz
  só a mensagem formatada, sem o par de colchetes nem o hífen.
- Cores são sempre por **nome** (`"aqua"`, `"gray"`, `"white"`,
  `"yellow"`, `"red"`, ...) — nunca um código `§` cru. A lista completa
  de nomes aceitos é a mesma paleta de 16 cores do Minecraft
  (`black`, `dark_blue`, `dark_green`, `dark_aqua`, `dark_red`,
  `dark_purple`, `gold`, `gray`, `dark_gray`, `blue`, `green`, `aqua`,
  `red`, `light_purple`, `yellow`, `white`). Um nome desconhecido, ou um
  código `§` no lugar de um nome, lança `TypeError` em `configure()` —
  sem fallback silencioso.
- `tags.source.color` colore só o `[source]`. `tags.level.<nível>`
  colore o `[NÍVEL]` correspondente — e, pra `warn`/`error`, também a
  mensagem depois do hífen (próxima seção).

### Formatação da mensagem (independente de `tags.enabled`)

- `debug`/`info`: mensagem em **itálico** (`§o`), sempre — não depende
  de nenhuma cor configurada.
- `warn`/`error`: mensagem na **cor do nível** (`tags.level.warn`/
  `.error`), sem itálico.
- Todo código `§` que o Logger insere termina em `§r` (reset), pra não
  vazar formatação pro que vier depois. Os argumentos que você passa
  pro `Logger` nunca são tocados/sanitizados — um `§` que você mesmo
  já tiver posto no argumento chega exatamente como veio.

Exemplo de saída (cores omitidas aqui, mas presentes na tag e na
mensagem de warn/error):

```text
[MoreOres][DEBUG] - mensagem em itálico
[MoreOres][WARN] - mensagem na cor do nível
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Conditions

`src/core/conditions.js` — condições genéricas e composição. Uma
"condição" é uma função `(target) => boolean`; isso é o que permite
compor com AND/OR/NOT sem o módulo saber nada sobre o tipo de `target`.

Exposto **só como namespace** (não achatado) — use sempre
`Conditions.and(...)`, `Conditions.item.tag(...)`, etc.

### Composição (funcionam com qualquer condição, de qualquer target)

| Função | Assinatura | Comportamento |
|---|---|---|
| `matches` | `(condition, target) => boolean` | Roda `condition` contra `target`. `condition` `undefined`/`null` sempre passa. Erro na avaliação = `false`. |
| `and` | `(...conditions) => condition` | Todas precisam bater. Lista vazia = sempre bate. |
| `or` | `(...conditions) => condition` | Pelo menos uma precisa bater. Lista vazia = nunca bate. |
| `not` | `(condition) => condition` | Inverte. |
| `always` | `() => condition` | Sempre bate — valor padrão explícito em vez de `undefined`. |
| `custom` | `(predicate) => condition` | Escape hatch: transforma um predicado qualquer numa condição. |

### `Conditions.item` — matchers de `ItemStack`

| Função | Assinatura | Comportamento |
|---|---|---|
| `typeId` | `(typeIds: string \| string[]) => condition` | O item tem um dos `typeId` informados. |
| `tag` | `(tags: string \| string[], { mode?: "any" \| "all" }) => condition` | O item tem a(s) tag(s). Lista vazia = sempre bate. `mode` padrão `"any"`. |
| `nameTag` | `(name: string) => condition` | `nameTag` do item é exatamente esse valor. |
| `amount` | `({ min?, max? }) => condition` | `item.amount` dentro de `[min, max]`. Padrão `{ min: 0, max: Infinity }`. |
| `durabilityFraction` | `({ min?, max? }) => condition` | Fração de durabilidade restante (0–1) dentro de `[min, max]`. Padrão `{ min: 0, max: 1 }`. Item sem componente de durabilidade nunca bate. |
| `enchant` | `(enchantId: string, { minLevel?: 1 }) => condition` | Item tem esse encantamento com nível `>= minLevel`. |

Exemplo:

```js
const cond = Conditions.and(
  Conditions.item.tag(["minecraft:is_pickaxe"]),
  Conditions.not(Conditions.item.enchant("silk_touch"))
);
Conditions.matches(cond, tool); // true/false
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Timers

`src/scheduling/timers.js` — debounce/cooldown baseado em tick, mais um
sub-namespace de TPS.

### `Timers.for(target)` — debounce / cooldown

`target` precisa ser um `Player`/`Entity` de verdade (um objeto com
`.id`) ou a string exata `"world"` (pra cooldowns que não são de nenhum
jogador específico) — não aceita mais qualquer texto solto no lugar de
`player.id`. `Timers.for(target)` devolve uma interface já presa a esse
alvo; o `target` vira o namespace da chave por baixo dos panos, então
os métodos abaixo só recebem a `key`.

| Método | Assinatura | Comportamento |
|---|---|---|
| `has` | `(key) => boolean` | Existe algum `reset(key)` registrado pra esse alvo? |
| `get` | `(key) => number` | Ticks desde o último `reset(key)`. Nunca setado → `Infinity`. |
| `reset` | `(key) => void` | Marca "agora" pra essa chave. |
| `tryConsume` | `(key, thresholdTicks) => boolean` | Açúcar sintático: `true` (e já reseta) se `get(key) >= thresholdTicks`. |
| `clear` | `(key) => boolean` | Limpa só um timer específico. `true` se havia algo pra limpar. |
| `clearAll` | `() => void` | Limpa todos os timers deste alvo. |

Dois padrões de uso:

1. **Debounce clássico** ("não deixa repetir antes de N ticks"):
   ```js
   const t = Timers.for(player);
   if (t.get("acao") < N) return;
   t.reset("acao");
   ```
   A primeira chamada sempre passa.

2. **"Quanto tempo faz que uma condição passou a ser verdade"**:
   ```js
   const t = Timers.for(player);
   if (!t.has(id)) t.reset(id);
   if (t.get(id) >= waitTime) { /* ... */ }
   ```
   A primeira chamada devolve `0` (acabou de começar) — quem chama
   semeia explicitamente com `has`+`reset`; `get` sozinho nunca
   inicializa por baixo dos panos.

Pra cooldowns que não pertencem a um jogador específico, use a string
`"world"` como alvo: `Timers.for("world").tryConsume("spawnEvent", 200)`.

`Timers` já se inscreve sozinho em `playerLeave` pra limpar os timers do
jogador que saiu — plug-and-play.

### `Timers.setTickTimeout`

| Função | Assinatura | Comportamento |
|---|---|---|
| `setTickTimeout` | `(callback, ticks) => cancelFn` | "setTimeout" em ticks (`system.runTimeout` por baixo). Retorna função de cancelamento. |

### `Timers.tps` — ticks por segundo

Amostragem contínua (ideal 20), ativa só de importar o módulo.

| Função | Assinatura | Comportamento |
|---|---|---|
| `tps.get` | `() => number` | Última amostra. Antes da 1ª amostra completa: `20`. |
| `tps.average` | `(count?) => number` | Média das últimas amostras (até a janela de 30, ou `count` se informado). |
| `tps.currentTick` | `() => number` | Atalho pra `system.currentTick`. |
| `tps.isHealthy` | `(min = 18) => boolean` | `true` se a última amostra for `>= min`. |

Amostra a cada 20 ticks (~1s no ritmo ideal); janela de 30 amostras
(~30s). Valores não são limitados a 20 — bursts acima disso são
reportados como são.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Queue

`src/scheduling/taskQueue.js` — espalha trabalho pesado (quebrar vários
blocos, plantar estruturas) ao longo de vários ticks, pra não travar o
servidor.

| Função | Assinatura | Comportamento |
|---|---|---|
| `enqueue` | `(task: () => void) => void` | Enfileira `task` pra rodar num tick futuro. Rejeita imediatamente (`TypeError`) se `task` não for função. |
| `pendingCount` | `() => number` | Quantas tasks estão esperando na fila agora (debug/HUD). |

- Limite de execução por tick vem de `configure({ taskQueue: { perTick } })`
  (padrão `20`) — ajustável por projeto.
- Erro dentro de uma task é capturado e logado via `Logger.warn`; não
  derruba as próximas tasks da fila.
- `enqueue` e `pendingCount` são a API pública da fila.

```js
Queue.enqueue(() => breakBlock(location));
Queue.pendingCount(); // ex: 42
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Players

`src/player/identity.js` — identidade **persistente** de jogador
(sobrevive a reconexões — diferente de `Player#id`, que é só um handle
da sessão atual), quem está online agora, e um cache leve de status
(inclusive de quem já saiu).

### `Players.identity`

| Função | Assinatura | Comportamento |
|---|---|---|
| `get` | `(player) => string \| undefined` | Lê o UID persistente (dynamic property), sem criar um se não existir. |
| `ensure` | `(player) => string` | Garante um UID, criando na primeira vez que o jogador é visto. |

### `Players.online`

| Função | Assinatura | Comportamento |
|---|---|---|
| `get` | `(uid) => Player \| null` | Jogador por UID, ou `null` se não estiver online agora. |
| `getByName` | `(name) => Player \| null` | Cache secundário por nome (útil pra UI). |
| `has` | `(uid) => boolean` | Esse uid está online agora? |
| `all` | `() => string[]` | UIDs de todos os jogadores online agora. |
| `count` | `() => number` | Quantos jogadores estão online agora. |

### `Players.status`

| Função | Assinatura | Comportamento |
|---|---|---|
| `get` | `(uid) => { online, lastSeenTick, name } \| undefined` | Status conhecido desse uid, **inclusive offline**. `undefined` se o uid nunca foi visto nesta sessão. |

`status.get` é um cache leve e só em memória (reseta com o mundo, não é
persistente) — ao contrário de `online.get`, a entrada de um uid
**nunca é apagada** no `playerLeave`, só marcada `online: false` com o
`lastSeenTick` da saída. Isso é o que permite mostrar nome/status de
alguém offline (ex: lista de membros de um clã) sem precisar guardar
esse controle você mesmo. `name` é o último nome conhecido — raramente
pode ser `null`, na janela entre criar o uid e o primeiro nome chegar.

```js
const uid = Players.identity.ensure(player);
Players.online.count();           // ex: 7
Players.status.get(uid);
// { online: true, lastSeenTick: 1234, name: "Steve" }
```

⚠️ **O UID não é um mecanismo criptográfico.** É um identificador
persistente de gameplay (chave certa pra dados salvos a longo prazo:
economia, progresso, clã), gerado com `Math.random()` — suficiente pra
evitar colisão entre jogadores, insuficiente pra qualquer garantia de
segurança. Não use pra autenticação ou assinatura.

Pra qualquer dado que você **persiste**, use o UID, não o nome — nome de
jogador pode mudar (rename de conta), e comparação de string é sensível
a maiúsculas/minúsculas e erro de digitação. `online.getByName` continua
disponível só pra casos como UI que mostra nome pro usuário escolher.

Plug-and-play: `Players` se inscreve sozinho em `playerSpawn` (garante
UID + atualiza cache de nome + marca status online) e `playerLeave`
(limpa o cache de sessão + marca status offline) — nenhum projeto
precisa registrar isso.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Inventory

`src/player/inventory.js` — cache de inventário por jogador
(`Map<slot, slotData>`), mantido incrementalmente via
`playerInventoryItemChange` em vez de re-escaneado do zero a cada tick.

`Inventory.getInventory(player)` devolve uma interface já presa a esse
jogador — chame uma vez e reutilize os métodos, sem precisar passar
`player` de novo a cada operação:

```js
const inv = Inventory.getInventory(player);
if (inv.has("moreores:raw_ruby", 5)) { ... }
```

### Formato de `slotData`

```js
{
  typeId, amount, maxAmount, nameTag, keepOnDeath, lockMode,
  durability, // null, ou { damage, max, remaining, fraction }
  enchantIds, // array de ids, ou null se o item não for encantável
  itemStack   // o ItemStack em si (cópia — ver aviso de mutação abaixo)
}
```

- `durability.fraction` é `remaining / max` (0 a 1; `1` = sem dano) —
  o jeito mais fácil de comparar durabilidade entre itens com máximos
  diferentes.
- `itemStack` é uma **cópia** (como qualquer `ItemStack` de
  `container.getItem()`). Mudar uma propriedade dela não altera o item
  de verdade nem o resto do cache — depois de mudar o que precisar,
  escreva de volta com `setItem`.

### Métodos de `getInventory(player)`

| Método | Assinatura | Comportamento |
|---|---|---|
| `slotData` | `(slot) => slotData \| undefined` | O slotData daquele slot, ou `undefined` se vazio. |
| `allSlots` | `() => number[]` | Números de slot ocupados no cache deste jogador. |
| `buildSnapshot` | `() => Record<typeId, amount>` | Soma total por `typeId`, derivado do cache. |
| `getCount` | `(itemId: string \| string[]) => number` | Soma de unidades desse(s) id(s). |
| `has` | `(itemId, min = 1) => boolean` | Açúcar sobre `getCount`. |
| `setItem` | `(slot, itemStack \| null) => boolean` | Escreve no container real **e** atualiza o cache na mesma chamada. |
| `clear` | `(itemId, options?) => number` | Remove itens (equivalente ao `/clear`, chamável de sistema). Retorna quanto foi removido de fato. |
| `updateSlot` | `(slot, itemStack) => void` | Atualiza um slot do cache manualmente — normalmente não precisa chamar direto (o listener interno já faz isso). |
| `clearCache` | `() => void` | Libera o cache deste jogador (chamado automaticamente no `playerLeave`). |

`clear(itemId, options)`:
```js
{
  amount?: number,                          // total a remover; omitido = remove tudo que bater
  conditions?: (item: ItemStack) => boolean // use Conditions.and/or/not e Conditions.item.tag/nameTag/etc.
}
```

⚠️ **`slotData(slot)` e o resultado de `allSlots()` refletem a
instância interna do cache**, não uma cópia. A API não impede mutar o
`itemStack` retornado na mão, mas fazer isso corrompe o cache sem
refletir no inventário de verdade e sem ser corrigido pelo próximo
evento (que só atualiza o slot que de fato mudou no jogo). Pra
escrever de volta um item modificado, use sempre `setItem`.

⚠️ **`setItem` pode recusar a escrita.** Antes de escrever, confere o
item ao vivo do slot contra o que o cache achava que estava lá — se o
jogador moveu um item de/para o slot no mesmo tick, a escrita é
recusada (`false`), o cache é ressincronizado com o item ao vivo, e
quem chamou decide se tenta de novo. Cobre só slots do container de
inventário (mochila + hotbar) — pra equipamento (armadura,
mainhand/offhand), use o componente `equippable` diretamente.

Plug-and-play: `Inventory` se inscreve sozinho em
`playerInventoryItemChange` (mantém o cache em dia), `playerLeave`
(libera memória) e `playerSpawn` (re-scan defensivo, cobre remoção em
massa por morte).

[↑ Voltar ao índice](#índice-de-navegação)

---

## Items

`src/items/items.js` — existência, formatação de nome, tags, lore e
inspeção de `ItemStack`. Organizado em sub-namespaces, com as funções
mais soltas/genéricas no topo.

| Função | Assinatura | Comportamento |
|---|---|---|
| `hasItemInGame` | `(id: string) => boolean` | Existe esse item id no jogo? Com cache; nunca lança. |
| `silkTouchDrop` | `(id: string) => ItemStack \| false` | Molde cacheado de um item — sempre devolve `.clone()` (mutar o retorno não corrompe o cache). `false` se `id` inválido. |
| `generateShortId` | `() => string` | ID curto aleatório. **Não garante unicidade** — pra UID de jogador use `Players.identity.ensure`. |
| `getComponent` | `(item, componentName: string) => object \| undefined` | `customComponentParameters.params` de um custom component do item. `componentName` é **obrigatório** (sem default). |

### `Items.name`

`Items.name` é o **dono** do registro de namespaces — o `Map` interno
vive só aqui. Pra sincronizar esse registro entre addons, componha com
`Bridge.Sync` usando `all`/`merge` (exemplo abaixo); o `Bridge` não tem
atalho dedicado.

| Função | Assinatura | Comportamento |
|---|---|---|
| `register` | `(prefix: string, replacement: string) => void` | Registra como formatar o nome de um namespace de bloco (ex: `"the_ultimate:"` → `"TheUltimate.tile."`). Overwrite silencioso se chamado de novo com o mesmo `prefix`. |
| `format` | `(id: string) => string` | Nome traduzido/formatado do item. Namespace não registrado → `Logger.warn` + fallback humanizado (nunca finge saber formatar). |
| `all` | `() => [string, string][]` | Snapshot serializável: **cópia** como array de pares `[prefix, replacement]`, ordenado por prefixo. Referência estável — serve direto como `getSnapshot` de `Bridge.Sync.publish`. |
| `merge` | `(entries: [string, string][]) => void` | Aplica um lote vindo de **outro addon** sem sobrescrever valor local divergente: prefixo novo → registra; mesmo valor → nada (sem aviso); valor diferente → mantém o **local** e `Logger.warn`. `entries` que não seja array lança `TypeError`; entrada malformada dentro do array é logada (`Logger.error`) e descartada sozinha. Referência estável — serve direto como `onData` de `Bridge.Sync.subscribe`. |

```js
// Addon que PRODUZ namespaces:
Items.name.register("meuaddon:", "MeuAddon.tile.");
Bridge.Sync.publish("meuaddon:item_namespaces", Items.name.all);

// Addon que CONSOME (carregando antes ou depois):
Bridge.Sync.subscribe("meuaddon:item_namespaces", Items.name.merge);
```

### `Items.tag`

| Função | Assinatura | Comportamento |
|---|---|---|
| `includes` | `(item, tag: string) => boolean` | Alguma tag do item contém essa substring. |
| `fromParams` | `(item, prefix: string) => string[]` | Extrai parâmetros embutidos numa tag tipo `"namespace:is_hammer.plane.1.1.true"` → `["plane", "1", "1", "true"]`. |

### `Items.lore(item)`

Interface de leitura da lore de UM item — chame uma vez e reutilize.

| Método | Assinatura | Comportamento |
|---|---|---|
| `value` | `(key: string) => string \| null` | Valor da linha de lore no formato `"chave: valor"` cuja chave é essa, ignorando formatação `§`. `null` se não encontrar. |
| `keys` | `() => { key: string, value: string }[]` | Todos os pares `"chave: valor"` da lore, na ordem em que aparecem. Linhas sem `:` são ignoradas. |

```js
Items.name.register("moreores:", "MoreOres.tile.");
Items.name.format("moreores:ruby_ore"); // usa o mapeamento acima

const lore = Items.lore(item);
lore.value("Owner");  // "Steve", ou null
lore.keys();          // [{ key: "Owner", value: "Steve" }, ...]
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## Durability

`src/items/durability.js` — dano de durabilidade em `ItemStack`,
respeitando Unbreaking e modo de jogo.

| Função | Assinatura | Retorno |
|---|---|---|
| `damage` | `(user, item, itemSlot, damageAmount = 1) => void` | **Deferido** — agenda via `MC.system.run()`. Padrão. |
| `damageNow` | `(user, item, itemSlot, damageAmount = 1) => void` | **Imediato/síncrono.** |
| `damageInInventory` | `(player, item, damage = 1, options?) => boolean` | `true` = item correspondente encontrado e dano aplicado (enfileirado ou executado); `false` = nenhum item satisfez os critérios. |

`damageAmount`/`damage` (3º argumento) deve ser um **inteiro >= 1** em
todas as três funções — `<= 0`, fracionário, `NaN` e `Infinity` são
rejeitados com `TypeError`.

⚠️ **Risco de contexto:** `damage` sempre agenda via `MC.system.run()`,
adiando a aplicação em pelo menos 1 tick — mesmo se já estiver em
contexto seguro. Se chamada de dentro de uma task já enfileirada
(`Queue`), o dano fica agendado *depois* de outro atraso, e se o
jogador trocar de item/slot nesse intervalo, o dano pode cair no item
errado. Use `damageNow` quando já tiver certeza de que o contexto é
seguro.

### `damageInInventory(player, item, damage, options)`

Acha o item na mochila e aplica dano nele. `options`:

```js
{
  slot?: number,             // se informado, olha só esse slot (demais filtros continuam valendo)
  nameTag?: string,          // filtro obrigatório se informado
  matchEnchants?: boolean,   // default false — compara só IDs de encantamento, não níveis
  matchDurability?: boolean, // default false — mesmo damage atual de durabilidade
  sync?: boolean             // default false — true usa damageNow, false usa damage
}
```

Sem critério extra: comportamento original, primeiro slot cujo `typeId`
bate com o de `item`. Depois de localizar o slot pelo cache, a função
**revalida no `ItemStack` vivo** do container antes de aplicar o dano —
cache desatualizado nunca gera falso positivo.

A função não informa se o dano de fato reduziu a durabilidade
(Unbreaking pode ignorar o dano, ou o item pode quebrar) — isso
continua sendo detalhe interno da aplicação.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Blocks

`src/world/blocks.js` — dimensão, transformação e inspeção de `Block`.
Organizado em sub-namespaces.

### `Blocks.layer`

| Função | Assinatura | Comportamento |
|---|---|---|
| `getLimits` | `(dimensionId: string) => { up, down }` | Limites verticais construíveis da dimensão. `dimensionId` é o id **completo** (`"minecraft:overworld"`, `"minecraft:nether"`, `"minecraft:the_end"`): `down: -64, up: 320` no Overworld, `down: 0, up: 128` no Nether, `down: 0, up: 256` em **qualquer outro id** (End e dimensões custom). Um id sem namespace (`"overworld"`) não é reconhecido e cai nesse último caso. |
| `clamp` | `(location: Vector3, dimensionId: string) => Vector3` | Retorna `location` com `y` fixado dentro dos limites de `getLimits(dimensionId)`. |

### `Blocks.transform`

| Função | Assinatura | Comportamento |
|---|---|---|
| `preserveState` | `(block, newTypeId: string) => void` | Troca o bloco preservando os block states compatíveis com o novo tipo. |
| `aboveIsAir` | `(block) => boolean` | O bloco acima é ar? `false` também se o bloco acima não puder ser lido (chunk não carregado). |

### Inspeção

| Função | Assinatura | Comportamento |
|---|---|---|
| `getComponent` | `(block, componentName: string) => object \| undefined` | `customComponentParameters.params` de um custom component do bloco. `componentName` obrigatório — sem fallback pra nome universal. |

```js
Blocks.getComponent(someBlock, "moreores:ore_loot");
```

[↑ Voltar ao índice](#índice-de-navegação)

---

## OreDrop

`src/world/oreDrop.js` — sistema de drop de minério. Separação clara
entre **registro** de definições (`OreDrop.System`, só CRUD) e
**execução** (`OreDrop.drop`/`OreDrop.preview`, efeitos no mundo).

### `OreDrop.System` — registry (só CRUD, nunca executa drop)

| Função | Assinatura | Comportamento |
|---|---|---|
| `register` | `(blockId: string, definition: object) => void` | Registra uma definição. **Duplicata lança `TypeError`** — não sobrescreve. Pra substituir: `unregister` + `register`. |
| `unregister` | `(blockId) => boolean` | Remove. `true` se havia e foi removido. |
| `get` | `(blockId) => object \| undefined` | Consulta — cópia da definição, nunca cria. |
| `has` | `(blockId) => boolean` | Existe registro? |
| `all` | `() => Record<blockId, definition>` | Snapshot de todas as definições (cópias — mutar não afeta o registry). |

### Definição de drop

Campos válidos (qualquer outro é rejeitado no `register`):

```js
{
  item?: string | null,              // item id do drop, ou null
  quantity?: number | [min, max],    // inteiro >= 1, ou intervalo [min, max] (ambos >= 1, min <= max)
  condition?: { tags: string[] },    // tags exigidas na picareta (vazio = qualquer picareta)
  xp_reward?: { min?, max? } | null, // inteiros >= 0, max >= min se ambos presentes
  fortune_use?: boolean              // default false — aplica bônus de Fortune na quantidade
}
```

Validação é estrita: propriedades desconhecidas, tipos errados ou
valores fora do intervalo (`0`, negativo, decimal, `NaN`, `Infinity`)
são rejeitados no `register` — nunca "corrigidos" silenciosamente.

### Execução

| Função | Assinatura | Retorno |
|---|---|---|
| `drop` | `(player, block, options?) => Result` | Avalia **e aplica** (spawna item/XP no mundo, via `Queue`). |
| `preview` | `(player, block, options?) => Result` | Mesma avaliação, **sem** efeitos no mundo — não spawna nada, não enfileira nada. |

`options`: `{ silkTouchDrop?: boolean }` (padrão `false`). Silk Touch só
entra na lógica do `OreDrop` quando pedido explicitamente — em quebras
normais o vanilla já cuida disso. `preview` aceita a opção por
consistência de interface, mas **nunca** ativa o ramo especial de Silk
Touch (sempre avalia como se fosse `false`).

### Contrato de resultado (`Result`)

Resultados são discriminados por `ok` + `Status`/`Reason` — sem
`undefined`/`null`/`false`/strings mágicas no caminho operacional.

```js
{ ok: true, status: OreDrop.Status.SUCCESS_LOOT, items: ItemStack[], xp: number }
{ ok: true, status: OreDrop.Status.SILK_TOUCH }               // só em drop() com silkTouchDrop: true (preview() nunca devolve este status)
{ ok: false, reason: OreDrop.Reason.NO_REGISTRY }             // blockId sem definição registrada
{ ok: false, reason: OreDrop.Reason.CREATIVE_MODE }           // jogador em Creative
{ ok: false, reason: OreDrop.Reason.NO_PICKAXE }              // sem picareta válida (tag/tipo) na mão
```

`OreDrop.Status` e `OreDrop.Reason` são objetos **congelados**
(`Object.freeze`) — use as constantes, nunca strings soltas.

### `OreDrop.effects` — utilitários de spawn

São os mesmos efeitos que `OreDrop.drop` usa por dentro; ficam expostos
pra quem quiser reaproveitá-los fora de um drop de minério.

| Função | Assinatura | Comportamento |
|---|---|---|
| `effects.particles` | `(dimension, particle, target, height, intensity) => void` | Spawna partículas ao redor de `target` (agendado via `MC.system.run`). |
| `effects.floatingItem` | `(dimension, itemStack, center, force = 0.05) => Entity` | Spawna item com impulso de "flutuação". |
| `effects.floatingXp` | `(dimension, center, force = 0.2) => Entity` | Spawna orbe de XP com impulso de "flutuação". |

[↑ Voltar ao índice](#índice-de-navegação)

---

## Bridge

`src/integration/bridge.js` — comunicação entre behavior packs via
`scriptEvent`. Exposto **congelado** (`Object.freeze` em cada nível),
com dois sub-namespaces:

- **`Bridge.channel`** — registry de **handlers** (quem escuta um canal).
- **`Bridge.Sync`** — registry de **responders** (quem responde pedidos
  de reenvio) + as composições `publish`/`subscribe`.

`channel` é sempre uma string de `scriptEvent` id no formato
`"namespace:nome"` (exatamente um `:`, sem espaços), escolhida por quem
chama — não precisa existir em configuração nenhuma; qualquer addon pode
inventar seu próprio canal. Formato inválido lança `TypeError` na hora
da chamada.

Os dois registries seguem as mesmas regras:

- **Um único listener global** de `scriptEventReceive` despacha para
  ambos (ligado na primeira chamada de `register`/`respond`; nunca
  cresce com o número de canais ou handlers).
- **Registrar duas vezes a mesma função no mesmo canal lança
  `TypeError`** (igual a `OreDrop.System.register`) — use `unregister`/
  `unrespond` antes. A mesma função em canais diferentes é permitida.
- **Isolamento de erro por entrada:** um handler/responder que lança é
  logado (`Logger.error`) e não impede os seguintes.
- **Entrega sobre uma cópia:** um handler pode chamar `unregister`
  (nele mesmo ou em outro) durante a entrega sem afetar a mensagem em
  curso.

### Formato de fio

Toda mensagem é um envelope JSON no **mesmo id do canal** (não existe
id derivado pro pedido de resync):

```json
{ "v": 1, "kind": "data",   "data": <qualquer JSON> }
{ "v": 1, "kind": "resync" }
```

Mensagem em id registrado que não seja JSON válido, ou que não seja um
envelope `v: 1` reconhecido, é **ignorada** (`Logger.debug`) e nunca
chega a um handler. Mensagem em id que nenhum registry conhece nem é
parseada. O `data` entregue é o mesmo objeto para todos os handlers do
canal — não o mute.

### Load inicial do mundo

No primeiro load, o código do topo do módulo roda em *early execution*:
o Bedrock recusa `system.sendScriptEvent` (e o `subscribe` de
`scriptEventReceive`) até o mundo estar pronto — no `/reload` isso já não
acontece. O `Bridge` cuida disso sozinho: se o runtime recusar antes do
`worldLoad`, a mensagem vai pra uma **fila em ordem** e sai quando o mundo
carrega (ou no primeiro tick em que o envio passar a funcionar); o
listener global também é registrado de novo se a primeira tentativa for
recusada. Consequências pra quem chama:

- `Sync.publish`/`Sync.subscribe`/`channel.broadcast` **podem ser chamados
  no topo do módulo**, sem esperar `worldLoad`.
- Um snapshot publicado no load é lido **de novo no momento do envio**
  (sai o estado atual, não o do instante da chamada).
- Erro de uso (canal inválido, `data` não serializável, duplicata)
  continua lançando **na hora**, mesmo durante o load.
- Depois que o mundo está pronto, uma falha de envio volta a lançar
  normalmente — nunca é engolida. Mensagens que não conseguirem sair
  durante o load (~200 ticks) são descartadas com `Logger.error`.

### `Bridge.channel` — registry de handlers

| Função | Assinatura | Comportamento |
|---|---|---|
| `broadcast` | `(channel, data) => void` | Serializa `data` em JSON (dentro do envelope) e manda pra quem escuta `channel`. `data` não serializável (referência circular, `BigInt`) lança `TypeError` e nada é enviado. |
| `register` | `(channel, handler: (data) => void) => void` | Registra `handler`; roda uma vez por mensagem, na ordem de registro. Duplicata (mesma função, mesmo canal) lança `TypeError`. |
| `unregister` | `(channel, handler) => boolean` | Remove `handler`. `true` se havia registro; `false` se não existia. |
| `has` | `(channel, handler?) => boolean` | Sem `handler`: há algum handler em `channel`? Com `handler`: ele está registrado? |
| `get` | `(channel) => Function[]` | **Cópia** dos handlers do canal, na ordem de registro; `[]` se não houver. |
| `all` | `() => Map<string, Function[]>` | **Cópia** do registry inteiro (canal → handlers). Mutar o retorno não afeta o registry. |

### `Bridge.Sync` — responders e composições

`scriptEvent` não guarda histórico: quem escuta DEPOIS de um broadcast
único nunca recebe aquela mensagem, e a ordem de carregamento dos packs
não é garantida. `Sync` resolve isso com **pedido de reenvio**: o
assinante pede, o publicador responde com o estado **atual**.

| Função | Assinatura | Comportamento |
|---|---|---|
| `request` | `(channel) => void` | Pede a quem responde `channel` que reenvie o estado agora (manda um envelope `resync`). |
| `respond` | `(channel, getSnapshot: () => unknown) => void` | Registra `getSnapshot` como responder: a cada pedido de resync, `getSnapshot()` roda de novo (nunca uma cópia velha) e o resultado vai por `broadcast`. **Não** envia nada agora. Duplicata lança `TypeError`. |
| `unrespond` | `(channel, getSnapshot) => boolean` | Remove o responder. `true` se havia registro; `false` se não existia. |
| `publish` | `(channel, getSnapshot) => void` | Lado publicador: `respond` + `broadcast` imediato do snapshot atual. Se `getSnapshot()` lançar no anúncio inicial, o erro propaga, mas o responder já ficou registrado. Inverso: `unrespond`. |
| `subscribe` | `(channel, onData: (data) => void) => void` | Lado assinante: `channel.register` + `request` imediato — se algum publicador já existir, o estado chega na hora, qualquer que seja a ordem de carregamento. Inverso: `channel.unregister`. |

Vários responders no mesmo canal respondem todos, cada um em
`try/catch` isolado (N responders → N mensagens `data` por pedido). Um
canal pode ter handlers e responders ao mesmo tempo.

### Exemplos

Mensagem avulsa:

```js
const onPing = (data) => { /* ... */ };
Bridge.channel.register("meuaddon:ping", onPing);
Bridge.channel.broadcast("meuaddon:ping", { n: 1 });
Bridge.channel.unregister("meuaddon:ping", onPing);
```

Estado sincronizado entre addons (publicador e assinante):

```js
// Addon que PRODUZ:
Bridge.Sync.publish("meuaddon:receitas", () => [...recipes]);

// Addon que CONSOME (funciona se carregar antes ou depois):
Bridge.Sync.subscribe("meuaddon:receitas", (entries) => { /* aplica */ });
```

Sincronizar o registro de `OreDrop`, compondo `Sync` com a API pública
do módulo:

```js
const ORE_CHANNEL = "meuaddon:ore_registry";

// Produz:
OreDrop.System.register("meuaddon:ruby_ore", { item: "meuaddon:raw_ruby", quantity: [1, 3] });
Bridge.Sync.publish(ORE_CHANNEL, () => OreDrop.System.all());

// Consome (última publicação vence; o unregister é explícito):
Bridge.Sync.subscribe(ORE_CHANNEL, (data) => {
  for (const blockId in data) {
    try {
      if (OreDrop.System.has(blockId)) OreDrop.System.unregister(blockId);
      OreDrop.System.register(blockId, data[blockId]);
    } catch (e) {
      Logger.error(`Registro remoto inválido para "${blockId}", ignorado:`, e);
    }
  }
});
```

Veja também `examples/bridge.example.js`, `examples/oreRegistry.example.js` e o par `examples/oreSync.producer.example.js`/`oreSync.consumer.example.js`.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Registries

`src/registries/registries.js` — motor único de registries. Cada registry
é um **kind**, com seus **types**:

| Kind | Types | Definição |
|---|---|---|
| `event` | `beforeEvents`, `afterEvents`, `systemBeforeEvents`, `systemAfterEvents` | `{ event, callback(data) }` |
| `loop` | `world`, `player` | `callback(event)` |
| `component` | `block`, `item` | objeto de handlers |
| `player` | `join`, `leave` | `callback(event)` |

Exposto **congelado** (`Object.freeze`), assim como cada handle devolvido.

```js
import { configure, Registries } from "./Athan213-API/index.js";

configure({ addonName: "MeuAddon", namespace: "meuaddon" });

Registries.of("loop").register("player", "regen", ({ player, timer }) => { /* ... */ });
Registries.of("loop", "player").has("regen"); // handle preso ao type "player"
```

### Superfície

| Chamada | Retorno |
|---|---|
| `Registries.of(kind)` | handle do registry; os métodos recebem `type` como 1º argumento |
| `Registries.of(kind, type)` | o mesmo registry preso a um `type`; os métodos não recebem `type` |
| `Registries.kinds()` | `string[]` — `["event", "loop", "component", "player"]` |
| `Registries.types(kind)` | `string[]` — os `type` aceitos pelo kind |

`of` devolve sempre a **mesma referência** para os mesmos argumentos.
Métodos de um handle (no handle preso a um `type` o argumento `type` some:
`keys(full)`, `register(id, def)` etc.; no handle geral o `type` é sempre
obrigatório, inclusive em `keys`):

| Método | Retorno |
|---|---|
| `register(type, id, definition)` | `string` — o **id completo** `<namespace>:<id>` |
| `unregister(type, id)` | `boolean` — `true` se removeu, `false` se não existia |
| `has(type, id)` | `boolean` |
| `get(type, id)` | a definição registrada, ou `undefined` |
| `keys(type, full = false)` | `string[]` — ids registrados nesse `type`, na ordem de registro, em cópia nova a cada chamada. `false` devolve ids locais (`"regen"`); `true`, ids completos (`"meuaddon:regen"`). `full` que não seja `boolean` lança `TypeError` |
| `qualify(id)` | `string` — o id completo, sem registrar nada |

### Namespace e ids

O consumidor usa ids **locais**; o sistema usa `<namespace>:<id>`, com o
`namespace` de `configure({ namespace })`:

- `register("player", "contador.loop", cb)` → id completo `meuaddon:contador.loop`.
- O id local aceita letras, números, `_`, `.` e `-`, e **não pode conter
  `:`** (`TypeError`).
- `register` e `qualify` exigem o namespace configurado (`TypeError` se
  faltar). `has`/`get`/`keys`/`unregister` não dependem dele.
- O registry é indexado pelo id **local**; o id completo é fixado no
  `register`, com o namespace vigente naquele momento.
- Duplicata (mesmo kind, mesmo `type`, mesmo id) lança `TypeError`. O mesmo
  id em `type`s diferentes é permitido.

### Kind `event`

Types: `beforeEvents` (`world.beforeEvents`), `afterEvents`
(`world.afterEvents`), `systemBeforeEvents` (`system.beforeEvents`),
`systemAfterEvents` (`system.afterEvents`).

Definição: `{ event: "<nome nativo>", callback(data) }`. Qualquer outra
chave é `TypeError`, e o `event` precisa existir no `type` escolhido
(checado no `register`).

- `callback` recebe o **dado nativo** do evento, sem wrapper.
- Erro lançado pelo callback é logado (`Logger.error`) e não afeta os
  outros handlers.
- `unregister` faz o `unsubscribe` do sinal nativo.
- Se o runtime recusar `subscribe`/`unsubscribe` (por exemplo, chamado de
  dentro de um callback de `beforeEvents`, que roda em read-only), a API
  tenta **uma vez** de novo no próximo tick; a segunda falha é logada e não
  lança. Entre o `unregister` e o `unsubscribe` efetivo o callback não roda.
- `get` devolve `{ event, callback }` congelado.

### Kind `loop`

Types: `world` (uma vez por tick) e `player` (uma vez por tick, por
jogador online). Definição: a própria função `callback(event)`.

| `type` | `event` |
|---|---|
| `world` | `{ world, system, timer }` |
| `player` | `{ player, system, timer, uid }` |

`timer` é `Timers.for(alvo)` (para `world`, `Timers.for("world")`) e `uid`
é `Players.identity.ensure(player)`; ambos são resolvidos **uma vez por
alvo por tick**, não por callback. O objeto `event` é novo a cada callback.
Erro no callback é logado e isolado; alvo inválido é logado e pulado. O
`runInterval` (1 tick) só é criado no primeiro `register` de loop, e os
jogadores só são listados se houver loop `player` ativo.

### Kind `component`

Types: `block` (`startup.blockComponentRegistry`) e `item`
(`startup.itemComponentRegistry`). Definição: objeto de handlers do
componente (`{ onStepOn(event, params) {}, ... }`), com pelo menos um
handler e **todos os valores funções**.

- Os handlers recebem o `event` **nativo** do Bedrock; a API não intervém.
- O registro nativo acontece no `system.beforeEvents.startup`, com o id
  completo. Um componente que falhar ao registrar é logado e não impede os
  demais.
- **Depois do startup**, `register` e `unregister` lançam `TypeError` (o
  Bedrock não aceita componentes novos). Leitura segue funcionando.
- O id completo (retorno de `register`/`qualify`) é o que vai no JSON:
  `"minecraft:custom_components": ["meuaddon:indestructible"]`.

### Kind `player`

Types: `join` e `leave`. Definição: a própria função `callback(event)`.

| `type` | `event` | Quando |
|---|---|---|
| `join` | `{ player, playerId, uid }` | `playerSpawn` com `initialSpawn: true` |
| `leave` | `{ playerId, uid, playerName }` | `afterEvents.playerLeave` |

```js
const Player = Registries.of("player");

Player.register("join", "cache.minhaFeature", ({ player, playerId, uid }) => {
  cache.set(playerId, build(player));
});
Player.register("leave", "cache.minhaFeature", ({ playerId, uid }) => {
  cache.delete(playerId);
});
```

- `playerId` é o id de **sessão** (muda a cada entrada); `uid` é o id
  persistente de `Players.identity`.
- No `leave` o `Player` já não existe. `uid` é `null` se a sessão nunca foi
  vista pelo kind. O `uid` vem de um mapa próprio do kind, preenchido no
  `join`; não depende da ordem dos listeners de outros módulos.
- **Jogadores já online** quando uma entrada é registrada (reload de
  scripts, registro tardio): no tick seguinte cada entrada `join` roda uma
  vez para cada um deles, e o mapa de `uid` é preenchido (assim o `leave`
  deles também recebe o `uid`). Várias entradas registradas no mesmo tick
  compartilham uma única varredura.
- Cada entrada `join` roda no máximo uma vez por sessão. Respawn
  (`initialSpawn: false`) é ignorado.
- Erro num callback é logado e não afeta os demais. A ordem de chamada é a
  ordem de registro. Os listeners nativos só são criados no primeiro
  registro.

### Erros

Mesmo formato do resto da API (`Registries.<kind>.<método>(): "<campo>" <motivo>`),
sempre `TypeError`: kind/type desconhecido, id inválido, namespace não
configurado, duplicata, definição inválida, evento nativo inexistente e
`register`/`unregister` de componente após o startup.

### Adicionar ou remover um registry

O motor não conhece nenhum kind. Cada um é um arquivo em
`src/registries/kinds/` com a spec descrita em `kinds/index.js` (`kind`,
`types`, `normalize`, `attach`, `detach` e, opcionalmente, `guard`).
Adicionar = criar o arquivo e incluí-lo no array de `kinds/index.js`;
remover = tirá-lo do array. Não há API pública para definir kinds em tempo
de execução.

### Exemplos

Ver `examples/registries.example.js`.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Erros — convenção geral

Toda validação de argumento na API segue o mesmo formato de mensagem:

```
<Namespace>.<metodo>(): "<campo>" <motivo>, recebido: <tipo>
```

Exemplos reais:

```
configure(): "addonName" é obrigatório em toda chamada de configure() — ex: configure({ addonName: "SeuAddon" })
Durability.damage(): "damage" precisa ser um inteiro >= 1, recebido: 0
OreDrop.System.register(): "blockId" já está registrado ("moreores:ruby_ore") — use unregister() antes de registrar de novo
```

Todos os erros de validação são `TypeError`. A API nunca lança um erro
genérico (`Error`) pra problema de argumento.

[↑ Voltar ao índice](#índice-de-navegação)

---

## Exemplos

Ver a pasta `examples/`:

- `main.example.js` — `configure()` + registro de `OreDrop` e publicação via `Bridge.Sync`.
- `breakBlock.example.js` — uso de `Queue`/`OreDrop.drop` numa quebra de bloco.
- `inventory.example.js` — leitura/escrita via `Inventory`.
- `oreRegistry.example.js` — registro de `OreDrop` + publicação/consumo entre addons via `Bridge.Sync`.
- `oreSync.producer.example.js` / `oreSync.consumer.example.js` — dois addons: um publica seus minérios, o outro escuta e registra no próprio `OreDrop` (filtro por namespace nos dois lados).
- `bridge.example.js` — canais genéricos: `channel` (avulso), `Sync` (estado), inspeção e remoção.
- `registries.example.js` — loops (`world`/`player`), eventos nativos, componentes customizados e inspeção.

[↑ Voltar ao índice](#índice-de-navegação)
