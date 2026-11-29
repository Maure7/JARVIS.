// Sessão sempre aberta: reaproveita o processo, reinicia por limite/persona, cancela e recua.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url));
const roda = (codigo, env = {}) => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const m = await import(${JSON.stringify(join(aqui, "../src/claude.mjs"))});
    const P = (t, sis = "Você é Jarvis") => m.perguntarAoClaude({ prompt: t, rapido: { sistema: sis } });
    ${codigo}
    m.fecharSessao();
  `], { env: { ...process.env, JARVIS_CLAUDE_CLI: join(aqui, "fake-claude-sessao.mjs"), ...env }, encoding: "utf8", timeout: 30000 });
  return r.stdout.trim().split("\n").pop();
};
const pid = s => s.match(/pid=(\d+)/)?.[1];

test("duas perguntas usam o MESMO processo (sem reiniciar)", () => {
  const [a, b] = JSON.parse(roda(`console.log(JSON.stringify([(await P("um")).texto, (await P("dois")).texto]));`));
  assert.equal(pid(a), pid(b)); assert.match(b, /n=2 .*dois/);
});
test("trocar de persona abre outra sessão", () => {
  const [a, b] = JSON.parse(roda(`console.log(JSON.stringify([(await P("um")).texto, (await P("dois", "Você é Mega Brain")).texto]));`));
  assert.notEqual(pid(a), pid(b)); assert.match(b, /sis=Você é Mega/);
});
test("depois de 6 perguntas reinicia (contexto não cresce)", () => {
  const r = JSON.parse(roda(`const t=[]; for (let i=0;i<7;i++) t.push((await P("p"+i)).texto); console.log(JSON.stringify(t));`));
  assert.equal(pid(r[0]), pid(r[5])); assert.notEqual(pid(r[5]), pid(r[6])); assert.match(r[6], /n=1/);
});
test("perguntas simultâneas entram em fila, na ordem", () => {
  const r = JSON.parse(roda(`console.log(JSON.stringify((await Promise.all([P("a"), P("b"), P("c")])).map(x => x.texto)));`));
  assert.match(r[0], /n=1 .*a$/); assert.match(r[1], /n=2 .*b$/); assert.match(r[2], /n=3 .*c$/);
});
test("cancelar no meio libera na hora", () => {
  const r = roda(`const p = P("demorada"); setTimeout(() => m.cancelarTudo(), 200); try { await p; console.log("RESPONDEU"); } catch (e) { console.log("erro=" + e.message); }`, { FAKE_LENTO: "1" });
  assert.equal(r, "erro=cancelado");
});
test("se a sessão não funcionar, recua para o modo avulso e responde mesmo assim", () => {
  const r = roda(`console.log((await P("oi")).texto);`, { FAKE_SESSAO_QUEBRADA: "1" });
  assert.match(r, /\[avulso\] oi/);
});
test("sessão abre no nível mais enxuto (--safe-mode)", () => {
  assert.match(roda(`console.log((await P("oi")).texto);`), /nivel=0 /);
});
test("versão sem --safe-mode: a sessão desce para o nível 1 e continua aberta", () => {
  const [a, b] = JSON.parse(roda(`console.log(JSON.stringify([(await P("um")).texto, (await P("dois")).texto]));`, { FAKE_SEM_SAFE: "1" }));
  assert.match(a, /nivel=1 /); assert.equal(pid(a), pid(b));
});
