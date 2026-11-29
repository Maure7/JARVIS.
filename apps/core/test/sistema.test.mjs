import { test } from "node:test";
import assert from "node:assert/strict";
import { lerTasklist, somarPartes, estadoDoSistema, _limparCache } from "../src/sistema.mjs";

const CSV = `"node.exe","100","Console","1","85.432 K"
"python.exe","200","Console","1","312.000 K"
"ollama.exe","300","Console","1","40.960 K"
"ollama_llama_server.exe","301","Console","1","2.621.440 K"
"brave.exe","400","Console","1","500.000 K"`;

test("lê a saída do tasklist (pt-BR, com ponto de milhar)", () => {
  const p = lerTasklist(CSV);
  assert.equal(p.length, 5);
  assert.deepEqual(p[0], { nome: "node.exe", kb: 85432 });
});

test("soma só as partes do Jarvis, em MB", () => {
  assert.deepEqual(somarPartes(lerTasklist(CSV)), { node: 83, python: 305, ollama: 2600 });
});

test("estado do sistema com Ollama e voz fora do ar não quebra", async () => {
  _limparCache();
  const fetchFn = async () => { throw new Error("recusado"); };
  const s = await estadoDoSistema({ fetchFn, processos: [], cfg: { ia: { local: true, modeloLocal: "qwen3:4b" } }, forcar: true });
  assert.equal(s.ia.online, false);
  assert.equal(s.voz.online, false);
  assert.equal(s.ia.modelo, "qwen3:4b");
  assert.ok(s.ram.totalMb > 0 && s.jarvis.cerebroMb > 0);
});

test("modelo carregado no Ollama aparece com o tamanho", async () => {
  _limparCache();
  const fetchFn = async url => ({ ok: true, json: async () => url.includes("/api/ps")
    ? { models: [{ name: "qwen3:4b", size: 3 * 1048576 * 1024 }] } : { ok: true } });
  const s = await estadoDoSistema({ fetchFn, processos: [], cfg: { ia: { local: true, modeloLocal: "qwen3:4b" } }, forcar: true });
  assert.equal(s.ia.online, true);
  assert.deepEqual(s.ia.carregados, [{ nome: "qwen3:4b", mb: 3072 }]);
  assert.equal(s.voz.online, true);
});
