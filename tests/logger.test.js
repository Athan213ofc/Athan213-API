/* ============================================================
   Athan213-API / tests/logger.test.js
   ------------------------------------------------------------
   Testes de contrato do sistema final de tags/cores do Logger
   (v0.9.6, ver src/core/logger.js e config.js). Cobre só o
   comportamento de apresentação — a filtragem por enabled/level já é
   coberta indiretamente em configure.test.js e nos outros testes de
   integração que usam Logger.

   `Logger`/`config.js` são singletons compartilhados pelo processo
   de teste inteiro (sem query-string de cache-bust, ao contrário de
   configure.test.js) — aqui isso é aceitável porque cada teste
   sobrescreve `state.debug` por INTEIRO antes de rodar e restaura o
   valor anterior no `finally`, então a ordem de execução não importa.
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { state } from "../config.js";
import Logger from "../src/core/logger.js";

function withDebugState(debugState, fn) {
  const previous = state.debug;
  state.debug = debugState;
  try {
    fn();
  } finally {
    state.debug = previous;
  }
}

function withAddonName(addonName, fn) {
  const previous = state.addonName;
  state.addonName = addonName;
  try {
    fn();
  } finally {
    state.addonName = previous;
  }
}

function captureConsole() {
  const calls = { log: [], warn: [], error: [] };
  const originals = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...args) => calls.log.push(args);
  console.warn = (...args) => calls.warn.push(args);
  console.error = (...args) => calls.error.push(args);
  return {
    calls,
    restore() {
      console.log = originals.log;
      console.warn = originals.warn;
      console.error = originals.error;
    }
  };
}

// Nome -> código, espelhando DEBUG_COLORS de config.js (não importado direto
// pra o teste também servir de verificação cruzada dos valores concretos).
const CODE = { aqua: "§b", gray: "§7", white: "§f", yellow: "§e", red: "§c", gold: "§6" };

const DEFAULT_TAGS = Object.freeze({
  enabled: true,
  source: { color: "aqua" },
  level: { debug: "gray", info: "white", warn: "yellow", error: "red" }
});

/** Monta o prefixo esperado (1º argumento de console.*) pra um nível, com tags ligadas. */
function expectedPrefix(level, source = "Athan213-API", tags = DEFAULT_TAGS) {
  const levelColor = CODE[tags.level[level]];
  const sourceColor = CODE[tags.source.color];
  const tag = `${sourceColor}[${source}]§r${levelColor}[${level.toUpperCase()}]§r`;
  const msgOpen = level === "debug" || level === "info" ? "§o" : levelColor;
  return `${tag} - ${msgOpen}`;
}

describe("Logger — tags (v0.9.6)", () => {
  test("tags habilitadas por padrão: debug/info/warn/error com [source][NÍVEL]", () => {
    withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
      const cap = captureConsole();
      Logger.debug("d");
      Logger.info("i");
      Logger.warn("w");
      Logger.error("e");
      cap.restore();

      assert.equal(cap.calls.log[0][0], expectedPrefix("debug"));
      assert.equal(cap.calls.log[1][0], expectedPrefix("info"));
      assert.equal(cap.calls.warn[0][0], expectedPrefix("warn"));
      assert.equal(cap.calls.error[0][0], expectedPrefix("error"));
    });
  });

  test("tags.enabled = false: sem [source][NÍVEL] nem hífen, mas mensagem ainda formatada", () => {
    const tags = { ...DEFAULT_TAGS, enabled: false };
    withDebugState({ enabled: true, level: "debug", tags }, () => {
      const cap = captureConsole();
      Logger.debug("d");
      Logger.warn("w");
      cap.restore();

      assert.equal(cap.calls.log[0][0], "§o"); // debug: só o itálico, sem tag/hífen
      assert.equal(cap.calls.warn[0][0], CODE.yellow); // warn: só a cor do nível
    });
  });

  test("source usa addonName quando configurado", () => {
    withAddonName("MoreOres", () => {
      withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
        const cap = captureConsole();
        Logger.info("i");
        cap.restore();
        assert.equal(cap.calls.log[0][0], expectedPrefix("info", "MoreOres"));
      });
    });
  });

  test("source usa 'Athan213-API' quando addonName ainda não foi configurado", () => {
    withAddonName(undefined, () => {
      withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
        const cap = captureConsole();
        Logger.info("i");
        cap.restore();
        assert.equal(cap.calls.log[0][0], expectedPrefix("info", "Athan213-API"));
      });
    });
  });

  test("source color customizada é aplicada", () => {
    const tags = { ...DEFAULT_TAGS, source: { color: "gold" } };
    withDebugState({ enabled: true, level: "debug", tags }, () => {
      const cap = captureConsole();
      Logger.debug("d");
      cap.restore();
      assert.equal(cap.calls.log[0][0], expectedPrefix("debug", "Athan213-API", tags));
    });
  });

  test("level colors customizadas são aplicadas", () => {
    const tags = { ...DEFAULT_TAGS, level: { debug: "gold", info: "white", warn: "yellow", error: "red" } };
    withDebugState({ enabled: true, level: "debug", tags }, () => {
      const cap = captureConsole();
      Logger.debug("d");
      cap.restore();
      assert.equal(cap.calls.log[0][0], expectedPrefix("debug", "Athan213-API", tags));
    });
  });
});

describe("Logger — formatação da mensagem por nível (v0.9.6)", () => {
  test("debug/info: mensagem em itálico (§o), sem depender de cor", () => {
    withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
      const cap = captureConsole();
      Logger.debug("d");
      Logger.info("i");
      cap.restore();
      assert.ok(cap.calls.log[0][0].endsWith("§o"));
      assert.ok(cap.calls.log[1][0].endsWith("§o"));
    });
  });

  test("warn/error: mensagem usa a cor do nível, SEM itálico", () => {
    withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
      const cap = captureConsole();
      Logger.warn("w");
      Logger.error("e");
      cap.restore();
      assert.ok(cap.calls.warn[0][0].endsWith(CODE.yellow));
      assert.ok(cap.calls.error[0][0].endsWith(CODE.red));
      assert.ok(!cap.calls.warn[0][0].includes("§o"));
      assert.ok(!cap.calls.error[0][0].includes("§o"));
    });
  });

  test("reset (§r) sempre no fim da linha, depois dos argumentos do consumidor", () => {
    withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
      const cap = captureConsole();
      Logger.warn("minha mensagem", { extra: 1 });
      cap.restore();
      const call = cap.calls.warn[0];
      assert.equal(call[call.length - 1], "§r");
      assert.equal(call[1], "minha mensagem");
      assert.deepEqual(call[2], { extra: 1 });
    });
  });

  test("códigos § fornecidos pelo consumidor no argumento não são alterados", () => {
    withDebugState({ enabled: true, level: "debug", tags: DEFAULT_TAGS }, () => {
      const cap = captureConsole();
      Logger.info("§9já colorido pelo consumidor§r");
      cap.restore();
      assert.equal(cap.calls.log[0][1], "§9já colorido pelo consumidor§r");
    });
  });
});

describe("Logger — validação de configuração (via configure())", () => {
  let caseCounter = 0;
  async function freshConfig() {
    caseCounter++;
    return import(`../config.js?logger-case=${caseCounter}`);
  }

  test("cor inválida (nome desconhecido) lança TypeError", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "X", debug: { tags: { source: { color: "neon" } } } }), TypeError);
  });

  test("código § cru no lugar de um nome de cor lança TypeError", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "X", debug: { tags: { level: { warn: "§6" } } } }), TypeError);
  });

  test("nível de debug.level inválido lança TypeError", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "X", debug: { level: "verbose" } }), TypeError);
  });

  test("tags.enabled não-boolean lança TypeError", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "X", debug: { tags: { enabled: 1 } } }), TypeError);
  });

  test("configuração inválida não aplica nada (sem fallback silencioso)", async () => {
    const { configure, state: freshState } = await freshConfig();
    assert.throws(() => configure({ addonName: "X", debug: { tags: { source: { color: "neon" } } } }), TypeError);
    // nada foi aplicado — addonName nem foi setado, config continua "não configurada"
    assert.equal(freshState.addonName, undefined);
  });
});
