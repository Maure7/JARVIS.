// Acesso pelo Tailscale (iPhone): só a sua rede, com senha, sessão em cookie e limite de tentativas.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ehTailscale, hostTailscale, entrar, _zerar } from "../src/acesso-remoto.mjs";
import { gerarHash } from "../src/senha.mjs";
const aqui = dirname(fileURLToPath(import.meta.url));

test("reconhece IPs e nomes do Tailscale (e só eles)", () => {
  assert.ok(ehTailscale("100.101.12.3")); assert.ok(ehTailscale("::ffff:100.64.0.1")); assert.ok(ehTailscale("fd7a:115c:a1e0::1"));
  assert.ok(!ehTailscale("100.63.1.1")); assert.ok(!ehTailscale("192.168.0.10")); assert.ok(!ehTailscale("127.0.0.1"));
  assert.ok(hostTailscale("desktop-1ec24ca.tail9f3.ts.net")); assert.ok(hostTailscale("100.88.1.2:7777"));
  assert.ok(!hostTailscale("ts.net.evil.com")); assert.ok(!hostTailscale("evil.com"));
});
test("senha certa cria sessão; errada 5x bloqueia o aparelho", () => {
  _zerar();
  const h = gerarHash("abacaxi");
  for (let i = 0; i < 5; i++) assert.equal(entrar("errada", "100.64.0.9", { hashes: h }).motivo, "senha");
  assert.equal(entrar("abacaxi", "100.64.0.9", { hashes: h }).motivo, "bloqueado");
  const ok = entrar("Abacaxi", "100.64.0.10", { hashes: h });
  assert.ok(ok.ok); assert.match(ok.cookie, /HttpOnly; SameSite=Strict/);
  assert.equal(entrar("x", "100.64.0.11", { hashes: "" }).motivo, "sem_senha");
});

const PORTA = 19000 + Math.floor(Math.random() * 900);
let srv;
before(async () => {
  srv = spawn(process.execPath, [join(aqui, "../src/server.mjs")], {
    env: { ...process.env, JARVIS_PORT: String(PORTA), JARVIS_HOST: "127.0.0.1", JARVIS_SEM_SESSAO: "1", JARVIS_SEM_RAPIDO: "1", JARVIS_DESLIGAR_FAKE: "1",
      JARVIS_VOICE_PASSWORD_HASH: gerarHash("abacaxi"), JARVIS_VOICE_PASSWORD_HASH_ALT: "", JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs") }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await pedir({ caminho: "/status" }); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(() => srv?.kill());
const pedir = ({ metodo = "GET", caminho, cabecalhos = {}, corpo }) => new Promise((ok, falha) => {
  const r = request({ host: "127.0.0.1", port: PORTA, method: metodo, path: caminho, headers: cabecalhos }, res => {
    let d = ""; res.on("data", c => (d += c)); res.on("end", () => ok({ status: res.statusCode, corpo: d, cookie: res.headers["set-cookie"]?.[0] }));
  });
  r.on("error", falha); if (corpo) r.write(corpo); r.end();
});
const TS = { host: "desktop-1ec24ca.tail9f3.ts.net" }; // como chega pelo "tailscale serve"

test("pelo Tailscale, sem login: nada de dados", async () => {
  assert.equal((await pedir({ caminho: "/status", cabecalhos: TS })).status, 401);
  assert.equal((await pedir({ caminho: "/historico", cabecalhos: TS })).status, 401);
  assert.equal(JSON.parse((await pedir({ caminho: "/acesso", cabecalhos: TS })).corpo).logado, false);
  const r = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: { ...TS, "content-type": "application/json" }, corpo: '{"texto":"que horas são"}' });
  assert.equal(r.status, 401);
});
test("senha errada não entra; certa entra e libera o painel", async () => {
  const J = { ...TS, "content-type": "application/json" };
  assert.equal((await pedir({ metodo: "POST", caminho: "/acesso/entrar", cabecalhos: J, corpo: '{"senha":"nada"}' })).status, 401);
  const ok = await pedir({ metodo: "POST", caminho: "/acesso/entrar", cabecalhos: J, corpo: '{"senha":"abacaxi"}' });
  assert.equal(ok.status, 200);
  const cookie = ok.cookie.split(";")[0];
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { ...TS, cookie } })).status, 200);
  assert.equal((await pedir({ caminho: "/historico", cabecalhos: { ...TS, cookie } })).status, 200);
  const c = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: { ...J, cookie }, corpo: '{"texto":"que horas são"}' });
  assert.equal(c.status, 200);
  // site de fora usando o cookie: barrado pela origem
  const f = await pedir({ metodo: "POST", caminho: "/comando", cabecalhos: { ...J, cookie, origin: "https://evil.com" }, corpo: '{"texto":"x"}' });
  assert.equal(f.status, 403);
  // a própria origem do painel no endereço Tailscale: aceita
  const p = await pedir({ metodo: "POST", caminho: "/persona", cabecalhos: { ...J, cookie, origin: `http://${TS.host}` }, corpo: '{"id":"jarvis"}' });
  assert.equal(p.status, 200);
  // sair invalida
  await pedir({ metodo: "POST", caminho: "/acesso/sair", cabecalhos: { ...J, cookie }, corpo: "{}" });
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { ...TS, cookie } })).status, 401);
});
test("cookie inventado não vale; Host de outro domínio continua bloqueado", async () => {
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { ...TS, cookie: "jarvis_s=" + "a".repeat(43) } })).status, 401);
  assert.equal((await pedir({ caminho: "/status", cabecalhos: { host: "evil.com" } })).status, 403);
});
test("proxy que reescreve o Host para 127.0.0.1 continua sendo remoto (não vira 'este PC')", async () => {
  const P = { host: `127.0.0.1:${PORTA}`, "x-forwarded-for": "100.70.1.2", "x-forwarded-host": "desktop-1ec24ca.tail9f3.ts.net" };
  assert.equal((await pedir({ caminho: "/historico", cabecalhos: P })).status, 401);
  const J = { ...P, "content-type": "application/json" };
  const ok = await pedir({ metodo: "POST", caminho: "/acesso/entrar", cabecalhos: J, corpo: '{"senha":"abacaxi"}' });
  const cookie = ok.cookie.split(";")[0];
  const p = await pedir({ metodo: "POST", caminho: "/persona", cabecalhos: { ...J, cookie, origin: "http://desktop-1ec24ca.tail9f3.ts.net" }, corpo: '{"id":"jarvis"}' });
  assert.equal(p.status, 200);
  const f = await pedir({ metodo: "POST", caminho: "/persona", cabecalhos: { ...J, cookie, origin: "http://evil.com" }, corpo: '{"id":"jarvis"}' });
  assert.equal(f.status, 403);
});
test("sem login, pelo Tailscale, a página do painel abre (para mostrar a tela de senha)", async () => {
  const r = await pedir({ caminho: "/", cabecalhos: TS });
  assert.ok([200, 404].includes(r.status)); // 404 só se o painel ainda não foi compilado
});
