// Servidor: bloqueia sites mal-intencionados (CSRF / DNS rebinding) e serve o painel compilado com segurança.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url));
const PORTA = 17000 + Math.floor(Math.random() * 2000);
let srv;
before(async () => {
  srv = spawn(process.execPath, [join(aqui, "../src/server.mjs")], {
    env: { ...process.env, JARVIS_PORT: String(PORTA), JARVIS_HOST: "127.0.0.1", JARVIS_SEM_SESSAO: "1", JARVIS_SEM_RAPIDO: "1", JARVIS_DESLIGAR_FAKE: "1",
      JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs") }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await pedir({ caminho: "/status" }); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => srv?.kill());
const pedir = ({ metodo = "GET", caminho, cabecalhos = {}, corpo }) => new Promise((ok, falha) => {
  const r = request({ host: "127.0.0.1", port: PORTA, method: metodo, path: caminho, headers: cabecalhos }, res => {
    let d = ""; res.on("data", c => (d += c)); res.on("end", () => ok({ status: res.statusCode, corpo: d, tipo: res.headers["content-type"] }));
  });
  r.on("error", falha); if (corpo) r.write(corpo); r.end();
});
const JSONH = { "content-type": "application/json" };

test("pedido normal do próprio PC funciona", async () => {
  assert.equal((await pedir({ caminho: "/status" })).status, 200);
  const r = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: JSONH, corpo: JSON.stringify({ texto: "que horas são" }) });
  assert.equal(r.status, 200); assert.match(JSON.parse(r.corpo).texto, /^São /);
});
test("site de fora (Origin estranho) é bloqueado", async () => {
  const r = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: { ...JSONH, origin: "https://site-malicioso.com" }, corpo: '{"texto":"liga o led"}' });
  assert.equal(r.status, 403);
  assert.equal((await pedir({ caminho: "/historico", cabecalhos: { origin: "null" } })).status, 403);
});
test("formulário forjado (text/plain) é bloqueado", async () => {
  const r = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: { "content-type": "text/plain" }, corpo: '{"texto":"liga o led"}' });
  assert.equal(r.status, 403);
});
test("DNS rebinding (Host de outro domínio) é bloqueado", async () => {
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { host: `ataque.com:${PORTA}` } })).status, 403);
});
test("o painel do próprio cérebro é aceito como origem", async () => {
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { origin: `http://127.0.0.1:${PORTA}` } })).status, 200);
});
test("não deixa sair da pasta do painel", async () => {
  const r = await pedir({ caminho: "/..%2f..%2f..%2f.env" });
  assert.ok(!r.corpo.includes("JARVIS_TOKEN"));
});
test("JSON quebrado ou grande demais é erro do pedido (400/413), não do servidor", async () => {
  assert.equal((await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: JSONH, corpo: "{quebrado" })).status, 400);
  assert.equal((await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: JSONH, corpo: "[1,2]" })).status, 400);
  assert.equal((await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: JSONH, corpo: JSON.stringify({ texto: "x".repeat(30000) }) })).status, 413);
  assert.equal((await pedir({ caminho: "/status" })).status, 200); // continua de pé
});

test("desligar o PC exige confirmação dupla, tem limite e pode ser cancelado", async () => {
  const semCab = await pedir({ metodo: "POST", caminho: "/pc/desligar", cabecalhos: JSONH, corpo: '{"confirmado":true}' });
  assert.equal(semCab.status, 409);
  const cab = { ...JSONH, "x-jarvis-confirmar": "segurou" };
  const semCorpo = await pedir({ metodo: "POST", caminho: "/pc/desligar", cabecalhos: cab, corpo: "{}" });
  assert.equal(semCorpo.status, 409);
  const ok = await pedir({ metodo: "POST", caminho: "/pc/desligar", cabecalhos: cab, corpo: '{"confirmado":true}' });
  assert.equal(ok.status, 200); assert.equal(JSON.parse(ok.corpo).emSegundos, 60);
  const st = JSON.parse((await pedir({ caminho: "/status" })).corpo);
  assert.ok(st.desligandoEm > 0 && st.desligandoEm <= 60);
  const repetido = await pedir({ metodo: "POST", caminho: "/pc/desligar", cabecalhos: cab, corpo: '{"confirmado":true}' });
  assert.equal(repetido.status, 409); // 1 por minuto
  const c = await pedir({ metodo: "POST", caminho: "/pc/cancelar", cabecalhos: JSONH, corpo: "{}" });
  assert.equal(JSON.parse(c.corpo).ok, true);
  assert.equal(JSON.parse((await pedir({ caminho: "/status" })).corpo).desligandoEm, 0);
});
test("site de fora não consegue desligar o PC", async () => {
  const r = await pedir({ metodo: "POST", caminho: "/pc/desligar", cabecalhos: { ...JSONH, origin: "https://mal.com", "x-jarvis-confirmar": "segurou" }, corpo: '{"confirmado":true}' });
  assert.equal(r.status, 403);
});
