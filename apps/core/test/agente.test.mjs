import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { recusar, criarAgente } = await import("../../../scripts/agente.mjs");

test("agente: deste PC livre; do celular só com token; navegador nunca", () => {
  const base = { metodo: "GET", token: "abc" };
  assert.equal(recusar({ ...base, ip: "127.0.0.1" }), null);
  assert.equal(recusar({ ...base, ip: "::ffff:192.168.0.10" }), "token");
  assert.equal(recusar({ ...base, ip: "::ffff:192.168.0.10", autorizacao: "Bearer abc" }), null);
  assert.equal(recusar({ ...base, ip: "8.8.8.8", autorizacao: "Bearer abc" }), "fora da rede de casa");
  assert.equal(recusar({ ...base, ip: "127.0.0.1", origem: "https://site-qualquer.com" }), "pedido de navegador");
  assert.equal(recusar({ ...base, metodo: "POST", ip: "127.0.0.1", tipo: "text/plain" }), "tipo");
  assert.equal(recusar({ ...base, ip: "::ffff:192.168.0.10", autorizacao: "Bearer abc", token: "" }), "token"); // sem token no .env: rede fechada
});

function falso() {
  const abertos = [], mortos = [];
  const spawnFn = (cmd, args) => { const p = Object.assign(new EventEmitter(), { pid: abertos.length + 100, stdout: new EventEmitter(), stderr: new EventEmitter(), cmd, args }); abertos.push(p); return p; };
  const pc = [];
  const a = criarAgente({ raiz: mkdtempSync(join(tmpdir(), "agente-")), spawnFn, matar: p => mortos.push(p), desligarPc: x => pc.push(x), cerebroOnline: async () => false });
  return { a, abertos, mortos, pc };
}

test("agente liga e desliga cérebro e voz, sem abrir duas vezes", async () => {
  const { a, abertos, mortos } = falso();
  let [st, r] = await a.tratar({ metodo: "POST", caminho: "/agente/ligar", corpo: { alvo: "tudo" } });
  assert.equal(st, 200); assert.equal(abertos.length, 2);
  assert.ok(abertos[0].args.some(x => x.endsWith("jarvis.mjs")) && abertos[0].args.includes("--sem-voz"));
  assert.ok(abertos[1].args.some(x => x.endsWith("voz.py")));
  assert.equal(r.voz.rodando, true);
  [, r] = await a.tratar({ metodo: "POST", caminho: "/agente/ligar", corpo: { alvo: "voz" } });
  assert.deepEqual(r.ja, ["voz"]); assert.equal(abertos.length, 2);
  [, r] = await a.tratar({ metodo: "POST", caminho: "/agente/desligar", corpo: { alvo: "voz" } });
  assert.equal(mortos.length, 1); assert.equal(r.voz.rodando, false); assert.equal(r.cerebro.peloAgente, true);
  abertos[0].emit("exit", 1);                        // cérebro caiu sozinho
  [, r] = await a.tratar({ metodo: "GET", caminho: "/agente", corpo: {} });
  assert.equal(r.cerebro.rodando, false);
});

test("cérebro aberto à mão: o agente não abre outro", async () => {
  const abertos = [];
  const a = criarAgente({ raiz: mkdtempSync(join(tmpdir(), "agente-")), spawnFn: (c, args) => { const p = Object.assign(new EventEmitter(), { stdout: null, stderr: null, args }); abertos.push(p); return p; },
    matar: () => {}, cerebroOnline: async () => true });
  const [, r] = await a.tratar({ metodo: "POST", caminho: "/agente/ligar", corpo: { alvo: "tudo" } });
  assert.deepEqual(r.ja, ["cerebro"]); assert.equal(abertos.length, 1); // só a voz
});

test("desligar o PC pelo agente exige segurar o botão", async () => {
  const { a, pc } = falso();
  assert.equal((await a.tratar({ metodo: "POST", caminho: "/agente/pc", corpo: { acao: "desligar" } }))[0], 400);
  assert.equal((await a.tratar({ metodo: "POST", caminho: "/agente/pc", corpo: { acao: "desligar", confirmado: true }, confirmar: "segurou" }))[0], 200);
  await a.tratar({ metodo: "POST", caminho: "/agente/pc", corpo: { acao: "cancelar" } });
  assert.deepEqual(pc, ["desligar", "cancelar"]);
});
