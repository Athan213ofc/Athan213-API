# Changelog — Athan213-API

Formato baseado em [Keep a Changelog](https://keepachangelog.com/).
O histórico registra as alterações de cada versão da biblioteca. A utilização
e a distribuição da API permanecem sujeitas à licença proprietária em
[`LICENSE.md`](LICENSE.md).

---

## Índice de Versões

| Versão | Resumo |
|---|---|
| [0.9.9](#v099) — *Atual* | **`Registries` — kind `player`** (`join`/`leave` do jogador, com `playerId` e `uid`) e documentação reescrita como referência técnica. |
| [0.9.8](#v098) | **`Registries`** — módulo novo que unifica eventos nativos, loops por tick e componentes customizados num motor único (`Registries.of(kind[, type])`), com `namespace` configurável em `configure()`. Não declara a v1.0.0. |
| [0.9.7](#v097) | **Bridge redesenhado** — dois registries (handlers/responders) com `register`/`unregister`/`has`/`get`/`all`, envelope de fio `{ v, kind, data }` no mesmo id do canal, `unregister`/`unrespond` novos, duplicata vira `TypeError`, `channel` validado como `namespace:nome`; atalhos `Bridge.OreDrop`/`Bridge.Items.name` removidos. Quebra de contrato e de fio, sem aliases. |
| [0.9.6](#v096) | `Items.name` ganha sincronização entre addons via `Bridge.Items.name`; `Logger` recebe o esquema final de tags/cores (`debug.tags`, substitui `debug.colors`); remoção completa da integração de conquistas do Meritum Engine (`Bridge.Achievement`); fix de listener duplicado em `Bridge.OreDrop.subscribeRegistry()`. |
| [0.9.5](#v095) | Exportações reorganizadas em sub-namespaces + `Object.freeze` em todo módulo (`Bridge`, `Conditions`, `Items`, `Timers`, `Players` — este último ganha `Players.status.get(uid)`, cache de status inclusive offline); `Logger` inclui `addonName` na tag; correções pós-RC — `Logger` sem vazar `§`; `aboveIsAir`/`allSlots()` corrigidos; validação restaurada em `getComponent`; `inspectComponent` removido; `Inventory` redesenhado. |
| [0.9.4](#v094) — *Release Candidate* | Revisão final pré-v1.0.0 — `docs/SPEC.md` alinhado a todos os módulos; `Logger` ganha cores `§` opcionais (`debug.colors`, desligado por padrão). |
| [0.9.3](#v093) | Performance, Stress & Long-Run Stability — testes de carga (Bridge, Queue, Timers, OreDrop, Inventory/Durability), sem mudança de código de produção. |
| [0.9.2](#v092) | Public API Consistency & Contract Audit — `docs/API.md`/`docs/SPEC.md` alinhados ao código; sem mudança de comportamento. |
| [0.9.1](#v091) | Inventory, Durability & Runtime Hardening — `Durability.damageInInventory` revalida no `ItemStack` vivo antes de aplicar dano. |
| [0.9.05](#v0905) | Responsibility Separation & Inspection — `Bridge.discoverBlockLootParams` removido; `Blocks.getOreParameters`/`inspectComponent` e `Items.inspectComponent` adicionados. |
| [0.9.0](#v090) | Integration & Stability — dispatcher interno único do `Bridge` (`scriptEventReceive`), dedupe de handler; suíte de testes de integração/stress. |
| [0.8.3](#v083) | `Timers.tps` — amostragem contínua de ticks/segundo (`get`/`average`/`currentTick`/`isHealthy`). |
| [0.8.2](#v082) | Export único por módulo (objeto namespace); `Blocks` reorganizado em `layer`/`transform`. |
| [0.8.1](#v081) | OreDrop 2.0 Hardening — contrato de definição fechado (`quantity`, `xp_reward`, `condition.tags`, chaves desconhecidas rejeitadas). |
| [0.8.0](#v080) | **OreDrop 2.0** — redesenho arquitetural: `OreDrop.System` (registry) + `drop`/`preview` + `Status`/`Reason`; API antiga removida sem alias. |
| [0.7.2](#v072) | Test/Contract Closure — `damage`/`damageNow` passam a validar argumentos; contrato de `damage` unificado (inteiro >= 1) em toda `Durability`. |
| [0.7.1](#v071) | Bug fixes / contract hardening — `damageInInventory` com validação central e `options.slot` respeitando os demais filtros. |
| [0.7.0](#v070) | Versão de **fundação do contrato** — `index.js` só namespaces, `configure()` reescrito (`addonName` obrigatório, chamada única, `reconfigure` explícito), `state` deixa de ser exportado. |
| [0.6.0](#v060) | `Bridge` vira primitiva genérica de canal (`broadcastOnChannel`/`subscribeToChannel`/resync), em vez de dois canais fixos. |
| [0.5.0](#v050) | Registro universal de drop de minério (`registerOreDrop`/`unregisterOreDrop`/`getOreDrop`/`hasOreDrop`) — API removida na v0.8.0. |
| [0.4.0](#v040) | Módulo `Conditions` novo (`and`/`or`/`not` + matchers de item); validador de argumento compartilhado (`validate.js`). |
| [0.3.0](#v030) | Corrigido: duplicação de item por condição de corrida em `Inventory.setInventorySlot`. |
| [0.2.0](#v020) | Módulo `Inventory` novo (cache de inventário por slot); `configure()` ganha validação de schema. |
| [0.1.0](#v010) — *Primeira versão* | Consolidação inicial de MoreOres v4.0, MoreEquipments v4.2, The Ultimate's Remaster v4.2 e Meritum Engine v1.2 numa API única. |

---

<a id="v099"></a>
## [0.9.9] — Atual

Implementado, **não testado no jogo**. A v1.0.0 não foi declarada.

### Added
- **Kind `player`** em `Registries` (`src/registries/kinds/player.js`), com
  types `join` e `leave`:
  - `join`: `{ player, playerId, uid }`, no `playerSpawn` com
    `initialSpawn: true`.
  - `leave`: `{ playerId, uid, playerName }`, no `afterEvents.playerLeave`.
  - O kind mantém o próprio mapa `playerId → uid` (preenchido no `join`),
    então o `uid` do `leave` não depende da ordem dos listeners de outros
    módulos; `uid` é `null` para uma sessão nunca vista.
  - Jogadores já online quando uma entrada é registrada (reload, registro
    tardio) são tratados no tick seguinte: o mapa de `uid` é preenchido e
    cada entrada `join` roda uma vez por jogador. Cada entrada `join` roda
    no máximo uma vez por sessão.
  - Listeners nativos criados só no primeiro registro.
- Testes do kind `player` em `tests/registries.test.js`.

### Changed
- **Documentação reescrita** (`README.md`, `docs/API.md`, `docs/SPEC.md`):
  passa a conter só informação técnica de funcionamento e uso. O histórico
  de versões fica neste arquivo. `SPEC.md` virou uma referência por módulo
  (decisões de design e limites conhecidos).
- `Registries.kinds()` passa a listar `["event", "loop", "component", "player"]`.

<a id="v098"></a>
## [0.9.8]

Módulo novo `Registries` (`src/registries/`). Nenhum módulo existente
mudou de comportamento; `Bridge` e `OreDrop.System` continuam com os
registries próprios. A v1.0.0 **não** foi declarada.

Contexto: o módulo cobre as funções de três sistemas de registro
**externos à API, do mesmo autor** (`createEvents.js`, `createLoops.js` e
`createComponents.js`, mantidos dentro de cada addon), unificados num
motor único. Ver `docs/SPEC.md` (seção "Registries").

### Added
- **`Registries`** (`index.js`) — `of(kind)`, `of(kind, type)`, `kinds()`,
  `types(kind)`. Cada handle tem `register`/`unregister`/`has`/`get`/`keys`/
  `qualify` (`keys(type, full = false)` lista os ids, locais ou completos); `register` devolve o id completo `<namespace>:<id>`.
- **Kinds** (`src/registries/kinds/`): `event` (equivale ao `createEvents`;
  types `beforeEvents`/`afterEvents`/`systemBeforeEvents`/
  `systemAfterEvents`, definição `{ event, callback }`), `loop` (equivale ao
  `createLoops`; types `world`/`player`, `event` com as mesmas chaves) e
  `component` (equivale ao `createComponents`; types `block`/`item`, trava
  após o `startup`). A lista fica em `kinds/index.js`.
- **`configure({ namespace })`** — string `[a-z0-9_]+`, opcional, sem valor
  padrão; exigido só por `Registries`.
- **`validateValue`** aceita `pattern` (RegExp) e `patternMessage` em
  regras `string`.
- **`examples/registries.example.js`**, **`tests/registries.test.js`** (+ casos
  em `configure`, `validate` e `contract.public`) e extensão do stub
  (`system.beforeEvents.startup`, `world.afterEvents.playerBreakBlock`/
  `entityDie`, `world.beforeEvents.itemUse`, `system._restrictEvents`).

### Changed (diferenças em relação aos três scripts originais)
- Ids **locais**, sem `:` — o namespace vem de `configure()` (antes o id
  completo era passado e validado).
- Uso inválido, duplicata e tipo desconhecido lançam `TypeError` (antes:
  `Logger.error`/`Logger.warn` e retorno). `register` devolve o id completo.
- `event`: definição fechada (chave desconhecida é erro) e o evento nativo
  é validado no `register`. Se `subscribe`/`unsubscribe` for recusado, tenta
  de novo uma vez no próximo tick.
- `loop`: `runInterval` só é criado no primeiro `register`, e os jogadores só
  são listados se houver loop `player`. O `event` entregue é o mesmo.
- Sem `all()`: `keys` lista os ids e `get(id)` devolve a definição.
- `component`: `register`/`unregister` após o `startup` lançam `TypeError`
  (antes: aviso). Handlers precisam ser funções.

<a id="v097"></a>
## [0.9.7]

Redesenho completo do `Bridge` (`src/integration/bridge.js`), com
quebra de contrato **e de formato de fio** autorizada, sem aliases.
Nenhum outro módulo mudou de comportamento. Ver `docs/SPEC.md` (seção
"v0.9.7 — Bridge redesenhado") pro racional.

### Added
- **`Bridge.channel.register(channel, handler)` / `.unregister` /
  `.has` / `.get` / `.all`** — registry de handlers com CRUD
  completo. `unregister` devolve `boolean`; `has(channel, handler?)`
  consulta por canal ou por handler; `get`/`all` devolvem **cópias**.
- **`Bridge.Sync.unrespond(channel, getSnapshot)`** — remove um
  responder de resync (inverso de `respond`/`publish`). Antes não
  havia como desfazer nenhuma assinatura/publicação.
- **Envelope de fio** `{ "v": 1, "kind": "data" | "resync", ... }` no
  próprio id do canal. Mensagem que não seja um envelope `v: 1`
  válido é ignorada, com `Logger.debug`.
- **`examples/bridge.example.js`** — canais avulsos, estado
  sincronizado, inspeção e remoção.
- **`examples/oreSync.producer.example.js` / `.consumer.example.js`** —
  dois addons compartilhando `OreDrop` via `Bridge.Sync`, com filtro
  por namespace nos dois lados.
- **`Items.name.all()` / `Items.name.merge(entries)`** — substituem o
  atalho `Bridge.Items.name`: `all` é o snapshot (cópia, ordenado) e
  `merge` aplica um lote de outro addon sem sobrescrever valor local
  divergente (mesma regra de colisão da 0.9.6). Ambos são referências
  estáveis, pensadas pra `Bridge.Sync.publish(CH, Items.name.all)` /
  `Bridge.Sync.subscribe(CH, Items.name.merge)`. `merge` com argumento
  que não é array lança `TypeError`; entrada malformada dentro do
  array é logada e descartada sozinha.
- **`tests/items.namespaces.test.js`** — cobertura de `Items.name.all`/
  `.merge` (colisão, entradas inválidas) e da composição com
  `Bridge.Sync`; substitui `integration.bridge-items-name.test.js`.

### Changed
- **Validação do `channel` na chamada:** precisa ser `"namespace:nome"`
  (exatamente um `:`, sem espaços), senão `TypeError` — antes só
  checava "string não vazia" e o erro de formato vinha do
  `sendScriptEvent`.
- **Registrar duas vezes a mesma função no mesmo canal lança
  `TypeError`** (em `register`, `respond`, `publish` e `subscribe`) —
  antes era ignorado em silêncio. A mesma função em canais diferentes
  continua permitida.
- **O pedido de resync usa o mesmo id do canal** (envelope
  `kind: "resync"`), em vez de um segundo id derivado
  (`<canal>_resync_request`). O mapa interno `resyncChannelToData`
  deixou de existir.
- **`broadcast` valida a serialização:** `data` não serializável em
  JSON (referência circular, `BigInt`) lança `TypeError` e nada é
  enviado.
- **Entrega sobre cópia:** um handler pode chamar `unregister` durante
  a entrega sem afetar a mensagem em curso.
- **`Bridge.Sync.subscribe`** agora registra via o mesmo núcleo de
  `channel.register` (duplicata → `TypeError`, com o contexto de
  erro apontando pra `subscribe`).

### Removed
- **`Bridge.channel.subscribe`** — substituído por
  `Bridge.channel.register`. Sem alias.
- **`Bridge.OreDrop`** (`broadcast`, `subscribe`, `subscribeRegistry`,
  `publishRegistry`) — compõe-se `Bridge.Sync` com
  `OreDrop.System.all/has/register/unregister` (ver `docs/API.md`).
  O canal default `athan213:register_drop_ores` deixa de existir.
- **`Bridge.Items.name`** (`publishRegistry`, `subscribeRegistry`) e
  o canal default `athan213:register_item_namespaces`. Os exports
  internos `snapshotNameSpaces`/`mergeRemoteNameSpaces` de `items.js`
  também saíram — viraram `Items.name.all`/`.merge` (acima).
- `tests/integration.bridge-items-name.test.js` (substituído por
  `tests/items.namespaces.test.js`).

### Fixed
- **`Bridge` não funcionava no primeiro load do mundo — só no
  `/reload`.** No load inicial o código top-level dos packs roda em
  *early execution*, onde o runtime recusa `system.sendScriptEvent` (e o
  `subscribe` de `scriptEventReceive`). `Sync.subscribe()`/`publish()`
  chamados no topo do módulo lançavam ali, e a flag do listener era
  marcada antes do `subscribe` poder falhar (o `Bridge` ficava surdo).
  Agora o envio recusado antes do `worldLoad` entra numa fila em ordem e
  sai no `worldLoad` (ou no próximo tick que funcionar); o snapshot é
  lido de novo no envio; o listener é registrado de novo se for recusado.
  Erro de uso segue síncrono e falha de envio com o mundo pronto segue
  lançando. Sem mudança de API pública nem de formato de fio.
- **Testes:** `tests/integration.bridge-load.test.js` (novo) e o stub de
  `@minecraft/server` ganhou `system._restricted`, `system._restrictHook`
  e `world.afterEvents.worldLoad` pra simular o early execution.

### Fixed (documentação e exemplos)
Revisão da doc contra o comportamento real da API (nomes e semântica
conferidos por execução; sem mudança de comportamento da API):
- `docs/API.md` → `OreDrop`: os utilitários de spawn estavam
  documentados como `spawnParticles`/`spawnFloatingItem`/`spawnFloatingXp`;
  os nomes públicos reais são `OreDrop.effects.particles`/`.floatingItem`/
  `.floatingXp`.
- `docs/API.md` → contrato de `Result`: o status `SILK_TOUCH` só sai de
  `drop()` com `silkTouchDrop: true`; `preview()` nunca o devolve (o texto
  dizia "drop()/preview()", contradizendo a seção de Execução).
- `docs/API.md` → `Inventory.clear` (e o JSDoc em `inventory.js`),
  `docs/SPEC.md` (Conditions) e a mensagem de erro de `conditions.js`
  citavam `Conditions.itemTag`/`itemNameTag`/`itemTypeId`, que não existem;
  os nomes públicos são `Conditions.item.tag`/`.nameTag`/`.typeId`.
- `docs/API.md` → `Blocks.layer.getLimits`: documentado que o id precisa
  ser o completo (`"minecraft:overworld"`) e que qualquer outro id (inclusive
  dimensão custom) recebe os limites do End.
- `docs/API.md`: os snippets de `import` do `main.js` usavam
  `"../Athan213-API/index.js"`; com a pasta dentro de `scripts/` o caminho
  correto é `"./Athan213-API/index.js"` (igual ao README).
- `examples/*.js`: o import apontava `"../Athan213-API/index.js"`, caminho
  inexistente dentro da estrutura documentada (`examples/` fica dentro de
  `Athan213-API/`); corrigido para `"../index.js"`.
- `examples/main.example.js`: registrava `moreores:ruby_ore` no
  `worldLoad` enquanto `breakBlock.example.js` (importado por ele) já o
  registrava — duplicata, que desde a v0.8.0 lança `TypeError`. O registro
  ficou só em `breakBlock.example.js`.

### Migração
| Antes (0.9.6) | Depois (0.9.7) |
|---|---|
| `Bridge.channel.subscribe(ch, h)` | `Bridge.channel.register(ch, h)` |
| `Bridge.OreDrop.publishRegistry()` | `Bridge.Sync.publish(CH, () => OreDrop.System.all())` |
| `Bridge.OreDrop.subscribeRegistry()` | `Bridge.Sync.subscribe(CH, applyRemoteOres)` (ver `examples/oreRegistry.example.js`) |
| `Bridge.OreDrop.broadcast(map)` | `Bridge.channel.broadcast(CH, map)` |
| `Bridge.Items.name.publishRegistry()` | `Bridge.Sync.publish(CH, Items.name.all)` |
| `Bridge.Items.name.subscribeRegistry()` | `Bridge.Sync.subscribe(CH, Items.name.merge)` |
| *(sem equivalente)* | `Bridge.channel.unregister` / `Bridge.Sync.unrespond` |

**Compatibilidade de fio:** a v0.9.7 não entende mensagens cruas da
v0.9.6 (e vice-versa). Addons que se comunicam pelo `Bridge` precisam
estar na mesma versão.

<a id="v096"></a>
## [0.9.6]

Release Candidate estrutural final antes do congelamento de contrato
em v1.0.0 — três frentes: sincronização de `Items.name`, esquema
final de tags/cores do `Logger`, e remoção completa da integração de
conquistas do Meritum Engine. Ver `docs/SPEC.md` pra o racional
completo de cada decisão.

### Added
- **`Bridge.Items.name.publishRegistry()` / `.subscribeRegistry()`** —
  sincronização do registro de namespaces (`Items.name.register`)
  entre addons diferentes, no mesmo padrão já usado por
  `Bridge.OreDrop`. `Items.name` continua sendo a única dona do
  registro; o `Bridge` só transporta um snapshot serializável
  (`[prefixo, replacement][]`, ordenado por prefixo), nunca lê nem
  escreve o `Map` interno diretamente. Colisão de namespace com o
  mesmo valor é idempotente (sem aviso); com valor diferente, o valor
  **local** é preservado e um `Logger.warn` avisa. Payload inválido
  (não é array) é ignorado por inteiro; dentro de um payload válido,
  uma entrada malformada é isolada (logada e descartada) sem afetar
  as demais. `subscribeRegistry()` chamado várias vezes não acumula
  handlers — usa o mesmo dispatcher global de sempre.
- **`Logger`: esquema final de tags/cores (`debug.tags`)** — formato
  de saída `[source][NÍVEL] - mensagem`, com `source` sendo o
  `addonName` configurado (ou `"Athan213-API"` antes de `configure()`
  rodar). `debug.tags.enabled` (padrão `true`) liga/desliga só o par
  `[source][NÍVEL]`; cores são sempre por nome (`"aqua"`, `"gray"`,
  ...), nunca por código `§` cru — nome desconhecido ou `§` literal
  lança `TypeError` em `configure()`. `debug`/`info` usam itálico
  (`§o`) fixo na mensagem; `warn`/`error` usam a cor do nível na
  mensagem (sem itálico). Todo código inserido termina em `§r`; os
  argumentos do consumidor nunca são tocados.

### Changed
- **`debug.colors` (v0.9.4) substituído por `debug.tags`** — não é
  aditivo. `colors.enabled` (padrão `false`) virou `tags.enabled`
  (padrão `true`, invertido); a tag deixou de concatenar
  `[Athan213-API][addonName]` e passou a mostrar só um `source`; cores
  deixaram de ser código `§` livre e passaram a ser nome validado
  contra uma paleta fixa. Sem alias pro schema antigo.
- **Fix (constatado ao implementar o requisito acima pra
  `Items.name`): `Bridge.OreDrop.subscribeRegistry()` também acumulava
  handlers em chamadas repetidas** — cada chamada criava uma closure
  nova, então o `Set` de handlers do canal crescia sem limite. O mesmo
  valia pro lado publicador (`Bridge.OreDrop.publishRegistry()`
  acumulava responders de resync: N chamadas → N respostas por
  pedido). `subscribeRegistry`/`publishRegistry` de `OreDrop` e de
  `Items.name` agora usam referências de função estáveis no nível do
  módulo, e o `Set` deduplica normalmente.

### Removed
- **Integração específica de conquistas do Meritum Engine.**
  `Bridge.Achievement` (namespace inteiro — só tinha `broadcast`), a
  constante de canal default `meritum_engine:register_achievement`, e
  toda documentação associada. Sem alias, sem substituição, sem
  camada de compatibilidade — o `Bridge` genérico
  (`Bridge.channel`/`Bridge.Sync`) continua disponível pra qualquer
  comunicação que o Meritum Engine precise definir no próprio projeto.

<a id="v095"></a>
## [0.9.5]

Correções pós-Release Candidate, registradas em `docs/SPEC.md` como
exceção explícita ao congelamento de contrato declarado na v0.9.4.

### Added
- `Logger`: a tag de log agora inclui o `addonName` configurado em
  `configure()` — `[Athan213-API][addonName][nível]` em vez de só
  `[Athan213-API][nível]`. `addonName` já era obrigatório em
  `configure()`, mas não tinha nenhum uso de verdade na API; agora
  serve pra diferenciar no console o log de addons diferentes que
  usam a mesma API no mesmo mundo. Sem `configure()` chamado ainda
  (ou `addonName` vazio/não-string), o segmento é omitido — nunca
  aparece como `[undefined]`.

### Changed
- **Exportações reorganizadas em sub-namespaces**, e todo módulo
  passa a ser exportado com `Object.freeze` (em cada nível de
  aninhamento) — inclusive os que já estavam organizados
  (`Inventory`, `Blocks`, `Queue`, `Logger`, `Durability`). Sem alias
  para os nomes antigos em nenhum dos módulos abaixo.
  - **`Bridge`**: `broadcastOnChannel`/`subscribeToChannel` →
    `Bridge.channel.broadcast`/`.subscribe`; `requestChannelResync`/
    `respondToChannelResync`/`publishChannelRegistry`/
    `subscribeChannelRegistry` → `Bridge.Sync.request`/`.respond`/
    `.publish`/`.subscribe`; `broadcastOreDrops`/
    `subscribeOreDropRegistrations`/`subscribeOreDropRegistry`/
    `publishOreDropRegistry` → `Bridge.OreDrop.broadcast`/`.subscribe`/
    `.subscribeRegistry`/`.publishRegistry`; `broadcastAchievements`
    → `Bridge.Achievement.broadcast`.
  - **`Conditions`**: os matchers de item (`itemTypeId`, `itemTag`,
    `itemNameTag`, `itemAmount`, `itemDurabilityFraction`,
    `itemEnchant`) agora vivem em `Conditions.item.*` (`typeId`,
    `tag`, `nameTag`, `amount`, `durabilityFraction`, `enchant`). Os
    operadores de composição (`and`/`or`/`not`/`always`/`custom`/
    `matches`) continuam soltos no topo — não são específicos de item.
  - **`Items`**: `registerNameSpace`/`formatNameId` →
    `Items.name.register`/`.format`; `tagIncludes`/`tagFromParams` →
    `Items.tag.includes`/`.fromParams`; `getLoreValue(item, key)`
    virou `Items.lore(item)`, que devolve uma interface presa àquele
    item (`.value(key)`, e a nova `.keys()` — lista todos os pares
    "chave: valor" da lore, não só um). `hasItemInGame`,
    `silkTouchDrop`, `generateShortId` e `getComponent` continuam
    soltos no topo.
  - **`Timers` — mudança de comportamento, não só de nomes**: os
    métodos de debounce/cooldown (antes `hasTimer`/`getTimer`/
    `setTimer`/`tryConsumeTimer`/`clearTimer`/`clearTimersFor`, todos
    recebendo `target` solto) viraram `Timers.for(target)`, que
    devolve uma interface presa a esse alvo (`.has`/`.get`/`.reset`/
    `.tryConsume`/`.clear`/`.clearAll`, recebendo só `key`).
    `target` agora **precisa** ser um `Player`/`Entity` de verdade
    (objeto com `.id`) ou a string exata `"world"` — antes qualquer
    string ou número passava, o que deixava passar um id inventado
    por engano (typo de variável, string vazia por acidente).
    `Timers.setTickTimeout` e o sub-namespace `Timers.tps` não mudam.
  - **`Players` reorganizado, com capacidade nova**: `getUID`/
    `ensureUID` → `Players.identity.get`/`.ensure`; `playerFromUID`/
    `playerFromName` → `Players.online.get`/`.getByName`, com dois
    métodos novos, `Players.online.has(uid)` e `Players.online.all()`
    (UIDs online agora), além de `Players.online.count()` (total de
    jogadores online). Novo sub-namespace `Players.status.get(uid)`:
    cache leve e só em memória de `{ online, lastSeenTick, name }` —
    ao contrário de `online.get`, a entrada de um uid **nunca é
    apagada** no `playerLeave`, só marcada `online: false` (com o
    nome preservado) — útil pra UI que precisa mostrar nome/status de
    alguém offline (ex: lista de membros de um clã) sem o addon
    precisar manter esse controle por conta própria.
- **Validação de argumentos restaurada em `Items.getComponent`/
  `Blocks.getComponent`**: a fusão com o antigo `getOreParameters`
  descartou os `assert` de `componentName`/objeto válido que existiam
  antes — `componentName` vazio ou um item/bloco inválido passava a
  cair no `try/catch` interno e virar `undefined` silenciosamente, em
  vez de lançar `TypeError` na hora (contradizendo o "`componentName`
  obrigatório" documentado, e o padrão fail-fast do resto da API).
  Restaurado: ambos voltam a lançar `TypeError` para argumento
  inválido, antes de qualquer tentativa de leitura.
- `Logger`: com `colors.enabled: false` (o padrão), ainda vazavam
  códigos `§` de negrito/itálico/verde fixos na tag — o comentário e
  o `CHANGELOG` da v0.9.4 prometiam saída idêntica à de antes da
  introdução de cores, mas a implementação sempre embutia esses
  códigos. Corrigido: sem cor pra um nível (desligada, ou ausente/
  vazia pra aquele nível específico), a tag agora sai em texto puro
  (`[Athan213-API][nível]`), sem nenhum `§`.
- `Blocks.transform.aboveIsAir(block)`: a lógica de retorno estava
  invertida — retornava `true` quando o bloco acima **não** era ar (ou
  não existia) e `false` quando era ar de verdade, o oposto do nome/
  contrato documentado. Corrigido para `!!above && above.isAir`.
- `Inventory.getInventory(player).allSlots()`: usava
  `slotCaches.keys(player.id)` — `Map.prototype.keys()` não aceita
  argumento, então o argumento era ignorado e o método retornava os
  IDs de **todos os jogadores** com cache, não os slots do jogador.
  Corrigido para usar o cache específico do jogador.

### Changed
- **Mudança de comportamento:** `Items.inspectComponent` e
  `Blocks.inspectComponent` (inspeção genérica, devolvia o componente
  cru) foram **removidos**. Só sobrou a extração de
  `customComponentParameters.params` — que antes só existia em
  `Blocks.getOreParameters` — agora disponível como `Items.getComponent`
  e `Blocks.getComponent` em ambos os módulos. Quem usava
  `inspectComponent` pra ler um componente que não é um custom
  component com `params` (ex: `minecraft:durability`) precisa voltar a
  chamar `item.getComponent(...)`/`block.getComponent(...)` direto.
  Sem alias para os nomes antigos.
- **`Inventory` redesenhado (breaking).** Deixou de expor funções
  soltas recebendo `player` a cada chamada
  (`getInventorySlotData`, `setInventorySlot`, `getItemCount`,
  `hasItems`, `clearItems`, `updateInventorySlot`,
  `clearInventoryCache`) e passou a expor só
  `Inventory.getInventory(player)`, que devolve uma interface já
  presa àquele jogador: `.slotData(slot)`, `.setItem(slot, item)`,
  `.buildSnapshot()`, `.getCount(itemId)`, `.has(itemId, min)`,
  `.clear(itemId, options)`, `.allSlots()`, `.updateSlot(slot, item)`,
  `.clearCache()`. Comportamento de cada operação individual é o
  mesmo de antes (incluindo o fix de `allSlots()` acima); o que muda é
  não precisar passar `player` de novo a cada chamada. `Durability`
  (consumidor interno que ainda chamava a API antiga) foi atualizado
  pra usar a nova forma. Sem alias para
  a API antiga — ver `docs/API.md` para a referência completa.
- `examples/inventory.example.js` atualizado pra nova forma de uso
  (`Inventory.getInventory(player)`); `examples/main.example.js`
  corrigido (referenciava `Blocks.getOreParameters`, renomeado acima).

---

<a id="v094"></a>
## [0.9.4]

Release Candidate / Final Polish + Debug Colors — última versão antes do
congelamento de contrato da v1.0.0. Sem redesign arquitetural, sem novos
namespaces, sem aliases, sem migração das APIs antigas.

### Added
- `Logger`: suporte **opcional** a cores `§` por nível de log, via
  `configure({ debug: { colors: { enabled, debug, info, warn, error } } })`.
  Desligado por padrão (`colors.enabled: false`) — sem configurar nada, a
  saída continua idêntica, byte a byte, à de antes desta versão. Defaults
  quando ligado sem customizar: `debug: "§7"`, `info: "§f"`, `warn: "§e"`,
  `error: "§c"`. A tag sempre termina em `§r` antes da mensagem, pra
  formatação nunca vazar pro resto da linha; os argumentos do próprio
  consumidor nunca são tocados.
- `docs/SPEC.md`: seções novas cobrindo `Queue`, `Timers`, `Logger`
  (incluindo a decisão de cores acima), `Conditions`, `Durability`
  (deferred vs sync) e a convenção geral de erros — módulos que já tinham
  referência de uso em `docs/API.md` mas nenhuma decisão arquitetural
  registrada no SPEC. Adicionada também uma seção final de congelamento
  de contrato pra v1.0.0.

### Changed
- `config.js`: `applyOverrides()` (uso interno de `configure()`) passou a
  fazer merge **recursivo** de objetos aninhados, em vez de um nível só.
  Necessário pra `debug.colors` — configurar só `colors.enabled` não pode
  apagar as 4 cores default. Efeito colateral desejado: qualquer objeto
  aninhado futuro em `configure()` ganha o mesmo merge profundo
  automaticamente. Sem mudança observável pra `taskQueue`/`debug.enabled`/
  `debug.level` (que só tinham um nível de aninhamento).

### Fixed
- Nenhum bug de comportamento encontrado na auditoria desta versão.

### Documentation
- `docs/API.md`: nova subseção "Cores (`debug.colors`, v0.9.4)" dentro de
  `Logger`, com schema, exemplo e a semântica de merge.
- `README.md`: versão atual e seção "Estado atual da API" atualizadas
  pra v0.9.4.
- `docs/SPEC.md`: ver "Added" acima.

### Tests
- `tests/logger.test.js` (novo, 8 testes): defaults, `colors.enabled:
  false`, `colors.enabled: true` com defaults, cores customizadas por
  nível, reset (`§r`) sempre presente, argumentos do consumidor nunca
  tocados, filtragem por `enabled`/`level` inalterada com cores ligadas,
  cor vazia/ausente cai pra tag sem formatação nesse nível.
- `tests/configure.test.js` (+9 testes): defaults de `debug.colors` antes
  de qualquer `configure()`, merge parcial preserva as demais cores,
  compatibilidade com `debug` sem `colors`, validação de tipo pra
  `colors`/`colors.enabled`/cor de nível, chave desconhecida dentro de
  `colors` rejeitada, e a regra tudo-ou-nada aplicada também a `colors`.
- Suíte completa: 202/202 passando (185 pré-existentes + 17 novos), 0
  falhas, 0 puladas — ver relatório de testes desta versão.

---

<a id="v093"></a>
## [0.9.3]

Performance, Stress & Long-Run Stability.

### Testes
- `tests/stress.longrun.test.js`: Bridge 10k msgs / 100 channels (1 listener global), Queue 10k×3 ciclos, Timers 10k set/clear, OreDrop 1k reg×10k queries×unregister, inspect 10k, Inventory/Durability mutação, lifecycle completo ×3.

### Resultado
- Nenhum vazamento de estado detectado nos proxies medidos.
- Sem alteração de código de produção (API manteve-se sob carga).

---

<a id="v092"></a>
## [0.9.2]

Public API Consistency & Contract Audit.

### Documentação / contrato
- `index.js`: comentário alinhado (sem referência a `oreSystem`).
- `docs/API.md`: `silkTouchDrop` → `ItemStack | false`; `getInventorySlotData` como Map interno; `registerNameSpace` overwrite; utilitários `OreDrop.spawn*`.
- `docs/SPEC.md`: sentinelas deliberados (`undefined` / `Infinity` / `false`), mutabilidade, entry point.

### Código
- Sem mudança de comportamento runtime intencional; sem novos exports.

---

<a id="v091"></a>
## [0.9.1]

Inventory, Durability & Runtime Hardening.

### Corrigido
- **`Durability.damageInInventory`:** após localizar o slot via cache, **revalida no ItemStack vivo** do container e aplica dano nessa referência (não na do caller). Cache stale + inventário mutado → `false` em vez de falso positivo / escrita recusada silenciosa.

### Testes
- Container mutável real (setItem/getItem) em `tests/integration.inventory-durability.test.js`.
- Cenários: inventário vazio/cheio, substituição, remoção, quantidade, múltiplos danos, slots, filtros combinados, sync true/false, stale guard de `setInventorySlot`.
- `tests/durability.test.js` alinhado ao container mutável.

### Não alterado
- API pública de Inventory/Durability/Bridge/Queue/Timers/OreDrop (sem novos exports).
- Contratos de filtros `matchEnchants` / `matchDurability` / `sync`.

---

<a id="v0905"></a>
## [0.9.05]

Responsibility Separation & Inspection.

### Mudado
- **`Bridge.discoverBlockLootParams` removido** — descoberta de parâmetros de minério não é comunicação entre addons.
- **`Blocks.getOreParameters(block, componentName)`** — lê `customComponentParameters.params` de um Block vivo; `componentName` **obrigatório** (sem default).
- **`Blocks.inspectComponent(block, componentName)`** — inspeção genérica de custom component no Block.
- **`Items.inspectComponent(item, componentName)`** — simétrico para ItemStack; `componentName` obrigatório.
- Comentários históricos longos reduzidos em `items.js` / `blocks.js` / cabeçalho do Bridge; decisões em `SPEC.md`.

### Breaking
- `Bridge.discoverBlockLootParams` não existe mais.
- Não há fallback de `componentName` (ex.: `moreOres:ore_loot`).

---

<a id="v090"></a>
## [0.9.0]

Integration & Stability — base para aproximação do freeze da API pública.

### Corrigido / Endurecido
- **Bridge dispatcher interno:** um único `scriptEventReceive` despacha por canal (`Map` de handlers). Antes cada `subscribeToChannel` / `respondToChannelResync` registrava um listener global novo (crescimento linear sob stress). Comportamento público preservado: múltiplos handlers por canal, erro isolado, JSON inválido ignorado, resync sob demanda.
- **Mesmo handler (mesma referência) no mesmo canal** conta uma vez (`Set`).
- **`subscribeOreDropRegistrations`:** valida `target` (objeto ou função); inválido → TypeError.
- Documentado: ausência de `unsubscribe` público é intencional (modelo de load de addon Bedrock).

### Testes
- **Integration:** Bridge pub/sub, resync/load-order, Bridge↔OreDrop, OreDrop↔Conditions/Items/Queue, Inventory↔Durability, Timers lifecycle, Logger, Items namespace.
- **Stress:** 1000 OreDrop registers, 200 canais Bridge, 50 handlers/canal, 500 Queue tasks com erro no meio, 2000 timers.
- Stub `@minecraft/server`: `sendScriptEvent` reemite em `scriptEventReceive` no mesmo processo (testes de Bridge).

### Documentação
- `docs/API.md` — Bridge (dispatcher, dedupe de handler).
- `docs/SPEC.md` — decisões v0.9.0 (Bridge listeners, resync, atomicidade de configure).
- Versão → `0.9.0`.

### Não alterado (de propósito)
- OreDrop / Conditions / Inventory / Durability / Timers API pública (sem redesign).
- Contrato de `configure()` (validar → mutar; reconfigure explícito).
- Sem novos módulos públicos, sem aliases legacy.

---

<a id="v083"></a>
## [0.8.3]

TPS em `Timers`.

### Adicionado
- **`Timers.tps`** — amostragem contínua de ticks/segundo (ideal 20):
  - `Timers.tps.get()` → última amostra
  - `Timers.tps.average(count?)` → média da janela (ou das últimas `count`)
  - `Timers.tps.currentTick()` → atalho pra `system.currentTick`
  - `Timers.tps.isHealthy(min = 18)` → `true` se TPS >= piso
- Amostragem a cada 20 ticks, janela de 30 amostras; plug-and-play (ativa só de importar o módulo).

### Documentação
- `docs/API.md` — seção `Timers.tps`.
- Versão em `package.json` → `0.8.3`.

---

<a id="v082"></a>
## [0.8.2]

Export único por módulo (objeto com tudo encadeado).

### Mudado
- Cada módulo público (`Timers`, `Queue`, `Players`, `Inventory`, `Items`, `Durability`, `Blocks`, `OreDrop`, `Bridge`, `Conditions`, `Logger`) agora exporta **um único objeto** (named + default) em vez de funções/constantes soltas. Quem importa via `index.js` continua usando `Durability.damage(...)`, etc. — a superfície pública do index não mudou.
- Import direto de um arquivo de `src/` deve usar o default (ou o named do objeto): `import Blocks from ".../blocks.js"` e depois `Blocks.layer.getDimensionLayer(...)`.
- **`Blocks` reorganizado** em sub-namespaces:
  - `Blocks.layer.getDimensionLayer` / `Blocks.layer.clampToLayer`
  - `Blocks.transform.transformBlockPreserveState` / `Blocks.transform.canTransformByTopClear`
- Imports internos entre módulos atualizados para o novo padrão.

### Por quê
- Superfície pública clara por arquivo (um export = o que é público).
- Evita colisão de nomes e facilita autocompletar agrupado por namespace.
- Alinha o estilo interno com o contrato de namespaces que o `index.js` já impõe desde a v0.7.0.

### Documentação
- `docs/API.md` atualizado (seção Blocks com sub-namespaces).
- Versão em `package.json` → `0.8.2`.

---

<a id="v081"></a>
## [0.8.1]

OreDrop 2.0 Hardening — contrato de definição fechado.

### Corrigido / Endurecido
- **`quantity`:** apenas inteiro >= 1 ou `[min, max]` com ambos inteiros >= 1 e min <= max (0, negativo, decimal, NaN, Infinity rejeitados no registro).
- **`xp_reward`:** `min`/`max` inteiros >= 0; max >= min quando ambos presentes; chaves extras rejeitadas.
- **`condition.tags`:** array de strings não vazias (números/null/objetos rejeitados).
- **Propriedades desconhecidas** na definição rejeitadas (ex: `fortuneUse` vs `fortune_use`).
- Documentação residual da API antiga do OreDrop corrigida em `docs/API.md` e `README.md`.
- Removido fallback silencioso de XP inválido na execução (validação no registro é a fonte da verdade).

### Testes
- Novos casos de validação para quantity, xp_reward, tags e propriedades desconhecidas.
- Regressão da v0.8.0 preservada.

---

<a id="v080"></a>
## [0.8.0]

**OreDrop 2.0** — redesenho arquitetural do módulo de drops de minério.

### Adicionado
- **`OreDrop.System`** — registry exclusivo de definições:
  - `register(id, definition)` — duplicata lança erro (sem overwrite silencioso)
  - `unregister(id)` → `boolean`
  - `get(id)` → definição ou `undefined` (nunca cria)
  - `has(id)` → `boolean`
  - `all()` → snapshot isolado do registry
- **`OreDrop.drop(player, block, options?)`** — execução real com resultado discriminado
- **`OreDrop.preview(player, block, options?)`** — mesma avaliação, sem efeitos no mundo
- **`OreDrop.Status`** — `SUCCESS_LOOT`, `SILK_TOUCH`
- **`OreDrop.Reason`** — `CREATIVE_MODE`, `NO_PICKAXE`, `NO_REGISTRY`
- **`options.silkTouchDrop`** (default `false`) — Silk Touch só é tratado pelo OreDrop quando `true`

### Removido (quebra intencional, sem aliases)
- `registerOreDrop`, `unregisterOreDrop`, `getOreDrop`, `hasOreDrop`, `getAllOreDrops`
- `oreSystem`, `getOreDropPreview`
- Retornos operacionais em string / `undefined` / `null`

### Contrato de resultados
```js
{ ok: true, status: OreDrop.Status.SUCCESS_LOOT, items: ItemStack[], xp: number }
{ ok: true, status: OreDrop.Status.SILK_TOUCH }
{ ok: false, reason: OreDrop.Reason.NO_REGISTRY | CREATIVE_MODE | NO_PICKAXE }
```

### Bridge
- `subscribeOreDropRegistry` / `publishOreDropRegistry` atualizados para `System.register` / `System.all`
- Sync remoto: unregister + register explícito em caso de re-publicação

---

<a id="v072"></a>
## [0.7.2]

Test/Contract Closure — microversão de fechamento da fundação.

### Corrigido / Endurecido — `Durability`
- **`damage()` e `damageNow()` agora validam argumentos** com o mesmo padrão de `damageInInventory` (`user`/`player`, `item`, `itemSlot`, `damage`).
- **`damage` em todas as três funções: inteiro finito >= 1.** Valores `<= 0`, fracionários, `NaN` e `Infinity` são rejeitados com `TypeError` (evita “reparar” ferramenta via dano negativo e operações sem sentido).
- **`docs/API.md` alinhado ao código:** `matchEnchants` / `matchDurability` documentados como filtros **obrigatórios** quando `true` (não mais como preferência).
- Documentado explicitamente que **`matchEnchants` compara apenas IDs de encantamento, não níveis**.

### Testes
- Cobertura nova para validação de `damage` / `damageNow` e rejeição de `damage <= 0`.
- Stub de `@minecraft/server` versionado em `tests/stubs/minecraft-server` e referenciado via `file:` no `package.json`, para o ambiente de teste ser reproduzível com `npm install && npm test` (sem embutir `node_modules` no ZIP da API).

### Fora de escopo (como planejado)
- OreDrop 2.0 e redesign do Bridge permanecem para a **v0.8.0**.

---

<a id="v071"></a>
## [0.7.1]

Bug fixes · Contract hardening · Validation fixes · Durability contract corrections · Test coverage improvements.

Versão de **fechamento da fundação** da v0.7 — não adiciona funcionalidades novas nem redesenha sistemas. Objetivo: corrigir inconsistências restantes do contrato da v0.7.0 e deixar a base limpa para a v0.8.0 (OreDrop 2.0).

### Corrigido — `Durability.damageInInventory()`
- **Validação consistente de argumentos** usando o sistema central `validate` (`player`, `item`, `damage`, `options` e campos de `options`). Argumentos inválidos falham imediatamente com `TypeError` descritivo, em vez de serem descobertos só durante a execução posterior.
- **`options.slot` deixa de ignorar os demais filtros.** Quando o consumidor passa `{ slot, nameTag, matchEnchants, matchDurability }`, o item no slot só é aceito se satisfizer **todos** os critérios solicitados. A lógica de correspondência é a mesma usada na busca por inventário.
- Função interna privada de matching (`slotDataMatchesCriteria`) — não exportada — evita duplicação entre o caminho com `slot` e o caminho de busca.
- **Contrato de retorno documentado de forma explícita:**
  - `damage()` / `damageNow()` → `void`
  - `damageInInventory()` → `boolean` (`true` = item correspondente encontrado e aplicação enfileirada/executada; `false` = nenhum item satisfez os critérios)

### Preservado (decisões de design da v0.7.0)
- `Durability.damage()` continua **deferido** por padrão (`MC.system.run`).
- `Durability.damageNow()` continua **imediato/síncrono**.
- Não há configuração global para alternar entre os dois comportamentos.
- `configure()` continua com lifecycle de uma chamada + `reconfigure: true` explícito e validação tudo-ou-nada.
- OreDrop 2.0 e redesign do Bridge **não** foram implementados nesta versão.

### Testes
- Novo `tests/durability.test.js` cobrindo validação de argumentos, seleção por slot com filtros, `nameTag` / `matchEnchants` / `matchDurability`, combinação de critérios e critérios incompatíveis.
- Testes existentes de `configure`, `validate` e `Queue` continuam passando.

---

<a id="v070"></a>
## [0.7.0]

Versão de **fundação do contrato**, não de funcionalidades novas. Ver
`README.md` pra um resumo de impacto e `docs/API.md` pra referência
atualizada. Nenhuma migração dos 4 addons originais foi feita ou é
exigida por esta versão — ver seção "Filosofia" no plano da v0.7.0.

### Alterado — API pública (`index.js`)
- **Fronteira pública agora é só namespace.** Removidos os exports
  soltos (`export * from "./src/..."`) que a v0.6.0 ainda mantinha ao
  lado dos namespaces — a partir de agora `index.js` só exporta
  `Timers, Queue, Players, Inventory, Items, Durability, Blocks,
  OreDrop, Bridge, Conditions, Logger` e `configure`. Qualquer código
  que importava uma função solta (`import { getTimer } from "..."`
  em vez de `Timers.getTimer`) precisa ajustar o import.
- **`state` (config interno) não é mais exportado.** Não havia um
  jeito documentado de usar isso de fora, mas se algum código
  dependia dele pra ler/escrever config diretamente, agora só
  `configure()` existe como porta de entrada.

### Alterado — `configure()` / `config.js` (contrato novo, sem compatibilidade com o formato anterior)
- **`addonName` agora é obrigatório em toda chamada** — `configure({})`
  lança `TypeError`. Removido o valor padrão `"MeuAddon"`: a API nunca
  deve assumir o nome do addon consumidor.
- **`configure()` só pode ser chamado uma vez por padrão.** Uma
  segunda chamada lança erro. Reconfiguração deliberada exige a opção
  explícita `configure(overrides, { reconfigure: true })` — nunca
  acontece silenciosamente.
- **Validação é tudo-ou-nada.** `configure()` valida o objeto inteiro
  de `overrides` (incluindo detectar campos desconhecidos) antes de
  aplicar qualquer mudança — uma configuração parcialmente inválida
  nunca deixa o estado anterior pela metade.
- **Removidos da config global:** `nameSpaces` e os três campos de
  `bridge` (`oreLootComponent`, `dropOresEventId`,
  `achievementEventId`). Não eram configuração global de verdade —
  eram dado específico de UMA funcionalidade (formatação de nome de
  item; canais default do Bridge). Agora vivem como constantes locais
  nos módulos donos dessas funcionalidades
  (`src/items/items.js`, `src/integration/bridge.js`).
  - Se seu addon dependia da tabela de `nameSpaces` pra formatar nome
    de item de outro addon, veja `Items.registerNameSpace(prefix,
    replacement)` (novo, mínimo — base pro sistema completo de
    namespaces/Bridge da v0.8.0).
  - Os atalhos de `Bridge` (`broadcastOreDrops`,
    `subscribeOreDropRegistrations`, `subscribeOreDropRegistry`,
    `publishOreDropRegistry`, `broadcastAchievements`) continuam
    funcionando com os MESMOS ids de canal de antes — só não são mais
    configuráveis via `configure()`.
- **`features`** (novo campo, ainda vazio nesta versão): reservado pra
  flags internas da API quando forem realmente necessárias.

### Alterado — `Durability` (troca de nomes, sem alias de compatibilidade)
- `damageDurability(...)` → `Durability.damage(...)` (deferido, padrão)
- `damageDurabilitySync(...)` → `Durability.damageNow(...)` (síncrono)
- `inventoryDurability(...)` → `Durability.damageInInventory(...)`
- Comportamento de cada uma não mudou — só o nome exportado.

### Alterado — `Queue`
- **`Queue.enqueue(task)` agora valida `task` na hora da chamada** —
  uma task que não é função lança `TypeError` imediatamente, em vez
  de entrar na fila e falhar silenciosamente (engolida pelo
  try/catch do loop) num tick posterior.
- **Removidos os aliases `enqueueRunTask`/`enqueueBlockTask`** (nomes
  usados no MoreOres/MoreEquipments/Remaster). `Queue.enqueue` e
  `Queue.pendingCount` são a API pública única da Queue.

### Corrigido
- **`Items.silkTouchDrop()` não expõe mais a instância cacheada.**
  Retornava o `ItemStack` guardado em `silkTouchCache` direto —
  qualquer mutação feita por quem chamava (`stack.amount = 5`, etc)
  corrompia a mesma instância que a próxima chamada com o mesmo `id`
  ia devolver. Agora retorna `item.clone()`.
- **`validate`: `number` só aceita valores finitos.** Antes,
  `typeof value === "number" && !Number.isNaN(value)` deixava passar
  `Infinity`/`-Infinity` (tecnicamente `typeof "number"`, mas
  inutilizáveis em qualquer lógica de min/max, contagem, delay em
  ticks). Agora usa `Number.isFinite(value)`.

### Adicionado
- **`Items.registerNameSpace(prefix, replacement)`** — base mínima
  pro sistema de formatação de nome por namespace (ver seção
  `configure()` acima). Um namespace desconhecido nunca quebra
  `formatNameId()` nem é formatado silenciosamente como se fosse
  conhecido — loga um aviso (`Logger.warn`) e cai num fallback seguro.
- **Validação consistente nos argumentos públicos** de `Timers`
  (`hasTimer`, `getTimer`, `setTimer`, `tryConsumeTimer`, `clearTimer`,
  `clearTimersFor`, `setTickTimeout`), `Players` (`getUID`,
  `ensureUID`, `playerFromUID`, `playerFromName`), `Inventory`
  (argumento `player` nas funções públicas) e `Blocks`
  (`getDimensionLayer`, `clampToLayer`, `transformBlockPreserveState`,
  `canTransformByTopClear`) — usando o sistema central de
  `validate.js` em vez de deixar cada módulo assumir silenciosamente
  que os argumentos estavam certos.
- **`validate.js`: tipo `"object"` aceita `{ freeform: true }`** —
  pula a checagem de `fields` pra quando ainda não existe um schema
  fixo real pros valores (usado por `state.features`).
- **Suite de testes de contrato** (`tests/*.test.js`, `node --test`)
  cobrindo `validate` (todos os tipos + casos inválidos + caminho de
  erro), `configure` (obrigatoriedade de `addonName`, chamada única,
  reconfigure explícito, tudo-ou-nada), `Conditions` (comportamentos
  já existentes) e `Queue` (validação imediata, execução,
  `pendingCount`). Inclui um stub mínimo de `@minecraft/server` em
  `node_modules/` só pra permitir rodar os módulos fora do runtime de
  script do Bedrock — não simula comportamento de jogo.

### Documentado (sem mudança de comportamento)
- **`Items.generateShortId()`**: docstring deixa explícito que NÃO
  garante unicidade — nunca foi um gerador de UID de verdade, só não
  tinha esse aviso por escrito.
- **`Inventory.getInventorySlotData()`**: contrato documentado como
  somente-leitura (não é uma cópia defensiva nem um snapshot
  congelado) — mutar o Map retornado corrompe o cache sem refletir no
  inventário de verdade. Comportamento não mudou, só ficou explícito.
- **`Players.getUID()`**: docstring deixa claro que o UID é um
  identificador PERSISTENTE de gameplay, não um mecanismo
  criptográfico.
- **`Durability.damage()`**: reforçado na docstring que é deferido
  por padrão (soma dois atrasos se chamado de dentro de uma task já
  enfileirada — use `damageNow` quando o contexto já for seguro).

### Não fazer (fora do escopo desta versão, de propósito)
Sem redesign de `Conditions`, `Queue` (além da validação imediata),
`Timers`, `Players`, `Inventory` (cache), `Items` (além dos dois fixes
acima), `Blocks`, `OreDrop` (a grande refatoração pra `OreDrop.System`
fica pra uma versão específica) e `Bridge` (o hardening do lifecycle
de listeners, com `unsubscribe()`, fica pra a versão de hardening do
Bridge). Nenhuma migração de MoreOres/MoreEquipments/Remaster/Meritum
foi feita.

<a id="v060"></a>
## [0.6.0]

### Reformado
- **`Bridge` deixou de ser dois canais fixos pra virar uma primitiva
  genérica.** Antes da v0.6.0, `Bridge` só sabia falar duas
  "linguagens" cravadas no código — drop de minério
  (`dropOresEventId`) e conquista (`achievementEventId`) — cada uma
  com seu próprio `scriptEvent` id vindo de `config.bridge`. Um addon
  com uma necessidade nova (ex: sincronizar receitas customizadas
  entre dois addons) não tinha como reaproveitar nada: teria que
  reescrever o mesmo boilerplate de `sendScriptEvent`/
  `scriptEventReceive` na mão. Agora existe uma camada genérica por
  baixo de tudo — `broadcastOnChannel`/`subscribeToChannel` (mensagem
  avulsa; `channel` é só uma string escolhida por quem chama, não
  precisa existir em `config.bridge`) e
  `publishChannelRegistry`/`subscribeChannelRegistry` (registro
  sincronizado, com pedido de reenvio embutido). Qualquer addon pode
  criar seu próprio canal sem tocar em `config.js` nem em
  `bridge.js`.
- **`broadcastOreDrops`, `subscribeOreDropRegistrations`,
  `subscribeOreDropRegistry` e `broadcastAchievements` continuam com
  as MESMAS assinaturas de antes** — agora são atalhos pré-configurados
  (usando os ids de `config.bridge` como `channel`) construídos em
  cima da camada genérica. Nenhum código que já usava essas funções
  precisa mudar.

### Adicionado
- **`Bridge.requestChannelResync(channel)` / `respondToChannelResync(channel, getSnapshot)`.**
  Resolvem a corrida clássica de pub/sub identificada no uso real do
  sistema: `scriptEvent` não guarda histórico, então se o Addon C só
  assina um canal DEPOIS do Addon A já ter feito um broadcast único
  (ex: no próprio `worldLoad`, cuja ordem entre packs diferentes não
  é garantida), a mensagem de A já passou e se perde pra sempre. Com
  essas duas funções, quem assina pede reenvio na hora, e quem
  publica responde a esse pedido a qualquer momento — não só uma vez,
  no load.
- **`Bridge.publishChannelRegistry(channel, getSnapshot)` /
  `subscribeChannelRegistry(channel, onData)`.** Combinam as funções
  acima com `broadcastOnChannel`/`subscribeToChannel` — o par
  "publicador"/"assinante" pronto pra qualquer registro sincronizado
  entre addons, independente de quem carrega/assina primeiro.
- **`Bridge.publishOreDropRegistry()`.** O lado publicador que faltava
  pro registro universal de `OreDrop`: usa `publishChannelRegistry`
  com `OreDrop.getAllOreDrops()` como snapshot. Combinado com
  `subscribeOreDropRegistry()` (que agora usa
  `subscribeChannelRegistry` por baixo dos panos), o cenário
  "Addon C lê os minérios que Addon A e Addon B registraram" funciona
  não importa a ordem de carregamento dos três.
- **`OreDrop.getAllOreDrops()`.** Snapshot raso de todo o registro
  (`Record<string, dropConfig>`), pronto pra serializar e publicar via
  `Bridge.publishChannelRegistry`/`publishOreDropRegistry`.
- **`examples/oreRegistry.example.js` reescrito** pra simular os três
  addons (A publica ruby, B publica mithril, C assina depois de
  ambos e ainda assim recebe os dois) e mostrar o canal genérico
  avulso.

### Descartado (considerado e revertido ainda na v0.5.0, antes do lançamento)
- **Auto-handling global de `playerBreakBlock`.** Chegou a existir uma
  versão opt-in (`configure({ oreDrop: { autoBreakHandling: true } })`)
  em que a própria API assinava o evento de quebra e dropava sozinha
  pra qualquer bloco registrado. Removida antes do lançamento: cada
  addon carrega sua **própria cópia** desta API (não é uma dependência
  compartilhada instalada uma vez), então o `registry` de cada cópia é
  isolado — mas `playerBreakBlock` é um evento **global** do
  Minecraft, ouvido por todos os packs carregados no mundo. Se dois
  addons registrassem o mesmo `blockId` (exatamente o cenário de
  compatibilidade cross-addon que este sistema existe pra viabilizar)
  e ambos tivessem auto-handling ligado, o drop sairia em dobro — em
  N, se N addons registrarem o mesmo bloco. A quebra de bloco continua
  100% manual — `registerOreDrop`/`getOreDrop` só existem pra
  centralizar a config, não pra disparar o drop sozinhos.

### Limitações conhecidas da Script API (Bedrock)
- `system.sendScriptEvent(id, ...)` exige `id` no formato
  `"namespace:nome"` (lança `NamespaceNameError` se não tiver
  namespace, ou se o namespace for reservado) — por isso o canal de
  "pedido de reenvio" é derivado colando um sufixo no NOME
  (`"addon:coisa"` → `"addon:coisa_resync_request"`), nunca
  adicionando um segundo `:`.
- Não existe um evento "bloco de outro addon foi registrado" nativo —
  a detecção de blocos de terceiros depende de `scriptEvent`
  (`Bridge`) ou de sondagem de custom component
  (`discoverBlockLootParams`, já existente desde v0.3.0); não há como
  a API "descobrir" sozinha todo `blockId` que existe no mundo.
- `new MC.ItemStack(typeId, amount)` lança se `typeId` não for
  resolvível (addon do item não carregado, id digitado errado). Isso
  já era tratado com segurança pela `taskQueue` (erro de uma task é
  pego e logado, sem derrubar a fila) — `OreDrop.registerOreDrop` não
  adiciona validação própria de existência porque a Script API não
  oferece um jeito de checar um `typeId` sem tentar de fato
  instanciá-lo.
- Não há como um script saber, de dentro da própria API, se OUTRO
  addon carregado no mesmo mundo também está usando sua própria cópia
  da Athan213-API para o mesmo `blockId` — é justamente por essa falta
  de visibilidade cross-pack que o auto-handling global foi descartado
  em vez de contornado (ver acima).

<a id="v050"></a>
## [0.5.0]

### Adicionado
- **`OreDrop.registerOreDrop(blockId, dropConfig)` / `unregisterOreDrop(blockId)` /
  `getOreDrop(blockId)` / `hasOreDrop(blockId)`.** Registro universal de
  drops de minério, num `Map<blockId, dropConfig>` em memória (lookup
  O(1) por `typeId`, sem varrer nada a cada tick). `blockId` pode ser
  de **qualquer** namespace/addon (`"otheraddon:mythril_ore"`,
  `"minecraft:iron_ore"`, etc.) — a API não presume dono nenhum.
  `dropConfig` é **o mesmo formato de `param`** que `oreSystem` já
  aceitava (`item`, `condition`, `quantity`, `xp_reward`,
  `fortune_use`); validado com a mesma linguagem de erro de sempre
  (`TypeError` com o campo e o motivo exatos), incluindo `blockId`
  vazio/inválido. `item` pode pertencer a um addon totalmente
  diferente do bloco — só precisa ser um `typeId` que o Minecraft
  consiga resolver no mundo carregado.
- **`OreDrop.oreSystem(player, block, param?)` com `param` opcional.**
  Se omitido, procura sozinha `OreDrop.getOreDrop(block.typeId)`; sem
  registro, retorna `undefined` sem fazer nada — bloco não registrado
  nunca é afetado. Chamadas que já passam `param` explícito (todo
  código pré-v0.5.0) continuam idênticas; puramente aditivo, nenhuma
  assinatura mudou.
- **`Bridge.subscribeOreDropRegistrations(target)` aceita função.**
  Além do `target` objeto de sempre (inalterado), agora também aceita
  uma função `(data) => void`, chamada com o mapa inteiro recebido por
  mensagem — usado por baixo dos panos pela função abaixo.
- **`Bridge.subscribeOreDropRegistry()`.** Atalho que liga a Bridge
  direto no `Map` de `OreDrop`: cada entrada de um `broadcastOreDrops`
  recebido vira um `OreDrop.registerOreDrop(blockId, dropConfig)`
  automático. Registro remoto inválido é logado e ignorado (não
  derruba os outros nem o listener) — permite que addons externos
  (inclusive um que não usa a Athan213-API) anunciem seus próprios
  minérios via `scriptEvent` sem acoplamento direto com quem consome.
- **`examples/oreRegistry.example.js`**, novo exemplo cobrindo os três
  cenários: minério do próprio addon, minério de outro addon dropando
  item de um terceiro, e registro remoto via `Bridge` — todos usando o
  handler manual de `playerBreakBlock` de sempre, só com
  `registerOreDrop`/`getOreDrop` no lugar de espalhar a config em
  vários pontos do código.

### Considerado e descartado nesta mesma versão
- **Auto-handling global de `playerBreakBlock`.** Chegou a existir uma
  versão opt-in (`configure({ oreDrop: { autoBreakHandling: true } })`)
  em que a própria API assinava o evento de quebra e dropava sozinha
  pra qualquer bloco registrado. Removida antes do lançamento: cada
  addon carrega sua **própria cópia** desta API (não é uma dependência
  compartilhada instalada uma vez), então o `registry` de cada cópia é
  isolado — mas `playerBreakBlock` é um evento **global** do
  Minecraft, ouvido por todos os packs carregados no mundo. Se dois
  addons registrassem o mesmo `blockId` (exatamente o cenário de
  compatibilidade cross-addon que este sistema existe pra viabilizar)
  e ambos tivessem auto-handling ligado, o drop sairia em dobro — em
  N, se N addons registrarem o mesmo bloco. Descartado em vez de
  restringido, porque nenhum campo de escopo por bloco resolveria a
  raiz do problema (o conflito é entre COPIAS DA API, não dentro de
  uma só). A quebra de bloco continua 100% manual — `registerOreDrop`/
  `getOreDrop` só existem pra centralizar a config, não pra disparar o
  drop sozinhos.

### Limitações conhecidas da Script API (Bedrock)
- Não existe um evento "bloco de outro addon foi registrado" nativo —
  a detecção de blocos de terceiros depende de `scriptEvent`
  (`Bridge`) ou de sondagem de custom component
  (`discoverBlockLootParams`, já existente desde v0.3.0); não há como
  a API "descobrir" sozinha todo `blockId` que existe no mundo.
- `new MC.ItemStack(typeId, amount)` lança se `typeId` não for
  resolvível (addon do item não carregado, id digitado errado). Isso
  já era tratado com segurança pela `taskQueue` (erro de uma task é
  pego e logado, sem derrubar a fila) — `OreDrop.registerOreDrop` não
  adiciona validação própria de existência porque a Script API não
  oferece um jeito de checar um `typeId` sem tentar de fato
  instanciá-lo.
- Não há como um script saber, de dentro da própria API, se OUTRO
  addon carregado no mesmo mundo também está usando sua própria cópia
  da Athan213-API para o mesmo `blockId` — é justamente por essa falta
  de visibilidade cross-pack que o auto-handling global foi descartado
  (ver acima) em vez de contornado.

<a id="v040"></a>
## [0.4.0]

### Adicionado
- **`Conditions` (`src/core/conditions.js`), módulo novo.** Condições
  genéricas e compostas (`and`/`or`/`not`), pra uso tanto dentro da
  própria API quanto no projeto que a importa. Uma condição é só uma
  função `(target) => boolean`, então `and`/`or`/`not` funcionam com
  qualquer tipo de alvo — o módulo em si não é acoplado a item.
  - Matchers concretos incluídos (foco inicial: `ItemStack`, o caso de
    uso real que já existia espalhado pela API):
    `itemTypeId`, `itemTag` (com `mode: "any" | "all"`), `itemNameTag`,
    `itemAmount`, `itemDurabilityFraction`, `itemEnchant`. Mais um
    escape hatch, `custom(predicate)`.
  - `OreDrop.oreSystem` (e `getOreDropPreview`, ver abaixo) agora usam
    `Conditions.itemTag` internamente pra checar `condition.tags` da
    picareta, em vez de repetir a mesma checagem manual — comportamento
    idêntico (lista vazia = qualquer picareta serve), sem mudança de
    assinatura.
  - Exposto só como namespace em `index.js` (`Conditions.and(...)`,
    não achatado com `export *`) — nomes como `and`/`or`/`matches` são
    genéricos demais pra soltar no escopo global da API.
- **`Inventory.clearItems(player, itemId, options?)`.** Equivalente ao
  `/clear` vanilla, chamável de dentro de um sistema. Aceita um `itemId`
  único ou um array (soma pro total, igual `getItemCount`),
  `options.amount` (quantidade total a remover, somando slots/stacks —
  omitido remove tudo que bater) e `options.conditions` (filtro
  adicional via `Conditions`). Lê/escreve direto no `container` num
  único loop e resincroniza o cache com UM `rescanInventory` no fim
  (mais barato que passar cada slot por `setInventorySlot`, e seguro
  porque a decisão de remover é tomada e aplicada na mesma leitura, sem
  uma janela de corrida entre ler e escrever). Retorna a quantidade
  efetivamente removida.
- **`Timers.clearTimer(target, key)`.** Limpa um único timer específico,
  sem afetar os outros timers do mesmo alvo — diferente de
  `clearTimersFor`, que apaga todos de uma vez. Retorna `true`/`false`
  conforme havia ou não um timer pra limpar.
- **`OreDrop.getOreDropPreview(player, param)`.** Calcula (sem spawnar
  nada) o item e o XP que `oreSystem` geraria pros mesmos argumentos —
  útil pra UI/tooltip de loot esperado. Reaproveita a mesma lógica de
  decisão de `oreSystem` (picareta/tag, Silk Touch, sorteio de
  quantidade/Fortune/XP); os mesmos casos que fariam `oreSystem` não
  dropar nada (`creative_mode`, sem picareta válida, Silk Touch) também
  não geram preview aqui. Não é determinístico entre chamadas (cada
  sorteio de `Math.random()` é independente) — é estimativa, não "o
  que vai ser dropado exatamente". Não altera o retorno de `oreSystem`
  (compatibilidade preservada).
- **`Logger` (`src/core/logger.js`), módulo novo.** Log centralizado da
  API (`debug`/`info`/`warn`/`error`), controlável globalmente via
  `configure({ debug: { enabled, level } })` (novo campo em
  `config.js`, padrão `{ enabled: false, level: "warn" }` — mesmo
  comportamento visível de antes da v0.4.0). `debug`/`info` só aparecem
  com `enabled: true`; `warn`/`error` sempre respeitam só `level`
  (continuam visíveis mesmo com `enabled: false`). Os `console.warn`/
  `console.error` que estavam espalhados em `bridge.js` e
  `taskQueue.js` (cada um com seu prefixo manual) agora passam por
  aqui. Exposto só como namespace em `index.js` (`Logger.warn(...)`),
  pelo mesmo motivo de `Conditions`.
- **`src/core/validate.js`, módulo novo.** `validateValue`/`fail` (o
  validador de schema que já existia, privado, dentro de `config.js`)
  extraídos pra cá, mais `assert`/`isNonEmptyString`/
  `isStringOrStringArray` — pra reaproveitar a mesma linguagem de erro
  ("TypeError com o campo e o motivo exatos") na validação de
  argumentos de outros métodos públicos, não só `configure()`.
  `config.js` importa daqui agora; nenhuma mudança de comportamento
  pra quem já usa `configure()`.

### Melhorado
- **Validação de argumentos em métodos públicos que recebem
  objetos de opções** — mesmo estilo de erro de `configure()`
  (`TypeError` com o campo e o motivo exatos), aplicada aos pontos de
  maior risco de erro de digitação/tipo errado: `OreDrop.oreSystem` e
  `OreDrop.getOreDropPreview` (todo o `param`), `Inventory.clearItems`
  (`itemId`/`options`), `Inventory.setInventorySlot` (`slot`),
  `Bridge.discoverBlockLootParams` (`blockIds`/`componentName`), e os
  construtores de `Conditions`. Escopo deliberadamente contido — não
  foi adicionada validação em todo método público da API, só onde o
  objeto de opções é grande o bastante pra um erro de digitação passar
  despercebido até o módulo tentar usar o campo errado.
- **`TaskQueue` — `Array.shift()` trocado por índice de leitura
  (`head`).** `shift()` remove o primeiro elemento de um array
  recolocando todos os restantes um índice pra trás — O(n) por
  chamada, não O(1). Numa fila que cresce muito (ex: quebrar uma área
  grande de blocos, cada um enfileirando vários drops), cada dequeue
  pagava esse custo contra o tamanho da fila inteira, competindo com o
  próprio `perTick` que existe pra limitar o trabalho por tick. Agora
  o dequeue é `queue[head++]` (O(1) de verdade); o espaço já consumido
  à esquerda de `head` é descartado de uma vez (`slice`) só quando
  cresce além de um limite interno, em vez de a cada chamada — o custo
  de compactar fica raro e amortizado, não pago em toda dequeue.
  `enqueue`/`pendingCount` continuam com a mesma assinatura.

### Corrigido
- **`Bridge.discoverBlockLootParams` — bloco podia ficar preso no tipo
  trocado se algo lançasse no meio da sondagem.** A função troca o
  bloco sob o jogador pra cada id sondado e restaura o tipo original
  no fim — mas essa restauração (`block.setType(originalType)`) ficava
  dentro do MESMO `try` que envolvia a leitura. Se algo lançasse ali
  (chunk descarregado no meio, bloco invalidado, ou a própria
  restauração falhando) o `catch` externo resolvia a Promise sem
  nunca chegar a restaurar — deixando um bloco errado no mundo do
  jogador que por acaso estava online na hora da sondagem, sem log
  nenhum indicando isso. A restauração agora roda num `finally`
  dedicado ao redor do loop de sondagem, então acontece mesmo se
  qualquer iteração lançar; se a própria restauração falhar, isso
  agora é logado (antes seria engolido pelo catch externo genérico).

---

<a id="v030"></a>
## [0.3.0]

### Corrigido
- **`Inventory.setInventorySlot` — duplicação de item por condição de
  corrida.** O cache trata `playerInventoryItemChange` como fonte de
  verdade sobre o que tem em cada slot, mas não tinha proteção nenhuma
  pro caso comum de um jogador mover um item de um slot pra outro no
  mesmo tick em que algum sistema consumidor: (1) lê o cache via
  `getInventorySlotData` pra decidir se muta um item (ex: reparar
  durabilidade, aplicar encantamento automático), (2) muta o item
  baseado nesse snapshot, e (3) escreve de volta com
  `setInventorySlot`. Se o evento que atualizaria o cache pro slot
  "esvaziado"/trocado ainda não tivesse sido processado no passo (1),
  a escrita do passo (3) caía no slot antigo — que já estava vazio ou
  com outro conteúdo de verdade no container — **recriando o item
  ali**. Identificado indiretamente via o Repair Ring do MoreMagic:
  mesmo um consumidor "correto" (só escreve quando muda algo de
  verdade) ficava exposto à janela de corrida, então o problema era
  da API, não de como ela era consumida.
  - `setInventorySlot` agora confere o item **ao vivo** que está de
    fato no slot (uma leitura de um único slot, não um re-scan do
    container) contra o que o cache achava que estava lá — typeId,
    amount, nameTag, durabilidade e encantamentos — antes de
    confiar na escrita. Se bater, escreve normalmente (sem mudança
    perceptível no caso comum). Se não bater, a leitura em cache
    estava desatualizada pra esse slot: a escrita é recusada, o
    cache é ressincronizado com o item ao vivo, e a função retorna
    `false` em vez de `true`.
  - **Mudança de comportamento:** `setInventorySlot` já podia
    retornar `false` (jogador sem componente de inventário), mas
    agora também retorna `false` nesse novo caso de escrita recusada.
    Qualquer consumidor que dependa da escrita ter realmente
    acontecido — inclusive o Repair Ring do MoreMagic — precisa
    checar o retorno; antes disso o valor de retorno podia ser
    ignorado com segurança na prática.
  - `examples/inventory.example.js` (`renameFirstItem`) atualizado
    pra refletir o novo retorno.
- **`Durability` — mesma classe de corrida reaberta por escrita
  direta no container.** `applyDurabilityDamage` escrevia via
  `container.setItem(itemSlot, item)` cru, ignorando o cache de
  `Inventory` por completo — o que (a) deixava o cache desatualizado
  até o evento `playerInventoryItemChange` chegar, e (b) no caminho
  padrão (`damageDurability`, deferido em `system.run`), alargava a
  janela de corrida pra um tick inteiro em vez de "mesmo tick", já
  que o slot é decidido antes do adiamento mas a escrita só acontece
  depois — tempo de sobra pro jogador mover a ferramenta de lugar.
  - `applyDurabilityDamage` agora escreve via `Inventory.setInventorySlot`
    quando `itemSlot` é um índice do inventário, herdando de graça a
    checagem de staleness acima — se o slot mudou nesse meio-tempo, a
    escrita é recusada (e o som de quebra não toca) em vez de cair
    em cima do item errado. O branch de equipamento (`equippable`)
    não tem cache pra comparar contra, então continua escrevendo
    direto, como antes.
- **`OreDrop.oreSystem` — `quantity: [min, max]` não sorteava
  uniforme.** A fórmula (`Math.max(min, Math.random() * max)`)
  "empacava" o resultado exatamente em `min` sempre que
  `Math.random() * max` caía abaixo dele — com `[1, 3]`, por exemplo,
  isso acontecia ~33% das vezes — concentrando drops
  desproporcionalmente no valor mínimo em vez de distribuir
  uniformemente no intervalo. Trocado por
  `min + Math.random() * (max - min)`.

### Melhorado
- **`OreDrop.oreSystem` passou a usar a `taskQueue` da própria API**
  (`Queue.enqueue`) pra espalhar o spawn de itens e orbes de XP, em
  vez de um `MC.system.run()` por unidade dropada num loop. Antes,
  mesmo sem travar o tick atual, os spawns agendados tendiam a rodar
  todos juntos no tick seguinte (é o que `system.run` faz — adia pro
  próximo tick, não espalha por vários); com fortune alto ou XP
  generoso isso podia concentrar picos de spawn. Agora o ritmo
  respeita `state.taskQueue.perTick`, igual o resto da API já fazia.

<a id="v020"></a>
## [0.2.0]

### Adicionado
- **Módulo `Inventory`** (`src/player/inventory.js`) — cache de
  inventário por jogador, portado do Meritum Engine v1.2
  (`core/utils.js`, seção "Inventory Cache"). Mantido incrementalmente
  via `playerInventoryItemChange`, em vez de re-escaneado por inteiro
  a cada checagem.
  - Novo: **plug-and-play** — o módulo original exigia que quem
    importasse (`engine.js` do Meritum) se inscrevesse manualmente em
    `playerInventoryItemChange` e `playerLeave` pra manter o cache em
    dia e limpar memória. Aqui isso acontece sozinho ao importar,
    igual `Timers` e `Players` já faziam.
  - Novo: `getItemCount(player, itemId | itemId[])` e
    `hasItems(player, itemId | itemId[], min)` — generalizados a
    partir de helpers que existiam soltos e privados dentro do loop de
    conquistas do Meritum (`getItemCountInInventory`/
    `hasSpecificTypeCount`), agora expostos como parte pública da API.
  - Corrigido: o campo de durabilidade por slot era calculado errado
    na origem (`durabilityFraction`) — a variável começava em `1`
    (sugerindo fração de 0 a 1, como o próprio comentário original
    dizia), mas o cálculo real fazia `maxDurability - damage`, ou
    seja, durabilidade **restante em pontos absolutos**, não uma
    fração. Um item sem componente de durabilidade virava `1`
    (correto), mas um item com durabilidade real quase quebrada podia
    retornar um valor maior que esse `1` mesmo quase destruído (ex:
    `10` de `1561` pontos restantes numa picareta de diamante) —
    invertendo o resultado esperado de qualquer checagem tipo
    "durabilidade mínima: 0.5".
  - Substituído: `durabilityFraction` (número solto) virou `durability`
    (objeto `{ damage, max, remaining, fraction }`, ou `null` se o item
    não tem durabilidade) — `fraction` já vem com o cálculo corrigido
    acima, e os valores brutos (`damage`/`max`/`remaining`) ficam
    disponíveis pra quem preferir trabalhar com eles direto em vez da
    fração normalizada.
  - Novo: `slotData` ganhou campos brutos adicionais —
    `maxAmount`, `nameTag`, `keepOnDeath`, `lockMode`.
  - Novo: `slotData.itemStack` — o `ItemStack` em si, disponível
    direto no cache. Na versão original nenhum campo do cache expunha
    o item de verdade, só valores derivados; qualquer sistema que
    precisasse do `ItemStack` tinha que escanear o container de novo
    ignorando o cache.
  - Novo: `setInventorySlot(player, slot, itemStack | null)` — escreve
    um item no inventário de verdade e atualiza o cache na mesma
    chamada, em vez de depender só do round-trip do evento
    `playerInventoryItemChange` (que deixa uma janela, mesmo que
    dentro do mesmo tick, com o cache desatualizado em relação ao
    inventário real).
  - Novo: re-scan defensivo automático no `playerSpawn` (respawn) —
    a documentação oficial do `playerInventoryItemChange` só garante
    que ele dispara "quando um item é adicionado ou removido do
    inventário", sem detalhar remoção em massa (morte, itens
    dropados de uma vez) especificamente. `/clear` passa pelo mesmo
    caminho de qualquer remoção normal e é coberto sem problema; a
    morte é o caso sem garantia documentada, então o cache se
    corrige sozinho a cada respawn, independente do evento ter
    coberto 100% da sequência de morte ou não.
- `examples/inventory.example.js` — exemplo de uso do módulo novo,
  incluindo leitura de durabilidade/`itemStack` por slot e escrita via
  `setInventorySlot`.

### Adicionado — `configure()`
- **Validação de schema** em `configure()` — cada campo passado é
  conferido (tipo, obrigatoriedade de não-vazio, intervalo numérico,
  nome de campo reconhecido) antes de qualquer coisa ser aplicada.
  Falha em qualquer campo lança `TypeError` com o caminho exato e o
  motivo, e nada da chamada é aplicado (nem os campos que estavam
  corretos) — evita configuração parcialmente inválida silenciosa,
  que só ia aparecer como sintoma estranho horas depois, longe de
  onde `configure()` foi chamado.

### Melhorado — `Durability.inventoryDurability`
- Passou a usar o cache de `Inventory` por baixo, em vez de escanear
  o container do zero a cada chamada.
- **Critérios opcionais de comparação** (`options.slot`,
  `options.nameTag`, `options.matchEnchants`, `options.matchDurability`)
  pra desambiguar entre itens do mesmo `typeId` — a versão original
  sempre pegava o primeiro item daquele tipo por ordem de slot, mesmo
  quando havia mais de um na mochila (ex: duas picaretas de diamante
  com desgaste/encantamento diferentes), sem forma de indicar qual
  delas era a certa.
- `options.sync` — escolhe `damageDurabilitySync` em vez da versão
  deferida sem precisar chamá-la manualmente depois de achar o slot.
- Passou a retornar `boolean` (achou/aplicou ou não), em vez de nada.

### Revisado — `Timers.setTickTimeout`
- Reimplementado sobre `system.runTimeout`/`system.clearRun` (nativo),
  em vez do `system.run` recursivo original — que reagendava a si
  mesmo uma vez por tick até o prazo acabar. Sem bug de comportamento
  (o timing batia certo), mas desnecessariamente caro pra timeouts
  longos: um timeout de 10 minutos registrava 12000 callbacks em
  sequência em vez de um agendamento só. O comentário original que
  justificava evitar `system.runTimeout` ("nem toda versão da API
  tem") não se aplica mais ao alvo desta API.

### Alterado
- **Reorganização de pastas**: `core/` (tudo solto numa pasta só) virou
  `src/`, dividido por domínio:
  - `src/scheduling/` — `timers.js`, `taskQueue.js`
  - `src/player/` — `identity.js` (renomeado de `players.js`),
    `inventory.js` (novo)
  - `src/items/` — `items.js`, `durability.js`
  - `src/world/` — `blocks.js`, `oreDrop.js`
  - `src/integration/` — `bridge.js`
  - Não muda nada pra quem só importa de `index.js` — é reorganização
    interna.

<a id="v010"></a>
## [0.1.0] — Primeira versão

Consolidação inicial da lógica repetida entre **MoreOres v4.0**,
**MoreEquipments v4.2**, **The Ultimate's Remaster v4.2** e **Meritum
Engine v1.2** — de "cada projeto com sua cópia de `hub.js`" pra uma
API única com `configure()` central.

### Adicionado
- `index.js` como ponto de entrada único, com export por namespace
  (`Timers`, `Players`, `Queue`, `Items`, `Durability`, `OreDrop`,
  `Blocks`, `Bridge`) e também "achatado" (nomes soltos).
- `configure()` central em `config.js` — os módulos leem de um `state`
  compartilhado em vez de cada projeto reimplementar seu próprio
  `config.js`.
- Cache de jogador trocado de nome pra **UID persistente**
  (`Players.ensureUID`/`getUID`/`playerFromUID`), trazido do Meritum
  Engine v1.2. Nome de jogador pode mudar (rename de conta
  Xbox/Microsoft); UID não. `playerFromName` continua disponível pra
  UI, mas deixou de ser o jeito recomendado de guardar referência
  persistente.
- Módulos passaram a se usar entre si (`Bridge` usa `Blocks` pra achar
  um bloco de sondagem válido dentro da camada certa da dimensão), em
  vez de cada um reimplementar sua própria versão de "calcular
  yDown/yUp".
- **Auto-registro nos eventos de ciclo de vida.** `Players` e `Timers`
  passaram a assinar `playerSpawn`/`playerLeave` sozinhos ao serem
  importados — nenhum projeto precisa lembrar de "não esquecer de
  limpar o cache".

### Corrigido
Bugs herdados dos 4 projetos originais, resolvidos ao consolidar a
lógica na API:
- **`getTimer` bloqueando a primeira ação** (Remaster) — a versão
  antiga inicializava o timer já na primeira leitura de `getTimer`,
  fazendo a primeira ação real do jogador ser bloqueada.
- **`tagFromParams` com checagem de string vazia sempre falsa**
  (MoreEquipments) — a checagem original `!string === ""` sempre
  avaliava falso por precedência de operadores; virou `prefix === ""`.
- **Namespace `"theUltimate:"` morto** (MoreOres/MoreEquipments) —
  nunca batia com o namespace real dos itens (`the_ultimate:`) nas
  tabelas de lore/UI; centralizado e corrigido em `config.js` →
  `nameSpaces`.
- **Sondagem de drop de minério falhando em silêncio** se o
  `worldLoad` disparasse sem nenhum jogador online (comum em servidor
  dedicado subindo do zero) — `Bridge.discoverBlockLootParams` agora
  espera um `playerSpawn` de verdade em vez de falhar quieta.
- **Risco de condição de corrida em `damageDurability`** quando
  chamada de dentro de uma task já enfileirada — `Durability` passou a
  expor `damageDurabilitySync` como alternativa imediata.
- **Nome confuso: `generateUID`** (Remaster) — gerava um ID curto
  qualquer, sem relação com jogador. Virou `Items.generateShortId`,
  deixando `UID` reservado só pro sistema de identidade persistente de
  jogador (`Players`).
