// MODO RESERVA de ponta a ponta: o PC monta o pacote, o "celular" (pasta temporária) sincroniza,
// sobe o cérebro reserva, anota algo com o PC "fora" e a anotação volta ao PC na próxima sincronização.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(aqui, "..", "..", "..");
const TOKEN = "t".repeat(40);
const PORTA_PC = 21000 + Math.floor(Math.random() * 900), PORTA_CEL = PORTA_PC + 1000;
const cofrePc = mkdtempSync(join(tmpdir(), "cofre-pc-"));
const celular = mkdtempSync(join(tmpdir(), "celular-"));
const procs = [];
const esperar = async porta => { for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${porta}/status`); return; } catch { await new Promise(r => setTimeout(r, 100)); } } };
const base = { ...process.env, JARVIS_SEM_SESSAO: "1", JARVIS_SEM_RAPIDO: "1", JARVIS_DESLIGAR_FAKE: "1", JARVIS_TOKEN: TOKEN, JARVIS_HOST: "127.0.0.1",
  JARVIS_CLAUDE_CLI: join(aqui, "fake-claude.mjs") };

before(async () => {
  mkdirSync(join(cofrePc, "Projetos")); mkdirSync(join(cofrePc, "Privado")); mkdirSync(join(cofrePc, "Diario"));
  writeFileSync(join(cofrePc, "Projetos", "Jarvis.md"), "# Jarvis\nAssistente com modo reserva no celular.\n");
  writeFileSync(join(cofrePc, "Privado", "segredo.md"), "não pode sair do PC\n");
  procs.push(spawn(process.execPath, [join(RAIZ, "apps/core/src/server.mjs")], { env: { ...base, JARVIS_PORT: String(PORTA_PC), JARVIS_OBSIDIAN_COFRE: cofrePc }, stdio: "ignore" }));
  await esperar(PORTA_PC);
  mkdirSync(join(celular, "scripts", "reserva"), { recursive: true }); mkdirSync(join(celular, ".jarvis"));
  copyFileSync(join(RAIZ, "scripts/reserva/sincronizar.mjs"), join(celular, "scripts/reserva/sincronizar.mjs"));
  writeFileSync(join(celular, ".env"), `JARVIS_TOKEN=${TOKEN}\n`);
  writeFileSync(join(celular, ".jarvis", "pc-host.txt"), "127.0.0.1");
});
after(() => procs.forEach(p => p.kill()));
const sincronizar = () => spawnSync(process.execPath, [join(celular, "scripts/reserva/sincronizar.mjs")], { env: { PATH: process.env.PATH, JARVIS_PC_PORTA: String(PORTA_PC) }, encoding: "utf8" });

test("pacote: código + notas, sem a pasta Privado e sem o .env", async () => {
  const p = await (await fetch(`http://127.0.0.1:${PORTA_PC}/reserva/pacote`)).json();
  const nomes = p.arquivos.map(a => a.p);
  assert.ok(nomes.includes("apps/core/src/server.mjs")); assert.ok(nomes.includes("cofre/Projetos/Jarvis.md"));
  assert.ok(!nomes.some(n => n.includes("Privado"))); assert.ok(!nomes.some(n => n.includes(".env")));
});
test("celular sincroniza, sobe o cérebro reserva e ele exige o token", async () => {
  const r = sincronizar();
  assert.equal(r.status, 10, r.stdout + r.stderr);
  assert.ok(existsSync(join(celular, "apps/core/src/server.mjs")));
  assert.ok(existsSync(join(celular, "cofre/Projetos/Jarvis.md")));
  assert.equal(sincronizar().status, 0); // nada mudou
  procs.push(spawn(process.execPath, [join(celular, "apps/core/src/server.mjs")], {
    env: { ...base, NODE_TEST_CONTEXT: "", JARVIS_RESERVA: "1", JARVIS_PORT: String(PORTA_CEL), JARVIS_OBSIDIAN_COFRE: join(celular, "cofre") }, stdio: "ignore" }));
  await esperar(PORTA_CEL);
  const cel = `http://127.0.0.1:${PORTA_CEL}`, auth = { authorization: `Bearer ${TOKEN}` };
  assert.equal((await fetch(`${cel}/status`)).status, 401); // no celular, nem 127.0.0.1 passa sem token
  const st = await (await fetch(`${cel}/status`, { headers: auth })).json();
  assert.equal(st.mac, null);
  assert.equal((await fetch(`${cel}/historico`, { headers: auth })).status, 403);
  assert.equal((await fetch(`${cel}/reserva/pacote`, { headers: auth })).status, 403); // a reserva não distribui pacote
  // ferramentas do Gemini funcionam com o PC "fora"
  const fer = (nome, args) => fetch(`${cel}/live/ferramenta`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ nome, args }) }).then(r => r.json());
  const busca = await fer("buscar_notas", { busca: "modo reserva" });
  assert.match(JSON.stringify(busca), /Jarvis/);
  const an = await fer("anotar", { texto: "comprar cabo USB-C" });
  assert.equal(an.resultado.ok, true);
});
test("a anotação feita no celular volta ao cofre do PC", async () => {
  await new Promise(r => setTimeout(r, 300));
  const r = sincronizar();
  assert.ok([0, 10].includes(r.status), r.stdout);
  const diario = readdirSync(join(cofrePc, "Diario"));
  assert.ok(diario.length >= 1);
  assert.match(readFileSync(join(cofrePc, "Diario", diario[0]), "utf8"), /comprar cabo USB-C/);
  assert.equal(readFileSync(join(celular, ".jarvis", "anotacoes-reserva.jsonl"), "utf8").trim(), "");
});
