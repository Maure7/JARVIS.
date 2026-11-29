// Respostas locais: hora em outros lugares e contas simples (sem IA).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lugarDaHora, respostaHoraEm, calcular, respostaConta } from "../src/locais.mjs";

const instante = new Date("2026-11-24T05:00:00Z"); // 02:00 em Brasília
test("acha o lugar em várias formas de perguntar", () => {
  assert.equal(lugarDaHora("que horas são na Tailândia?").tz, "Asia/Bangkok");
  assert.equal(lugarDaHora("Jarvis, que horas são em Tóquio").tz, "Asia/Tokyo");
  assert.equal(lugarDaHora("horário de Londres").tz, "Europe/London");
  assert.equal(lugarDaHora("fuso da Coreia do Sul").tz, "Asia/Seoul");
  assert.equal(lugarDaHora("que horas são"), null);
  assert.equal(lugarDaHora("que horas são agora"), null);
  assert.ok(lugarDaHora("que horas são em Xangrilá").desconhecido);
});
test("diferença de fuso e virada de dia", () => {
  assert.equal(respostaHoraEm(lugarDaHora("que horas são no Japão"), instante), "No Japão são 14:00 (12 horas à frente de Brasília).");
  assert.equal(respostaHoraEm(lugarDaHora("que horas são em Los Angeles"), instante), "Em Los Angeles são 21:00 (5 horas atrás de Brasília, ainda é ontem por lá).");
  assert.equal(respostaHoraEm(lugarDaHora("que horas são na Índia"), instante), "Na Índia são 10:30 (8,5 horas à frente de Brasília).");
  assert.equal(respostaHoraEm(lugarDaHora("que horas são no Uruguai"), instante), "No Uruguai são 02:00 (mesmo horário de Brasília).");
});
test("contas faladas", () => {
  const c = t => respostaConta(calcular(t));
  assert.equal(c("quanto é 12 vezes 8?"), "Dá 96.");
  assert.equal(c("quanto é 15% de 200"), "Dá 30.");
  assert.equal(c("calcula 2,5 mais 1.000"), "Dá 1.002,5.");
  assert.equal(c("quanto é (2 mais 3) vezes 4"), "Dá 20.");
  assert.equal(c("quanto é 2 elevado a 10"), "Dá 1.024.");
  assert.equal(c("quanto é raiz quadrada de 81"), "Dá 9.");
  assert.equal(c("quanto é 10 dividido por 0"), "Não dá para dividir por zero.");
  assert.equal(c("quanto é 7 menos 10"), "Dá -3.");
});
test("não confunde pergunta comum com conta", () => {
  assert.equal(calcular("quanto é o dólar hoje"), null);
  assert.equal(calcular("quanto custa um PS5"), null);
  assert.equal(calcular("quanto é 2 mais 2 e me fala do clima"), null);
});
test("números por extenso e potências faladas", () => {
  const c = t => respostaConta(calcular(t));
  assert.equal(c("quanto é dois mais dois"), "Dá 4.");
  assert.equal(c("quanto é vinte e cinco vezes quatro"), "Dá 100.");
  assert.equal(c("quanto é dois mil e trezentos menos trezentos"), "Dá 2.000.");
  assert.equal(c("quanto é 5 elevado ao quadrado"), "Dá 25.");
  assert.equal(c("quanto é 3 ao cubo"), "Dá 27.");
});
test("'no momento' não é lugar; número enorme é falado de forma curta", () => {
  assert.equal(lugarDaHora("que horas são no momento"), null);
  assert.equal(respostaConta(calcular("quanto é 2 elevado a 1000")), "Dá cerca de 1,07 vezes 10 elevado a 301.");
});
