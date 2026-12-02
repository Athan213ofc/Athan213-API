# SPEC — Athan213-API

Decisões de design e contratos por módulo. Não é tutorial (para isso,
`API.md`); descreve **por que** cada contrato tem a forma que tem e quais
limites técnicos são conhecidos.

## Índice

- [Princípios gerais](#princípios-gerais)
- [configure()](#configure)
- [Logger](#logger)
- [Conditions](#conditions)
- [Timers](#timers)
- [Queue](#queue)
- [Players](#players)
- [Inventory e Durability](#inventory-e-durability)
- [Items e Blocks](#items-e-blocks)
- [OreDrop](#oredrop)
- [Bridge](#bridge)
- [Registries](#registries)
- [Estabilidade do contrato](#estabilidade-do-contrato)

---

## Princípios gerais

- **Entrada pública:** `configure` + os namespaces exportados por
  `index.js`. `state`, `isConfigured`, `validate.js` e os helpers internos
  não são públicos.
- **Todo módulo é `Object.freeze`**, em cada nível de aninhamento.
- **Erros de uso são `TypeError`**, no formato
  `<Namespace>.<método>(): "<campo>" <motivo>, recebido: <tipo>`, e a
  validação é sempre imediata (na chamada), nunca adiada até o valor ser
  usado. `validate.js` tem dois estilos e uma única função de falha:
  `validateValue`/schema recursivo (usado por `configure()`) e `assert`
  (checagens pontuais). Nenhum módulo formata mensagem de erro por conta
  própria.
- **Erro vindo de dado externo** (callback de usuário, payload de outro
  addon) é isolado: logado e descartado sem derrubar o listener nem as
  demais entradas.
- **Sentinelas deliberados** (ausência ≠ erro):

  | API | Ausência | Motivo |
  |---|---|---|
  | `OreDrop.System.get` | `undefined` | Consulta; nunca cria |
  | `Timers.for(target).get` | `Infinity` | A primeira chamada de um debounce sempre passa o threshold |
  | `Items.silkTouchDrop` | `false` | Id inválido |
  | `Items.getComponent` / `Blocks.getComponent` | `undefined` | Componente ou parâmetros ausentes |

- **Mutabilidade:** `OreDrop.System.get`/`all` devolvem cópias.
  `Inventory.getInventory(player).slotData`/`.allSlots()` refletem o cache
  vivo do jogador e são somente leitura por contrato (evita copiar O(n)).
  `OreDrop.Status`/`Reason` são congelados.
- **Comentários no código:** só o que não é óbvio (invariantes, limites da
  Script API). Racional longo fica aqui.

## configure()

- Valida o payload **inteiro** antes de alterar `state`; um erro não
  aplica nada, e uma reconfiguração inválida não altera o estado anterior.
- `addonName` é obrigatório, sem padrão.
- Objetos aninhados fazem merge profundo (`debug.tags`, `debug.tags.level`),
  não substituição.
- `namespace` (`[a-z0-9_]+`) é opcional, sem padrão, e só é exigido por
  `Registries`. Não é derivado de `addonName`, para não criar ids
  implícitos que dependam de como o nome foi escrito.
- Todo default de `state` vive em `config.js`; os módulos só leem, a cada
  uso (nunca capturam uma cópia).

## Logger

- Único ponto de log da API.
- **Filtro:** `debug`/`info` dependem de `debug.enabled`; `warn`/`error`
  sempre saem; `debug.level` define o piso.
- **Formato:** `[source][NÍVEL] - mensagem`. `source` é o `addonName`
  configurado ou `"Athan213-API"` antes de `configure()`.
- **`debug.tags.enabled`** (padrão `true`) liga/desliga só o par
  `[source][NÍVEL]`; nunca afeta o filtro nem a formatação da mensagem.
- **Cores por nome**, nunca por código `§` cru: `DEBUG_COLORS` (16 cores
  nomeadas, interno a `config.js`) é a única fonte de nomes aceitos;
  nome desconhecido ou `§` literal é rejeitado por `configure()`.
- **Formatação da mensagem:** `debug`/`info` em itálico (`§o`);
  `warn`/`error` na mesma cor do `[NÍVEL]`. Todo código inserido termina
  em `§r`; os argumentos do consumidor nunca são alterados.
- Sem enum público de cores, parser de `§` ou sistema de temas.

## Conditions

- Uma condição é só `(target) => boolean`; o módulo não conhece o tipo de
  `target`, o que permite `and`/`or`/`not` sobre qualquer condição.
- **Erro na avaliação conta como `false`** e nunca propaga: o uso real é
  filtrar candidatos em loop, onde um target exótico não deve derrubar a
  operação. `matches(undefined | null, target)` é `true` (ausência de
  condição, não erro).
- Os matchers concretos (`Conditions.item.*`) são sobre `ItemStack`;
  matchers para `Block`/`Entity` seguem o mesmo formato e não exigem
  mudar a composição.
- Exposto só como namespace (`Conditions.and`), nunca como nomes soltos.

## Timers

- Dois padrões no mesmo módulo: debounce (`get`/`set`) e "há quanto tempo
  uma condição é verdade" (`has` + `set` + `get`).
- **`get` nunca inicializa a chave.** Chave inédita devolve `Infinity`;
  só `has` + `set` explícitos semeiam o segundo padrão.
- `Timers.for(target)`: `target` é um `Player`/`Entity` (usa `.id`) ou a
  string exata `"world"`.
- A limpeza por jogador acontece sozinha no `playerLeave`.
- `setTickTimeout` usa `system.runTimeout`/`system.clearRun` nativos.
- **`tps`:** amostragem contínua desde o import, `Δ currentTick / Δ tempo
  real` a cada 20 ticks, janela de 30 amostras. Não clampa acima de 20.
  Antes da primeira amostra completa devolve `20`.

## Queue

- Espalha trabalho por vários ticks; não é fila de prioridade nem
  scheduler geral.
- O limite por tick vem de `state.taskQueue.perTick`, lido a cada execução.
- `enqueue` rejeita `task` que não seja função na chamada.
- Erro numa task é logado (`Logger.warn`) e não aborta as seguintes.
- Dequeue O(1) amortizado: índice `head` que só avança, com compactação
  (`slice`) quando passa de `COMPACT_THRESHOLD` (1000).
- Superfície pública: `enqueue` e `pendingCount`.

## Players

- `Players.identity`: UID persistente por jogador (dynamic property),
  estável entre reconexões e renomeações; o índice `playerId → uid` da
  sessão é apagado no `playerLeave`.
- `Players.online`: derivado do índice `uid → Player` (`get`, `has`,
  `all`, `count`).
- `Players.status`: cache em memória de `{ online, lastSeenTick, name }`.
  A entrada nunca é apagada no `playerLeave`; só é marcada offline, com o
  nome preservado. Não persiste entre sessões do mundo.

## Inventory e Durability

- `Inventory.getInventory(player)` devolve uma interface presa ao jogador
  (`slotData`, `setItem`, `getCount`, `has`, `clear`, `allSlots`,
  `updateSlot`, `clearCache`). O cache é mantido incrementalmente e
  liberado no `playerLeave`.
- `setItem` mantém um guard de identidade: se o cache estiver
  desatualizado, recusa a escrita e agenda um novo scan.
- **Durability, duas variantes:** `damage()` sempre agenda via
  `system.run()` (seguro por padrão); `damageNow()` é a saída explícita
  para quem já está num contexto seguro. Encadear `damage()` dentro de
  uma task já agendada acumula atraso, e nesse intervalo o item na mão
  pode mudar. A API não tenta detectar contexto seguro.
- `damage`/`damageNow`/`damageInInventory` validam o dano da mesma forma:
  inteiro `>= 1`.
- `damageInInventory` acha o slot pelo cache, mas **relê o `ItemStack`
  vivo** do container e revalida os critérios antes de aplicar o dano:
  cache desatualizado nunca gera falso positivo.

## Items e Blocks

- `Items.getComponent` / `Blocks.getComponent` extraem
  `customComponentParameters.params`; `componentName` é obrigatório e um
  argumento inválido é `TypeError`. Para o componente cru, use
  `item.getComponent(...)`/`block.getComponent(...)`.
- **`Items.name`** é o dono exclusivo do registro de namespaces (prefixo →
  replacement): `register`, `all`, `merge`.
  - `all()` devolve uma cópia ordenada `[prefixo, replacement][]`, com
    referência estável (serve de `getSnapshot`).
  - `merge(entries)` aplica um lote vindo de outro addon. Mesmo prefixo e
    mesmo valor é idempotente; mesmo prefixo com valor diferente preserva
    o **local** e emite `Logger.warn`. Argumento que não é array é
    `TypeError`; uma entrada malformada dentro do array é logada e
    descartada sem abortar o lote. Referência estável (serve de `onData`).
- O transporte entre addons é feito por composição com `Bridge.Sync`; o
  `Bridge` não conhece `Items`.

## OreDrop

| Peça | Papel |
|---|---|
| `OreDrop.System` | Dono exclusivo do registry de definições. Só CRUD |
| `OreDrop.drop()` | Execução (avaliação + efeitos no mundo) |
| `OreDrop.preview()` | Avaliação sem efeitos colaterais |

- **Registry:** `Map<blockId, definition>` interno, não exportado. A única
  mutação é `register`/`unregister`. `register` de id existente lança
  `TypeError`; trocar uma definição é `unregister` + `register`. Sem
  `replace()` nem `getOrCreate()`. `get`/`all` devolvem cópias; `get` de id
  inexistente devolve `undefined` e nunca cria.
- **Definição:** é validada no registro, não na execução. O contrato é
  fechado (propriedade desconhecida é rejeitada), sem clamp silencioso:
  `quantity` é inteiro `>= 1` (ou intervalo com `min <= max`),
  `xp_reward` é inteiro `>= 0` com `max >= min`, `condition.tags` é array
  de strings não vazias.
- **Silk Touch:** `options.silkTouchDrop` (padrão `false`). Com `true` e
  ferramenta com Silk Touch, o resultado é `{ ok: true, status:
  Status.SILK_TOUCH }` sem loot custom. `preview()` ignora esse ramo.
- **Resultado:** discriminado por `ok`. Sucesso tem `status` em
  `OreDrop.Status`; falha tem `reason` em `OreDrop.Reason`. `drop` e
  `preview` não devolvem `undefined`/`null`/`false` operacionais.
- Parâmetros de minério vêm de `Blocks.getComponent` (com `componentName`
  definido por cada addon); não fazem parte do `Bridge`.

## Bridge

Comunicação entre addons por `scriptEvent`. O transporte é genérico e não
conhece nenhum módulo de domínio.

- **Dois registries, um listener:**

  | Registry | Chave → valor | Usado por |
  |---|---|---|
  | handlers | `canal → Set<(data) => void>` | `Bridge.channel.*`, `Bridge.Sync.subscribe` |
  | responders | `canal → Set<() => unknown>` | `Bridge.Sync.respond/unrespond/publish` |

  Há um único `scriptEventReceive` global. Ambos têm o mesmo CRUD e as
  mesmas regras: duplicata de referência é `TypeError`, erro isolado por
  entrada, entrega sobre cópia, `get`/`all` devolvem cópias,
  `unregister`/`unrespond` devolvem `boolean`.
- **Canal:** `"namespace:nome"`, exatamente um `:`, sem espaços
  (`sendScriptEvent` exige essa forma; o erro aparece na chamada).
- **Envelope no mesmo id do canal:** `{ "v": 1, "kind": "data", "data": … }`
  e `{ "v": 1, "kind": "resync" }`. O dispatcher decide pelo `kind`.
  Mensagem sem envelope `v: 1` é ignorada com `Logger.debug`.
- **Resync:** o snapshot é sempre **vivo** (`getSnapshot()` roda de novo
  em cada pedido). Falha em `getSnapshot` ou em um handler é logada e as
  demais entradas seguem.
- **Duplicata é `TypeError`** (erro de uso); `Logger.warn` fica para
  colisões vindas de outro addon.
- **Load inicial:** no primeiro load do mundo o código top-level roda em
  early execution, onde `system.sendScriptEvent` e o `subscribe` de
  `scriptEventReceive` podem ser recusados. O `Bridge` absorve isso: envio
  recusado entra numa fila FIFO, reenviada no `worldLoad` (ou no próximo
  tick que funcionar); mensagens de dados são remontadas no envio; a flag
  do listener só sobe depois de o `subscribe` dar certo, com nova
  tentativa se for recusado. Erro de uso segue síncrono, e falha de envio
  com o mundo pronto segue lançando.
- Sincronização de registros de domínio é por composição:
  `Bridge.Sync.publish(CH, Módulo.all)` / `Bridge.Sync.subscribe(CH,
  handler)`. Em `OreDrop`, a política "última publicação vence" é do
  **assinante** (`unregister` + `register` explícitos).

## Registries

Motor único para registries de eventos nativos, loops por tick,
componentes customizados e ciclo de vida de jogadores
(`src/registries/`).

### Estrutura

- **Motor** (`registries.js`): valida kind/type/id, aplica namespace e
  duplicata e faz o CRUD (`register`, `unregister`, `has`, `get`, `keys`,
  `qualify`). Não conhece nenhum kind.
- **Kinds** (`kinds/*.js`): cada um declara `types`, `normalize`,
  `attach`, `detach` e, opcionalmente, `guard`. A lista fica em
  `kinds/index.js`; adicionar ou remover um registry é editar essa lista e
  o arquivo do kind. Não há `define` público em tempo de execução: um kind
  novo é uma mudança da API, não do consumidor.
- **Dois níveis de acesso:** `of(kind)` mantém o `type` como 1º argumento;
  `of(kind, type)` devolve o handle preso a um `type`. Os handles são
  congelados e a mesma referência é devolvida a cada chamada.
- **`keys(type, full = false)`** lista ids (locais ou completos), não
  objetos; a definição vem de `get`. No handle geral o `type` é
  obrigatório (um `type` opcional tornaria `keys(true)` ambíguo e listaria
  o mesmo id duas vezes quando existe em dois types).
- **Ordem de `attach`:** `attach` roda depois da validação e antes de a
  entrada entrar no registry; se lançar, nada fica registrado.

### Namespace e ids

- O consumidor usa ids **locais**; o sistema usa `<namespace>:<id>`, com o
  namespace de `configure({ namespace })`. O id local não aceita `:`.
- O registry é indexado pelo id local; o id completo é fixado no
  `register`, com o namespace vigente naquele momento. `register` e
  `qualify` exigem o namespace configurado; as demais operações não.
- Duplicata (mesmo kind, `type` e id) e qualquer uso inválido são
  `TypeError`. O mesmo id em `type`s diferentes é permitido.

### Kinds

- **`event`:** definição `{ event, callback }`, fechada. O evento nativo
  é validado no `register`. O callback recebe o dado nativo, sem wrapper;
  erro é logado e isolado. `subscribe`/`unsubscribe` recusados pelo runtime
  (por exemplo, dentro de um callback de `beforeEvents`, que roda em
  read-only) são repetidos uma vez no próximo tick (`runtime.js`). Entre o
  `unregister` e o `unsubscribe` efetivo o callback não roda.
- **`loop`:** callback com `event` `{ world | player, system, timer[, uid] }`.
  `timer` e `uid` são resolvidos uma vez por alvo por tick; o `event` é um
  objeto novo por callback. O `runInterval` nasce no primeiro `register` e
  os jogadores só são listados se houver loop `player` ativo.
- **`component`:** handlers recebem o `event` nativo do Bedrock. O registro
  nativo acontece no `system.beforeEvents.startup`, com o id completo; um
  componente que falha é logado sem impedir os demais. Depois do startup,
  `register`/`unregister` lançam `TypeError` (o Bedrock não aceita
  componentes novos).
- **`player`:**
  - `join` (`{ player, playerId, uid }`) roda no `playerSpawn` com
    `initialSpawn: true`; `leave` (`{ playerId, uid, playerName }`) roda no
    `afterEvents.playerLeave`. `playerId` é o id de sessão; `uid` é o de
    `Players.identity`.
  - O kind mantém o **próprio mapa `playerId → uid`**, preenchido no
    `join`, para que o `uid` do `leave` não dependa da ordem dos listeners
    de outros módulos. `uid` é `null` se a sessão nunca foi vista.
  - **Jogadores já online** quando uma entrada é registrada (reload de
    scripts, registro tardio): no tick seguinte (`system.run`, uma
    varredura por tick mesmo com vários registros) o kind preenche o mapa
    de `uid` e roda cada entrada `join` uma vez por jogador. Cada entrada
    `join` roda no máximo uma vez por sessão.
  - Os listeners nativos só são criados no primeiro registro. A ordem de
    chamada é a ordem de registro.

### Verificação e limites conhecidos

- **Documentação consultada** (comunitária, versões 1.21.100/latest):
  `subscribe` de `PlayerSpawnAfterEventSignal` pode ser chamado em early
  execution e não em read-only; `world.beforeEvents`/`afterEvents` são
  legíveis em early execution; `system.run`, `runInterval` e
  `registerCustomComponent` são permitidos em early execution; `StartupEvent`
  expõe `blockComponentRegistry` e `itemComponentRegistry`. A confirmação de
  `subscribe` em early execution foi feita para `playerSpawn`, não sinal a
  sinal.
- **Testes automatizados** rodam em Node com um stub de
  `@minecraft/server`; o retry de `subscribe` é simulado
  (`system._restrictEvents`). Não há teste dentro do Minecraft.
- **Não confirmado:** `world.afterEvents.*` aceitar `subscribe` em early
  execution para todos os sinais; a documentação oficial da Microsoft para
  `@minecraft/server` 2.1.0 coincidir com a consultada; `unsubscribe`
  recusado em read-only também lançar; custo por tick do kind `loop`.
- **Fora de escopo:** opções de `subscribe` por evento (filtros de
  `entityTypes` etc.), intervalo configurável do `loop`, `join`/`leave`
  com o objeto `Player` na saída.

## Estabilidade do contrato

Os itens abaixo só mudam por decisão explícita registrada aqui:

- Os namespaces públicos são os exportados por `index.js` (`Blocks`,
  `Bridge`, `Conditions`, `Durability`, `Inventory`, `Items`, `Logger`,
  `OreDrop`, `Players`, `Queue`, `Registries`, `Timers`) mais `configure`.
- `state` e `isConfigured` não são exportados.
- Não há aliases de nomes: cada função tem um único nome público.
- `OreDrop.System` não tem `replace()`/`getOrCreate()`.
- `Logger` não tem enum público de cor, parser de `§` nem temas.
- Redesenho arquitetural de um módulo exige evidência concreta de
  problema, não preferência estética.
