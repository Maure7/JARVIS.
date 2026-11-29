import { test } from "node:test";
import assert from "node:assert/strict";
const { anotarLed, estadoParaPonte, _zerar, seqLed } = await import("../src/led-estado.mjs");
const ev = o => { const e = { tipo: "led", quando: "x", ...o }; anotarLed(e); return e; };

test("cada ordem da LED ganha um número e o celular atualizado não recebe nada", () => {
  _zerar();
  const a = ev({ acao: "cor", r: 255, g: 0, b: 0, brilho: 60 });
  assert.equal(a.seq, 1);
  assert.deepEqual(estadoParaPonte(1), []);
  assert.equal(ev({ acao: "ligar", entregue: false }).seq, undefined); // ordem que não saiu do PC não conta
  assert.equal(seqLed(), 1);
});
test("celular que perdeu ordens recebe o estado certo (cor + brilho)", () => {
  _zerar();
  ev({ acao: "cor", r: 255, g: 0, b: 0, brilho: 60 });
  ev({ acao: "brilho", valor: 30 });
  ev({ acao: "cor", r: 0, g: 0, b: 255, brilho: 30 });
  const r = estadoParaPonte(1);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].acao, r[0].b, r[0].brilho, r[0].seq, r[0].replay], ["cor", 255, 30, 3, true]);
});
test("o pulso do Claude que terminou enquanto o celular estava fora: volta à cor de antes", () => {
  _zerar();
  ev({ acao: "efeito", efeito: { tipo: "gradiente", cores: [[255, 0, 0], [0, 0, 255]] }, brilho: 60 });
  ev({ acao: "efeito", efeito: { tipo: "pulso", cor: [255, 7, 0] }, temporario: true });
  // ainda esperando: base + sinal
  const durante = estadoParaPonte(1);
  assert.deepEqual(durante.map(e => [e.acao, e.temporario ?? false]), [["efeito", false], ["efeito", true]]);
  ev({ acao: "restaurar" });
  const depois = estadoParaPonte(2);
  assert.deepEqual(depois.map(e => e.acao), ["efeito"]);
  assert.equal(depois[0].efeito.tipo, "gradiente");
});
test("sem nenhuma cor conhecida, o fim do sinal vira 'restaurar' (o celular lembra o que tinha)", () => {
  _zerar();
  ev({ acao: "efeito", efeito: { tipo: "pulso", cor: [255, 7, 0] }, temporario: true });
  ev({ acao: "restaurar" });
  assert.deepEqual(estadoParaPonte(1).map(e => e.acao), ["restaurar"]);
});
test("app recém-aberto só recebe se a última ordem for recente", () => {
  _zerar();
  ev({ acao: "desligar" });
  assert.deepEqual(estadoParaPonte(null).map(e => e.acao), ["desligar"]);
  assert.deepEqual(estadoParaPonte(null, Date.now() + 16 * 60_000), []);
});
