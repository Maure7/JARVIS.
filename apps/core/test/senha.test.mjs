import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarHash, conferir, frasePossuiSenha, ocultarSenha } from "../src/senha.mjs";

const hash = gerarHash("palavrateste");
test("hash não contém a senha", () => assert.ok(!hash.includes("palavrateste")));
test("confere a senha certa, sem diferenciar maiúsculas", () => assert.ok(conferir("PALAVRATESTE", hash)));
test("recusa senha errada", () => assert.ok(!conferir("palavrat", hash)));
test("acha a senha dentro da frase", () => assert.ok(frasePossuiSenha("Jarvis, palavrateste, encerrar protocolo zero", hash)));
test("frase sem senha não libera", () => assert.ok(!frasePossuiSenha("encerrar protocolo zero", hash)));
test("sem hash configurado, nada libera", () => assert.ok(!frasePossuiSenha("palavrateste", undefined)));
test("a senha nunca vai para o log", () => {
  assert.equal(ocultarSenha("Jarvis, Palavrateste, encerrar protocolo zero", hash), "Jarvis, ••••, encerrar protocolo zero");
  assert.equal(ocultarSenha("liga o led", hash), "liga o led");
});

test("senha principal e alternativa valem as duas", async () => {
  const s = await import("../src/senha.mjs");
  const lista = [s.gerarHash("abacaxi"), s.gerarHash("girassol")].join(",");
  assert.ok(s.conferir("abacaxi", lista)); assert.ok(s.conferir("girassol", lista));
  assert.ok(!s.conferir("banana", lista));
  assert.ok(s.frasePossuiSenha("encerrar o protocolo zero, girassol", lista));
});
