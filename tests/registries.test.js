/* ============================================================
   Athan213-API / tests/registries.test.js
   ------------------------------------------------------------
   Motor de `Registries` + os kinds "event", "loop" e "component".
   `config.js` é um singleton: o namespace é configurado uma vez, no
   primeiro describe (cada arquivo de teste roda em um processo próprio,
   e os testes rodam na ordem em que foram declarados).
   ============================================================ */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { configure } from "../config.js";
import Registries from "../src/registries/registries.js";
import { system, world } from "@minecraft/server";
import Players from "../src/player/identity.js";

// ---- Helpers ------------------------------------------------

function captureLogger() {
  const original = { warn: console.warn, error: console.error, log: console.log };
  const lines = { warn: [], error: [], log: [] };
  console.warn = (...a) => lines.warn.push(a.join(" "));
  console.error = (...a) => lines.error.push(a.join(" "));
  console.log = (...a) => lines.log.push(a.join(" "));
  return {
    lines,
    restore() {
      console.warn = original.warn;
      console.error = original.error;
      console.log = original.log;
    }
  };
}

function makePlayer(id) {
  const props = new Map();
  return {
    id,
    name: id,
    getDynamicProperty: (k) => props.get(k),
    setDynamicProperty: (k, v) => props.set(k, v)
  };
}

// Captura os runInterval criados DEPOIS dos imports (os de Timers/Queue já
// existiam): só o kind loop cria um, e só no primeiro registro.
const intervals = [];
const originalRunInterval = system.runInterval;
system.runInterval = (callback, ...rest) => {
  intervals.push(callback);
  return originalRunInterval(callback, ...rest);
};

const Events = Registries.of("event");
const Loops = Registries.of("loop");
const Components = Registries.of("component");

// ---- Namespace (precisa rodar antes do configure) ------------

describe("namespace obrigatório", () => {
  test("register sem configure({ namespace }) lança TypeError", () => {
    assert.throws(() => Loops.register("world", "cedo", () => {}), (e) => e instanceof TypeError && /namespace/.test(e.message));
    assert.throws(() => Loops.qualify("cedo"), TypeError);
    assert.equal(Loops.has("world", "cedo"), false); // leitura não exige namespace
    assert.equal(intervals.length, 0); // registro recusado não cria o loop de ticks
  });

  test("namespace inválido em configure() é rejeitado; o válido libera o uso", () => {
    assert.throws(() => configure({ addonName: "RegistriesTest", namespace: "Meu Addon" }), TypeError);
    assert.throws(() => configure({ addonName: "RegistriesTest", namespace: "meu:addon" }), TypeError);
    assert.throws(() => configure({ addonName: "RegistriesTest", namespace: "" }), TypeError);
    // Os testes seguintes dependem deste configure (singleton, uma vez por processo).
    configure({ addonName: "RegistriesTest", namespace: "testaddon" });
    assert.equal(Loops.qualify("ok"), "testaddon:ok");
  });
});

// ---- Motor ----------------------------------------------------

describe("motor — validação de argumentos", () => {
  test("kind desconhecido lista os disponíveis", () => {
    assert.throws(() => Registries.of("nope"), (e) => e instanceof TypeError && /component, event, loop|event, loop, component/.test(e.message));
    assert.throws(() => Registries.of(42), TypeError);
    assert.throws(() => Registries.types("nope"), TypeError);
  });

  test("type desconhecido lança, inclusive em of(kind, type)", () => {
    assert.throws(() => Loops.register("nether", "x", () => {}), TypeError);
    assert.throws(() => Loops.get("nether", "x"), TypeError);
    assert.throws(() => Registries.of("loop", "nether"), TypeError);
    assert.deepEqual(Registries.types("loop"), ["world", "player"]);
    assert.deepEqual(Registries.types("component"), ["block", "item"]);
  });

  test("id: string não vazia, sem ':' e só com caracteres válidos", () => {
    for (const bad of ["", undefined, 5, "a:b", "meuaddon:x", "com espaço", "a/b"]) {
      assert.throws(() => Loops.register("world", bad, () => {}), TypeError, `id ${String(bad)}`);
    }
    assert.throws(() => Loops.has("world", "a:b"), TypeError);
  });

  test("register devolve o id completo; qualify bate com ele", () => {
    const full = Loops.register("world", "contador.loop", () => {});
    assert.equal(full, "testaddon:contador.loop");
    assert.equal(Loops.qualify("contador.loop"), full);
    assert.equal(Loops.unregister("world", "contador.loop"), true);
  });

  test("duplicata (mesmo kind/type/id) lança; mesmo id em outro type é permitido", () => {
    Loops.register("world", "dup", () => {});
    assert.throws(() => Loops.register("world", "dup", () => {}), (e) => e instanceof TypeError && /já está registrado/.test(e.message));
    Loops.register("player", "dup", () => {});
    Loops.unregister("world", "dup");
    Loops.unregister("player", "dup");
  });

  test("has/get/unregister de id inexistente: false/undefined/false", () => {
    assert.equal(Loops.has("world", "ghost"), false);
    assert.equal(Loops.get("world", "ghost"), undefined);
    assert.equal(Loops.unregister("world", "ghost"), false);
  });

  test("keys(type, full): ordem de registro, local por padrão, completo com true", () => {
    const cb = () => {};
    Loops.register("world", "a", cb);
    Loops.register("player", "b", cb);
    Loops.register("world", "c", cb);
    assert.deepEqual(Loops.keys("world"), ["a", "c"]);
    assert.deepEqual(Loops.keys("world", false), ["a", "c"]);
    assert.deepEqual(Loops.keys("world", true), ["testaddon:a", "testaddon:c"]);
    assert.deepEqual(Loops.keys("player", true), ["testaddon:b"]);
    const list = Loops.keys("world");
    list.push("x");
    assert.deepEqual(Loops.keys("world"), ["a", "c"]); // cópia
    for (const [t, id] of [["world", "a"], ["player", "b"], ["world", "c"]]) Loops.unregister(t, id);
    assert.deepEqual(Loops.keys("world"), []);
  });

  test("keys valida type e full", () => {
    assert.throws(() => Loops.keys(), TypeError); // type é obrigatório no handle geral
    assert.throws(() => Loops.keys(true), TypeError); // não confunde full com type
    assert.throws(() => Loops.keys("nether"), TypeError);
    assert.throws(() => Loops.keys("world", "sim"), (e) => e instanceof TypeError && /"full"/.test(e.message));
    assert.throws(() => Registries.of("loop", "world").keys(1), TypeError);
  });

  test("handle preso a um type equivale ao handle geral", () => {
    const Player = Registries.of("loop", "player");
    const cb = () => {};
    assert.equal(Player.register("scoped", cb), "testaddon:scoped");
    assert.equal(Loops.has("player", "scoped"), true);
    assert.equal(Player.get("scoped"), cb);
    assert.deepEqual(Player.keys(), ["scoped"]);
    assert.deepEqual(Player.keys(true), ["testaddon:scoped"]);
    assert.equal(Player.unregister("scoped"), true);
    assert.equal(Loops.has("player", "scoped"), false);
  });

  test("validação falha antes de qualquer efeito: nada fica registrado", () => {
    assert.throws(() => Loops.register("world", "ruim", "não é função"), TypeError);
    assert.equal(Loops.has("world", "ruim"), false);
  });
});

// ---- Kind: loop -------------------------------------------------

describe("kind loop", () => {
  const tick = () => intervals[0]();
  beforeEach(() => {
    for (const type of Registries.types("loop")) for (const id of Loops.keys(type)) Loops.unregister(type, id);
  });

  test("um único runInterval, criado no primeiro registro e reaproveitado", () => {
    assert.equal(intervals.length, 1); // criado pelos testes do motor, acima
    Loops.register("world", "primeiro", () => {});
    Loops.register("world", "segundo", () => {});
    assert.equal(intervals.length, 1);
  });

  test("loop world: event = { world, system, timer }, sem uid/player", () => {
    let seen;
    Loops.register("world", "w", (event) => { seen = event; });
    tick();
    assert.deepEqual(Object.keys(seen).sort(), ["system", "timer", "world"]);
    assert.equal(seen.world, world);
    assert.equal(seen.system, system);
    assert.equal(typeof seen.timer.tryConsume, "function");
  });

  test("loop player: event = { player, system, timer, uid } por jogador", () => {
    const steve = makePlayer("p-steve");
    const alex = makePlayer("p-alex");
    const seen = [];
    Loops.register("player", "p", (event) => seen.push(event));
    const original = world.getAllPlayers;
    world.getAllPlayers = () => [steve, alex];
    try {
      tick();
    } finally {
      world.getAllPlayers = original;
    }
    assert.equal(seen.length, 2);
    assert.deepEqual(Object.keys(seen[0]).sort(), ["player", "system", "timer", "uid"]);
    assert.equal(seen[0].player, steve);
    assert.equal(seen[1].player, alex);
    assert.equal(typeof seen[0].uid, "string");
    assert.notEqual(seen[0].uid, seen[1].uid);
  });

  test("timer é o mesmo por alvo/tick para todos os callbacks, event é novo por callback", () => {
    const events = [];
    Loops.register("world", "t1", (e) => events.push(e));
    Loops.register("world", "t2", (e) => events.push(e));
    tick();
    assert.notEqual(events[0], events[1]);
    assert.equal(events[0].timer, events[1].timer);
  });

  test("sem loop player ativo, os jogadores nem são listados", () => {
    Loops.register("world", "so-world", () => {});
    const original = world.getAllPlayers;
    let called = 0;
    world.getAllPlayers = () => { called++; return []; };
    try {
      tick();
    } finally {
      world.getAllPlayers = original;
    }
    assert.equal(called, 0);
  });

  test("erro num callback é logado e não impede os seguintes", () => {
    const log = captureLogger();
    let ran = false;
    Loops.register("world", "boom", () => { throw new Error("falhou"); });
    Loops.register("world", "ok", () => { ran = true; });
    try {
      tick();
    } finally {
      log.restore();
    }
    assert.equal(ran, true);
    assert.equal(log.lines.error.length, 1);
    assert.match(log.lines.error[0], /testaddon:boom/);
  });

  test("unregister dentro de um callback: a entrada removida não roda no mesmo tick", () => {
    const order = [];
    Loops.register("world", "a", () => { order.push("a"); Loops.unregister("world", "b"); });
    Loops.register("world", "b", () => order.push("b"));
    tick();
    tick();
    assert.deepEqual(order, ["a", "a"]);
  });

  test("alvo inválido (player sem Player válido) é logado, não lança", () => {
    const log = captureLogger();
    Loops.register("player", "x", () => {});
    const original = world.getAllPlayers;
    world.getAllPlayers = () => [{}];
    try {
      assert.doesNotThrow(() => tick());
    } finally {
      world.getAllPlayers = original;
      log.restore();
    }
    assert.equal(log.lines.error.length, 1);
  });
});

// ---- Kind: event -------------------------------------------------

describe("kind event", () => {
  beforeEach(() => {
    for (const type of Registries.types("event")) for (const id of Events.keys(type)) Events.unregister(type, id);
    system._restrictEvents = false;
  });

  test("definição: objeto { event, callback } fechado", () => {
    assert.throws(() => Events.register("afterEvents", "x", () => {}), TypeError);
    assert.throws(() => Events.register("afterEvents", "x", { event: "playerBreakBlock" }), TypeError);
    assert.throws(() => Events.register("afterEvents", "x", { callback() {} }), TypeError);
    assert.throws(() => Events.register("afterEvents", "x", { event: "playerBreakBlock", callback() {}, extra: 1 }), (e) => /não é um campo reconhecido/.test(e.message));
  });

  test("evento nativo inexistente no type escolhido lança (e nada fica registrado)", () => {
    assert.throws(() => Events.register("afterEvents", "x", { event: "naoExiste", callback() {} }), (e) => /não é um evento nativo/.test(e.message));
    // playerBreakBlock existe em beforeEvents, mas não em systemBeforeEvents
    assert.throws(() => Events.register("systemBeforeEvents", "x", { event: "playerBreakBlock", callback() {} }), TypeError);
    assert.equal(Events.has("afterEvents", "x"), false);
    assert.equal(world.afterEvents.playerBreakBlock._handlerCount(), 0);
  });

  test("callback recebe o dado nativo, sem wrapper", () => {
    const received = [];
    Events.register("afterEvents", "quebrou", { event: "playerBreakBlock", callback: (d) => received.push(d) });
    const data = { block: "stone" };
    world.afterEvents.playerBreakBlock._emit(data);
    assert.equal(received[0], data);
  });

  test("cada type usa o seu holder (before x after)", () => {
    let before = 0;
    let after = 0;
    Events.register("beforeEvents", "b", { event: "playerBreakBlock", callback: () => before++ });
    Events.register("afterEvents", "a", { event: "playerBreakBlock", callback: () => after++ });
    world.beforeEvents.playerBreakBlock._emit({});
    assert.deepEqual([before, after], [1, 0]);
    world.afterEvents.playerBreakBlock._emit({});
    assert.deepEqual([before, after], [1, 1]);
  });

  test("system.beforeEvents/afterEvents são alcançáveis", () => {
    let n = 0;
    Events.register("systemBeforeEvents", "s", { event: "startup", callback: () => n++ });
    Events.register("systemAfterEvents", "m", { event: "scriptEventReceive", callback: () => n++ });
    system.afterEvents.scriptEventReceive._emit({ id: "x:y", message: "" });
    assert.equal(n, 1);
    // o `startup` real também dispara o kind component: emitido nos testes de component
  });

  test("unregister faz unsubscribe do sinal nativo", () => {
    Events.register("afterEvents", "u", { event: "playerBreakBlock", callback() {} });
    assert.equal(world.afterEvents.playerBreakBlock._handlerCount(), 1);
    assert.equal(Events.unregister("afterEvents", "u"), true);
    assert.equal(world.afterEvents.playerBreakBlock._handlerCount(), 0);
  });

  test("erro no callback é logado e isolado dos outros handlers", () => {
    const log = captureLogger();
    let ran = false;
    Events.register("afterEvents", "boom", { event: "playerBreakBlock", callback() { throw new Error("x"); } });
    Events.register("afterEvents", "ok", { event: "playerBreakBlock", callback: () => { ran = true; } });
    try {
      world.afterEvents.playerBreakBlock._emit({});
    } finally {
      log.restore();
    }
    assert.equal(ran, true);
    assert.equal(log.lines.error.length, 1);
    assert.match(log.lines.error[0], /testaddon:boom/);
  });

  test("get devolve a definição { event, callback } congelada", () => {
    const callback = () => {};
    Events.register("afterEvents", "g", { event: "playerBreakBlock", callback });
    const def = Events.get("afterEvents", "g");
    assert.deepEqual(Object.keys(def).sort(), ["callback", "event"]);
    assert.equal(def.callback, callback);
    assert.equal(Object.isFrozen(def), true);
  });

  test("subscribe recusado (read-only/early): tenta de novo no próximo tick", () => {
    const originalRun = system.run;
    const queued = [];
    system.run = (cb) => { queued.push(cb); };
    let hits = 0;
    try {
      system._restrictEvents = true;
      Events.register("afterEvents", "adiado", { event: "entityDie", callback: () => hits++ });
      assert.equal(Events.has("afterEvents", "adiado"), true);
      assert.equal(world.afterEvents.entityDie._handlerCount(), 0);
      assert.equal(queued.length, 1);
      system._restrictEvents = false;
      queued.shift()();
      assert.equal(world.afterEvents.entityDie._handlerCount(), 1);
      world.afterEvents.entityDie._emit({});
      assert.equal(hits, 1);
    } finally {
      system.run = originalRun;
      system._restrictEvents = false;
    }
  });

  test("unregister antes do retry adiado: nunca fica inscrito", () => {
    const originalRun = system.run;
    const queued = [];
    system.run = (cb) => { queued.push(cb); };
    try {
      system._restrictEvents = true;
      Events.register("afterEvents", "cancelado", { event: "entityDie", callback() {} });
      Events.unregister("afterEvents", "cancelado");
      system._restrictEvents = false;
      for (const cb of queued.splice(0)) cb();
      assert.equal(world.afterEvents.entityDie._handlerCount(), 0);
    } finally {
      system.run = originalRun;
      system._restrictEvents = false;
    }
  });

  test("unsubscribe recusado é adiado; o callback não roda nesse meio-tempo", () => {
    const originalRun = system.run;
    const queued = [];
    let hits = 0;
    Events.register("afterEvents", "saindo", { event: "entityDie", callback: () => hits++ });
    system.run = (cb) => { queued.push(cb); };
    try {
      system._restrictEvents = true;
      assert.equal(Events.unregister("afterEvents", "saindo"), true);
      assert.equal(world.afterEvents.entityDie._handlerCount(), 1); // ainda inscrito
      system._restrictEvents = false;
      world.afterEvents.entityDie._emit({});
      assert.equal(hits, 0); // mas inativo
      for (const cb of queued.splice(0)) cb();
      assert.equal(world.afterEvents.entityDie._handlerCount(), 0);
    } finally {
      system.run = originalRun;
      system._restrictEvents = false;
    }
  });

  test("falha persistente no retry é logada e não lança", () => {
    const log = captureLogger();
    system._restrictEvents = true;
    try {
      Events.register("afterEvents", "nunca", { event: "entityDie", callback() {} });
    } finally {
      system._restrictEvents = false;
      log.restore();
    }
    // stub: system.run executa na hora, ainda restrito → 1 erro logado
    assert.equal(log.lines.error.length, 1);
    assert.match(log.lines.error[0], /testaddon:nunca/);
    Events.unregister("afterEvents", "nunca");
  });
});

// ---- Kind: component ---------------------------------------------

describe("kind component", () => {
  function startupEvent() {
    const registered = { block: [], item: [] };
    return {
      registered,
      event: {
        blockComponentRegistry: { registerCustomComponent: (id, def) => registered.block.push([id, def]) },
        itemComponentRegistry: { registerCustomComponent: (id, def) => registered.item.push([id, def]) }
      }
    };
  }

  test("definição: objeto não vazio só com funções", () => {
    assert.throws(() => Components.register("block", "x", () => {}), TypeError);
    assert.throws(() => Components.register("block", "x", {}), TypeError);
    assert.throws(() => Components.register("block", "x", { onTick: "nope" }), TypeError);
    assert.throws(() => Components.register("block", "x", [() => {}]), TypeError);
    assert.equal(Components.has("block", "x"), false);
  });

  test("startup registra no registry nativo certo, com o id completo e o objeto original", () => {
    const stepOn = { onStepOn() {} };
    const use = { onUse() {} };
    Components.register("block", "indestructible", stepOn);
    Components.register("item", "wand", use);
    assert.equal(Components.get("block", "indestructible"), stepOn);
    const { event, registered } = startupEvent();
    system.beforeEvents.startup._emit(event);
    assert.deepEqual(registered.block, [["testaddon:indestructible", stepOn]]);
    assert.deepEqual(registered.item, [["testaddon:wand", use]]);
  });

  test("depois do startup, register e unregister lançam TypeError; leitura segue valendo", () => {
    assert.throws(() => Components.register("block", "tarde", { onTick() {} }), (e) => e instanceof TypeError && /startup/.test(e.message));
    assert.throws(() => Components.unregister("block", "indestructible"), TypeError);
    assert.equal(Components.has("block", "indestructible"), true);
    assert.deepEqual(Components.keys("item", true), ["testaddon:wand"]);
  });

  test("falha ao registrar um componente é logada e não impede os demais", () => {
    // Já passou o startup do teste anterior: este processo só tem um startup.
    // O isolamento por entrada é coberto emitindo outro startup à mão.
    const log = captureLogger();
    const calls = [];
    try {
      system.beforeEvents.startup._emit({
        blockComponentRegistry: {
          registerCustomComponent(id) {
            calls.push(id);
            throw new Error("recusado");
          }
        },
        itemComponentRegistry: { registerCustomComponent: (id) => calls.push(id) }
      });
    } finally {
      log.restore();
    }
    assert.deepEqual(calls, ["testaddon:indestructible", "testaddon:wand"]);
    assert.equal(log.lines.error.length, 1);
  });
});

// ---- Kind: player -------------------------------------------------

describe("kind player", () => {
  const Player = Registries.of("player");
  const spawnSignal = world.afterEvents.playerSpawn;
  const leaveSignal = world.afterEvents.playerLeave;
  let baseSpawn;
  let baseLeave;

  // O stub executa system.run na hora; aqui ele é capturado pra testar o "tick seguinte".
  function withQueuedRun(fn) {
    const originalRun = system.run;
    const queued = [];
    system.run = (cb) => { queued.push(cb); };
    try {
      fn(queued);
    } finally {
      system.run = originalRun;
      for (const cb of queued.splice(0)) cb(); // o runtime real sempre executa o que foi agendado
    }
  }

  function withOnline(players, fn) {
    const original = world.getAllPlayers;
    world.getAllPlayers = () => players;
    try {
      fn();
    } finally {
      world.getAllPlayers = original;
    }
  }

  function cleanup() {
    for (const type of Registries.types("player")) for (const id of Player.keys(type)) Player.unregister(type, id);
  }

  beforeEach(cleanup);

  test("os listeners nativos só nascem no primeiro registro e não se repetem", () => {
    baseSpawn = spawnSignal._handlerCount();
    baseLeave = leaveSignal._handlerCount();
    withQueuedRun(() => {
      Player.register("join", "a", () => {});
      assert.equal(spawnSignal._handlerCount(), baseSpawn + 1);
      assert.equal(leaveSignal._handlerCount(), baseLeave + 1);
      Player.register("leave", "b", () => {});
      Player.register("join", "c", () => {});
    });
    assert.equal(spawnSignal._handlerCount(), baseSpawn + 1);
    assert.equal(leaveSignal._handlerCount(), baseLeave + 1);
  });

  test("types, validação da definição e keys", () => {
    assert.deepEqual(Registries.types("player"), ["join", "leave"]);
    assert.throws(() => Player.register("join", "x", { not: "function" }), TypeError);
    assert.throws(() => Player.register("quit", "x", () => {}), TypeError);
    Player.register("join", "mesmo", () => {});
    Player.register("leave", "mesmo", () => {}); // mesmo id em types diferentes
    assert.deepEqual(Player.keys("join", true), ["testaddon:mesmo"]);
    assert.deepEqual(Player.keys("leave"), ["mesmo"]);
  });

  test("join: só no initialSpawn, com { player, playerId, uid }", () => {
    const steve = makePlayer("s-join");
    const seen = [];
    withQueuedRun(() => {
      Player.register("join", "j", (event) => seen.push(event));
    });
    spawnSignal._emit({ player: steve, initialSpawn: false }); // respawn: ignorado
    assert.equal(seen.length, 0);
    spawnSignal._emit({ player: steve, initialSpawn: true });
    assert.equal(seen.length, 1);
    assert.deepEqual(Object.keys(seen[0]).sort(), ["player", "playerId", "uid"]);
    assert.equal(seen[0].player, steve);
    assert.equal(seen[0].playerId, "s-join");
    assert.equal(typeof seen[0].uid, "string");
    leaveSignal._emit({ playerId: "s-join", playerName: "s-join" });
  });

  test("leave: { playerId, uid, playerName }, com o uid capturado no join mesmo após o identity limpar o dele", () => {
    const alex = makePlayer("a-leave");
    const seen = [];
    withQueuedRun(() => {
      Player.register("leave", "l", (event) => seen.push(event));
    });
    spawnSignal._emit({ player: alex, initialSpawn: true });
    const uid = Players.identity.get(alex);
    assert.equal(typeof uid, "string");
    leaveSignal._emit({ playerId: "a-leave", playerName: "Alex" });
    assert.equal(seen.length, 1);
    assert.deepEqual(Object.keys(seen[0]).sort(), ["playerId", "playerName", "uid"]);
    assert.deepEqual(seen[0], { playerId: "a-leave", uid, playerName: "Alex" });
  });

  test("leave de uma sessão nunca vista: uid é null", () => {
    const seen = [];
    withQueuedRun(() => {
      Player.register("leave", "l", (event) => seen.push(event));
    });
    leaveSignal._emit({ playerId: "fantasma", playerName: "Ghost" });
    assert.equal(seen[0].uid, null);
  });

  test("sair e entrar de novo: join roda de novo para a nova sessão", () => {
    const calls = [];
    withQueuedRun(() => {
      Player.register("join", "j", ({ playerId }) => calls.push(playerId));
    });
    const p = makePlayer("sessao-1");
    spawnSignal._emit({ player: p, initialSpawn: true });
    spawnSignal._emit({ player: p, initialSpawn: true }); // mesma sessão: não repete
    leaveSignal._emit({ playerId: "sessao-1", playerName: "x" });
    spawnSignal._emit({ player: p, initialSpawn: true });
    assert.deepEqual(calls, ["sessao-1", "sessao-1"]);
    leaveSignal._emit({ playerId: "sessao-1", playerName: "x" });
  });

  test("jogadores já online: join roda no tick seguinte, uma vez por jogador", () => {
    const p1 = makePlayer("on-1");
    const p2 = makePlayer("on-2");
    const calls = [];
    withOnline([p1, p2], () => {
      withQueuedRun((queued) => {
        Player.register("join", "j", ({ playerId }) => calls.push(playerId));
        assert.deepEqual(calls, []); // não roda dentro do register
        assert.equal(queued.length, 1);
        spawnSignal._emit({ player: p2, initialSpawn: true }); // p2 entra antes da varredura
        assert.deepEqual(calls, ["on-2"]);
        queued.shift()();
        assert.deepEqual(calls, ["on-2", "on-1"]); // p2 não repete
        // registrar outra entrada depois: só ela recebe os já online
        const later = [];
        Player.register("join", "later", ({ playerId }) => later.push(playerId));
        queued.shift()();
        assert.deepEqual(later.sort(), ["on-1", "on-2"]);
        assert.deepEqual(calls, ["on-2", "on-1"]);
      });
    });
    leaveSignal._emit({ playerId: "on-1", playerName: "x" });
    leaveSignal._emit({ playerId: "on-2", playerName: "x" });
  });

  test("jogador já online no load: o leave também recebe o uid", () => {
    const old = makePlayer("old-1");
    const seen = [];
    withOnline([old], () => {
      withQueuedRun((queued) => {
        Player.register("leave", "l", (event) => seen.push(event));
        queued.shift()();
      });
    });
    leaveSignal._emit({ playerId: "old-1", playerName: "Old" });
    assert.equal(typeof seen[0].uid, "string");
  });

  test("varredura agendada uma vez mesmo com vários registros no mesmo tick", () => {
    withQueuedRun((queued) => {
      Player.register("join", "a", () => {});
      Player.register("join", "b", () => {});
      Player.register("leave", "c", () => {});
      assert.equal(queued.length, 1);
      queued.shift()();
    });
  });

  test("unregister para de chamar; erro em um callback não impede os outros", () => {
    const log = captureLogger();
    const calls = [];
    withQueuedRun(() => {
      Player.register("leave", "boom", () => { throw new Error("x"); });
      Player.register("leave", "ok", ({ playerId }) => calls.push(playerId));
      Player.register("leave", "removido", () => calls.push("removido"));
      Player.unregister("leave", "removido");
    });
    try {
      leaveSignal._emit({ playerId: "z", playerName: "z" });
    } finally {
      log.restore();
    }
    assert.deepEqual(calls, ["z"]);
    assert.equal(log.lines.error.length, 1);
    assert.match(log.lines.error[0], /testaddon:boom/);
  });
});
