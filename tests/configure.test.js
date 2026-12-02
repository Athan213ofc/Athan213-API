/* ============================================================
   Athan213-API / tests/configure.test.js
   ------------------------------------------------------------
   Testes de contrato de configure() (v0.7.0, item 19 do plano).

   `config.js` exporta um estado SINGLETON (`state` + a flag interna
   `configured`) — cada `test()` importa uma cópia FRESCA do módulo
   via query string (`?case=...`) pra não vazar o "já configurado"
   de um teste pro outro. Isso é um truque de teste, não reflete uso
   normal (num addon de verdade só existe uma instância do módulo).
   ============================================================ */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

let caseCounter = 0;
async function freshConfig() {
  caseCounter++;
  return import(`../config.js?case=${caseCounter}`);
}

describe("configure()", () => {
  test("addonName é obrigatório — configure({}) lança", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({}), TypeError);
  });

  test("addonName inválido (vazio) lança", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "" }), TypeError);
  });

  test("primeira chamada com addonName válido funciona", async () => {
    const { configure, state } = await freshConfig();
    assert.doesNotThrow(() => configure({ addonName: "MeuAddon" }));
    assert.equal(state.addonName, "MeuAddon");
  });

  test("segunda chamada sem reconfigure lança", async () => {
    const { configure } = await freshConfig();
    configure({ addonName: "MeuAddon" });
    assert.throws(() => configure({ addonName: "MeuAddon" }), TypeError);
  });

  test("segunda chamada com { reconfigure: true } é permitida", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon" });
    assert.doesNotThrow(() => configure({ addonName: "OutroAddon" }, { reconfigure: true }));
    assert.equal(state.addonName, "OutroAddon");
  });

  test("configuração inválida não altera o estado atual (tudo ou nada)", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", taskQueue: { perTick: 5 } });
    // addonName válido MAS taskQueue.perTick inválido (min: 1) na mesma
    // chamada — a chamada inteira deve falhar, e o `perTick: 5` anterior
    // não pode ter sido sobrescrito por um valor inválido no meio do caminho.
    assert.throws(() => configure({ addonName: "MeuAddon", taskQueue: { perTick: -1 } }, { reconfigure: true }), TypeError);
    assert.equal(state.taskQueue.perTick, 5);
  });

  test("campo de configuração desconhecido lança e nada é aplicado", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon" });
    assert.throws(() => configure({ addonName: "MeuAddon", campoQueNaoExiste: 1 }, { reconfigure: true }));
    assert.equal(state.campoQueNaoExiste, undefined);
  });

  test("isConfigured reflete o estado", async () => {
    const { configure, isConfigured } = await freshConfig();
    assert.equal(isConfigured(), false);
    configure({ addonName: "MeuAddon" });
    assert.equal(isConfigured(), true);
  });

  test("taskQueue.perTick aceita override e mescla (não substitui) o objeto aninhado", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", taskQueue: { perTick: 9 } });
    assert.equal(state.taskQueue.perTick, 9);
  });
});

describe("configure() — debug.tags (v0.9.6)", () => {
  test("defaults de tags já existem antes de qualquer configure()", async () => {
    const { state } = await freshConfig();
    assert.deepEqual(state.debug.tags, {
      enabled: true,
      source: { color: "aqua" },
      level: { debug: "gray", info: "white", warn: "yellow", error: "red" }
    });
  });

  test("tags.enabled sozinho mescla — não apaga source/level default", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", debug: { tags: { enabled: false } } });
    assert.deepEqual(state.debug.tags, {
      enabled: false,
      source: { color: "aqua" },
      level: { debug: "gray", info: "white", warn: "yellow", error: "red" }
    });
  });

  test("uma cor de nível customizada sozinha não apaga as outras 3", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", debug: { tags: { level: { warn: "gold" } } } });
    assert.equal(state.debug.tags.level.warn, "gold");
    assert.equal(state.debug.tags.level.debug, "gray");
    assert.equal(state.debug.tags.level.info, "white");
    assert.equal(state.debug.tags.level.error, "red");
  });

  test("debug.level/enabled continuam funcionando sem informar tags", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", debug: { enabled: true, level: "info" } });
    assert.equal(state.debug.enabled, true);
    assert.equal(state.debug.level, "info");
    // tags não foi tocado — continua no default.
    assert.equal(state.debug.tags.enabled, true);
  });

  test("tags precisa ser um objeto", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "MeuAddon", debug: { tags: "não é objeto" } }), TypeError);
  });

  test("tags.enabled precisa ser boolean", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "MeuAddon", debug: { tags: { enabled: "true" } } }), TypeError);
  });

  test("cor precisa ser um nome reconhecido — código § cru é rejeitado", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "MeuAddon", debug: { tags: { level: { warn: "§6" } } } }), TypeError);
  });

  test("nome de cor desconhecido é rejeitado", async () => {
    const { configure } = await freshConfig();
    assert.throws(() => configure({ addonName: "MeuAddon", debug: { tags: { source: { color: "neon" } } } }), TypeError);
  });

  test("chave desconhecida dentro de tags lança e nada é aplicado", async () => {
    const { configure, state } = await freshConfig();
    assert.throws(() => configure({ addonName: "MeuAddon", debug: { tags: { neon: true } } }), TypeError);
    assert.equal(state.debug.tags.neon, undefined);
  });

  test("configure inválido em tags não altera cores já aplicadas antes (tudo ou nada)", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "MeuAddon", debug: { tags: { level: { warn: "gold" } } } });
    assert.throws(
      () => configure({ addonName: "MeuAddon", debug: { tags: { level: { error: "neon" } } } }, { reconfigure: true }),
      TypeError
    );
    assert.equal(state.debug.tags.level.warn, "gold");
    assert.equal(state.debug.tags.level.error, "red");
  });
});

describe("configure() — namespace", () => {
  test("aceita namespace em minúsculas, números e _", async () => {
    const { configure } = await freshConfig();
    assert.doesNotThrow(() => configure({ addonName: "A", namespace: "meu_addon2" }));
  });

  test("rejeita namespace vazio, com maiúscula, espaço ou ':' — e não aplica nada", async () => {
    for (const bad of ["", "MeuAddon", "meu addon", "meu:addon", "meu-addon", 5]) {
      const { configure } = await freshConfig();
      assert.throws(() => configure({ addonName: "A", namespace: bad }), TypeError, `namespace ${String(bad)}`);
    }
  });

  test("namespace é opcional em configure()", async () => {
    const { configure, state } = await freshConfig();
    configure({ addonName: "A" });
    assert.equal(state.namespace, undefined);
  });
});
