// Ponte com o Claude Code: modo rápido e recuo automático para o modo normal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const roda = (env) => spawnSync(process.execPath, ["--input-type=module", "-e", `
  const { perguntarAoClaude } = await import(${JSON.stringify(join(aqui, "../src/claude.mjs"))});
  const a = await perguntarAoClaude({ prompt: "qual a capital do Uruguai?", rapido: { sistema: "Você é Jarvis, mordomo." } });
  const b = await perguntarAoClaude({ prompt: "outra pergunta", rapido: { sistema: "Você é Jarvis." } });
  console.log(JSON.stringify([a, b]));
`], { env: { ...process.env, JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs"), JARVIS_SEM_SESSAO: "1", ...env }, encoding: "utf8" });

test("modo rápido manda instruções com espaços intactas e sem ferramentas", () => {
  const r = roda({});
  const [a] = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(a.rapido, true);
  assert.match(a.texto, /\[haiku rapido\] qual a capital do Uruguai\? \| Você é Jarvis, mordomo\./);
});
test("Claude Code antigo: recua para o modo normal e não tenta de novo", () => {
  const r = roda({ FAKE_ANTIGO: "1" });
  const [a, b] = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.ok(!a.rapido); assert.match(a.texto, /^\[haiku\] /);
  assert.ok(!b.rapido); assert.match(b.texto, /^\[haiku\] /);
});
test("cancelar encerra o raciocínio e a resposta nem chega", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const m = await import(${JSON.stringify(join(aqui, "../src/claude.mjs"))});
    const p = m.perguntarAoClaude({ prompt: "pergunta demorada", rapido: { sistema: "x" } });
    setTimeout(() => console.log("cancelados=" + m.cancelarTudo()), 300);
    try { await p; console.log("RESPONDEU"); } catch (e) { console.log("erro=" + e.message); }
  `], { env: { ...process.env, JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs"), JARVIS_SEM_SESSAO: "1", FAKE_LENTO: "1" }, encoding: "utf8" });
  assert.match(r.stdout, /cancelados=1/);
  assert.match(r.stdout, /erro=cancelado/);
  assert.ok(!r.stdout.includes("RESPONDEU"));
});
test("cancelar libera a espera NA HORA (não espera o processo fechar)", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const m = await import(${JSON.stringify(join(aqui, "../src/claude.mjs"))});
    const p = m.perguntarAoClaude({ prompt: "x", rapido: { sistema: "x" } });
    const t0 = Date.now();
    setTimeout(() => m.cancelarTudo(), 200);
    try { await p; } catch (e) { console.log("ms=" + (Date.now() - t0 - 200)); }
  `], { env: { ...process.env, JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs"), JARVIS_SEM_SESSAO: "1", FAKE_LENTO: "1" }, encoding: "utf8" });
  const ms = Number(r.stdout.match(/ms=(-?\d+)/)?.[1]);
  assert.ok(ms < 150, `liberou em ${ms} ms`);
});

test("modo rápido usa o nível mais enxuto (--safe-mode, sem ferramentas) e sem telemetria", () => {
  const [a] = JSON.parse(roda({}).stdout.trim().split("\n").pop());
  assert.match(a.texto, / N0 privado env=1$/);
});
test("versão que não conhece --safe-mode: desce para o nível 1 sozinha e continua rápida", () => {
  const [a, b] = JSON.parse(roda({ FAKE_SEM_SAFE: "1" }).stdout.trim().split("\n").pop());
  assert.equal(a.rapido, true); assert.match(a.texto, / N1 privado/);
  assert.equal(b.rapido, true); assert.match(b.texto, / N1 privado/);
});
test("modo normal também vai sem histórico em disco e sem telemetria", () => {
  const [a] = JSON.parse(roda({ FAKE_ANTIGO: "1" }).stdout.trim().split("\n").pop());
  assert.match(a.texto, /privado env=1$/);
});
test("depois do tempo de nova tentativa, volta a testar o nível mais enxuto (e segue respondendo)", () => {
  const [a, b] = JSON.parse(roda({ FAKE_SEM_SAFE: "1", JARVIS_NOVA_TENTATIVA_MS: "0" }).stdout.trim().split("\n").pop());
  assert.equal(a.rapido, true); assert.equal(b.rapido, true); assert.match(b.texto, / N1 /);
});
